# Database Documentation — Mass Drug Suppliers

## 1. Overview

The database is implemented in `src/db.ts` using **Dexie** (`MedicineWholesaleDB`) backed by the browser's **IndexedDB**. It has evolved through **8 schema versions** (`db.version(1)` through `db.version(8)`) with automatic in-browser upgrade migrations.

## 2. Schema Version History

| Version | Key Additions / Migrations |
| :--- | :--- |
| **v1** | Core tables: `medicines`, `customers`, `suppliers`, `batches`, `stockLedger`, `purchases`, `purchaseItems`, `sales`, `saleItems`, `priceHistory`. |
| **v2** | Added `payments` table; backfilled `amount_paid` on existing `sales` and `purchases`. |
| **v3** | Added `medicineVariations`, `quotations`, `quotationItems`, `creditLedger`, `bankAccounts`, `documents`; backfilled `customers.hidden`, `batches.variation_id`, `payments.bank_account_id`. |
| **v4** | Added `customer_type` index on `customers` (default `'doctor'`). |
| **v5** | Added veterinary medicine fields, `medicine_code`, `sku`, `form`, and `stockLedger.variation_id`. |
| **v6** | Added `vendorImports` audit table and `vendor_invoice_number` index on `purchases`. |
| **v7** | Added `purchaseOrders`, `purchaseOrderItems`, `returns`, `warehouses`, `coldChainLogs`, `expenses`, `staffUsers`, `auditLogs`; added `animal_species` and `warehouse_id` indexes. |
| **v8** | Added `masters` (centralized master data) and `appSettings` (key-value store for theme/shortcuts). |

## 3. Complete Table Reference (28 Tables)

### Master Data
1. **`medicines`**: `++id, medicine_code, name, generic_name, brand, category, manufacturer, animal_species, status` — Product catalog including HSN, GST %, reorder level, veterinary species, and cold-chain flag.
2. **`medicineVariations`**: `++id, medicine_id, sku, variation_name, form, status` — Pack/strength variants linked to `medicines.id`.
3. **`customers`**: `++id, name, business_name, customer_type, phone, status, hidden` — Wholesale buyers (`doctor`, `farmer`, `pharmacy`, `hospital`, `other`) with credit limit and opening balance.
4. **`suppliers`**: `++id, name, company_name, phone, status` — Vendors with GSTIN, drug license, bank details, and opening balance.
5. **`masters`**: `++id, [type+name], type, name, status` — Shared dropdown values (`CATEGORY`, `MANUFACTURER`, `UNIT`, `GST_RATE`, `PAYMENT_MODE`, `TRANSPORT`, `EXPENSE_CATEGORY`).

### Inventory & Warehouse
6. **`batches`**: `++id, medicine_id, variation_id, batch_number, expiry_date, supplier_id, warehouse_id` — Physical stock lots with `available_qty`, `free_qty`, `quarantine_qty`, `rack_location`, and `recalled` flag.
7. **`stockLedger`**: `++id, date, medicine_id, variation_id, batch_id, transaction_type, reference_id` — Immutable audit trail of all stock movements (`PURCHASE`, `SALE`, `RETURN`, `ADJ`, `OPENING`, `TRANSFER`, `DAMAGE`, `EXPIRED`).
8. **`warehouses`**: `++id, name, code, status` — Godowns/storage locations with `cold_storage_available` flag.
9. **`coldChainLogs`**: `++id, unit_name, warehouse_id, is_deviation, recorded_at` — Temperature logs with min/max thresholds and deviation flags.

### Purchasing & Imports
10. **`purchases`**: `++id, supplier_id, invoice_number, vendor_invoice_number, purchase_date, payment_status, sync_status`
11. **`purchaseItems`**: `++id, purchase_id, medicine_id, batch_id`
12. **`purchaseOrders`**: `++id, po_number, supplier_id, po_date, status`
13. **`purchaseOrderItems`**: `++id, po_id, medicine_id, variation_id`
14. **`vendorImports`**: `++id, file_hash, vendor_invoice_number, status, supplier_id, created_at` — Stores original uploaded `Blob`, SHA-256 `file_hash`, extraction method, confidence, and approval status.

### Sales, Quotations & Returns
15. **`sales`**: `++id, customer_id, invoice_number, sale_date, payment_status, sync_status`
16. **`saleItems`**: `++id, sale_id, medicine_id, batch_id`
17. **`priceHistory`**: `++id, [customer_id+medicine_id], customer_id, medicine_id, sale_date` — Tracks historical selling prices per customer/medicine.
18. **`quotations`**: `++id, customer_id, quotation_number, quotation_date, status`
19. **`quotationItems`**: `++id, quotation_id, medicine_id`
20. **`returns`**: `++id, return_number, return_type, party_id, date, status` — `SALES_RETURN` and `PURCHASE_RETURN` entries.

### Finance, Compliance & System
21. **`payments`**: `++id, [reference_type+reference_id], reference_type, reference_id, party_id, date, method, bank_account_id`
22. **`creditLedger`**: `++id, customer_id, date, type, reference_id` — Running customer receivable balance (`INVOICE`, `PAYMENT`, `ADJUSTMENT`, `OPENING`).
23. **`bankAccounts`**: `++id, account_name, bank_name, status`
24. **`expenses`**: `++id, date, category` — Operating expenses used in P&L reporting.
25. **`documents`**: `++id, entity_type, entity_id, document_type` — Compliance file `Blob` storage (`FORM_20`, `FORM_21`, `LICENSE`, `GST_CERT`, `OTHER`).
26. **`staffUsers`**: `++id, name, role, status` — Staff accounts with role and PIN.
27. **`auditLogs`**: `++id, timestamp, module, action` — Activity log entries.
28. **`appSettings`**: `key` — Key-value settings (`theme_config`, `keyboard_shortcuts`).

## 4. `localStorage` Keys

| Key | Purpose |
| :--- | :--- |
| `medledger.custom-theme-v2` | Cached theme preset and 15-color palette |
| `medledger.keyboard-shortcuts-v1` | Cached keyboard shortcut bindings |
| `medledger.company-profile` | Printed business name, address, phone, GSTIN, DL numbers |
| `medledger.billing-settings` | Invoice prefix, paper size, header/footer text, payment terms |
| `medledger.gemini-api-key` | Optional Gemini API key for Vendor Import AI |
| `medledger.active-user` | Active operator name/role selected in `Users.tsx` |
| `medledger.auto-backup` | Selected auto-backup frequency label in `Settings.tsx` |
| `medledger.backup-history` | Log of recent JSON backup exports |
