# Purchase Order and GRN Workflow

```mermaid
flowchart TD
    PO(["PO & GRN Page (/purchase-orders)"]) --> Create["Create PO (Supplier, Expected Date, Line Items)"]
    Create --> SavePO[("Save db.purchaseOrders (SENT) & db.purchaseOrderItems")]
    SavePO --> ExportPDF["Export PO PDF (jsPDF)"]
    SavePO --> GRN["Open GRN Receive Modal"]
    GRN --> EnterBatch["Enter Batch #, Mfg/Expiry Dates, Received Qty, Rate, MRP"]
    EnterBatch --> CallSave["savePurchase() Atomic Transaction"]
    CallSave --> UpdatePO{"All Items Fully Received?"}
    UpdatePO -->|"Partial"| Partial["Set PO Status = PARTIAL_RECEIVED"]
    UpdatePO -->|"Full"| Received["Set PO Status = RECEIVED"]
```
