# Backend Documentation — Mass Drug Suppliers

## 1. Architecture Clarification

**Mass Drug Suppliers** has **no separate backend server, REST API service, or server-side database**.

The application is designed as a **100% client-side, offline-first Progressive Web App (PWA)**:
- **Data Storage**: All 28 relational/document stores are managed locally in the user's browser via **IndexedDB** using **Dexie** (`MedicineWholesaleDB` in `src/db.ts`).
- **Business Logic**: Validation, stock deduction, FEFO batch selection, GST calculation, and ledger updates run in TypeScript inside the browser (`src/operations.ts`, `src/validation.ts`).
- **Static Hosting**: In production/desktop usage, the built `dist/` folder is served as static files via `vite preview` (`launch-mass-drug-supplier.bat`), PowerShell (`serve-offline.ps1`), or Apache/XAMPP `htdocs`.

## 2. External Network Calls

The only optional outbound network call in the entire codebase is inside `src/vendorImport.ts` (`tryAiExtraction`):
- **Endpoint**: `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent`
- **Trigger**: Only invoked when the user uploads a vendor document in `VendorImport.tsx` AND has explicitly entered a Gemini API key (stored locally in `localStorage` under `medledger.gemini-api-key`).
- **Fallback**: If no API key is configured or the request fails/offline, `processVendorDocument` falls back cleanly to local deterministic extraction (`xlsx`, `mammoth`, `pdfjs-dist`, `tesseract.js`).

## 3. Sync Status Placeholders

In `src/db.ts`, `Sale` and `Purchase` records include a `sync_status: 'PENDING' | 'SYNCED' | 'FAILED'` field, and `saveSale` / `savePurchase` initialize new records with `'PENDING'`. Currently, no remote sync endpoint or background sync worker is implemented; all data remains local to the device unless exported via **Settings & backup** (`JSON`).

## 4. Future Backend Integration Notes

If a separate backend repository (`mass-drug-supplies-backend`) is introduced in the future (e.g., Node.js/Express or Laravel/PHP under XAMPP), it would primarily need:
1. Authentication & RBAC API endpoints replacing the local `staffUsers` PIN stub.
2. Delta sync endpoints consuming `sync_status === 'PENDING'` records from IndexedDB.
3. Centralized backup/audit log storage.
