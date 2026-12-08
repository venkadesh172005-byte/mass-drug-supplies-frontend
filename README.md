# Mass Drug Suppliers

Offline-first wholesale medicine inventory, billing, and compliance suite for human and veterinary medicines — **Powered by Nexus Infotech** (Support & Enquiries: `7358466276`).

## Quick Start

```sh
npm install
npm run dev
```

For production / XAMPP / Windows desktop launcher (`launch-mass-drug-supplier.bat`):

```sh
npm run lint
npm run build
```

## Architecture at a Glance

- **Frontend**: React 19, TypeScript, Vite (`base: './'`), `HashRouter`
- **Local Database**: Dexie (IndexedDB `MedicineWholesaleDB`, 28 tables, schema v1–v8) + `localStorage`
- **Offline Support**: Service Worker (`public/sw.js`)
- **Exports & Parsing**: `jspdf` + `jspdf-autotable`, `xlsx`, `pdfjs-dist`, `tesseract.js`, `mammoth`

## Documentation (`docs/`)

- [Project Overview](docs/PROJECT_OVERVIEW.md)
- [Features](docs/FEATURES.md)
- [Application Understanding Notes](docs/APPLICATION_NOTES.md)
- [Frontend Documentation](docs/FRONTEND_DOCUMENTATION.md)
- [Backend Documentation](docs/BACKEND_DOCUMENTATION.md)
- [Database Documentation](docs/DATABASE_DOCUMENTATION.md)
- [API Documentation](docs/API_DOCUMENTATION.md)
- [Installation Guide](docs/INSTALLATION_GUIDE.md)
- [Developer Guide](docs/DEVELOPER_GUIDE.md)
- [User Guide](docs/USER_GUIDE.md)
- [Admin Guide](docs/ADMIN_GUIDE.md)
- [Troubleshooting](docs/TROUBLESHOOTING.md)
- [Development Notes](docs/DEVELOPMENT_NOTES.md)
- [Changelog](docs/CHANGELOG.md)

## Application Flowcharts (`docs/flowcharts/`)

- [01 — System Architecture](docs/flowcharts/01-system-architecture.md)
- [02 — Application Startup](docs/flowcharts/02-application-startup.md)
- [03 — Login & Authentication](docs/flowcharts/03-login-and-authentication.md)
- [04 — Admin Workflow](docs/flowcharts/04-admin-workflow.md)
- [05 — Dashboard Workflow](docs/flowcharts/05-dashboard-workflow.md)
- [06 — Medicine Management](docs/flowcharts/06-medicine-management.md)
- [07 — Medicine Variants](docs/flowcharts/07-medicine-variants.md)
- [08 — Inventory & Stock Management](docs/flowcharts/08-inventory-stock-management.md)
- [09 — Vendor Management](docs/flowcharts/09-vendor-management.md)
- [10 — Purchase Order Workflow](docs/flowcharts/10-purchase-order-workflow.md)
- [11 — Sales & Billing](docs/flowcharts/11-sales-and-billing.md)
- [12 — Customer Management](docs/flowcharts/12-customer-management.md)
- [13 — Reports & Analytics](docs/flowcharts/13-reports-and-analytics.md)
- [14 — Database Relationships](docs/flowcharts/14-database-relationships.md)
- [15 — Frontend, Backend & API Communication](docs/flowcharts/15-frontend-backend-api-communication.md)
