# Inventory and Stock Management

```mermaid
flowchart TD
    Stock(["Inventory & Warehouse Modules"]) --> Opening["Add Opening Batch -> db.batches + stockLedger (OPENING)"]
    Stock --> Adjust["Record Batch Movement (recordBatchMovement)"]
    Adjust --> Types{"Movement Type"}
    Types -->|"ADJ"| AdjQty["Adjust available_qty"]
    Types -->|"TRANSFER"| Transfer["Update warehouse_id & rack_location"]
    Types -->|"DAMAGE / EXPIRED"| Quarantine["Deduct available_qty & Move to quarantine_qty"]
    AdjQty --> Ledger[("Append db.stockLedger")]
    Transfer --> Ledger
    Quarantine --> Ledger
    Stock --> Recall["ColdChain Recall Toggle -> batches.recalled = true"]
```
