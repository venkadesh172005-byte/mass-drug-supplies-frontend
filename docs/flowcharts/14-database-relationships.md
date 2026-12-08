# Database Relationships (MedicineWholesaleDB)

```mermaid
erDiagram
    medicines ||--o{ medicineVariations : "has"
    medicines ||--o{ batches : "stocked_in"
    medicineVariations ||--o{ batches : "variant_stock"
    suppliers ||--o{ batches : "supplies"
    warehouses ||--o{ batches : "stores"
    batches ||--o{ stockLedger : "tracks"
    suppliers ||--o{ purchases : "bills"
    purchases ||--o{ purchaseItems : "contains"
    suppliers ||--o{ purchaseOrders : "receives"
    purchaseOrders ||--o{ purchaseOrderItems : "lists"
    customers ||--o{ sales : "buys"
    sales ||--o{ saleItems : "contains"
    customers ||--o{ quotations : "requests"
    quotations ||--o{ quotationItems : "lists"
    customers ||--o{ creditLedger : "owes"
    bankAccounts ||--o{ payments : "receives"
```
