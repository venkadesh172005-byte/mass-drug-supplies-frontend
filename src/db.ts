import Dexie, { type EntityTable } from 'dexie';

// --- Master Data ---
export interface Medicine {
  id?: number;
  medicine_code?: string;
  name: string;
  generic_name: string;
  brand: string;
  category: string;
  hsn_code: string;
  gst_percent: number;
  unit: string;
  pack_size: number;
  reorder_level: number;
  manufacturer: string;
  active_ingredient?: string;
  composition?: string;
  description?: string;
  storage_instructions?: string;
  prescription_required?: boolean;
  animal_species?: string;
  cold_chain_required?: boolean;
  status: 'active' | 'inactive';
  created_at: string;
  updated_at: string;
}

export interface MedicineVariation {
  id?: number;
  medicine_id: number;
  sku?: string;
  variation_name: string;
  strength: string;
  form: string;
  packing: string;
  unit_of_measurement?: string;
  manufacturer?: string;
  hsn_code: string;
  gst_percent: number;
  purchase_price?: number;
  mrp: number;
  selling_price: number;
  min_stock_level?: number;
  reorder_level?: number;
  current_stock?: number;
  status: 'active' | 'inactive';
  created_at: string;
}

export type CustomerType = 'doctor' | 'farmer' | 'pharmacy' | 'hospital' | 'other';

export interface Customer {
  id?: number;
  name: string;
  business_name: string;
  customer_type?: CustomerType;
  phone: string;
  address: string;
  gst_number: string;
  license_number: string;
  credit_limit: number;
  opening_balance: number;
  payment_terms: string;
  status: 'active' | 'inactive';
  hidden: boolean;
}

export interface Supplier {
  id?: number;
  name: string;
  company_name: string;
  phone: string;
  email?: string;
  address: string;
  gst_number: string;
  drug_license?: string;
  credit_limit?: number;
  bank_name?: string;
  bank_account_no?: string;
  bank_ifsc?: string;
  opening_balance: number;
  payment_terms: string;
  status: 'active' | 'inactive';
}

// --- Inventory & Batches ---
export interface Batch {
  id?: number;
  medicine_id: number;
  variation_id: number;
  batch_number: string;
  manufacturer: string;
  mfg_date: string;
  expiry_date: string;
  received_date?: string;
  purchase_price: number;
  mrp: number;
  selling_price: number;
  available_qty: number;
  free_qty: number;
  quarantine_qty?: number;
  warehouse_id?: number;
  rack_location?: string;
  recalled?: boolean;
  supplier_id: number;
  created_at: string;
}

export interface StockLedger {
  id?: number;
  date: string;
  medicine_id: number;
  variation_id?: number;
  batch_id: number;
  transaction_type: 'PURCHASE' | 'SALE' | 'RETURN' | 'ADJ' | 'OPENING' | 'TRANSFER' | 'DAMAGE' | 'EXPIRED';
  reference_id: number;
  qty_in: number;
  qty_out: number;
  balance: number;
  notes: string;
}

// --- Purchases ---
export interface Purchase {
  id?: number;
  supplier_id: number;
  invoice_number: string;
  vendor_invoice_number?: string;
  purchase_date: string;
  total_amount: number;
  amount_paid: number;
  gst_amount: number;
  discount: number;
  other_charges: number;
  payment_status: 'UNPAID' | 'PARTIAL' | 'PAID';
  sync_status: 'PENDING' | 'SYNCED' | 'FAILED';
  created_by: number;
  created_at: string;
}

export interface VendorImportLog {
  id?: number;
  file_name: string;
  file_hash: string;
  file_size: number;
  mime_type: string;
  file_data: Blob;
  vendor_name: string;
  vendor_invoice_number: string;
  invoice_date: string;
  po_number: string;
  document_kind: 'INVOICE' | 'QUOTATION' | 'PURCHASE_ORDER';
  extraction_method: 'EXCEL_CSV' | 'PDF_TEXT' | 'PDF_OCR' | 'IMAGE_OCR' | 'DOCX' | 'HYBRID_AI';
  status: 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED' | 'FAILED';
  supplier_id: number;
  purchase_id: number;
  item_count: number;
  total_amount: number;
  avg_confidence: number;
  error_message: string;
  raw_text: string;
  created_at: string;
  finalized_at: string;
}

