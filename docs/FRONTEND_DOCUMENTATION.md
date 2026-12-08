# Frontend Documentation — Mass Drug Suppliers

## 1. Entry Point & Bootstrap (`src/main.tsx`)

1. Calls `loadAndApplyThemeFromDb()` (`src/theme.ts`) to apply saved CSS custom properties from `localStorage` (`medledger.custom-theme-v2`) and asynchronously sync from `db.appSettings`.
2. Mounts React `StrictMode` with `HashRouter` wrapping `<App />` (`src/App.tsx`).
3. In production builds (`import.meta.env.PROD`), registers `${import.meta.env.BASE_URL}sw.js` on window `load` for offline PWA caching.

## 2. Application Shell & Routing (`src/App.tsx`)

- **Startup Splash**: Renders `<SplashScreen onComplete={handleSplashComplete} />` on mount. The underlying `.app-shell` mounts simultaneously so initialization is never delayed.
- **Layout**: Sticky collapsible `.sidebar` (6 navigation groups, 20 routes), `.topbar` (page title, quick Light/Pink/Dark theme switcher, keyboard shortcuts modal trigger, online/offline status pill), `.route-content`, and `.app-footer`.
- **Accessibility**: `AccessibleControls` uses a `MutationObserver` on `.app-shell` to automatically wire `label[for]`, `aria-describedby`, `title`, `role="alert"`/`role="status"`, and modal focus trapping (`Escape` to close, `Tab` cycling).

### Route Map

| Path | Component | File |
| :--- | :--- | :--- |
| `/` | `Dashboard` | `src/pages/Dashboard.tsx` |
| `/sales` | `Sales` | `src/pages/Sales.tsx` |
| `/purchases` | `Purchases` | `src/pages/Purchases.tsx` |
| `/purchase-orders` | `PurchaseOrders` | `src/pages/PurchaseOrders.tsx` |
| `/vendor-import` | `VendorImport` | `src/pages/VendorImport.tsx` |
| `/inventory` | `Inventory` | `src/pages/Inventory.tsx` |
| `/quotations` | `Quotations` | `src/pages/Quotations.tsx` |
| `/returns` | `Returns` | `src/pages/Returns.tsx` |
| `/warehouses` | `Warehouses` | `src/pages/Warehouses.tsx` |
| `/cold-chain` | `ColdChain` | `src/pages/ColdChain.tsx` |
| `/customers` | `Customers` | `src/pages/Customers.tsx` |
| `/suppliers` | `Suppliers` | `src/pages/Suppliers.tsx` |
| `/masters` | `Masters` | `src/pages/Masters.tsx` |
| `/users` | `UsersPage` | `src/pages/Users.tsx` |
| `/credit` | `Credit` | `src/pages/Credit.tsx` |
| `/bank` | `Bank` | `src/pages/Bank.tsx` |
| `/gst` | `GST` | `src/pages/GST.tsx` |
| `/reports` | `Reports` | `src/pages/Reports.tsx` |
| `/documents` | `Documents` | `src/pages/Documents.tsx` |
| `/settings` | `SettingsPage` | `src/pages/Settings.tsx` |

## 3. Shared Components

- `src/components/SplashScreen.tsx` & `src/components/SplashScreen.css`: Startup branding overlay (`Nexus Infotech`).
- `src/components/QuickMasterModals.tsx`: Exports `QuickCustomerModal` and `QuickSupplierModal` for inline creation of customers/suppliers from transactional pages.

## 4. Core Frontend Modules (`src/*.ts`)

| Module | Responsibility |
| :--- | :--- |
| `src/db.ts` | Dexie database definition (`MedicineWholesaleDB`), TypeScript interfaces, schema versions `1`–`8`. |
| `src/operations.ts` | Transactional business operations (`saveSale`, `savePurchase`, `recordPayment`, `saveQuotation`, `convertQuotationToSale`, `finalizeVendorImport`, `recordBatchMovement`, `validateUniqueSku`). |
| `src/validation.ts` | Regex and form validators (`validatePhone`, `validateGstin`, `validateEmail`, `validatePan`, `validateCustomerForm`, `validateSupplierForm`). |
| `src/utils.ts` | INR formatting, rounding, date helpers, GST 50/50 split, `numberToWords`, `localStorage` business profile & billing settings. |
| `src/pdf.ts` | `jspdf` + `jspdf-autotable` generators for invoices, empty bills, payment receipts, quotations, purchase receipts, and vendor return memos. |
| `src/excel.ts` | `xlsx` multi-sheet workbooks and UTF-8 BOM CSV exports for GST sales, purchases, and credit reports. |
| `src/vendorImport.ts` | Multi-format document parser (Excel/CSV, DOCX, PDF text, Tesseract OCR, optional Gemini 2.0 Flash AI) with fuzzy matching and SHA-256 deduplication. |
| `src/theme.ts` | Theme presets, CSS variable application, `localStorage` + Dexie persistence. |
| `src/shortcuts.ts` | Default shortcut bindings, combo formatter, `localStorage` + Dexie persistence. |

## 5. Styling Architecture

- `src/index.css`: Global CSS variables, typography, buttons, cards, form controls, tables, badges/pills, modals, and `[data-theme="dark"]` overrides.
- `src/App.css`: App shell grid/flex layout, sidebar, topbar, responsive breakpoints (`900px`, `700px`), and `@media print` rules.
- `src/components/SplashScreen.css`: Keyframe animations and theme-aware splash styling.
