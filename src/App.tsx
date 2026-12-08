import { useCallback, useEffect, useState } from 'react';
import { NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity, Boxes, Building, ChartNoAxesCombined, ChevronLeft, ChevronRight, ClipboardCheck,
  ClipboardList, Database, FileSpreadsheet, FileText, FileUp, FolderOpen, Keyboard, Landmark, LayoutDashboard,
  Menu, Package, RotateCcw, Settings, ShoppingCart, Snowflake, Truck, UserCheck, Users, WifiOff, X, Wallet,
} from 'lucide-react';
import { formatKeyCombo, getSavedShortcuts, loadShortcutsFromDb, type ShortcutBinding } from './shortcuts';
import { getSavedThemeConfig, saveThemeConfig, THEME_PRESETS, type ThemePresetId } from './theme';
import Dashboard from './pages/Dashboard';
import Inventory from './pages/Inventory';
import Customers from './pages/Customers';
import Sales from './pages/Sales';
import Purchases from './pages/Purchases';
import Suppliers from './pages/Suppliers';
import Reports from './pages/Reports';
import SettingsPage from './pages/Settings';
import Quotations from './pages/Quotations';
import Credit from './pages/Credit';
import Bank from './pages/Bank';
import GST from './pages/GST';
import Documents from './pages/Documents';
import VendorImport from './pages/VendorImport';
import PurchaseOrders from './pages/PurchaseOrders';
import Returns from './pages/Returns';
import Warehouses from './pages/Warehouses';
import ColdChain from './pages/ColdChain';
import UsersPage from './pages/Users';
import Masters from './pages/Masters';
import SplashScreen from './components/SplashScreen';
import './App.css';

const navigation = [
  { title: 'OVERVIEW', items: [{ to: '/', label: 'Dashboard', icon: LayoutDashboard }] },
  {
    title: 'OPERATIONS',
    items: [
      { to: '/sales', label: 'Sales & billing', icon: ShoppingCart },
      { to: '/purchases', label: 'Purchases', icon: Truck },
      { to: '/purchase-orders', label: 'PO & GRN', icon: ClipboardCheck },
      { to: '/vendor-import', label: 'Vendor import (AI)', icon: FileUp },
      { to: '/inventory', label: 'Inventory', icon: Package },
      { to: '/quotations', label: 'Quotations', icon: FileText },
      { to: '/returns', label: 'Returns & damage', icon: RotateCcw },
    ],
  },
  {
    title: 'WAREHOUSE & VET',
    items: [
      { to: '/warehouses', label: 'Godowns & barcodes', icon: Building },
      { to: '/cold-chain', label: 'Cold-chain & recalls', icon: Snowflake },
    ],
  },
  {
    title: 'DIRECTORY',
    items: [
      { to: '/customers', label: 'Customers', icon: Users },
      { to: '/suppliers', label: 'Suppliers', icon: Boxes },
      { to: '/masters', label: 'Central masters', icon: Database },
      { to: '/users', label: 'Users & audit logs', icon: UserCheck },
    ],
  },
  {
    title: 'FINANCE',
    items: [
      { to: '/credit', label: 'Credit management', icon: Wallet },
      { to: '/bank', label: 'Bank & payments', icon: Landmark },
      { to: '/gst', label: 'GST reports', icon: FileSpreadsheet },
    ],
  },
  {
    title: 'INSIGHTS',
    items: [
      { to: '/reports', label: 'Reports', icon: ChartNoAxesCombined },
      { to: '/documents', label: 'Documents', icon: FolderOpen },
    ],
  },
];

const titles: Record<string, string> = {
  '/': 'Dashboard',
  '/sales': 'Sales & billing',
  '/purchases': 'Purchases',
  '/purchase-orders': 'Purchase Orders & GRN',
  '/vendor-import': 'Universal Vendor Import',
  '/inventory': 'Inventory',
  '/quotations': 'Quotations',
  '/returns': 'Returns & Damaged Stock',
  '/warehouses': 'Warehouses & Barcode Labels',
  '/cold-chain': 'Cold-Chain & Product Recalls',
  '/customers': 'Customers',
  '/suppliers': 'Suppliers',
  '/masters': 'Centralized Master Management',
  '/users': 'Users, Roles & Audit Logs',
  '/credit': 'Credit management',
  '/bank': 'Bank & payments',
  '/gst': 'GST reports',
  '/reports': 'Reports',
  '/documents': 'Documents',
  '/settings': 'Settings',
};