// --- Purchase Orders & GRN ---
export interface PurchaseOrder {
  id?: number;
  po_number: string;
  supplier_id: number;
  po_date: string;
  expected_date: string;
  status: 'DRAFT' | 'SENT' | 'PARTIAL_RECEIVED' | 'RECEIVED' | 'CANCELLED';
  total_amount: number;
  notes: string;
  created_at: string;
}

export interface PurchaseOrderItem {
  id?: number;
  po_id: number;
  medicine_id: number;
  variation_id: number;
  ordered_qty: number;
  received_qty: number;
  rate: number;
  gst_percent: number;
}

// --- Returns (Sales Return / Purchase Return) ---
export interface ReturnEntry {
  id?: number;
  return_number: string;
  return_type: 'SALES_RETURN' | 'PURCHASE_RETURN';
  party_id: number;
  reference_invoice: string;
  date: string;
  medicine_id: number;
  batch_id: number;
  qty: number;
  amount: number;
  reason: string;
  condition: 'RESALEABLE' | 'DAMAGED' | 'EXPIRED';
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  created_at: string;
}

// --- Warehouses & Godowns ---
export interface Warehouse {
  id?: number;
  name: string;
  code: string;
  location: string;
  manager_name: string;
  cold_storage_available: boolean;
  status: 'active' | 'inactive';
  created_at: string;
}

// --- Cold Chain & Temperature Logs ---
export interface ColdChainLog {
  id?: number;
  unit_name: string;
  warehouse_id: number;
  temperature_c: number;
  min_allowed_c: number;
  max_allowed_c: number;
  is_deviation: boolean;
  recorded_by: string;
  recorded_at: string;
  notes: string;
}

// --- Expenses (for P&L) ---
export interface Expense {
  id?: number;
  date: string;
  category: string;
  description: string;
  amount: number;
  payment_method: string;
  created_at: string;
}

// --- Users, Roles & Audit Logs ---
export type UserRole =
  | 'Super Admin'
  | 'Warehouse Manager'
  | 'Purchase Manager'
  | 'Inventory Manager'
  | 'Sales Executive'
  | 'Accountant'
  | 'Warehouse Staff';

export interface StaffUser {
  id?: number;
  name: string;
  email: string;
  role: UserRole;
  pin: string;
  status: 'active' | 'inactive';
  created_at: string;
}

export interface AuditLog {
  id?: number;
  user_name: string;
  user_role: string;
  action: string;
  module: string;
  details: string;
  timestamp: string;
}

// --- Centralized Masters & App Settings ---
export type MasterType =
  | 'CATEGORY'
  | 'MANUFACTURER'
  | 'UNIT'
  | 'GST_RATE'
  | 'PAYMENT_MODE'
  | 'TRANSPORT'
  | 'EXPENSE_CATEGORY';

export interface MasterRecord {
  id?: number;
  type: MasterType;
  name: string;
  code?: string;
  value?: string;
  status: 'active' | 'inactive';
  created_at: string;
}

export interface AppSetting {
  key: string;
  value: string;
  updated_at: string;
}

export interface PaymentEntry {
  id?: number;
  reference_type: 'SALE' | 'PURCHASE';
  reference_id: number;
  party_id: number;
  date: string;
  amount: number;
  method: string;
  bank_account_id: number;
  note: string;
  created_at: string;
}

export interface PurchaseItem {
  id?: number;
  purchase_id: number;
  medicine_id: number;
  batch_id: number;
  qty: number;
  free_qty: number;
  purchase_rate: number;
  mrp: number;
  gst_percent: number;
  total: number;
}

// --- Sales (Wholesale) ---
export interface Sale {
  id?: number;
  customer_id: number;
  invoice_number: string;
  sale_date: string;
  total_amount: number;
  amount_paid: number;
  gst_amount: number;
  discount: number;
  payment_status: 'UNPAID' | 'PARTIAL' | 'PAID';
  sync_status: 'PENDING' | 'SYNCED' | 'FAILED';
  created_by: number;
  created_at: string;
}

export interface SaleItem {
  id?: number;
  sale_id: number;
  medicine_id: number;
  batch_id: number;
  qty: number;
  free_qty: number;
  selling_price: number;
  mrp: number;
  discount: number;
  gst_percent: number;
  total: number;
}

export interface PriceHistory {
  id?: number;
  customer_id: number;
  medicine_id: number;
  sale_item_id: number;
  selling_price: number;
  sale_date: string;
}

