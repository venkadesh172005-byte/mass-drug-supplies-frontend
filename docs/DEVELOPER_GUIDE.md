# Developer Guide — Mass Drug Suppliers

## 1. Repository Layout

```text
medicine-wholesale-app/
├── docs/                     # Project documentation & Mermaid flowcharts
│   └── flowcharts/           # 15 system & module Mermaid diagrams
├── public/                   # Static assets (logo.svg, favicon.svg, manifest.webmanifest, sw.js)
├── src/
│   ├── assets/               # Bundled images (nexus-infotech-logo.jpg, etc.)
│   ├── components/           # Shared UI components (SplashScreen, QuickMasterModals)
│   ├── pages/                # 20 route pages (Dashboard, Sales, Purchases, Inventory, ...)
│   ├── App.tsx               # App shell, navigation, shortcuts, accessibility observer
│   ├── db.ts                 # Dexie IndexedDB schema (v1–v8) & TypeScript interfaces
│   ├── operations.ts         # Atomic transactional business logic
│   ├── validation.ts         # Form & regulatory field validators (GSTIN, phone, PAN, email)
│   ├── utils.ts              # Formatting, rounding, GST split, localStorage profile/billing
│   ├── pdf.ts                # jsPDF + autotable document generators
│   ├── excel.ts              # SheetJS (xlsx) & CSV report generators
│   ├── vendorImport.ts       # Multi-format invoice parser, OCR, fuzzy matcher, Gemini AI
│   ├── theme.ts              # Theme presets & CSS variable manager
│   ├── shortcuts.ts          # Keyboard shortcut configuration
│   └── main.tsx              # React root, HashRouter, theme bootstrap, SW registration
├── .env.example              # Environment variable template
├── .gitignore                # Git ignore rules
├── index.html                # HTML entry point
├── package.json              # Dependencies & npm scripts
└── vite.config.ts            # Vite config (base: './')
```

## 2. NPM Scripts

| Command | Action |
| :--- | :--- |
| `npm run dev` | Starts Vite HMR dev server. |
| `npm run lint` | Runs `oxlint` across `src/` (must pass with 0 errors). |
| `npm run build` | Runs `tsc -b` type-checking followed by `vite build` into `dist/`. |
| `npm run preview` | Serves `dist/` locally for production verification. |

## 3. Coding Conventions & Patterns

- **Database Reactivity**: Pages use `useLiveQuery(...)` from `dexie-react-hooks` so UI tables update automatically when IndexedDB changes.
- **Transactional Integrity**: Never mutate `batches`, `stockLedger`, `creditLedger`, or `payments` directly from a page when an atomic operation in `src/operations.ts` applies. Always wrap multi-table writes in `db.transaction('rw', [...], async () => { ... })`.
- **Theme Variables**: Style new components using CSS variables (`--page`, `--surface`, `--surface-soft`, `--ink`, `--muted`, `--line`, `--green`, `--accent`) defined in `src/index.css` and `src/theme.ts` so all 6 presets and custom themes work seamlessly.
- **Routing**: `src/main.tsx` uses `HashRouter`. Use React Router `<NavLink>` or `navigate('/path')` rather than hardcoded `window.location` paths.
- **Database Migrations**: When adding a table or index to `src/db.ts`, increment `db.version(N)` and include all existing stores plus `.upgrade(...)` if backfilling fields. Never edit past version blocks.
