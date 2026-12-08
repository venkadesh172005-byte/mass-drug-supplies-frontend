# Dashboard Workflow

```mermaid
flowchart TD
    Open(["Open Dashboard (/)"]) --> Query["useLiveQuery Reads Dexie Tables"]
    Query --> KPIs["Compute Today Sales, Purchases, Stock Units & Value"]
    Query --> Alerts["Evaluate Low Stock, 90-Day Near Expiry & Expired Batches"]
    Query --> Cold["Check Cold-Chain Deviations & Pending POs"]
    KPIs --> Render["Render KPI Cards & Monthly Snapshot"]
    Alerts --> Render
    Cold --> Render
    Render --> Recent["Display Recent 5 Invoices & Quick Navigation Links"]
```
