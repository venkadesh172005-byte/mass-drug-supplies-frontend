# Admin Guide — Mass Drug Suppliers

## 1. Initial Setup & Business Configuration

Open **Settings & backup** (`/settings`) to configure:
1. **Business Profile**: Company Name, Address, Phone, Email, GSTIN, and Drug License numbers (printed on all Tax Invoices, Quotations, and Return Memos).
2. **Billing Settings**: Invoice prefix, paper size (`A4` / `A5`), header/footer notes, and default payment terms.
3. **Theme & Appearance**: Choose from 6 presets (`Pink`, `Light`, `Dark`, `Corporate Blue`, `Classic Pharma Green`, `Royal Purple`) or customize all 15 color tokens.
4. **Keyboard Shortcuts**: Customize hotkeys with automatic conflict detection.

## 2. Master Data & Directory Management

- **Central Masters (`/masters`)**: Maintain shared lists for Categories, Manufacturers, Units, GST Rates, Payment Modes, Transport, and Expense Categories. Records in use cannot be deleted.
- **Warehouses & Barcodes (`/warehouses`)**: Create godowns (mark cold-storage capability), assign batches to rack locations, and print SKU barcode labels.
- **Cold-Chain & Recalls (`/cold-chain`)**: Log chiller temperatures (default 2°C–8°C threshold) and quarantine/recall batches. Recalled batches are blocked from sales.
- **Documents (`/documents`)**: Upload and store Form 20, Form 21, Drug Licenses, and GST Certificates (up to 10 MB per file).

## 3. Staff Users & Audit Logs (`/users`)

- Add staff members with roles (`Super Admin`, `Warehouse Manager`, `Purchase Manager`, `Inventory Manager`, `Sales Executive`, `Accountant`, `Warehouse Staff`) and PINs.
- Switch the active operator in the UI and inspect the latest 50 entries in the **Audit Log**.
- *Note*: Role permissions are currently informational; PIN login enforcement is a pending enhancement.

## 4. Backup & Data Safety

> [!IMPORTANT]
> All data is stored locally in the browser's IndexedDB (`MedicineWholesaleDB`). Clearing browser site data will erase local records unless backed up.

- **Export Backup**: Go to **Settings & backup → Export workspace backup** to download a JSON snapshot.
- **Restore Backup**: Use **Restore workspace backup** to import a previously exported JSON file (replaces current data in the backed-up tables).
- *Note*: Currently, `Settings.tsx` JSON backup covers the 16 core tables (`medicines` through `bankAccounts`). See `APPLICATION_NOTES.md` for the 11 newer V6–V8 tables not yet included in JSON export.
