# Admin Workflow

```mermaid
flowchart TD
    Admin(["Administrator"]) --> Settings["Settings & Backup (/settings)"]
    Settings --> Profile["Configure Business Profile & GSTIN/DL"]
    Settings --> ThemeCfg["Customize Theme & Keyboard Shortcuts"]
    Admin --> Masters["Central Masters (/masters)"]
    Masters --> MasterData["Manage Categories, Units, GST Rates, Payment Modes"]
    Admin --> Infra["Warehouses (/warehouses) & Cold Chain (/cold-chain)"]
    Infra --> Godowns["Create Godowns & Temperature Thresholds"]
    Admin --> Directory["Customers, Suppliers & Documents"]
    Directory --> Docs["Upload Form 20/21 & GST Certificates"]
    Admin --> Users["Users & Audit Logs (/users)"]
    Admin --> Backup["Export / Restore JSON Workspace Backup"]
```
