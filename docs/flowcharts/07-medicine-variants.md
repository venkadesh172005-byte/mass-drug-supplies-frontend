# Medicine Variants Workflow

```mermaid
flowchart TD
    Med(["Select Medicine in Inventory"]) --> OpenVar["Open Manage Variants Modal"]
    OpenVar --> Form["Enter Variation Name, Strength, Form, Packing, SKU, MRP, Selling Price"]
    Form --> CheckSku["validateUniqueSku(sku)"]
    CheckSku -->|"Duplicate"| Error["Show SKU Conflict Error"]
    CheckSku -->|"Unique"| SaveVar[("Save to db.medicineVariations")]
    SaveVar --> UsedIn["Available in Purchases, POs, Sales & Barcodes"]
```
