# Medicine and Product Management

```mermaid
flowchart TD
    Inv(["Inventory Page (/inventory)"]) --> List["Filter & Paginate Medicines (15/page)"]
    Inv --> AddBtn["Click Add Medicine"]
    AddBtn --> Step1["Step 1: Enter Medicine Name, Generic, HSN, GST %, Veterinary Species, Cold-Chain"]
    Step1 --> Step2["Step 2: Add Initial Variants & SKUs"]
    Step2 --> SaveMed[("Save to db.medicines & db.medicineVariations")]
    List --> Edit["Edit Medicine Details"]
    List --> DeleteCheck{"Has Batches or Ledger?"}
    DeleteCheck -->|"Yes"| Deactivate["Mark Status = inactive"]
    DeleteCheck -->|"No"| Remove["Delete from db.medicines"]
```