// --- Quotations ---
export interface Quotation {
  id?: number;
  customer_id: number;
  quotation_number: string;
  quotation_date: string;
  valid_until: string;
  total_amount: number;
  gst_amount: number;
  discount: number;
  status: 'DRAFT' | 'SENT' | 'ACCEPTED' | 'REJECTED' | 'CONVERTED';
  converted_sale_id: number;
  notes: string;
  created_at: string;
}

export interface QuotationItem {
  id?: number;
  quotation_id: number;
  medicine_id: number;
  variation_id: number;
  qty: number;
  rate: number;
  gst_percent: number;
  discount: number;
  total: number;
}

// --- Credit Ledger ---
export interface CreditEntry {
  id?: number;
  customer_id: number;
  date: string;
  type: 'INVOICE' | 'PAYMENT' | 'ADJUSTMENT' | 'OPENING';
  reference_id: number;
  debit: number;
  credit: number;
  balance: number;
  notes: string;
  created_at: string;
}

// --- Bank Accounts ---
export interface BankAccount {
  id?: number;
  account_name: string;
  bank_name: string;
  account_number: string;
  ifsc_code: string;
  branch: string;
  opening_balance: number;
  is_default: boolean;
  status: 'active' | 'inactive';
  created_at: string;
}

// --- Document Management ---
export interface Document {
  id?: number;
  entity_type: 'SUPPLIER' | 'CUSTOMER' | 'MEDICINE' | 'GENERAL';
  entity_id: number;
  document_type: 'FORM_20' | 'FORM_21' | 'LICENSE' | 'GST_CERT' | 'OTHER';
  file_name: string;
  file_data: Blob;
  file_size: number;
  mime_type: string;
  uploaded_at: string;
  notes: string;
}

// --- Billing Configuration ---
export interface BillingConfig {
  invoice_prefix: string;
  show_mrp_column: boolean;
  show_batch_column: boolean;
  show_hsn_column: boolean;
  show_discount_column: boolean;
  gst_display: 'combined' | 'split';
  print_header_text: string;
  print_footer_text: string;
  paper_size: 'A4' | 'A5' | 'thermal';
  show_bank_details: boolean;
  default_payment_terms: string;
  state_code: string;
}

const db = new Dexie('MedicineWholesaleDB') as Dexie & {
  medicines: EntityTable<Medicine, 'id'>;
  medicineVariations: EntityTable<MedicineVariation, 'id'>;
  customers: EntityTable<Customer, 'id'>;
  suppliers: EntityTable<Supplier, 'id'>;
  batches: EntityTable<Batch, 'id'>;
  stockLedger: EntityTable<StockLedger, 'id'>;
  purchases: EntityTable<Purchase, 'id'>;
  purchaseItems: EntityTable<PurchaseItem, 'id'>;
  sales: EntityTable<Sale, 'id'>;
  saleItems: EntityTable<SaleItem, 'id'>;
  priceHistory: EntityTable<PriceHistory, 'id'>;
  payments: EntityTable<PaymentEntry, 'id'>;
  quotations: EntityTable<Quotation, 'id'>;
  quotationItems: EntityTable<QuotationItem, 'id'>;
  creditLedger: EntityTable<CreditEntry, 'id'>;
  bankAccounts: EntityTable<BankAccount, 'id'>;
  documents: EntityTable<Document, 'id'>;
  vendorImports: EntityTable<VendorImportLog, 'id'>;
  purchaseOrders: EntityTable<PurchaseOrder, 'id'>;
  purchaseOrderItems: EntityTable<PurchaseOrderItem, 'id'>;
  returns: EntityTable<ReturnEntry, 'id'>;
  warehouses: EntityTable<Warehouse, 'id'>;
  coldChainLogs: EntityTable<ColdChainLog, 'id'>;
  expenses: EntityTable<Expense, 'id'>;
  staffUsers: EntityTable<StaffUser, 'id'>;
  auditLogs: EntityTable<AuditLog, 'id'>;
  masters: EntityTable<MasterRecord, 'id'>;
  appSettings: EntityTable<AppSetting, 'key'>;
};

