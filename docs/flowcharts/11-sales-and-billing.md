# Sales and Billing Workflow

```mermaid
flowchart TD
    Sale(["Sales Page (/sales)"]) --> Cust["Select Active Customer (or QuickCustomerModal)"]
    Cust --> Search["Search Medicine / Variant / Batch"]
    Search --> FEFO["Select Active, Unexpired, Non-Recalled Batch (FEFO)"]
    FEFO --> Cart["Add Qty, Free Qty & Price to Cart"]
    Cart --> Pay["Enter Discount, Payment Method & Paid Amount"]
    Pay --> Submit["saveSale() Atomic Transaction"]
    Submit --> Validate["Validate Stock, Expiry, Amounts & Active Status"]
    Validate --> WriteDB[("Update batches; Add sales, saleItems, stockLedger, priceHistory, creditLedger, payments")]
    WriteDB --> Output["Print Receipt or Download Tax Invoice PDF"]
```
