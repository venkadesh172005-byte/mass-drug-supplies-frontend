# Application Understanding Notes — Mass Drug Suppliers

## 1. What the Application Does
**Mass Drug Suppliers** is an offline-first wholesale pharmaceutical and veterinary distribution suite. It manages the complete lifecycle of wholesale medicine trading: master catalog & pack variants, supplier purchasing (direct bills, Purchase Orders/GRNs, and AI/OCR vendor bill import), FEFO batch inventory, warehouse/rack allocation, cold-chain temperature & recall compliance, wholesale billing & quotations, customer credit ledgers, GST registers, financial P&L reports, and regulatory document storage.

## 2. Why It Was Developed
Wholesale medicine distributors in regions with unreliable internet need a fast, zero-latency desktop/browser tool that works completely offline on a local Windows PC (via XAMPP or `vite preview`) while maintaining strict batch-expiry, GST, and drug-license compliance.

## 3. Who Uses the Application
- **Business Owners / Super Admins**: Configure business profile, themes, backups, staff roles, and review financial/GST reports.
- **Sales & Billing Staff**: Generate FEFO-compliant wholesale invoices, quotations, and payment receipts.
- **Purchase & Inventory Managers**: Raise POs, receive GRNs, import vendor bills, manage medicine variants, and monitor near-expiry/deadstock alerts.
- **Warehouse & Cold-Chain Staff**: Assign godowns/racks, log chiller temperatures, and quarantine recalled batches.
- **Accountants / Auditors**: Reconcile customer credit limits, bank payments, and export GST Excel/CSV registers.

## 4. Modules & How They Connect
- **Catalog (`Inventory`, `Masters`)** defines `medicines`, `medicineVariations`, and shared dropdowns (`masters`).
- **Inbound Supply (`Purchases`, `PurchaseOrders`, `VendorImport`)** creates `batches`, `purchases`, `purchaseItems`, and `PURCHASE` entries in `stockLedger`.
- **Storage & Safety (`Warehouses`, `ColdChain`, `Returns`)** assigns `warehouse_id`/`rack_location`, flags `recalled` batches, and processes `SALES_RETURN` / `PURCHASE_RETURN`.
- **Outbound Sales (`Quotations`, `Sales`)** converts quotes or creates invoices from active, unexpired, non-recalled `batches` (FEFO), deducting stock and writing `SALE` entries to `stockLedger`, `priceHistory`, `creditLedger`, and `payments`.
- **Finance & Insights (`Credit`, `Bank`, `GST`, `Reports`, `Dashboard`)** aggregates transactions, collects follow-up payments (`recordPayment`), and exports PDF/Excel/CSV reports.

## 5. Complete Admin Workflow
1. Configure company GSTIN, Drug License numbers, and invoice settings in **Settings & backup**.
2. Populate **Central masters** (categories, units, GST rates, payment modes).
3. Add **Warehouses**, **Suppliers**, **Customers** (with credit limits and customer types), and **Medicines + Variants**.
4. Upload compliance licenses in **Documents** and create staff records in **Users & audit logs**.
5. Periodically export JSON workspace backups from **Settings & backup**.

## 6. Complete User Workflow (Daily Trading)
1. Launch app → view **Nexus Infotech** splash screen → land on **Dashboard** to check low-stock, near-expiry, and cold-chain alerts.
2. Receive stock via **Purchases**, **PO & GRN**, or **Vendor import (AI)**.
3. Create **Quotations** or direct **Sales & billing** invoices (`F2`), collect cash/bank/UPI payments, and print/export GST Tax Invoices.
4. Collect pending credit payments from **Reports** or **Credit management**, and export monthly **GST reports**.

## 7. Data Flow (Frontend ↔ Local Database)
There is no backend server. React pages subscribe reactively to IndexedDB (`MedicineWholesaleDB`) via `useLiveQuery`. Write operations call transactional helpers in `src/operations.ts` (`db.transaction('rw', ...)`), ensuring all related tables (`batches`, `stockLedger`, `creditLedger`, `payments`) succeed or roll back together. Preferences and billing configs are persisted in `localStorage` and `db.appSettings`.

## 8. Key Business Rules & Validations
- **FEFO & Expiry**: Expired or recalled batches cannot be sold (`saveSale` / `Sales.tsx`). Purchase batches cannot already be expired on the purchase date.
- **Stock Integrity**: Whole-number quantities ≥ 1 (free qty ≥ 0); `available_qty >= qty + freeQty` enforced inside the write transaction.
- **Financial Integrity**: Non-negative amounts (max 2 decimal places), discount ≤ subtotal + GST, paid ≤ total, GSTIN 15-char regex, 10–13 digit phone validation (`src/validation.ts`).
- **GST Reporting Exclusion**: `GST.tsx` and `Reports.tsx` exclude customers with `customer_type === 'farmer'` or `hidden === true` from outward GST registers.
- **Delete Protection**: Customers, suppliers, medicines, and masters with linked transactions cannot be deleted.

## 9. Dependencies Between Modules
- `Sales` depends on `Customers`, `Inventory` (`medicines`, `batches`), `ColdChain` (`recalled` flag), and `Bank` (`bankAccounts`).
- `Purchases`, `PurchaseOrders`, and `VendorImport` all converge on `savePurchase`-style batch + ledger creation.
- `Reports` and `GST` aggregate `sales`, `purchases`, `payments`, `batches`, `expenses`, and `stockLedger`.

## 10. Current Limitations & Pending Tasks
- **Pending**: Enforce PIN login & RBAC permissions from `staffUsers` on app startup (`App.tsx`).
- **Pending**: Expand `Settings.tsx` JSON backup/restore to cover all 28 Dexie tables and implement `autoBackupFreq` scheduling.
- **Pending**: Wire `BillingSettings` column/thermal toggles in `src/pdf.ts`.
- **Pending**: Replace pseudo-barcode SVG in `Warehouses.tsx` with standard Code128/EAN-13 rendering.
- **Pending**: Clean up unused template assets (`hero.png`, `react.svg`, `vite.svg`) and add code-splitting (`React.lazy`) to reduce bundle chunk size.
