# User Guide — Mass Drug Suppliers

## 1. Launching the Application

When you open **Mass Drug Suppliers**, the **Nexus Infotech** startup splash screen appears briefly while your local theme, shortcuts, and workspace initialize, then automatically opens the **Dashboard**.

## 2. Daily Operations

### Creating a Sales Invoice (`F2` or Sales & billing)
1. Select an active **Customer** (or click **+ Quick Add** to add a new customer inline).
2. Search for a medicine by name, variant, SKU, or batch number.
3. Choose a batch (batches are sorted by **FEFO** — earliest expiry first; recalled or expired batches are excluded).
4. Enter **Quantity**, optional **Free Qty**, and verify the **Selling Price**. Click **Add to Invoice**.
5. Enter any **Discount** and **Amount Received** (choose Cash/Bank/UPI and optional Bank Account).
6. Click **Save Invoice**. Print the receipt or download the **Tax Invoice PDF**.

### Recording a Purchase (`F3` or Purchases)
1. Select an active **Supplier** (or quick-add one).
2. Add each received medicine line with **Batch Number**, **Mfg Date**, **Expiry Date**, **Qty**, **Free Qty**, **Purchase Rate**, **MRP**, **Selling Price**, and **GST %**.
3. Enter **Discount**, **Other Charges**, and **Amount Paid**, then click **Save Purchase**. Stock and batch records update immediately.

### Using AI Vendor Import (`Vendor import (AI)`)
1. Drag and drop a supplier bill (`.pdf`, `.xlsx`, `.csv`, `.docx`, or image `.jpg`/`.png`).
2. Review the extracted header and line items. Map unmatched items to existing medicines or mark them to create new medicines.
3. Click **Approve & Stock In** to record the purchase and batches automatically.

### Managing Inventory & Variants (`F4` or Inventory)
- Click **Add Medicine** to run the 2-step wizard (Medicine details + Variants/SKUs).
- Expand any medicine row to inspect its **Batches**, add an **Opening Stock Batch**, or record **Stock Movements** (Adjustment, Transfer, Damage, Expired).

### Collecting Pending Payments (`Reports` & `Credit management`)
- Open **Reports**, locate an `UNPAID` or `PARTIAL` invoice, and click **Record Payment** to log a receipt and download a Payment Receipt PDF.
- Open **Credit management** to view customer receivables, over-limit alerts, and full credit ledgers.

## 3. Keyboard Shortcuts

Press **`?`** (or click the keyboard icon in the top bar) to view all active shortcuts (`F2` Sales, `F3` Purchases, `F4` Inventory, `Esc` Close modal, etc.).
