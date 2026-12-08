import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, Download, Printer, ShoppingCart, Trash2, UserPlus } from 'lucide-react';
import { QuickCustomerModal } from '../components/QuickMasterModals';
import { SearchableSelect } from '../components/SearchableSelect';
import db from '../db';
import { saveSale, type SaleLineInput } from '../operations';
import { generateSaleInvoicePDF } from '../pdf';
import { currency, getBillingSettings, getBusinessProfile, numberToWords, roundMoney, today } from '../utils';

type CartLine = SaleLineInput & { key: string };
type ReceiptData = Awaited<ReturnType<typeof saveSale>> & {
  customer: string;
  customerAddress: string;
  customerGstin: string;
  customerLicense: string;
  paymentTerms: string;
  date: string;
  paid: number;
  paymentMethod: string;
  lines: CartLine[];
};

export default function Sales() {
  const [customerId, setCustomerId] = useState<number | ''>('');
  const [saleDate, setSaleDate] = useState(today());
  const [discount, setDiscount] = useState(0);
  const [paid, setPaid] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [bankAccountId, setBankAccountId] = useState<number>(0);
  const [batchId, setBatchId] = useState<number | ''>('');
  const [quantity, setQuantity] = useState(1);
  const [freeQty, setFreeQty] = useState(0);
  const [price, setPrice] = useState(0);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const customerTriggerRef = useRef<HTMLButtonElement>(null);
  const batchTriggerRef = useRef<HTMLButtonElement>(null);
  const paidInputRef = useRef<HTMLInputElement>(null);
  const saveButtonRef = useRef<HTMLButtonElement>(null);

  const data = useLiveQuery(async () => {
    const [customers, medicines, variations, batches, sales, saleItems, bankAccounts] = await Promise.all([
      db.customers.toArray(),
      db.medicines.toArray(),
      db.medicineVariations.toArray(),
      db.batches.toArray(),
      db.sales.toArray(),
      db.saleItems.toArray(),
      db.bankAccounts.toArray(),
    ]);
    return { customers, medicines, variations, batches, sales, saleItems, bankAccounts };
  });

  // FEFO (First Expiry, First Out): sort active, unexpired batches by earliest expiry_date
  const activeBatches = useMemo(() => (data?.batches ?? [])
    .filter((batch) => {
      const medicine = data?.medicines.find((entry) => entry.id === batch.medicine_id);
      return !batch.recalled && batch.available_qty > 0 && batch.expiry_date >= today() && medicine?.status === 'active';
    })
    .sort((a, b) => a.expiry_date.localeCompare(b.expiry_date)), [data]);

  const activeCustomers = useMemo(
    () => (data?.customers ?? []).filter((c) => c.status === 'active' && !c.hidden),
    [data]
  );

  const selectedBatch = data?.batches.find((batch) => batch.id === Number(batchId));
  const selectedMedicine = selectedBatch ? data?.medicines.find((medicine) => medicine.id === selectedBatch.medicine_id) : undefined;
  const subtotal = cart.reduce((sum, line) => sum + line.qty * line.price, 0);
  const gstAmount = cart.reduce((sum, line) => sum + line.qty * line.price * line.medicine.gst_percent / 100, 0);
  const total = Math.max(0, subtotal + gstAmount - discount);
  const recentSales = [...(data?.sales ?? [])].sort((a, b) => b.sale_date.localeCompare(a.sale_date) || (b.id ?? 0) - (a.id ?? 0)).slice(0, 8);

  const chooseBatch = (id: number | '') => {
    setBatchId(id);
    const batch = data?.batches.find((entry) => entry.id === Number(id));
    setPrice(batch?.selling_price ?? 0);
    setQuantity(1);
    setFreeQty(0);
  };

  const addLine = useCallback(() => {
    if (!selectedBatch || !selectedMedicine) { setError('Select an in-stock medicine batch first.'); return; }
    if (quantity < 1 || freeQty < 0 || !Number.isFinite(price) || price < 0) { setError('Enter a valid quantity and selling price.'); return; }
    const alreadyAdded = cart.filter((line) => line.batch.id === selectedBatch.id).reduce((sum, line) => sum + line.qty + line.freeQty, 0);
    if (alreadyAdded + quantity + freeQty > selectedBatch.available_qty) { setError(`Only ${selectedBatch.available_qty - alreadyAdded} units remain in this batch.`); return; }
    setCart((current) => [...current, { key: crypto.randomUUID(), batch: selectedBatch, medicine: selectedMedicine, qty: quantity, freeQty, price, discount: 0 }]);
    setBatchId('');
    setQuantity(1);
    setFreeQty(0);
    setPrice(0);
    setError('');
  }, [selectedBatch, selectedMedicine, quantity, freeQty, price, cart]);

  const customerOptions = useMemo(
    () =>
      activeCustomers.map((c) => ({
        value: c.id ?? '',
        label: c.business_name || c.name,
        sublabel: [c.name !== c.business_name ? c.name : '', c.phone, c.gst_number].filter(Boolean).join(' · '),
        keywords: `${c.business_name} ${c.name} ${c.phone} ${c.gst_number} ${c.address}`,
      })),
    [activeCustomers]
  );

  const batchOptions = useMemo(
    () =>
      activeBatches.map((batch) => {
        const medicine = data?.medicines.find((entry) => entry.id === batch.medicine_id);
        const variant = batch.variation_id ? data?.variations.find((v) => v.id === batch.variation_id) : undefined;
        const label = `${medicine?.name ?? 'Medicine'}${variant ? ` (${variant.variation_name})` : ''}`;
        return {
          value: batch.id ?? '',
          label,
          sublabel: `Batch ${batch.batch_number} · ${batch.available_qty} avail · Exp ${batch.expiry_date || '—'} · MRP ${currency(batch.mrp)}`,
          keywords: `${medicine?.name ?? ''} ${medicine?.generic_name ?? ''} ${variant?.variation_name ?? ''} ${variant?.sku ?? ''} ${batch.batch_number}`,
        };
      }),
    [activeBatches, data?.medicines, data?.variations]
  );

  useEffect(() => {
    const onBillingKey = (event: KeyboardEvent) => {
      if (event.key === 'F6') {
        event.preventDefault();
        customerTriggerRef.current?.click();
      } else if (event.key === 'F7') {
        event.preventDefault();
        batchTriggerRef.current?.click();
      } else if (event.altKey && event.key.toLowerCase() === 'a') {
        event.preventDefault();
        addLine();
      } else if (event.key === 'F8') {
        event.preventDefault();
        paidInputRef.current?.focus();
        paidInputRef.current?.select();
      } else if (event.key === 'F9') {
        event.preventDefault();
        saveButtonRef.current?.click();
      } else if (event.altKey && event.key.toLowerCase() === 'r') {
        event.preventDefault();
        setCart([]);
        setDiscount(0);
        setPaid(0);
        setError('');
      } else if (event.key === 'F10' && receipt) {
        event.preventDefault();
        window.print();
      }
    };
    window.addEventListener('keydown', onBillingKey);
    return () => window.removeEventListener('keydown', onBillingKey);
  }, [addLine, receipt]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!customerId) { setError('Choose a customer before creating this invoice.'); return; }
    if (!cart.length) { setError('Add at least one medicine to the invoice.'); return; }
    if (discount < 0 || discount > subtotal + gstAmount) { setError('Discount must be between zero and the invoice value.'); return; }
    if (paid < 0 || paid > total) { setError('Amount received cannot exceed the invoice total.'); return; }
    try {
      const customer = data?.customers.find((entry) => entry.id === Number(customerId));
      const result = await saveSale({
        customerId: Number(customerId),
        date: saleDate,
        discount,
        paid,
        paymentMethod,
        bankAccountId,
        lines: cart,
      });
      setReceipt({
        ...result,
        customer: customer?.business_name || customer?.name || 'Customer',
        customerAddress: customer?.address || '',
        customerGstin: customer?.gst_number || '',
        customerLicense: customer?.license_number || '',
        paymentTerms: customer?.payment_terms || 'Due on receipt',
        date: saleDate,
        paid,
        paymentMethod,
        lines: cart,
      });
      setCart([]);
      setDiscount(0);
      setPaid(0);
      setCustomerId('');
      setError('');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save this invoice.'); }
  };

  const downloadPdf = async (r: ReceiptData) => {
    const doc = await generateSaleInvoicePDF({
      invoiceNumber: r.invoice,
      date: r.date,
      dueDate: r.date,
      paymentTerms: r.paymentTerms,
      goodsThrough: 'Direct',
      customerName: r.customer,
      customerAddress: r.customerAddress,
      customerGstin: r.customerGstin,
      customerLicense: r.customerLicense,
      lines: r.lines.map((l) => ({
        name: l.medicine.name,
        batch: l.batch.batch_number,
        expDate: l.batch.expiry_date,
        mfr: l.batch.manufacturer || l.medicine.manufacturer || l.medicine.brand,
        hsn: l.medicine.hsn_code,
        pack: l.medicine.pack_size ? `${l.medicine.pack_size}` : '1',
        qty: l.qty,
        freeQty: l.freeQty,
        rate: l.price,
        mrp: l.batch.mrp,
        discount: l.discount,
        gstPercent: l.medicine.gst_percent,
        amount: roundMoney(l.qty * l.price * (1 + l.medicine.gst_percent / 100) - l.discount),
      })),
      subtotal: r.subtotal,
      gstAmount: r.gst,
      discount: r.discount,
      total: r.total,
      amountPaid: r.paid,
      paymentMethod: r.paymentMethod,
    });
    doc.save(`${r.invoice}.pdf`);
  };

  return (
    <div className="page sales-page">
      <div className="page-heading">
        <div><span className="eyebrow">WHOLESALE BILLING</span><h2>Create a sales invoice</h2><p>Select a customer and bill medicines from available batches.</p></div>
        <span className="pill pill-success"><span className="tiny-dot" /> Stock checks enabled</span>
      </div>
      <div className="billing-shortcuts-bar" aria-label="Billing keyboard shortcuts">
        <span><kbd>F6</kbd> Customer</span>
        <span><kbd>F7</kbd> Medicine / Batch</span>
        <span><kbd>Alt+A</kbd> Add Item</span>
        <span><kbd>F8</kbd> Payment</span>
        <span><kbd>F9</kbd> Save Invoice</span>
        <span><kbd>Alt+R</kbd> Clear Cart</span>
        <span><kbd>F10</kbd> Print Receipt</span>
      </div>
      {!activeCustomers.length && <div className="notice notice-warning" style={{ marginBottom: 16 }}>Add an active customer first to create a sales invoice. <a className="text-link" href="#/customers">Open customer directory →</a></div>}

      <div className="sales-layout">
        <section className="card sale-workspace">
          <form onSubmit={submit}>
            <div className="sale-customer-row">
              <div className="form-group">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                  <label className="form-label" style={{ margin: 0 }}>Bill to *</label>
                  <button
                    type="button"
                    className="text-link"
                    style={{ background: 'none', border: 0, padding: 0, fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}
                    onClick={() => setCustomerModalOpen(true)}
                  >
                    <UserPlus size={13} /> + New customer
                  </button>
                </div>
                <SearchableSelect
                  triggerRef={customerTriggerRef}
                  ariaLabel="Bill to customer"
                  value={customerId}
                  onChange={(val) => setCustomerId(val ? Number(val) : '')}
                  options={customerOptions}
                  placeholder="Select customer"
                  searchPlaceholder="Search customer by name, phone, GSTIN..."
                />
              </div>
              <div className="form-group"><label className="form-label">Invoice date</label><input type="date" className="form-control" max={today()} value={saleDate} onChange={(event) => setSaleDate(event.target.value)} /></div>
            </div>

            <div className="sale-section-head"><div><h3>Add products</h3><p>Only active, unexpired batches with stock are shown.</p></div></div>
            <div className="sale-product-form">
              <div className="form-group sale-product-select">
                <label className="form-label">Search and select batch (FEFO sorted)</label>
                <SearchableSelect
                  triggerRef={batchTriggerRef}
                  ariaLabel="Available medicine batches"
                  value={batchId}
                  onChange={(val) => chooseBatch(val ? Number(val) : '')}
                  options={batchOptions}
                  placeholder="Select a matching batch (FEFO)"
                  searchPlaceholder="Search medicine, variant, SKU or batch..."
                />
              </div>
              <div className="form-group sale-qty"><label className="form-label">Qty</label><input type="number" min="1" className="form-control" value={quantity} onChange={(event) => setQuantity(Number(event.target.value))} /></div>
              <div className="form-group sale-qty"><label className="form-label">Free</label><input type="number" min="0" className="form-control" value={freeQty} onChange={(event) => setFreeQty(Number(event.target.value))} /></div>
              <div className="form-group sale-price"><label className="form-label">Rate (₹)</label><input type="number" min="0" step="0.01" className="form-control" value={price} onChange={(event) => setPrice(Number(event.target.value))} /></div>
              <button type="button" className="btn btn-outline sale-add-btn" onClick={addLine}>Add item</button>
            </div>
            {selectedBatch && <div className="selected-batch-note">{selectedMedicine?.name} · Batch {selectedBatch.batch_number} · {selectedBatch.available_qty} units available · MRP {currency(selectedBatch.mrp)}</div>}
            {error && <div className="notice notice-error sale-error">{error}</div>}

            <div className="sale-lines table-wrap">
              <table>
                <thead><tr><th>Medicine</th><th>Batch</th><th>Qty / free</th><th className="number-col">Rate</th><th className="number-col">GST</th><th className="number-col">Amount</th><th /></tr></thead>
                <tbody>
                  {cart.map((line) => <tr key={line.key}><td><div className="table-primary">{line.medicine.name}</div><div className="table-secondary">{line.medicine.generic_name || line.medicine.brand}</div></td><td>{line.batch.batch_number}</td><td>{line.qty} + {line.freeQty} free</td><td className="number-col">{currency(line.price)}</td><td className="number-col">{line.medicine.gst_percent}%</td><td className="number-col table-primary">{currency(line.qty * line.price * (1 + line.medicine.gst_percent / 100))}</td><td><button type="button" className="icon-button remove-line" aria-label="Remove item" onClick={() => setCart((current) => current.filter((entry) => entry.key !== line.key))}><Trash2 size={14} /></button></td></tr>)}
                  {!cart.length && <tr><td colSpan={7}><div className="sale-empty"><ShoppingCart size={23} /><span>Your invoice is empty</span><small>Add a medicine batch above to get started.</small></div></td></tr>}
                </tbody>
              </table>
            </div>

            <div className="sale-footer">
              <div className="sale-discount form-group"><label className="form-label">Invoice discount (₹)</label><input className="form-control" type="number" min="0" step="0.01" value={discount} onChange={(event) => setDiscount(Number(event.target.value))} /></div>
              <div className="sale-totals"><div><span>Subtotal</span><b>{currency(subtotal)}</b></div><div><span>GST</span><b>{currency(gstAmount)}</b></div><div className="grand-total"><span>Total payable</span><b>{currency(total)}</b></div></div>
            </div>

            <div className="sale-payment-row">
              <div className="form-group"><label className="form-label">Received now (₹)</label><input ref={paidInputRef} type="number" min="0" step="0.01" className="form-control" value={paid} onChange={(event) => setPaid(Number(event.target.value))} /><span className="field-hint">Balance due: {currency(Math.max(0, total - paid))}</span></div>
              <div className="form-group payment-method"><label className="form-label">Method</label><select className="form-control" value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}><option>Cash</option><option>UPI</option><option>Bank transfer</option><option>Card</option><option>Cheque</option></select></div>
              {(paymentMethod === 'Bank transfer' || paymentMethod === 'Cheque' || paymentMethod === 'UPI') && (data?.bankAccounts?.length ?? 0) > 0 && (
                <div className="form-group">
                  <label className="form-label">Bank account</label>
                  <select className="form-control" value={bankAccountId} onChange={(e) => setBankAccountId(Number(e.target.value))}>
                    <option value={0}>Select account</option>
                    {(data?.bankAccounts ?? []).filter((b) => b.status === 'active').map((b) => (
                      <option key={b.id} value={b.id}>{b.account_name}</option>
                    ))}
                  </select>
                </div>
              )}
              <div className="payment-status"><span>Payment status</span><b className={`pill ${paid >= total && total > 0 ? 'pill-success' : paid > 0 ? 'pill-warning' : 'pill-danger'}`}>{paid >= total && total > 0 ? 'PAID' : paid > 0 ? 'PARTIAL' : 'UNPAID'}</b></div>
              <button ref={saveButtonRef} className="btn btn-primary finalize-sale" disabled={!activeCustomers.length || !cart.length}><Check size={16} /> Save invoice</button>
            </div>
          </form>
        </section>

        <aside className="card sales-aside">
          <div className="card-heading"><div><h3>Recent invoices</h3><p>Latest sales in this workspace</p></div></div>
          {recentSales.map((sale) => {
            const customer = data?.customers.find((entry) => entry.id === sale.customer_id);
            return (
              <div className="recent-invoice" key={sale.id}>
                <div className="recent-invoice-mark">₹</div>
                <div className="recent-invoice-copy"><strong>{sale.invoice_number}</strong><span>{customer?.business_name || customer?.name} · {sale.sale_date}</span></div>
                <div className="recent-invoice-amount">{currency(sale.total_amount)}<span className={`pill ${sale.payment_status === 'PAID' ? 'pill-success' : sale.payment_status === 'PARTIAL' ? 'pill-warning' : 'pill-danger'}`}>{sale.payment_status}</span></div>
              </div>
            );
          })}
          {!recentSales.length && <div className="empty-state"><ShoppingCart size={23} /><h2>No invoices yet</h2><p>Completed sales will be listed here.</p></div>}
          <div className="aside-note"><span className="aside-note-icon"><Check size={15} /></span><span>Invoice and inventory updates are saved together on this device.</span></div>
        </aside>
      </div>

      <QuickCustomerModal
        open={customerModalOpen}
        onClose={() => setCustomerModalOpen(false)}
        onSaved={(id) => setCustomerId(id)}
      />

      {receipt && (
        <div className="modal-backdrop receipt-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setReceipt(null); }}>
          <div className="modal receipt-modal">
            <div className="modal-header receipt-actions">
              <div><h2>Invoice saved</h2><p>{receipt.invoice} · {receipt.customer}</p></div>
              <div className="toolbar">
                <button className="btn btn-outline" onClick={() => void downloadPdf(receipt)}><Download size={15} /> Download PDF</button>
                <button className="btn btn-outline" onClick={() => window.print()}><Printer size={15} /> Print</button>
                <button className="icon-button" onClick={() => setReceipt(null)} aria-label="Close">×</button>
              </div>
            </div>
            <div className="print-invoice"><Receipt receipt={receipt} /></div>
            <div className="receipt-footer"><span><Check size={15} /> Stock has been updated.</span><button className="btn btn-primary" onClick={() => setReceipt(null)}>Done</button></div>
          </div>
        </div>
      )}
    </div>
  );
}

