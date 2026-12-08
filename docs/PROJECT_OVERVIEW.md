# Project Overview — Mass Drug Suppliers

## 1. Executive Summary

**Mass Drug Suppliers** (`medicine-wholesale-app`) is an offline-first wholesale medicine inventory, billing, and compliance management web application tailored for human and veterinary pharmaceutical distributors. Built with **React 19**, **TypeScript**, **Vite**, and **Dexie (IndexedDB)**, it runs completely in the browser without requiring a remote server or continuous internet connection.

On startup, the application presents a **Nexus Infotech** branded splash screen (`Powered by Nexus Infotech`, support contact `7358466276`) while initializing the local theme, keyboard shortcuts, and workspace.

## 2. Technology Stack

| Layer | Technology | Version / Details |
| :--- | :--- | :--- |
| **UI Framework** | React | `^19.2.8` |
| **Language** | TypeScript | `~6.0.2` |
| **Build Tool** | Vite (`@vitejs/plugin-react`) | `^8.3.0` |
| **Routing** | React Router (`react-router-dom`) | `^7.18.4` (`HashRouter`) |
| **Local Database** | Dexie + `dexie-react-hooks` | `^4.4.6` / `^4.4.0` (`MedicineWholesaleDB`) |
| **Icons** | `lucide-react` | `^1.48.0` |
| **PDF Generation** | `jspdf` + `jspdf-autotable` | `^4.2.1` / `^5.0.9` |
| **Excel / CSV** | `xlsx` | `^0.18.5` |
| **Vendor Import Parsing** | `pdfjs-dist`, `tesseract.js`, `mammoth` | PDF text, OCR, DOCX extraction |
| **Optional AI Extraction** | Google Gemini 2.0 Flash REST API | User-supplied API key in `localStorage` |
| **Linter** | `oxlint` | `^1.81.0` |

## 3. Architecture Highlights

- **Offline-First PWA**: A Service Worker (`public/sw.js`) caches the app shell (`./`, `./index.html`, `./manifest.webmanifest`, `./favicon.svg`, and built JS/CSS assets) for offline availability.
- **Zero-Backend Persistence**: All 28 tables live inside the browser's IndexedDB (`MedicineWholesaleDB`, schema v1–v8). UI preferences (theme, shortcuts, business profile, billing settings, active operator) are stored in `localStorage` and/or `db.appSettings`.
- **Atomic Transactions**: Core financial and stock mutations (`saveSale`, `savePurchase`, `recordPayment`, `convertQuotationToSale`, `finalizeVendorImport`, `recordBatchMovement`) execute inside `db.transaction('rw', ...)` blocks in `src/operations.ts` to keep stock batches, stock ledgers, credit ledgers, and payment records consistent.
- **Desktop / XAMPP Deployment**: Configured with `base: './'` in `vite.config.ts` and `HashRouter` in `src/main.tsx`, allowing deployment in any subdirectory under XAMPP `htdocs` or via the included `launch-mass-drug-supplier.bat` (`vite preview` on port `4173`).

## 4. Target Users

- **Wholesale Medicine Distributors** managing multi-batch, FEFO (First-Expired, First-Out) inventory.
- **Veterinary & Human Pharma Suppliers** tracking animal species, cold-chain storage, and drug licenses (Form 20 / Form 21).
- **Billing & Accounting Staff** generating GST-compliant tax invoices, quotations, credit ledgers, and auditor-ready Excel/CSV reports.