function App() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [shortcutHelpOpen, setShortcutHelpOpen] = useState(false);
  const [shortcuts, setShortcuts] = useState<ShortcutBinding[]>(getSavedShortcuts);
  const [activeTheme, setActiveTheme] = useState<ThemePresetId>(() => getSavedThemeConfig().preset);
  const [showSplash, setShowSplash] = useState(true);
  const handleSplashComplete = useCallback(() => setShowSplash(false), []);
  const location = useLocation();
  const navigate = useNavigate();
  const [offline, setOffline] = useState(typeof navigator !== 'undefined' && !navigator.onLine);

  useEffect(() => {
    void loadShortcutsFromDb().then(setShortcuts);
    const reloadShortcuts = () => setShortcuts(getSavedShortcuts());
    window.addEventListener('medledger-shortcuts-updated', reloadShortcuts);
    return () => window.removeEventListener('medledger-shortcuts-updated', reloadShortcuts);
  }, []);

  useEffect(() => {
    const updateConnection = () => setOffline(!navigator.onLine);
    const onShortcut = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSidebarOpen(false);
        setShortcutHelpOpen(false);
        return;
      }
      const combo = formatKeyCombo(event);
      if (!combo) return;
      if (combo === 'F2') { event.preventDefault(); navigate('/sales'); return; }
      if (combo === 'F3') { event.preventDefault(); navigate('/purchases'); return; }
      if (combo === 'F4') { event.preventDefault(); navigate('/inventory'); return; }
      const inInput = event.target instanceof HTMLElement && !!event.target.closest('input, select, textarea, [contenteditable="true"]');
      const match = shortcuts.find((s) => s.keys.toLowerCase() === combo.toLowerCase());
      if (!match) return;

      // Allow Ctrl+S / Ctrl+P even inside inputs; block single/Alt shortcuts when typing unless it's Ctrl+Shift+C
      if (inInput && !combo.startsWith('Ctrl+')) return;

      event.preventDefault();
      if (match.route) {
        navigate(match.route);
        return;
      }
      if (match.id === 'act_help') {
        setShortcutHelpOpen((v) => !v);
      } else if (match.id === 'act_print') {
        window.print();
      } else if (match.id === 'act_search') {
        document.querySelector<HTMLInputElement>('.search-wrap input')?.focus();
      } else if (match.id === 'act_save') {
        document.querySelector<HTMLButtonElement>('.modal form button[type="submit"], .route-content form button[type="submit"]')?.click();
      } else if (match.id === 'act_new') {
        document.querySelector<HTMLButtonElement>('.page-heading .btn-primary')?.click();
      } else if (match.id === 'act_clear') {
        document.querySelector<HTMLFormElement>('.route-content form')?.reset();
      }
    };
    window.addEventListener('online', updateConnection);
    window.addEventListener('offline', updateConnection);
    window.addEventListener('keydown', onShortcut);
    return () => {
      window.removeEventListener('online', updateConnection);
      window.removeEventListener('offline', updateConnection);
      window.removeEventListener('keydown', onShortcut);
    };
  }, [navigate, shortcuts]);

  return (
    <>
      {showSplash && <SplashScreen onComplete={handleSplashComplete} />}
      <div className={`app-shell${collapsed ? ' sidebar-collapsed' : ''}`}>
      {sidebarOpen && <button className="sidebar-backdrop" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />}
      <aside className={`sidebar${sidebarOpen ? ' sidebar-open' : ''}`}>
        <div className="brand">
          <img src="./logo.svg" alt="Mass Drugs Supplier" style={{ width: 38, height: 38, borderRadius: '50%', background: '#fff', padding: 2, objectFit: 'contain', flexShrink: 0 }} />
          <div className="brand-copy"><strong>Mass Drugs Supplier</strong><span>VETERINARY SUITE</span></div>
          <button className="icon-button mobile-close" aria-label="Close navigation" onClick={() => setSidebarOpen(false)}><X size={18} /></button>
        </div>
        <div className="workspace-badge"><span className="workspace-dot" /> Local workspace</div>
        <nav className="sidebar-nav" aria-label="Main navigation">
          {navigation.map((group) => (
            <section className="nav-group" key={group.title}>
              <p className="nav-heading">{group.title}</p>
              {group.items.map(({ to, label, icon: Icon }) => (
                <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`} onClick={() => setSidebarOpen(false)}>
                  <Icon size={18} strokeWidth={1.9} /><span>{label}</span>
                  {to === '/sales' && <span className="nav-shortcut">F2</span>}
                  {to === '/purchases' && <span className="nav-shortcut">F3</span>}
                  {to === '/inventory' && <span className="nav-shortcut">F4</span>}
                </NavLink>
              ))}
            </section>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <NavLink to="/settings" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`} onClick={() => setSidebarOpen(false)}>
            <Settings size={18} /><span>Settings & backup</span>
          </NavLink>
          <div className="offline-card">
            {offline ? <WifiOff size={17} /> : <Activity size={17} />}
            <div><strong>{offline ? 'Working offline' : 'Offline ready'}</strong><span>Your data stays on this device</span></div>
            <span className="status-dot" />
          </div>
          <button className="collapse-button" onClick={() => setCollapsed(!collapsed)} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
            {collapsed ? <ChevronRight size={17} /> : <ChevronLeft size={17} />}<span>Collapse menu</span>
          </button>
        </div>
      </aside>

      <main className="main-panel">
        <header className="topbar">
          <div className="topbar-title">
            <button className="icon-button mobile-menu" aria-label="Open navigation" onClick={() => setSidebarOpen(true)}><Menu size={20} /></button>
            <div><span className="eyebrow">MASS DRUG SUPPLIERS / WORKSPACE</span><h1>{titles[location.pathname] ?? 'Workspace'}</h1></div>
          </div>
          <div className="topbar-right">
            <span className="topbar-powered-by">Powered by <strong>Nexus Infotech</strong></span>
            <div style={{ display: 'inline-flex', gap: 4, background: 'var(--surface-soft)', padding: 3, borderRadius: 8, border: '1px solid var(--line)' }}>
              {(['light', 'pink', 'dark'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setActiveTheme(t);
                    void saveThemeConfig({ preset: t, colors: { ...THEME_PRESETS[t].colors } });
                  }}
                  style={{
                    border: 0,
                    borderRadius: 6,
                    padding: '4px 9px',
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: 'pointer',
                    background: activeTheme === t ? 'var(--btn-bg, var(--green))' : 'transparent',
                    color: activeTheme === t ? 'var(--btn-text, #fff)' : 'var(--ink)',
                  }}
                >
                  {t === 'light' ? 'Light' : t === 'pink' ? 'Pink' : 'Dark'}
                </button>
              ))}
            </div>
            <button type="button" className="icon-button" title="Keyboard shortcuts (?)" onClick={() => setShortcutHelpOpen(true)}>
              <Keyboard size={16} />
            </button>
            <span className={`connection-pill${offline ? ' is-offline' : ''}`}><span />{offline ? 'Offline mode' : 'Local & secure'}</span>
            <div className="avatar">M</div>
          </div>
        </header>
        <div className="route-content">
          <AccessibleControls />
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/sales" element={<Sales />} />
            <Route path="/purchases" element={<Purchases />} />
            <Route path="/purchase-orders" element={<PurchaseOrders />} />
            <Route path="/vendor-import" element={<VendorImport />} />
            <Route path="/inventory" element={<Inventory />} />
            <Route path="/quotations" element={<Quotations />} />
            <Route path="/returns" element={<Returns />} />
            <Route path="/warehouses" element={<Warehouses />} />
            <Route path="/cold-chain" element={<ColdChain />} />
            <Route path="/customers" element={<Customers />} />
            <Route path="/suppliers" element={<Suppliers />} />
            <Route path="/masters" element={<Masters />} />
            <Route path="/users" element={<UsersPage />} />
            <Route path="/credit" element={<Credit />} />
            <Route path="/bank" element={<Bank />} />
            <Route path="/gst" element={<GST />} />
            <Route path="/reports" element={<Reports />} />
            <Route path="/documents" element={<Documents />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<div className="empty-state"><ClipboardList size={28} /><h2>Page not found</h2><p>Choose a section from the navigation.</p></div>} />
          </Routes>
        </div>
        <footer className="app-footer"><span>Mass Drug Suppliers</span><span>v1.0 · Offline-first workspace</span></footer>
      </main>
      {shortcutHelpOpen && (
        <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setShortcutHelpOpen(false); }}>
          <div className="modal">
            <div className="modal-header">
              <div><h2>Keyboard Shortcuts</h2><p>Customize these anytime in Settings → Keyboard Shortcut Manager.</p></div>
              <button className="icon-button" onClick={() => setShortcutHelpOpen(false)} aria-label="Close">×</button>
            </div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>Action</th><th>Shortcut</th></tr></thead>
                <tbody>
                  {shortcuts.filter((s) => s.keys).map((s) => (
                    <tr key={s.id}><td>{s.label}</td><td><kbd>{s.keys}</kbd></td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
    </>
  );
}

function AccessibleControls() {
  useEffect(() => {
    const root = document.querySelector('.app-shell');
    if (!root) return;
    let fieldId = 0;
    let activeModal: HTMLElement | null = null;
    let previousFocus: HTMLElement | null = null;
    const enhance = () => {
      root.querySelectorAll<HTMLElement>('.form-group').forEach((group) => {
        const label = group.querySelector<HTMLLabelElement>('.form-label');
        const field = group.querySelector<HTMLElement>('.form-control');
        if (label && field) {
          if (!field.id) field.id = `medledger-field-${++fieldId}`;
          label.htmlFor = field.id;
          if (!field.title) field.title = label.textContent?.trim().replace(/\s+/g, ' ') ?? '';
          const hint = group.querySelector<HTMLElement>('.field-hint');
          if (hint) {
            hint.id ||= `${field.id}-hint`;
            field.setAttribute('aria-describedby', hint.id);
          }
        }
      });
      root.querySelectorAll<HTMLElement>('input:not([title]), select:not([title]), textarea:not([title])').forEach((field) => {
        const label = field.closest('label')?.textContent?.trim().replace(/\s+/g, ' ');
        const hint = field.getAttribute('aria-label') || field.getAttribute('placeholder') || label;
        if (hint) field.title = hint;
      });
      root.querySelectorAll<HTMLButtonElement>('button:not([title])').forEach((button) => {
        button.title = button.getAttribute('aria-label') || button.textContent?.trim().replace(/\s+/g, ' ') || 'Activate';
      });
      root.querySelectorAll<HTMLAnchorElement>('a:not([title])').forEach((link) => {
        link.title = link.textContent?.trim().replace(/\s+/g, ' ') || 'Open page';
      });
      root.querySelectorAll<HTMLElement>('.notice-error:not([role])').forEach((notice) => {
        notice.setAttribute('role', 'alert');
        notice.setAttribute('aria-live', 'assertive');
      });
      root.querySelectorAll<HTMLElement>('.notice-info:not([role])').forEach((notice) => {
        notice.setAttribute('role', 'status');
        notice.setAttribute('aria-live', 'polite');
      });
      const modal = root.querySelector<HTMLElement>('.modal-backdrop .modal');
      if (modal && modal !== activeModal) {
        activeModal = modal;
        previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        const heading = modal.querySelector<HTMLElement>('.modal-header h2');
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        if (heading) {
          heading.id ||= `medledger-dialog-${++fieldId}`;
          modal.setAttribute('aria-labelledby', heading.id);
        }
        const firstField = modal.querySelector<HTMLElement>('input:not([type="hidden"]):not(:disabled), select:not(:disabled), textarea:not(:disabled)');
        (firstField ?? modal.querySelector<HTMLElement>('button'))?.focus();
      } else if (!modal && activeModal) {
        activeModal = null;
        if (previousFocus?.isConnected) previousFocus.focus();
        previousFocus = null;
      }
    };
    enhance();
    const observer = new MutationObserver(enhance);
    observer.observe(root, { childList: true, subtree: true });
    const trapModalFocus = (event: KeyboardEvent) => {
      if (!activeModal) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        activeModal.querySelector<HTMLButtonElement>('button[aria-label="Close"]')?.click();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = Array.from(activeModal.querySelectorAll<HTMLElement>('a[href], button:not(:disabled), input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'));
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', trapModalFocus);
    return () => { observer.disconnect(); document.removeEventListener('keydown', trapModalFocus); };
  }, []);
  return null;
}

export default App;
