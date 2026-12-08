# Troubleshooting — Mass Drug Suppliers

## 1. Application & Startup Issues

### Blank screen or old UI after updating files
- **Cause**: The Service Worker (`public/sw.js`) caches `index.html` and built assets under `medledger-shell-v1`, or `dist/` was not rebuilt for `launch-mass-drug-supplier.bat`.
- **Fix**:
  1. Run `npm run build` to update `dist/`.
  2. In the browser, open DevTools → **Application → Service Workers** → click **Unregister**, then **Clear site data** (export a workspace backup first if you have live data!).
  3. Hard-reload (`Ctrl + Shift + R`).

### Splash screen appears on every page reload
- **Expected behavior**: `showSplash` in `src/App.tsx` initializes to `true` on every fresh launch/reload so **Nexus Infotech** branding displays consistently (~2.85 seconds total including fade-out).

## 2. Sales & Inventory Errors

### "Batch ... has insufficient stock" or batch missing from Sales dropdown
- **Check**:
  1. Ensure the batch has `available_qty > 0`.
  2. Ensure `expiry_date >= sale_date` (expired batches are automatically hidden/blocked).
  3. Ensure the batch is not marked **Recalled** in **Cold-chain & recalls** (`/cold-chain`).

### Cannot delete a Customer, Supplier, Medicine, or Master record
- **Cause**: Referential integrity protection prevents deleting records that have linked `sales`, `purchases`, `batches`, `medicines`, `payments`, or `expenses`.
- **Fix**: Mark the record `inactive` (or `hidden` for customers) instead of deleting it.

## 3. Vendor Import (AI) Issues

### "Unsupported file format" or "File exceeds 25 MB"
- Supported extensions: `.pdf`, `.xls`, `.xlsx`, `.csv`, `.jpg`, `.jpeg`, `.png`, `.tiff`, `.tif`, `.webp`, `.docx`.
- Maximum file size: `25 MB` (`MAX_IMPORT_FILE_SIZE` in `src/vendorImport.ts`).

### AI extraction falls back to local OCR/text
- **Cause**: No Gemini API key is saved in `localStorage` (`medledger.gemini-api-key`), the device is offline, or the Gemini API returned an error/quota limit.
- **Fix**: Check your internet connection and verify your Gemini API key in **Vendor import (AI)**, or review/edit the locally extracted rows directly in the review table.

## 4. Build & Lint Issues

### `oxlint` or `tsc` not recognized
- **Cause**: `node_modules` is not installed.
- **Fix**: Run `npm install` in `c:\xampp\htdocs\medicine-wholesale-app` before running `npm run lint` or `npm run build`.
