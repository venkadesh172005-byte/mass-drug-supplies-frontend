# API Documentation — Mass Drug Suppliers

## 1. Internal vs. External APIs

Because **Mass Drug Suppliers** is an offline-first browser application backed by Dexie (IndexedDB), it does **not** expose or consume any local REST/GraphQL backend endpoints. Instead, all application workflows call typed TypeScript service functions in `src/operations.ts` and `src/vendorImport.ts`.

The only external HTTP API integration is an **optional** Google Gemini 2.0 Flash REST call for AI-assisted vendor invoice extraction.

---

## 2. External API: Google Gemini 2.0 Flash (Optional)

- **Source**: `tryAiExtraction()` in `src/vendorImport.ts`
- **Method & URL**:
  `POST https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key={API_KEY}`
- **Authentication**: User-provided Gemini API key stored in `localStorage` (`medledger.gemini-api-key`) via the **Vendor Import (AI)** page.
- **Request Payload**: JSON containing `contents[0].parts` with a structured extraction prompt and either raw document text or base64 image data (`inlineData`).
- **Expected Response**: Structured JSON (`vendor_name`, `vendor_invoice_number`, `invoice_date`, `po_number`, `items[]` with `name`, `batch_number`, `expiry_date`, `qty`, `free_qty`, `rate`, `mrp`, `gst_percent`).
- **Fallback Behavior**: If the API key is absent, the device is offline, or the API returns an error, `processVendorDocument()` automatically falls back to local deterministic parsing (`xlsx`, `mammoth`, `pdfjs-dist`, `tesseract.js`).

---

## 3. Internal Service API (`src/operations.ts`)

All multi-table mutations run atomically inside `db.transaction('rw', ...)`:

| Function | Purpose | Tables Modified |
| :--- | :--- | :--- |
| `saveSale(input)` | Creates a wholesale invoice, deducts FEFO batch stock, logs stock/credit/price/payment records. | `sales`, `saleItems`, `batches`, `stockLedger`, `priceHistory`, `payments`, `creditLedger` |
| `savePurchase(input)` | Records a supplier purchase, creates/updates batches, logs `PURCHASE` in stock ledger and payment. | `purchases`, `purchaseItems`, `batches`, `stockLedger`, `payments` |
| `recordPayment(input)` | Records a subsequent payment against a `SALE` or `PURCHASE`, updates `amount_paid`, `payment_status`, and `creditLedger` (for sales). | `payments`, `sales` or `purchases`, `creditLedger` |
| `saveQuotation(input)` | Saves a multi-line customer quotation (`DRAFT` / `SENT` / `ACCEPTED` / `REJECTED` / `CONVERTED`). | `quotations`, `quotationItems` |
| `convertQuotationToSale(input)` | Validates quotation and batch stock, creates a sale via `saveSale`-equivalent logic, and marks quotation `CONVERTED`. | `quotations`, `sales`, `saleItems`, `batches`, `stockLedger`, `priceHistory`, `payments`, `creditLedger` |
| `finalizeVendorImport(input)` | Approves a `PENDING_REVIEW` vendor import, creates missing medicines if flagged, records purchase + batches, and updates `vendorImports`. | `medicines`, `purchases`, `purchaseItems`, `batches`, `stockLedger`, `vendorImports` |
| `recordBatchMovement(input)` | Logs `ADJ`, `TRANSFER`, `DAMAGE`, or `EXPIRED` adjustments and updates `batches.available_qty` / `quarantine_qty`. | `batches`, `stockLedger` |
| `validateUniqueSku(sku, excludeId?)` | Checks `db.medicineVariations` to ensure variant SKUs remain unique. | Read-only on `medicineVariations` |
