# Changelog — Mass Drug Suppliers

## [Unreleased / Current]

### Added
- **Nexus Infotech Startup Splash Screen**:
  - Added `src/components/SplashScreen.tsx`, `src/components/SplashScreen.css`, and `src/assets/nexus-infotech-logo.jpg`.
  - Displays **Powered by Nexus Infotech** and support contact (`7358466276`) with smooth fade-in/fade-out animations and theme-aware CSS variables.
  - Integrated into `src/App.tsx` without blocking background initialization or modifying business logic.
- **Repository & Documentation**:
  - Added `.env.example` and updated `.gitignore` for `.env` protection.
  - Added 14 documentation files under `docs/` and 15 Mermaid flowcharts under `docs/flowcharts/`.

## [1.0.0] — Baseline Application (Observed in Codebase)
- Offline-first React 19 + TypeScript + Vite PWA (`MedicineWholesaleDB` IndexedDB v1–v8).
- 20 workspace routes covering Dashboard, Sales & Billing (FEFO), Purchases, PO & GRN, Universal Vendor Import (AI/OCR), Inventory & Variants, Quotations, Returns & Damage, Warehouses & Barcodes, Cold-Chain & Recalls, Customers, Suppliers, Central Masters, Users & Audit Logs, Credit Management, Bank & Payments, GST Reports, Reports & P&L, Documents, and Settings & Backup.
- PDF generation (`jspdf`) and Excel/CSV exports (`xlsx`).
