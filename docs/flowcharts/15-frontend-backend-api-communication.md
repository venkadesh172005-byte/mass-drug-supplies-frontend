# Frontend, Backend, and API Communication

```mermaid
flowchart LR
    UI["React Pages & Components"] -->|"useLiveQuery"| Dexie[("IndexedDB: MedicineWholesaleDB")]
    UI -->|"Atomic Transactions"| Ops["src/operations.ts"]
    Ops -->|"db.transaction('rw')"| Dexie
    UI -->|"Sync Read/Write"| LS["Browser localStorage"]
    UI -->|"Upload Bill"| VI["src/vendorImport.ts"]
    VI -->|"Local Parsers"| Local["xlsx / mammoth / pdfjs-dist / tesseract.js"]
    VI -->|"Optional HTTPS POST (if API Key set)"| Gemini["Gemini 2.0 Flash REST API"]
    SW["Service Worker (sw.js)"] -->|"Cache-First / Offline Shell"| UI
```
