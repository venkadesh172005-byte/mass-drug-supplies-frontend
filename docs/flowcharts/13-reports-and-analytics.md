# Reports and Analytics Workflow

```mermaid
flowchart TD
    Rep(["Reports (/reports) & GST (/gst)"]) --> Filter["Filter by Date Range & Register Type"]
    Filter --> Exclude["Exclude farmer & hidden Customers from Outward GST"]
    Exclude --> Tabs["8 Report Tabs: Medicine, Variant, Batch, Expiry, Movements, P&L, Deadstock, Supplier"]
    Filter --> Collect["Click Record Payment -> recordPayment()"]
    Collect --> Receipt["Download Payment Receipt PDF"]
    Tabs --> Export["Export GST Excel / Credit Excel / Auditor CSV"]
```
