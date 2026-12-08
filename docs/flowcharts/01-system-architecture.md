# Overall System Architecture

```mermaid
flowchart TD
    User["User Browser / Desktop Launcher"] --> StaticHost["Static Host (vite preview :4173 or XAMPP)"]
    StaticHost --> SW["Service Worker (public/sw.js)"]
    User --> ReactApp["React 19 + TypeScript App (HashRouter)"]
    ReactApp --> UI["20 Pages & Shared Modals"]
    UI --> Ops["Transactional Operations (src/operations.ts)"]
    UI --> Val["Validators (src/validation.ts)"]
    UI --> Export["PDF & Excel Engines (pdf.ts / excel.ts)"]
    UI --> Importer["Vendor Import Engine (vendorImport.ts)"]
    Ops --> Dexie["Dexie IndexedDB (MedicineWholesaleDB - 28 Tables)"]
    UI --> LocalStore["localStorage (Profile, Theme, Shortcuts, Operator)"]
    Importer -->|"Optional API Key"| Gemini["Google Gemini 2.0 Flash API"]
    Importer -->|"Offline / Fallback"| LocalParsers["xlsx / mammoth / pdfjs-dist / tesseract.js"]
```