// V1 – original schema
db.version(1).stores({
  medicines: '++id, name, generic_name, brand, category, manufacturer, status',
  customers: '++id, name, business_name, phone, status',
  suppliers: '++id, name, company_name, phone, status',
  batches: '++id, medicine_id, batch_number, expiry_date, supplier_id',
  stockLedger: '++id, date, medicine_id, batch_id, transaction_type, reference_id',
  purchases: '++id, supplier_id, invoice_number, purchase_date, payment_status, sync_status',
  purchaseItems: '++id, purchase_id, medicine_id, batch_id',
  sales: '++id, customer_id, invoice_number, sale_date, payment_status, sync_status',
  saleItems: '++id, sale_id, medicine_id, batch_id',
  priceHistory: '++id, [customer_id+medicine_id], customer_id, medicine_id, sale_date',
});

// V2 – added payments table
db.version(2).stores({
  medicines: '++id, name, generic_name, brand, category, manufacturer, status',
  customers: '++id, name, business_name, phone, status',
  suppliers: '++id, name, company_name, phone, status',
  batches: '++id, medicine_id, batch_number, expiry_date, supplier_id',
  stockLedger: '++id, date, medicine_id, batch_id, transaction_type, reference_id',
  purchases: '++id, supplier_id, invoice_number, purchase_date, payment_status, sync_status',
  purchaseItems: '++id, purchase_id, medicine_id, batch_id',
  sales: '++id, customer_id, invoice_number, sale_date, payment_status, sync_status',
  saleItems: '++id, sale_id, medicine_id, batch_id',
  priceHistory: '++id, [customer_id+medicine_id], customer_id, medicine_id, sale_date',
  payments: '++id, [reference_type+reference_id], reference_type, reference_id, party_id, date, method',
}).upgrade(async (transaction) => {
  await transaction.table('sales').toCollection().modify((sale: Sale) => {
    sale.amount_paid ??= sale.payment_status === 'PAID' ? sale.total_amount : 0;
  });
  await transaction.table('purchases').toCollection().modify((purchase: Purchase) => {
    purchase.amount_paid ??= purchase.payment_status === 'PAID' ? purchase.total_amount : 0;
  });
});

// V3 – medicine variations, customer hiding, credit ledger, quotations, bank accounts, documents
db.version(3).stores({
  medicines: '++id, name, generic_name, brand, category, manufacturer, status',
  medicineVariations: '++id, medicine_id, variation_name, status',
  customers: '++id, name, business_name, phone, status, hidden',
  suppliers: '++id, name, company_name, phone, status',
  batches: '++id, medicine_id, variation_id, batch_number, expiry_date, supplier_id',
  stockLedger: '++id, date, medicine_id, batch_id, transaction_type, reference_id',
  purchases: '++id, supplier_id, invoice_number, purchase_date, payment_status, sync_status',
  purchaseItems: '++id, purchase_id, medicine_id, batch_id',
  sales: '++id, customer_id, invoice_number, sale_date, payment_status, sync_status',
  saleItems: '++id, sale_id, medicine_id, batch_id',
  priceHistory: '++id, [customer_id+medicine_id], customer_id, medicine_id, sale_date',
  payments: '++id, [reference_type+reference_id], reference_type, reference_id, party_id, date, method, bank_account_id',
  quotations: '++id, customer_id, quotation_number, quotation_date, status',
  quotationItems: '++id, quotation_id, medicine_id',
  creditLedger: '++id, customer_id, date, type, reference_id',
  bankAccounts: '++id, account_name, bank_name, status',
  documents: '++id, entity_type, entity_id, document_type',
}).upgrade(async (transaction) => {
  // Add hidden=false to existing customers
  await transaction.table('customers').toCollection().modify((customer: Customer) => {
    customer.hidden ??= false;
  });
  // Add variation_id=0 to existing batches
  await transaction.table('batches').toCollection().modify((batch: Batch) => {
    batch.variation_id ??= 0;
  });
  // Add bank_account_id=0 to existing payments
  await transaction.table('payments').toCollection().modify((payment: PaymentEntry) => {
    payment.bank_account_id ??= 0;
  });
});

