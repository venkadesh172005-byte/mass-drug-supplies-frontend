# Features — Mass Drug Suppliers

This document lists all implemented features verified in the current codebase (`src/`).

## 1. Branding & Workspace Shell
- **Nexus Infotech Startup Splash Screen** (`src/components/SplashScreen.tsx`): Animated splash screen on launch showing **Powered by Nexus Infotech** and support contact (`7358466276`), adapting to the active theme before transitioning to the Dashboard.
- **Theme System** (`src/theme.ts`): 6 built-in presets (`pink`, `light`, `dark`, `blue`, `green`, `purple`) plus a 15-color custom theme editor persisted to `localStorage` and `db.appSettings`.
- **Keyboard Shortcuts** (`src/shortcuts.ts`, `src/App.tsx`): Global navigation (`F2` Sales, `F3` Purchases, `F4` Inventory, etc.), search focus, save, print, and `?` shortcut help modal with conflict detection in Settings.
- **Offline Detection & Service Worker** (`public/sw.js`): Real-time online/offline status badge and offline app shell caching.

## 2. Dashboard (`src/pages/Dashboard.tsx`)
- Today's sales and purchases KPIs.
- Total stock units, total inventory valuation, supplier count, and pending PO count.
- Low-stock alerts, 90-day near-expiry alerts, expired batch alerts, and cold-chain deviation count.
- Recent 5 invoices and monthly revenue/purchases/outstanding summary.

## 3. Sales, Quotations & Billing (`src/pages/Sales.tsx`, `src/pages/Quotations.tsx`)
- **FEFO Batch Selection**: Automatically prioritizes active, unexpired, non-recalled batches sorted by earliest expiry date.
- **Wholesale Line Items**: Quantity, free quantity, selling rate, MRP, GST %, and line/invoice discounts.
- **Atomic Checkout** (`saveSale`): Deducts batch stock, writes `SALE` entries to `stockLedger`, records `priceHistory`, updates `creditLedger`, and logs `payments` (with optional bank account).
- **Quotations**: Create multi-line quotations (`DRAFT`/`SENT`/`ACCEPTED`/`REJECTED`/`CONVERTED`), export Quotation PDF, and convert directly into a Sale invoice (`convertQuotationToSale`).
- **Printing & PDFs** (`src/pdf.ts`): Inline print receipt preview and A4/A5 landscape GST Tax Invoice PDFs.

## 4. Purchases, PO/GRN & AI Vendor Import (`src/pages/Purchases.tsx`, `src/pages/PurchaseOrders.tsx`, `src/pages/VendorImport.tsx`)
- **Direct Purchases** (`savePurchase`): Multi-line batch stock-in with manufacture/expiry validation, duplicate batch check, discount, other charges, and payment status.
- **Purchase Orders & GRN**: Create and cancel POs, export PO PDF, and receive goods via GRN modal (supports partial `PARTIAL_RECEIVED` and full `RECEIVED` deliveries).
- **Universal Vendor Import (AI)**: Drag-and-drop upload for `.pdf`, `.xls`, `.xlsx`, `.csv`, `.docx`, and images (`.jpg`, `.png`, `.tiff`, `.webp`) up to 25 MB. Extracts lines via `xlsx`, `mammoth`, `pdfjs-dist`, `tesseract.js` OCR, or optional Gemini 2.0 Flash AI, performs fuzzy medicine matching, detects duplicate files/invoices via SHA-256 hash, and finalizes stock-in via `finalizeVendorImport`.

## 5. Inventory, Variants, Warehouses & Cold Chain
- **Medicine & Variant Master** (`src/pages/Inventory.tsx`): 2-step medicine creation wizard, SKU-validated variants (`validateUniqueSku`), expandable FEFO batch rows, opening stock batches, and stock movements (`ADJ`, `TRANSFER`, `DAMAGE`, `EXPIRED`) via `recordBatchMovement`.
- **Warehouses & Barcodes** (`src/pages/Warehouses.tsx`): Godown CRUD (with cold-storage flag), batch-to-rack transfers logged to `stockLedger`, and printable inline SVG barcode label cards.
- **Cold-Chain & Recalls** (`src/pages/ColdChain.tsx`): Chiller temperature logging with automatic min/max deviation detection (default 2°C–8°C) and batch recall/quarantine toggles that block recalled batches from being sold.
- **Returns & Damage** (`src/pages/Returns.tsx`): `SALES_RETURN` (Credit Note) and `PURCHASE_RETURN` (Debit Note) workflows with `RESALEABLE` / `DAMAGED` / `EXPIRED` conditions, approval/rejection, stock/credit ledger updates, and Vendor Return Memo PDFs.

## 6. Directory, Finance & Compliance
- **Customers & Suppliers** (`src/pages/Customers.tsx`, `src/pages/Suppliers.tsx`, `src/components/QuickMasterModals.tsx`): Full CRUD with GSTIN/phone validation (`src/validation.ts`), customer types (`doctor`, `farmer`, `pharmacy`, `hospital`, `other`), customer hide/unhide, and delete protection when transactions exist.
- **Central Masters** (`src/pages/Masters.tsx`): 7-tab master data management (`CATEGORY`, `MANUFACTURER`, `UNIT`, `GST_RATE`, `PAYMENT_MODE`, `TRANSPORT`, `EXPENSE_CATEGORY`) with referential integrity checks.
- **Credit Management** (`src/pages/Credit.tsx`): Receivable summary, over-credit-limit flags, per-customer credit ledger modal, and Excel export.
- **Bank & Payments** (`src/pages/Bank.tsx`): Business bank account management (single default enforcement) and recent payment history.
- **GST & Reports** (`src/pages/GST.tsx`, `src/pages/Reports.tsx`): Date-range GST sales/purchase registers (excluding `farmer` and `hidden` customers from outward supplies), CGST/SGST splits, payment collection modal (`recordPayment`), 8-tab warehouse/stock/P&L/deadstock reports, and Excel/CSV exports (`src/excel.ts`).
- **Documents** (`src/pages/Documents.tsx`): Compliance document vault (Form 20, Form 21, Drug License, GST Cert, Other) stored as Blobs in IndexedDB (≤10 MB).
- **Users & Audit Logs** (`src/pages/Users.tsx`): Staff user CRUD, role permission matrix display, operator switching, and audit log viewer.
- **Settings & Backup** (`src/pages/Settings.tsx`): Business profile, billing configuration, live empty bill preview, and workspace JSON export/restore.
