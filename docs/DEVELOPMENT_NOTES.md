# Development Notes — Mass Drug Suppliers

## 1. Identified Codebase Gaps & Incomplete Features

During the full codebase audit, the following real gaps were observed in the existing application (preserved untouched per instructions):

1. **No Login Gate / PIN Enforcement (`src/App.tsx`, `src/pages/Users.tsx`)**:
   - `staffUsers` stores `pin` and `role`, and `Users.tsx` displays a `ROLE_PERMISSIONS` matrix.
   - However, `App.tsx` renders all 20 routes directly with no authentication gate, and `switchOperator` in `Users.tsx` updates `localStorage.getItem('medledger.active-user')` without checking the PIN.
2. **Partial Backup Coverage (`src/pages/Settings.tsx`)**:
   - `AppBackup` export/restore handles 16 core tables (`medicines` through `bankAccounts`), omitting 11 tables added in schema v6–v8 (`vendorImports`, `purchaseOrders`, `purchaseOrderItems`, `returns`, `warehouses`, `coldChainLogs`, `expenses`, `staffUsers`, `auditLogs`, `masters`, `appSettings`).
   - `autoBackupFreq` (`medledger.auto-backup`) saves the selected frequency string but has no background timer or reminder prompt yet.
3. **PDF Billing Settings Partially Applied (`src/pdf.ts`)**:
   - `BillingSettings` defines `paper_size: 'thermal'`, `show_mrp_column`, `show_batch_column`, `show_hsn_column`, `show_discount_column`, `gst_display`, and `show_bank_details`, but `generateSaleInvoicePDF` falls back `'thermal'` to `'a4'` and always renders all 13 columns.
4. **Simplified Barcode Rendering (`src/pages/Warehouses.tsx`)**:
   - Inline SVG barcode labels derive bar widths from `ch.charCodeAt(0)` rather than a standard Code128/EAN-13 symbology, and the scanner input filters UI cards rather than integrating hardware barcode/HID events.
5. **Hash Link Inconsistency (`src/pages/Sales.tsx`)**:
   - `Sales.tsx` line 177 contains `href="#/customers"`, which works under `HashRouter` (`src/main.tsx`), though `<Link to="/customers">` is preferred for consistency.
6. **Unused Assets (`src/assets/`)**:
   - `src/assets/hero.png`, `src/assets/react.svg`, and `src/assets/vite.svg` are leftover template assets not referenced anywhere in `src/` or `index.html`.
7. **Sync Status Placeholders (`src/db.ts`, `src/operations.ts`)**:
   - `sales.sync_status` and `purchases.sync_status` are set to `'PENDING'` on creation, ready for a future cloud sync backend.

## 2. Build Observations

- `oxlint` passes with **0 warnings and 0 errors** across 35 files.
- `tsc -b && vite build` succeeds cleanly. Vite warns that `dist/assets/index-*.js` (~2.34 MB) and `pdf.worker.min-*.mjs` (~1.24 MB) exceed 500 kB due to bundled `jspdf`, `xlsx`, `pdfjs-dist`, `tesseract.js`, and `mammoth`. Future optimization can introduce route-level `React.lazy()` code splitting.