// V4 – customer_type (doctor / farmer / pharmacy / hospital / other)
db.version(4).stores({
  medicines: '++id, name, generic_name, brand, category, manufacturer, status',
  medicineVariations: '++id, medicine_id, variation_name, status',
  customers: '++id, name, business_name, customer_type, phone, status, hidden',
  suppliers: '++id, name, company_name, phone, status',
  batches: '++id, medicine_id, variation_id, batch_number, expiry_date, supplier_id',
  stockLedger: '++id, date, medicine_id, batch_id, transaction_type, reference_id',
  purchases: '++id, supplier_id, invoice_number, purchase_date, payment_status, sync_status',
  purchaseItems: '++id, purchase_id, medicine_id, batch_id',
  sales: '++id, customer_id, invoice_number, sale_date, payment_status, sync_status',
  saleItems: '++id, sale_id, medicine_id, batch_id',
  priceHistory: '++id, [customer_id+medicine_id], customer_id, medicine_id, sale_date',
  payments: '++id, [reference_type+reference_id], reference_type, reference_id, party_id, date, method, bank_account_id',
  quotations: '++id, customer_id, quotation_number, quotation_date, status',
  quotationItems: '++id, quotation_id, medicine_id',
  creditLedger: '++id, customer_id, date, type, reference_id',
  bankAccounts: '++id, account_name, bank_name, status',
  documents: '++id, entity_type, entity_id, document_type',
}).upgrade(async (transaction) => {
  await transaction.table('customers').toCollection().modify((customer: Customer) => {
    customer.customer_type ??= 'doctor';
  });
});

// V5 – veterinary medicine fields, variant SKU & stock, stock_movements variation_id
db.version(5).stores({
  medicines: '++id, medicine_code, name, generic_name, brand, category, manufacturer, status',
  medicineVariations: '++id, medicine_id, sku, variation_name, form, status',
  customers: '++id, name, business_name, customer_type, phone, status, hidden',
  suppliers: '++id, name, company_name, phone, status',
  batches: '++id, medicine_id, variation_id, batch_number, expiry_date, supplier_id',
  stockLedger: '++id, date, medicine_id, variation_id, batch_id, transaction_type, reference_id',
  purchases: '++id, supplier_id, invoice_number, purchase_date, payment_status, sync_status',
  purchaseItems: '++id, purchase_id, medicine_id, batch_id',
  sales: '++id, customer_id, invoice_number, sale_date, payment_status, sync_status',
  saleItems: '++id, sale_id, medicine_id, batch_id',
  priceHistory: '++id, [customer_id+medicine_id], customer_id, medicine_id, sale_date',
  payments: '++id, [reference_type+reference_id], reference_type, reference_id, party_id, date, method, bank_account_id',
  quotations: '++id, customer_id, quotation_number, quotation_date, status',
  quotationItems: '++id, quotation_id, medicine_id',
  creditLedger: '++id, customer_id, date, type, reference_id',
  bankAccounts: '++id, account_name, bank_name, status',
  documents: '++id, entity_type, entity_id, document_type',
}).upgrade(async (transaction) => {
  let idx = 1;
  await transaction.table('medicines').toCollection().modify((med: Medicine) => {
    med.medicine_code ??= `MED-${String(idx++).padStart(4, '0')}`;
    med.prescription_required ??= false;
  });
});

// V6 – vendorImports audit table & vendor_invoice_number on purchases
db.version(6).stores({
  medicines: '++id, medicine_code, name, generic_name, brand, category, manufacturer, status',
  medicineVariations: '++id, medicine_id, sku, variation_name, form, status',
  customers: '++id, name, business_name, customer_type, phone, status, hidden',
  suppliers: '++id, name, company_name, phone, status',
  batches: '++id, medicine_id, variation_id, batch_number, expiry_date, supplier_id',
  stockLedger: '++id, date, medicine_id, variation_id, batch_id, transaction_type, reference_id',
  purchases: '++id, supplier_id, invoice_number, vendor_invoice_number, purchase_date, payment_status, sync_status',
  purchaseItems: '++id, purchase_id, medicine_id, batch_id',
  sales: '++id, customer_id, invoice_number, sale_date, payment_status, sync_status',
  saleItems: '++id, sale_id, medicine_id, batch_id',
  priceHistory: '++id, [customer_id+medicine_id], customer_id, medicine_id, sale_date',
  payments: '++id, [reference_type+reference_id], reference_type, reference_id, party_id, date, method, bank_account_id',
  quotations: '++id, customer_id, quotation_number, quotation_date, status',
  quotationItems: '++id, quotation_id, medicine_id',
  creditLedger: '++id, customer_id, date, type, reference_id',
  bankAccounts: '++id, account_name, bank_name, status',
  documents: '++id, entity_type, entity_id, document_type',
  vendorImports: '++id, file_hash, vendor_invoice_number, status, supplier_id, created_at',
});

