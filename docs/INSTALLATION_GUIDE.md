# Installation Guide — Mass Drug Suppliers

## 1. Prerequisites

- **Node.js** (v18+ or v20+ LTS recommended) and **npm**
- A modern Chromium, Edge, or Firefox browser (for IndexedDB and Service Worker support)
- Optional: **XAMPP** (Apache) if hosting the built `dist/` bundle under `htdocs`

## 2. Local Development Setup

1. Clone or open the repository directory:
   ```powershell
   cd c:\xampp\htdocs\medicine-wholesale-app
   ```
2. Install dependencies:
   ```powershell
   npm install
   ```
3. (Optional) Copy `.env.example` to `.env` if you wish to document local environment variables:
   ```powershell
   copy .env.example .env
   ```
4. Start the Vite development server:
   ```powershell
   npm run dev
   ```
5. Open the local URL shown in the terminal (typically `http://localhost:5173`).

## 3. Production Build & Offline Desktop Launch

1. Build the production bundle into `dist/`:
   ```powershell
   npm run build
   ```
2. Launch using the included Windows batch script:
   - Double-click `launch-mass-drug-supplier.bat` (or `Mass-Drugs-Supplier.vbs` for silent launch).
   - This runs `npx vite preview --host 127.0.0.1 --port 4173 --strictPort` and opens `http://localhost:4173/`.
   - You can also run `install-desktop-shortcut.bat` to create a Windows Desktop shortcut.

## 4. XAMPP / Apache Deployment

1. Run `npm run build`.
2. Copy the contents of `dist/` into your XAMPP `htdocs` subfolder (e.g., `C:\xampp\htdocs\mass-drug-suppliers\`).
3. Ensure Apache is running in XAMPP Control Panel.
4. Open `http://localhost/mass-drug-suppliers/` in your browser.
5. Visit the URL once while online (or on localhost) so `sw.js` caches the app shell for offline use.
