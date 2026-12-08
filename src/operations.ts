import db, { type Batch, type Medicine, type SaleItem, type StockLedger } from './db';
import { invoiceNumber, roundMoney, today } from './utils';

export interface SaleLineInput {
  batch: Batch;
  medicine: Medicine;
  qty: number;
  freeQty: number;
  price: number;
  discount: number;
}

export interface PurchaseLineInput {
  medicine: Medicine;
  variationId?: number;
  batchNumber: string;
  expiryDate: string;
  mfgDate: string;
  qty: number;
  freeQty: number;
  purchasePrice: number;
  mrp: number;
  sellingPrice: number;
  gstPercent: number;
}

export interface QuotationLineInput {
  medicine: Medicine;
  qty: number;
  rate: number;
  gstPercent: number;
  discount: number;
}

function validateDate(value: string, label: string) {
  const parsed = new Date(`${value}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new Error(`${label} must be a valid calendar date.`);
  }
  if (value > today()) throw new Error(`${label} cannot be in the future.`);
}

function validateAmount(value: number, label: string) {
  if (!Number.isFinite(value) || value < 0) throw new Error(`${label} must be zero or more.`);
  if (Math.abs(value * 100 - Math.round(value * 100)) > 1e-7) throw new Error(`${label} can have no more than two decimal places.`);
}

function validateQuantity(value: number, label: string, allowZero = false) {
  if (!Number.isSafeInteger(value) || value < (allowZero ? 0 : 1)) {
    throw new Error(`${label} must be a whole number ${allowZero ? 'of zero or more' : 'greater than zero'}.`);
  }
}

export async function saveSale(input: {
  customerId: number;
  date: string;
  discount: number;
  paid: number;
  paymentMethod: string;
  bankAccountId?: number;
  lines: SaleLineInput[];
}) {
  validateDate(input.date, 'Invoice date');
  if (!input.lines.length) throw new Error('Add at least one medicine to the invoice.');
  validateAmount(input.discount, 'Invoice discount');
  validateAmount(input.paid, 'Amount received');
  for (const line of input.lines) {
    validateQuantity(line.qty, 'Sale quantity');
    validateQuantity(line.freeQty, 'Free quantity', true);
    validateAmount(line.price, 'Selling price');
    if (!Number.isFinite(line.medicine.gst_percent) || line.medicine.gst_percent < 0 || line.medicine.gst_percent > 100) {
      throw new Error(`The GST rate for ${line.medicine.name} must be between 0 and 100%.`);
    }
  }
  const subtotal = roundMoney(input.lines.reduce((sum, line) => sum + line.qty * line.price, 0));
  const gst = roundMoney(input.lines.reduce((sum, line) => sum + line.qty * line.price * line.medicine.gst_percent / 100, 0));
  const total = roundMoney(Math.max(0, subtotal + gst - input.discount));
  if (![subtotal, gst, total].every(Number.isFinite)) throw new Error('Invoice values are too large to calculate safely.');
  if (input.discount > subtotal + gst) throw new Error('Invoice discount cannot exceed the invoice value.');
  if (input.paid > total) throw new Error('Amount received cannot exceed the invoice total.');
  if (input.paid > 0 && !input.paymentMethod.trim()) throw new Error('Choose a payment method for the amount received.');
  const invoice = invoiceNumber('INV');

  return db.transaction('rw', [db.sales, db.saleItems, db.batches, db.stockLedger, db.priceHistory, db.payments, db.customers, db.medicines, db.creditLedger], async () => {
    const customer = await db.customers.get(input.customerId);
    if (!customer || customer.status !== 'active') throw new Error('Choose an active customer before creating this invoice.');
    const requestedByBatch = new Map<number, number>();
    for (const line of input.lines) {
      if (!line.batch.id || !line.medicine.id) throw new Error('A medicine or batch is missing from this invoice.');
      const medicine = await db.medicines.get(line.medicine.id);
      if (!medicine || medicine.status !== 'active') throw new Error(`${line.medicine.name} is no longer an active medicine.`);
      const current = await db.batches.get(line.batch.id!);
      requestedByBatch.set(line.batch.id!, (requestedByBatch.get(line.batch.id!) ?? 0) + line.qty + line.freeQty);
      if (!current) throw new Error(`Batch ${line.batch.batch_number} is no longer available.`);
      if (current.medicine_id !== line.medicine.id) throw new Error(`Batch ${current.batch_number} does not belong to ${line.medicine.name}.`);
      if (current.expiry_date && current.expiry_date < input.date) {
        throw new Error(`Batch ${current.batch_number} of ${line.medicine.name} has expired.`);
      }
    }
    for (const [batchId, requested] of requestedByBatch) {
      const current = await db.batches.get(batchId);
      if (!current || current.available_qty < requested) {
        const line = input.lines.find((entry) => entry.batch.id === batchId);
        throw new Error(`${line?.medicine.name ?? 'Medicine'} has insufficient stock in batch ${line?.batch.batch_number ?? ''}.`);
      }
    }

    const saleId = await db.sales.add({
      customer_id: input.customerId,
      invoice_number: invoice,
      sale_date: input.date,
      total_amount: total,
      amount_paid: input.paid,
      gst_amount: gst,
      discount: input.discount,
      payment_status: input.paid >= total ? 'PAID' : input.paid > 0 ? 'PARTIAL' : 'UNPAID',
      sync_status: 'PENDING',
      created_by: 0,
      created_at: new Date().toISOString(),
    });
    if (typeof saleId !== 'number') throw new Error('The invoice could not be assigned a number.');
    if (input.paid > 0) await db.payments.add({
      reference_type: 'SALE', reference_id: saleId, party_id: input.customerId,
      date: input.date, amount: input.paid, method: input.paymentMethod,
      bank_account_id: input.bankAccountId ?? 0,
      note: 'Payment received with invoice',
      created_at: new Date().toISOString(),
    });

    // Credit ledger: debit for invoice amount
    const previousEntries = await db.creditLedger.where('customer_id').equals(input.customerId).toArray();
    const previousBalance = previousEntries.length > 0
      ? previousEntries.sort((a, b) => (b.id ?? 0) - (a.id ?? 0))[0].balance
      : customer.opening_balance ?? 0;
    const balanceAfterInvoice = roundMoney(previousBalance + total);
    await db.creditLedger.add({
      customer_id: input.customerId, date: input.date, type: 'INVOICE',
      reference_id: saleId, debit: total, credit: 0, balance: balanceAfterInvoice,
      notes: `Invoice ${invoice}`, created_at: new Date().toISOString(),
    });
    if (input.paid > 0) {
      await db.creditLedger.add({
        customer_id: input.customerId, date: input.date, type: 'PAYMENT',
        reference_id: saleId, debit: 0, credit: input.paid, balance: roundMoney(balanceAfterInvoice - input.paid),
        notes: `Payment with invoice ${invoice}`, created_at: new Date().toISOString(),
      });
    }

    for (const line of input.lines) {
      const batchId = line.batch.id!;
      const currentBatch = await db.batches.get(batchId);
      if (!currentBatch) throw new Error(`Batch ${line.batch.batch_number} is no longer available.`);
      const updatedBatch = { ...currentBatch, available_qty: currentBatch.available_qty - line.qty - line.freeQty };
      await db.batches.put(updatedBatch);
      const item: SaleItem = {
        sale_id: saleId,
        medicine_id: line.medicine.id!,
        batch_id: batchId,
        qty: line.qty,
        free_qty: line.freeQty,
        selling_price: line.price,
        mrp: line.batch.mrp,
        discount: line.discount,
        gst_percent: line.medicine.gst_percent,
        total: roundMoney(line.qty * line.price * (1 + line.medicine.gst_percent / 100) - line.discount),
      };
      const saleItemId = await db.saleItems.add(item);
      if (typeof saleItemId !== 'number') throw new Error('An invoice line could not be saved.');
      const ledger: StockLedger = {
        date: input.date, medicine_id: line.medicine.id!, variation_id: updatedBatch.variation_id || 0, batch_id: batchId,
        transaction_type: 'SALE', reference_id: saleId, qty_in: 0,
        qty_out: line.qty + line.freeQty, balance: updatedBatch.available_qty,
        notes: `Invoice ${invoice}`,
      };
      await db.stockLedger.add(ledger);
      await db.priceHistory.add({
        customer_id: input.customerId, medicine_id: line.medicine.id!,
        sale_item_id: saleItemId, selling_price: line.price, sale_date: input.date,
      });
    }
    return { id: saleId, invoice, subtotal, gst, discount: input.discount, total };
  });
}

export async function savePurchase(input: {
  supplierId: number;
  date: string;
  discount: number;
  otherCharges: number;
  paid: number;
  paymentMethod: string;
  bankAccountId?: number;
  lines: PurchaseLineInput[];
}) {
  validateDate(input.date, 'Purchase date');
  if (!input.lines.length) throw new Error('Add at least one received batch to the purchase.');
  validateAmount(input.discount, 'Purchase discount');
  validateAmount(input.otherCharges, 'Other charges');
  validateAmount(input.paid, 'Amount paid');
  for (const line of input.lines) {
    validateQuantity(line.qty, 'Purchase quantity');
    validateQuantity(line.freeQty, 'Free quantity', true);
    if (!line.batchNumber.trim()) throw new Error('Batch number is required.');
    if (!line.expiryDate) throw new Error(`Expiry date is required for ${line.medicine.name}.`);
    const expiry = new Date(`${line.expiryDate}T00:00:00`);
    if (Number.isNaN(expiry.getTime()) || line.expiryDate < input.date) throw new Error(`Batch ${line.batchNumber} is expired on the purchase date.`);
    if (line.mfgDate) {
      const manufactured = new Date(`${line.mfgDate}T00:00:00`);
      if (Number.isNaN(manufactured.getTime()) || line.mfgDate > line.expiryDate || line.mfgDate > input.date) {
        throw new Error(`Manufacture date for batch ${line.batchNumber} must be valid and before its expiry.`);
      }
    }
    validateAmount(line.purchasePrice, 'Purchase rate');
    validateAmount(line.mrp, 'MRP');
    validateAmount(line.sellingPrice, 'Selling price');
    if (!Number.isFinite(line.gstPercent) || line.gstPercent < 0 || line.gstPercent > 100) {
      throw new Error(`The GST rate for ${line.medicine.name} must be between 0 and 100%.`);
    }
  }
  const subtotal = roundMoney(input.lines.reduce((sum, line) => sum + line.qty * line.purchasePrice, 0));
  const gst = roundMoney(input.lines.reduce((sum, line) => sum + line.qty * line.purchasePrice * line.gstPercent / 100, 0));
  const total = roundMoney(Math.max(0, subtotal + gst - input.discount + input.otherCharges));
  if (![subtotal, gst, total].every(Number.isFinite)) throw new Error('Purchase values are too large to calculate safely.');
  if (input.discount > subtotal + gst) throw new Error('Purchase discount cannot exceed the purchase value.');
  if (input.paid > total) throw new Error('Amount paid cannot exceed the purchase total.');
  if (input.paid > 0 && !input.paymentMethod.trim()) throw new Error('Choose a payment method for the amount paid.');
  const invoice = invoiceNumber('PUR');

  return db.transaction('rw', [db.purchases, db.purchaseItems, db.batches, db.stockLedger, db.payments, db.suppliers, db.medicines], async () => {
    const supplier = await db.suppliers.get(input.supplierId);
    if (!supplier || supplier.status !== 'active') throw new Error('Choose an active supplier before recording this purchase.');
    for (const line of input.lines) {
      const medicine = await db.medicines.get(line.medicine.id!);
      if (!medicine || medicine.status !== 'active') throw new Error(`${line.medicine.name} is no longer an active medicine.`);
    }
    const purchaseId = await db.purchases.add({
      supplier_id: input.supplierId,
      invoice_number: invoice,
      purchase_date: input.date,
      total_amount: total,
      amount_paid: input.paid,
      gst_amount: gst,
      discount: input.discount,
      other_charges: input.otherCharges,
      payment_status: input.paid >= total ? 'PAID' : input.paid > 0 ? 'PARTIAL' : 'UNPAID',
      sync_status: 'PENDING',
      created_by: 0,
      created_at: new Date().toISOString(),
    });
    if (typeof purchaseId !== 'number') throw new Error('The purchase could not be assigned a number.');
    if (input.paid > 0) await db.payments.add({
      reference_type: 'PURCHASE', reference_id: purchaseId, party_id: input.supplierId,
      date: input.date, amount: input.paid, method: input.paymentMethod,
      bank_account_id: input.bankAccountId ?? 0,
      note: 'Payment made with purchase',
      created_at: new Date().toISOString(),
    });

    for (const line of input.lines) {
      const batch = {
        medicine_id: line.medicine.id!,
        variation_id: line.variationId ?? 0,
        batch_number: line.batchNumber,
        manufacturer: line.medicine.manufacturer || line.medicine.brand,
        mfg_date: line.mfgDate,
        expiry_date: line.expiryDate,
        received_date: input.date,
        purchase_price: line.purchasePrice,
        mrp: line.mrp,
        selling_price: line.sellingPrice,
        available_qty: line.qty + line.freeQty,
        free_qty: line.freeQty,
        supplier_id: input.supplierId,
        created_at: new Date().toISOString(),
      };
      const batchId = await db.batches.add(batch);
      if (typeof batchId !== 'number') throw new Error('The received batch could not be saved.');
      await db.purchaseItems.add({
        purchase_id: purchaseId,
        medicine_id: line.medicine.id!,
        batch_id: batchId,
        qty: line.qty,
        free_qty: line.freeQty,
        purchase_rate: line.purchasePrice,
        mrp: line.mrp,
        gst_percent: line.gstPercent,
        total: roundMoney(line.qty * line.purchasePrice * (1 + line.gstPercent / 100)),
      });
      await db.stockLedger.add({
        date: input.date, medicine_id: line.medicine.id!, variation_id: line.variationId ?? 0, batch_id: batchId,
        transaction_type: 'PURCHASE', reference_id: purchaseId,
        qty_in: line.qty + line.freeQty, qty_out: 0,
        balance: line.qty + line.freeQty, notes: `Invoice ${invoice}`,
      });
    }

    return { id: purchaseId, invoice, subtotal, gst, discount: input.discount, total };
  });
}

export async function recordPayment(input: {
  type: 'SALE' | 'PURCHASE';
  referenceId: number;
  date: string;
  amount: number;
  method: string;
  note: string;
  bankAccountId?: number;
}) {
  validateDate(input.date, 'Payment date');
  validateAmount(input.amount, 'Payment amount');
  if (input.amount === 0) throw new Error('Enter a payment amount greater than zero.');
  if (!input.method.trim()) throw new Error('Choose a payment method.');
  return db.transaction('rw', [db.sales, db.purchases, db.payments, db.creditLedger, db.customers], async () => {
    if (input.type === 'SALE') {
      const sale = await db.sales.get(input.referenceId);
      if (!sale) throw new Error('The sales invoice could not be found.');
      const paid = sale.amount_paid ?? (sale.payment_status === 'PAID' ? sale.total_amount : 0);
      const balance = Math.max(0, sale.total_amount - paid);
      if (input.amount > balance) throw new Error(`Payment exceeds the outstanding balance of ${balance.toFixed(2)}.`);
      const amountPaid = roundMoney(paid + input.amount);
      await db.sales.update(input.referenceId, { amount_paid: amountPaid, payment_status: amountPaid >= sale.total_amount ? 'PAID' : 'PARTIAL' });

      // Update credit ledger
      const creditEntries = await db.creditLedger.where('customer_id').equals(sale.customer_id).toArray();
      const previousBalance = creditEntries.length > 0
        ? creditEntries.sort((a, b) => (b.id ?? 0) - (a.id ?? 0))[0].balance
        : 0;
      await db.creditLedger.add({
        customer_id: sale.customer_id, date: input.date, type: 'PAYMENT',
        reference_id: sale.id!, debit: 0, credit: input.amount,
        balance: roundMoney(previousBalance - input.amount),
        notes: `Payment against ${sale.invoice_number}${input.note ? ` · ${input.note}` : ''}`,
        created_at: new Date().toISOString(),
      });

      return db.payments.add({
        reference_type: 'SALE', reference_id: sale.id!, party_id: sale.customer_id,
        date: input.date, amount: input.amount, method: input.method,
        bank_account_id: input.bankAccountId ?? 0, note: input.note,
        created_at: new Date().toISOString(),
      });
    }

    const purchase = await db.purchases.get(input.referenceId);
    if (!purchase) throw new Error('The purchase invoice could not be found.');
    const paid = purchase.amount_paid ?? (purchase.payment_status === 'PAID' ? purchase.total_amount : 0);
    const balance = Math.max(0, purchase.total_amount - paid);
    if (input.amount > balance) throw new Error(`Payment exceeds the outstanding balance of ${balance.toFixed(2)}.`);
    const amountPaid = roundMoney(paid + input.amount);
    await db.purchases.update(input.referenceId, { amount_paid: amountPaid, payment_status: amountPaid >= purchase.total_amount ? 'PAID' : 'PARTIAL' });
    return db.payments.add({
      reference_type: 'PURCHASE', reference_id: purchase.id!, party_id: purchase.supplier_id,
      date: input.date, amount: input.amount, method: input.method,
      bank_account_id: input.bankAccountId ?? 0, note: input.note,
      created_at: new Date().toISOString(),
    });
  });
}

export async function saveQuotation(input: {
  customerId: number;
  date: string;
  validUntil: string;
  discount: number;
  notes: string;
  lines: QuotationLineInput[];
}) {
  validateDate(input.date, 'Quotation date');
  if (!input.lines.length) throw new Error('Add at least one item to the quotation.');
  validateAmount(input.discount, 'Quotation discount');

  const subtotal = roundMoney(input.lines.reduce((sum, line) => sum + line.qty * line.rate, 0));
  const gst = roundMoney(input.lines.reduce((sum, line) => sum + line.qty * line.rate * line.gstPercent / 100, 0));
  const total = roundMoney(Math.max(0, subtotal + gst - input.discount));
  const quotationNum = invoiceNumber('QTN');

  return db.transaction('rw', [db.quotations, db.quotationItems, db.customers, db.medicines], async () => {
    const customer = await db.customers.get(input.customerId);
    if (!customer || customer.status !== 'active') throw new Error('Choose an active customer for this quotation.');

    const quotationId = await db.quotations.add({
      customer_id: input.customerId,
      quotation_number: quotationNum,
      quotation_date: input.date,
      valid_until: input.validUntil,
      total_amount: total,
      gst_amount: gst,
      discount: input.discount,
      status: 'DRAFT',
      converted_sale_id: 0,
      notes: input.notes,
      created_at: new Date().toISOString(),
    });
    if (typeof quotationId !== 'number') throw new Error('The quotation could not be saved.');

    for (const line of input.lines) {
      await db.quotationItems.add({
        quotation_id: quotationId,
        medicine_id: line.medicine.id!,
        variation_id: 0,
        qty: line.qty,
        rate: line.rate,
        gst_percent: line.gstPercent,
        discount: line.discount,
        total: roundMoney(line.qty * line.rate * (1 + line.gstPercent / 100) - line.discount),
      });
    }

    return { id: quotationId, quotationNumber: quotationNum, subtotal, gst, discount: input.discount, total };
  });
}

export async function convertQuotationToSale(quotationId: number, paid: number, paymentMethod: string) {
  const quotation = await db.quotations.get(quotationId);
  if (!quotation) throw new Error('Quotation not found.');
  if (quotation.status === 'CONVERTED') throw new Error('This quotation has already been converted to an invoice.');

  const items = await db.quotationItems.where('quotation_id').equals(quotationId).toArray();
  if (!items.length) throw new Error('Quotation has no items.');

  // Find matching batches for each item
  const lines: SaleLineInput[] = [];
  for (const item of items) {
    const medicine = await db.medicines.get(item.medicine_id);
    if (!medicine || medicine.status !== 'active') throw new Error(`${medicine?.name ?? 'A medicine'} is no longer active.`);
    const batches = await db.batches.where('medicine_id').equals(item.medicine_id).toArray();
    const availableBatch = batches
      .filter((b) => b.available_qty >= item.qty && (!b.expiry_date || b.expiry_date >= today()))
      .sort((a, b) => a.expiry_date.localeCompare(b.expiry_date))[0];
    if (!availableBatch) throw new Error(`No available stock batch found for ${medicine.name}. Restock before converting.`);
    lines.push({
      batch: availableBatch, medicine, qty: item.qty, freeQty: 0,
      price: item.rate, discount: item.discount,
    });
  }

  const result = await saveSale({
    customerId: quotation.customer_id, date: today(), discount: quotation.discount,
    paid, paymentMethod, lines,
  });

  await db.quotations.update(quotationId, { status: 'CONVERTED', converted_sale_id: result.id });
  return result;
}

export async function validateUniqueSku(sku: string, excludeVariationId?: number) {
  const normalized = sku.trim().toUpperCase();
  if (!normalized) throw new Error('SKU / Barcode is required for each variant.');
  const existing = await db.medicineVariations.toArray();
  const duplicate = existing.find(
    (v) => v.id !== excludeVariationId && (v.sku ?? '').trim().toUpperCase() === normalized
  );
  if (duplicate) {
    throw new Error(`SKU "${normalized}" is already assigned to "${duplicate.variation_name}". Each variant must have a unique SKU.`);
  }
}

export async function recordBatchMovement(input: {
  batchId: number;
  type: 'ADJ' | 'TRANSFER' | 'DAMAGE' | 'EXPIRED';
  direction: 'IN' | 'OUT' | 'SET';
  qty: number;
  notes: string;
}) {
  if (!Number.isSafeInteger(input.qty) || input.qty < 0) {
    throw new Error('Quantity must be a whole number of zero or more.');
  }
  if (!input.notes.trim()) {
    throw new Error('Enter a reason or note for this stock movement.');
  }
  return db.transaction('rw', [db.batches, db.stockLedger], async () => {
    const current = await db.batches.get(input.batchId);
    if (!current) throw new Error('Batch not found.');

    let newQty = current.available_qty;
    if (input.direction === 'IN') {
      if (current.expiry_date && current.expiry_date < today()) {
        throw new Error('Cannot add stock to an expired batch.');
      }
      newQty = current.available_qty + input.qty;
    } else if (input.direction === 'OUT') {
      if (input.qty > current.available_qty) {
        throw new Error(`Only ${current.available_qty} units available in batch ${current.batch_number}.`);
      }
      newQty = current.available_qty - input.qty;
    } else {
      if (current.expiry_date && current.expiry_date < today() && input.qty > current.available_qty) {
        throw new Error('Cannot increase stock on an expired batch.');
      }
      newQty = input.qty;
    }

    const diff = newQty - current.available_qty;
    if (diff === 0) return;

    await db.batches.update(input.batchId, { available_qty: newQty });
    await db.stockLedger.add({
      date: today(),
      medicine_id: current.medicine_id,
      variation_id: current.variation_id || 0,
      batch_id: current.id!,
      transaction_type: input.type,
      reference_id: current.id!,
      qty_in: Math.max(0, diff),
      qty_out: Math.max(0, -diff),
      balance: newQty,
      notes: input.notes.trim(),
    });
  });
}

export interface FinalizeImportLine {
  productName: string;
  genericName: string;
  brandName: string;
  strength: string;
  dosageForm: string;
  packing: string;
  sku: string;
  hsnCode: string;
  qty: number;
  freeQty: number;
  purchaseRate: number;
  mrp: number;
  sellingPrice?: number;
  gstPercent: number;
  batchNumber: string;
  mfgDate: string;
  expiryDate: string;
  matchedMedicineId: number | null;
  matchedVariationId: number | null;
}

export async function finalizeVendorImport(input: {
  importLogId: number;
  supplierId: number;
  vendorInvoiceNumber: string;
  invoiceDate: string;
  discount: number;
  otherCharges: number;
  paid: number;
  paymentMethod: string;
  lines: FinalizeImportLine[];
}) {
  validateDate(input.invoiceDate, 'Invoice date');
  if (!input.supplierId) throw new Error('Select a supplier before approving this import.');
  if (!input.lines.length) throw new Error('Approve at least one line item to finalize.');

  for (const line of input.lines) {
    if (!line.productName.trim()) throw new Error('Every approved line must have a product name.');
    validateQuantity(line.qty, `Quantity for ${line.productName}`);
    validateQuantity(line.freeQty, `Free qty for ${line.productName}`, true);
    validateAmount(line.purchaseRate, `Purchase rate for ${line.productName}`);
    validateAmount(line.mrp, `MRP for ${line.productName}`);
    if (!line.batchNumber.trim()) throw new Error(`Batch number is required for ${line.productName}.`);
    if (!line.expiryDate) throw new Error(`Expiry date is required for ${line.productName}.`);
    if (line.expiryDate < input.invoiceDate) {
      throw new Error(`Batch ${line.batchNumber} (${line.productName}) is already expired on the invoice date.`);
    }
  }

  return db.transaction(
    'rw',
    [db.medicines, db.medicineVariations, db.batches, db.purchases, db.purchaseItems, db.stockLedger, db.payments, db.suppliers, db.vendorImports],
    async () => {
      const supplier = await db.suppliers.get(input.supplierId);
      if (!supplier || supplier.status !== 'active') throw new Error('Selected supplier must be active.');

      if (input.vendorInvoiceNumber.trim()) {
        const existingPurchases = await db.purchases.where('supplier_id').equals(input.supplierId).toArray();
        const dup = existingPurchases.find(
          (p) => (p.vendor_invoice_number ?? '').toLowerCase() === input.vendorInvoiceNumber.trim().toLowerCase()
        );
        if (dup) {
          throw new Error(`Duplicate vendor invoice "${input.vendorInvoiceNumber}" already recorded as ${dup.invoice_number}.`);
        }
      }

      const now = new Date().toISOString();
      let medCount = await db.medicines.count();
      const resolvedLines: PurchaseLineInput[] = [];

      for (const line of input.lines) {
        let medId = line.matchedMedicineId;
        let med: Medicine | undefined = medId ? await db.medicines.get(medId) : undefined;

        if (!med) {
          medCount++;
          const code = `MED-${String(medCount).padStart(4, '0')}`;
          const newMedId = await db.medicines.add({
            medicine_code: code,
            name: line.productName.trim(),
            generic_name: line.genericName.trim(),
            brand: line.brandName.trim(),
            category: 'Other',
            hsn_code: line.hsnCode.trim(),
            gst_percent: line.gstPercent,
            unit: 'Units',
            pack_size: 1,
            reorder_level: 10,
            manufacturer: line.brandName.trim(),
            prescription_required: false,
            status: 'active',
            created_at: now,
            updated_at: now,
          });
          if (typeof newMedId !== 'number') throw new Error(`Could not create medicine ${line.productName}.`);
          medId = newMedId;
          med = await db.medicines.get(medId);
        }

        const resolvedSellingPrice = line.sellingPrice && line.sellingPrice > 0
          ? roundMoney(line.sellingPrice)
          : roundMoney(line.purchaseRate * 1.2);
        let varId = line.matchedVariationId ?? 0;
        if (!varId && (line.strength || line.dosageForm || line.sku || line.packing)) {
          const baseSku = line.sku.trim().toUpperCase() || `${med!.medicine_code || `MED-${medId}`}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
          const existingVar = await db.medicineVariations.where('sku').equals(baseSku).first();
          if (existingVar?.id) {
            varId = existingVar.id;
          } else {
            const newVarId = await db.medicineVariations.add({
              medicine_id: medId!,
              sku: baseSku,
              variation_name: [line.strength, line.dosageForm, line.packing].filter(Boolean).join(' ').trim() || line.productName.trim(),
              strength: line.strength.trim(),
              form: line.dosageForm.trim() || 'Tablet',
              packing: line.packing.trim(),
              unit_of_measurement: 'mg',
              manufacturer: line.brandName.trim(),
              hsn_code: line.hsnCode.trim(),
              gst_percent: line.gstPercent,
              purchase_price: line.purchaseRate,
              mrp: line.mrp,
              selling_price: resolvedSellingPrice,
              min_stock_level: 5,
              reorder_level: 10,
              current_stock: 0,
              status: 'active',
              created_at: now,
            });
            if (typeof newVarId === 'number') varId = newVarId;
          }
        }

        resolvedLines.push({
          medicine: med!,
          variationId: varId,
          batchNumber: line.batchNumber.trim(),
          expiryDate: line.expiryDate,
          mfgDate: line.mfgDate,
          qty: line.qty,
          freeQty: line.freeQty,
          purchasePrice: line.purchaseRate,
          mrp: line.mrp,
          sellingPrice: resolvedSellingPrice,
          gstPercent: line.gstPercent,
        });
      }

      const subtotal = roundMoney(resolvedLines.reduce((s, l) => s + l.qty * l.purchasePrice, 0));
      const gst = roundMoney(resolvedLines.reduce((s, l) => s + (l.qty * l.purchasePrice * l.gstPercent) / 100, 0));
      const total = roundMoney(Math.max(0, subtotal + gst - input.discount + input.otherCharges));
      const invNum = invoiceNumber('PUR');

      const purchaseId = await db.purchases.add({
        supplier_id: input.supplierId,
        invoice_number: invNum,
        vendor_invoice_number: input.vendorInvoiceNumber.trim(),
        purchase_date: input.invoiceDate,
        total_amount: total,
        amount_paid: input.paid,
        gst_amount: gst,
        discount: input.discount,
        other_charges: input.otherCharges,
        payment_status: input.paid >= total ? 'PAID' : input.paid > 0 ? 'PARTIAL' : 'UNPAID',
        sync_status: 'PENDING',
        created_by: 0,
        created_at: now,
      });
      if (typeof purchaseId !== 'number') throw new Error('Could not create purchase entry.');

      if (input.paid > 0) {
        await db.payments.add({
          reference_type: 'PURCHASE',
          reference_id: purchaseId,
          party_id: input.supplierId,
          date: input.invoiceDate,
          amount: input.paid,
          method: input.paymentMethod || 'Cash',
          bank_account_id: 0,
          note: `Vendor import ${input.vendorInvoiceNumber || invNum}`,
          created_at: now,
        });
      }

      for (const line of resolvedLines) {
        const batchId = await db.batches.add({
          medicine_id: line.medicine.id!,
          variation_id: line.variationId ?? 0,
          batch_number: line.batchNumber,
          manufacturer: line.medicine.manufacturer || line.medicine.brand,
          mfg_date: line.mfgDate,
          expiry_date: line.expiryDate,
          received_date: input.invoiceDate,
          purchase_price: line.purchasePrice,
          mrp: line.mrp,
          selling_price: line.sellingPrice,
          available_qty: line.qty + line.freeQty,
          free_qty: line.freeQty,
          supplier_id: input.supplierId,
          created_at: now,
        });
        if (typeof batchId !== 'number') throw new Error('Could not save batch.');
        await db.purchaseItems.add({
          purchase_id: purchaseId,
          medicine_id: line.medicine.id!,
          batch_id: batchId,
          qty: line.qty,
          free_qty: line.freeQty,
          purchase_rate: line.purchasePrice,
          mrp: line.mrp,
          gst_percent: line.gstPercent,
          total: roundMoney(line.qty * line.purchasePrice * (1 + line.gstPercent / 100)),
        });
        await db.stockLedger.add({
          date: input.invoiceDate,
          medicine_id: line.medicine.id!,
          variation_id: line.variationId ?? 0,
          batch_id: batchId,
          transaction_type: 'PURCHASE',
          reference_id: purchaseId,
          qty_in: line.qty + line.freeQty,
          qty_out: 0,
          balance: line.qty + line.freeQty,
          notes: `Vendor Import ${input.vendorInvoiceNumber || invNum}`,
        });
      }

      if (input.importLogId) {
        await db.vendorImports.update(input.importLogId, {
          status: 'APPROVED',
          supplier_id: input.supplierId,
          purchase_id: purchaseId,
          finalized_at: now,
        });
      }

      return { purchaseId, invoiceNumber: invNum, total, itemCount: resolvedLines.length };
    }
  );
}