function Receipt({ receipt }: { receipt: ReceiptData }) {
  const business = getBusinessProfile();
  const billing = getBillingSettings();
  const roundedTotal = Math.round(receipt.total);
  const roundOff = roundMoney(roundedTotal - receipt.total);
  const totalQty = receipt.lines.reduce((s, l) => s + l.qty + l.freeQty, 0);
  const cgstAmt = roundMoney(receipt.gst / 2);
  const sgstAmt = roundMoney(receipt.gst / 2);
  const emptyRows = Math.max(0, (billing.blank_rows_count || 12) - receipt.lines.length);
  const dlText = [billing.dl_no_1, billing.dl_no_2].filter(Boolean).join(' / ') || business.license;

  return (
    <div className="tax-invoice-sheet">
      <div className="ti-header">
        <div className="ti-supplier">
          <div className="ti-gstin">GSTIN : {business.gstin || '—'}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 2 }}>
            {billing.show_logo_on_bill && <img src="./logo.svg" alt="Mass Drugs Supplier" style={{ width: 58, height: 58, objectFit: 'contain', flexShrink: 0 }} />}
            <div>
              <div className="ti-name">{(business.name || 'MASS DRUGS SUPPLIER').toUpperCase()}</div>
              <div className="ti-addr">{business.address}</div>
              {business.phone && <div className="ti-line">Mobile : {business.phone}</div>}
              {dlText && <div className="ti-line">D.L.No. : {dlText}</div>}
            </div>
          </div>
        </div>
        <div className="ti-billed-to">
          <div className="ti-label">{billing.billed_to_label || 'Billed To :'}</div>
          <div className="ti-cust-name">{receipt.customer}</div>
          {receipt.customerAddress && <div className="ti-cust-addr">{receipt.customerAddress}</div>}
          <div className="ti-cust-meta">
            <div>D.L.No. : {receipt.customerLicense || '—'}</div>
            <div>GSTIN : {receipt.customerGstin || '—'}</div>
          </div>
        </div>
        <div className="ti-meta">
          <div className="ti-title">{billing.document_title || 'TAX INVOICE'}</div>
          <div className="ti-meta-rows">
            <div><span>Inv. No.</span><b>: {receipt.invoice}</b></div>
            <div><span>Terms</span><span>: {receipt.paymentTerms}</span></div>
            <div><span>Date</span><span>: {receipt.date}</span></div>
            <div><span>Due Date</span><span>: {receipt.date}</span></div>
          </div>
        </div>
      </div>

      <table className="ti-table">
        <thead>
          <tr>
            <th>MRP</th>
            <th>Batch</th>
            <th>Exp.Dt.</th>
            <th>Product Name</th>
            <th>MFR</th>
            <th>HSN No.</th>
            <th>Pack</th>
            <th>Qty</th>
            <th>F/R</th>
            <th>Rate</th>
            <th>CGST %</th>
            <th>SGST %</th>
            <th>Amount</th>
          </tr>
        </thead>
        <tbody>
          {receipt.lines.map((line) => (
            <tr key={line.key}>
              <td className="num">{line.batch.mrp.toFixed(2)}</td>
              <td>{line.batch.batch_number}</td>
              <td>{line.batch.expiry_date || '—'}</td>
              <td>{line.medicine.name}</td>
              <td>{line.batch.manufacturer || line.medicine.manufacturer || line.medicine.brand || ''}</td>
              <td>{line.medicine.hsn_code || ''}</td>
              <td className="num">{line.medicine.pack_size || 1}</td>
              <td className="num">{line.qty}</td>
              <td className="num">{line.freeQty || ''}</td>
              <td className="num">{line.price.toFixed(2)}</td>
              <td className="num">{line.medicine.gst_percent / 2}%</td>
              <td className="num">{line.medicine.gst_percent / 2}%</td>
              <td className="num">{(line.qty * line.price).toFixed(2)}</td>
            </tr>
          ))}
          {Array.from({ length: emptyRows }).map((_, idx) => (
            <tr key={`empty-${idx}`} className="ti-empty-row">
              <td /><td /><td /><td /><td /><td /><td /><td /><td /><td /><td /><td /><td />
            </tr>
          ))}
        </tbody>
      </table>

      <div className="ti-bottom">
        <div className="ti-words">
          <span>Rupees</span>
          <div className="ti-words-line">{numberToWords(roundedTotal)}</div>
        </div>
        <div className="ti-stats">
          <div>Total Items : <b>{receipt.lines.length}</b></div>
          <div>Total Qty. : <b>{totalQty}</b></div>
          <div>Goods through : <b>Direct</b></div>
        </div>
        <div className="ti-totals">
          <div><span>Sub Total</span><span>{receipt.subtotal.toFixed(2)}</span></div>
          <div><span>Add : CGST</span><span>{cgstAmt.toFixed(2)}</span></div>
          <div><span>Add : SGST</span><span>{sgstAmt.toFixed(2)}</span></div>
          <div><span>Round off</span><span>{roundOff >= 0 ? `+${roundOff.toFixed(2)}` : roundOff.toFixed(2)}</span></div>
          <div className="ti-grand"><span>Grand Total</span><b>{roundedTotal.toFixed(2)}</b></div>
        </div>
      </div>

      <div className="ti-footer">
        <div>
          <div>{billing.footer_line_1}</div>
          <div>{billing.footer_line_2}</div>
        </div>
        <div className="ti-sign">{billing.signatory_text || `For ${business.name || 'Mass Drugs Supplier'}`}</div>
      </div>
    </div>
  );
}
