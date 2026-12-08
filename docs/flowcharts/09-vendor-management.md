# Vendor Management Workflow

```mermaid
flowchart TD
    Sup(["Suppliers Page (/suppliers) or QuickSupplierModal"]) --> Form["Enter Name, Company, Phone, GSTIN, Drug License, Bank Details"]
    Form --> Validate["validateSupplierForm()"]
    Validate -->|"Invalid"| Err["Display Validation Error"]
    Validate -->|"Valid"| SaveSup[("Save to db.suppliers")]
    Sup --> Balance["Compute Outstanding = opening_balance + billed - paid"]
    Sup --> DelCheck{"Has Purchases?"}
    DelCheck -->|"Yes"| Block["Block Delete (Use Inactive)"]
    DelCheck -->|"No"| Del["Delete Supplier"]
```