// V7 – Purchase Orders, Returns, Warehouses, ColdChain, Expenses, Staff Users & Audit Logs
db.version(7).stores({
  medicines: '++id, medicine_code, name, generic_name, brand, category, manufacturer, animal_species, status',
  medicineVariations: '++id, medicine_id, sku, variation_name, form, status',
  customers: '++id, name, business_name, customer_type, phone, status, hidden',
  suppliers: '++id, name, company_name, phone, status',
  batches: '++id, medicine_id, variation_id, batch_number, expiry_date, supplier_id, warehouse_id',
  stockLedger: '++id, date, medicine_id, variation_id, batch_id, transaction_type, reference_id',
  purchases: '++id, supplier_id, invoice_number, vendor_invoice_number, purchase_date, payment_status, sync_status',
  purchaseItems: '++id, purchase_id, medicine_id, batch_id',
  sales: '++id, customer_id, invoice_number, sale_date, payment_status, sync_status',
  saleItems: '++id, sale_id, medicine_id, batch_id',
  priceHistory: '++id, [customer_id+medicine_id], customer_id, medicine_id, sale_date',
  payments: '++id, [reference_type+reference_id], reference_type, reference_id, party_id, date, method, bank_account_id',
  quotations: '++id, customer_id, quotation_number, quotation_date, status',
  quotationItems: '++id, quotation_id, medicine_id',
  creditLedger: '++id, customer_id, date, type, reference_id',
  bankAccounts: '++id, account_name, bank_name, status',
  documents: '++id, entity_type, entity_id, document_type',
  vendorImports: '++id, file_hash, vendor_invoice_number, status, supplier_id, created_at',
  purchaseOrders: '++id, po_number, supplier_id, po_date, status',
  purchaseOrderItems: '++id, po_id, medicine_id, variation_id',
  returns: '++id, return_number, return_type, party_id, date, status',
  warehouses: '++id, name, code, status',
  coldChainLogs: '++id, unit_name, warehouse_id, is_deviation, recorded_at',
  expenses: '++id, date, category',
  staffUsers: '++id, name, role, status',
  auditLogs: '++id, timestamp, module, action',
});

// V8 – Centralized Masters & App Settings (Theme, Shortcuts, Auto-backup)
db.version(8).stores({
  medicines: '++id, medicine_code, name, generic_name, brand, category, manufacturer, animal_species, status',
  medicineVariations: '++id, medicine_id, sku, variation_name, form, status',
  customers: '++id, name, business_name, customer_type, phone, status, hidden',
  suppliers: '++id, name, company_name, phone, status',
  batches: '++id, medicine_id, variation_id, batch_number, expiry_date, supplier_id, warehouse_id',
  stockLedger: '++id, date, medicine_id, variation_id, batch_id, transaction_type, reference_id',
  purchases: '++id, supplier_id, invoice_number, vendor_invoice_number, purchase_date, payment_status, sync_status',
  purchaseItems: '++id, purchase_id, medicine_id, batch_id',
  sales: '++id, customer_id, invoice_number, sale_date, payment_status, sync_status',
  saleItems: '++id, sale_id, medicine_id, batch_id',
  priceHistory: '++id, [customer_id+medicine_id], customer_id, medicine_id, sale_date',
  payments: '++id, [reference_type+reference_id], reference_type, reference_id, party_id, date, method, bank_account_id',
  quotations: '++id, customer_id, quotation_number, quotation_date, status',
  quotationItems: '++id, quotation_id, medicine_id',
  creditLedger: '++id, customer_id, date, type, reference_id',
  bankAccounts: '++id, account_name, bank_name, status',
  documents: '++id, entity_type, entity_id, document_type',
  vendorImports: '++id, file_hash, vendor_invoice_number, status, supplier_id, created_at',
  purchaseOrders: '++id, po_number, supplier_id, po_date, status',
  purchaseOrderItems: '++id, po_id, medicine_id, variation_id',
  returns: '++id, return_number, return_type, party_id, date, status',
  warehouses: '++id, name, code, status',
  coldChainLogs: '++id, unit_name, warehouse_id, is_deviation, recorded_at',
  expenses: '++id, date, category',
  staffUsers: '++id, name, role, status',
  auditLogs: '++id, timestamp, module, action',
  masters: '++id, [type+name], type, name, status',
  appSettings: 'key',
});

export type { db };
export default db;
