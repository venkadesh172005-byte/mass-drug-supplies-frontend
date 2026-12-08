import { useRef, useState } from 'react';
import {
  Download, Eye, HardDrive, Keyboard, Palette, Printer, RotateCcw,
  Save, ShieldCheck, Upload,
} from 'lucide-react';
import db, {
  type BankAccount, type Batch, type CreditEntry, type Customer, type Medicine,
  type MedicineVariation, type PaymentEntry, type PriceHistory, type Purchase,
  type PurchaseItem, type Quotation, type QuotationItem, type Sale, type SaleItem,
  type StockLedger, type Supplier,
} from '../db';
import {
  DEFAULT_SHORTCUTS, formatKeyCombo, getSavedShortcuts, saveShortcuts, type ShortcutBinding,
} from '../shortcuts';
import {
  applyThemeColors, getSavedThemeConfig, saveThemeConfig, THEME_PRESETS,
  type ThemeColors, type ThemePresetId,
} from '../theme';
import { generateEmptyBillPDF } from '../pdf';
import { downloadJson, getBillingSettings, saveBillingSettings, today, type BillingSettings } from '../utils';

interface CompanyProfile { name: string; address: string; phone: string; gstin: string; license: string; footer: string; }
interface AppBackup {
  format: 'medledger-backup';
  version: 1;
  exportedAt: string;
  medicines: Medicine[];
  medicineVariations?: MedicineVariation[];
  customers: Customer[];
  suppliers: Supplier[];
  batches: Batch[];
  stockLedger: StockLedger[];
  purchases: Purchase[];
  purchaseItems: PurchaseItem[];
  sales: Sale[];
  saleItems: SaleItem[];
  priceHistory: PriceHistory[];
  payments: PaymentEntry[];
  quotations?: Quotation[];
  quotationItems?: QuotationItem[];
  creditLedger?: CreditEntry[];
  bankAccounts?: BankAccount[];
}

const PROFILE_KEY = 'medledger.company-profile';
const defaultProfile: CompanyProfile = {
  name: 'MASS DRUGS SUPPLIER',
  address: '18/9, Thiruvalluvar Street,\nAriyappampalayam, Sathyamangalam - 638 402',
  phone: '81229 39594, 88834 17774',
  gstin: '33BSLPS7412L1ZA',
  license: 'TN/EDE/20B/00602, TN/EDE/21B/00602',
  footer: 'E&OE • Subject to Sathyamangalam Jurisdiction • Check Batch No. on delivery.',
};

const readProfile = (): CompanyProfile => {
  const saved = localStorage.getItem(PROFILE_KEY);
  if (!saved) return defaultProfile;
  try { return { ...defaultProfile, ...JSON.parse(saved) as Partial<CompanyProfile> }; }
  catch { return defaultProfile; }
};

function readRows<T extends object>(value: unknown, table: string, requiredFields: string[]): T[] {
  if (!Array.isArray(value) || !value.every((row) => row !== null && typeof row === 'object' && !Array.isArray(row))) {
    throw new Error(`The backup's ${table} section is missing or invalid.`);
  }
  for (const [index, row] of value.entries()) {
    const record = row as Record<string, unknown>;
    if (requiredFields.some((field) => !(field in record))) throw new Error(`The backup's ${table} row ${index + 1} is incomplete.`);
  }
  return value as T[];
}

const COLOR_FIELDS: { key: keyof ThemeColors; label: string }[] = [
  { key: 'primary', label: 'Primary Color' },
  { key: 'secondary', label: 'Secondary Color' },
  { key: 'accent', label: 'Accent Color' },
  { key: 'background', label: 'Background Color' },
  { key: 'sidebar', label: 'Sidebar Color' },
  { key: 'header', label: 'Header Color' },
  { key: 'button', label: 'Button Color' },
  { key: 'buttonText', label: 'Button Text Color' },
  { key: 'cardBackground', label: 'Card Background' },
  { key: 'tableHeader', label: 'Table Header Color' },
  { key: 'tableRow', label: 'Table Row Color' },
  { key: 'text', label: 'Text Color' },
  { key: 'border', label: 'Border Color' },
  { key: 'hover', label: 'Hover Color' },
  { key: 'activeMenu', label: 'Active Menu Color' },
];

export default function SettingsPage() {
  const [profile, setProfile] = useState(readProfile);
  const [billing, setBilling] = useState<BillingSettings>(getBillingSettings);
  const [themeConfig, setThemeConfig] = useState(getSavedThemeConfig);
  const [shortcuts, setShortcuts] = useState<ShortcutBinding[]>(getSavedShortcuts);
  const [shortcutSearch, setShortcutSearch] = useState('');
  const [capturingId, setCapturingId] = useState<string | null>(null);
  const [autoBackupFreq, setAutoBackupFreq] = useState(() => localStorage.getItem('medledger.auto-backup') || 'daily');
  const [backupHistory, setBackupHistory] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem('medledger.backup-history') || '[]') as string[]; }
    catch { return []; }
  });

  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showEmptyPreview, setShowEmptyPreview] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const selectPreset = async (presetId: Exclude<ThemePresetId, 'custom'>) => {
    const next = { preset: presetId, colors: { ...THEME_PRESETS[presetId].colors } };
    setThemeConfig(next);
    await saveThemeConfig(next);
    setMessage(`${THEME_PRESETS[presetId].label} applied and saved.`);
    setError('');
  };

  const previewCustomColor = (key: keyof ThemeColors, value: string) => {
    const nextColors = { ...themeConfig.colors, [key]: value };
    setThemeConfig({ preset: 'custom', colors: nextColors });
    applyThemeColors(nextColors, 'custom');
  };

  const saveCustomTheme = async () => {
    await saveThemeConfig(themeConfig);
    setMessage('Custom colors saved to database and applied globally.');
    setError('');
  };

  const restoreDefaultPinkTheme = async () => {
    await selectPreset('pink');
  };

  const handleShortcutKeyDown = async (id: string, e: React.KeyboardEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const combo = formatKeyCombo(e.nativeEvent);
    if (!combo) return;

    const conflict = shortcuts.find((s) => s.id !== id && s.keys.toLowerCase() === combo.toLowerCase());
    if (conflict) {
      setError(`Shortcut "${combo}" is already assigned to "${conflict.label}". Choose a different key.`);
      setCapturingId(null);
      return;
    }

    const updated = shortcuts.map((s) => (s.id === id ? { ...s, keys: combo } : s));
    setShortcuts(updated);
    await saveShortcuts(updated);
    window.dispatchEvent(new CustomEvent('medledger-shortcuts-updated'));
    setCapturingId(null);
    setError('');
    setMessage(`Shortcut updated to ${combo}.`);
  };

  const removeShortcut = async (id: string) => {
    const updated = shortcuts.map((s) => (s.id === id ? { ...s, keys: '' } : s));
    setShortcuts(updated);
    await saveShortcuts(updated);
    window.dispatchEvent(new CustomEvent('medledger-shortcuts-updated'));
  };

  const resetShortcuts = async () => {
    const defaults = DEFAULT_SHORTCUTS.map((s) => ({ ...s }));
    setShortcuts(defaults);
    await saveShortcuts(defaults);
    window.dispatchEvent(new CustomEvent('medledger-shortcuts-updated'));
    setMessage('Keyboard shortcuts restored to defaults.');
  };

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    if (!profile.name.trim()) { setError('Business name is required for invoices.'); return; }
    try { localStorage.setItem(PROFILE_KEY, JSON.stringify(profile)); setMessage('Business and invoice details saved.'); setError(''); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save your settings.'); }
  };

  const saveBilling = (event: React.FormEvent) => {
    event.preventDefault();
    try {
      localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
      saveBillingSettings(billing);
      setMessage('All bill settings, D.L. numbers, headers & footers saved. Existing invoices remain unchanged.');
      setError('');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save billing preferences.'); }
  };

  const downloadEmptyBill = async () => {
    // Save current edits first so the empty PDF reflects what the user just typed
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
    saveBillingSettings(billing);
    const doc = await generateEmptyBillPDF();
    doc.save(`empty-tax-invoice-${today()}.pdf`);
    setMessage('Empty Tax Invoice PDF downloaded.');
  };

  const exportBackup = async () => {
    setBusy(true); setError('');
    try {
      const backup: AppBackup = {
        format: 'medledger-backup', version: 1, exportedAt: new Date().toISOString(),
        medicines: await db.medicines.toArray(),
        medicineVariations: await db.medicineVariations.toArray(),
        customers: await db.customers.toArray(),
        suppliers: await db.suppliers.toArray(),
        batches: await db.batches.toArray(),
        stockLedger: await db.stockLedger.toArray(),
        purchases: await db.purchases.toArray(),
        purchaseItems: await db.purchaseItems.toArray(),
        sales: await db.sales.toArray(),
        saleItems: await db.saleItems.toArray(),
        priceHistory: await db.priceHistory.toArray(),
        payments: await db.payments.toArray(),
        quotations: await db.quotations.toArray(),
        quotationItems: await db.quotationItems.toArray(),
        creditLedger: await db.creditLedger.toArray(),
        bankAccounts: await db.bankAccounts.toArray(),
      };
      downloadJson(`medledger-backup-${today()}.json`, backup);
      const entry = `${new Date().toLocaleString()} — Manual Backup (${backup.sales.length} invoices, ${backup.medicines.length} medicines)`;
      const nextHist = [entry, ...backupHistory].slice(0, 10);
      setBackupHistory(nextHist);
      localStorage.setItem('medledger.backup-history', JSON.stringify(nextHist));
      setMessage('Full workspace backup downloaded and logged.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not export a backup.'); }
    finally { setBusy(false); }
  };

  const restoreBackup = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!window.confirm('Restoring replaces all medicines, contacts, invoices and stock on this device. Export a backup first if needed. Continue?')) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const parsed: unknown = JSON.parse(await file.text());
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('This file is not a valid MedLedger backup.');
      const source = parsed as Record<string, unknown>;
      if (source.format !== 'medledger-backup' || source.version !== 1) throw new Error('Unsupported backup format or version.');
      const restored: AppBackup = {
        format: 'medledger-backup', version: 1, exportedAt: typeof source.exportedAt === 'string' ? source.exportedAt : new Date().toISOString(),
        medicines: readRows<Medicine>(source.medicines, 'medicines', ['name', 'status']),
        medicineVariations: source.medicineVariations === undefined ? [] : readRows<MedicineVariation>(source.medicineVariations, 'medicine variations', ['medicine_id', 'variation_name']),
        customers: readRows<Customer>(source.customers, 'customers', ['name', 'status']),
        suppliers: readRows<Supplier>(source.suppliers, 'suppliers', ['name', 'status']),
        batches: readRows<Batch>(source.batches, 'batches', ['medicine_id', 'batch_number', 'available_qty']),
        stockLedger: readRows<StockLedger>(source.stockLedger, 'stock ledger', ['date', 'medicine_id', 'transaction_type']),
        purchases: readRows<Purchase>(source.purchases, 'purchases', ['invoice_number', 'supplier_id', 'total_amount']),
        purchaseItems: readRows<PurchaseItem>(source.purchaseItems, 'purchase items', ['purchase_id', 'medicine_id', 'qty']),
        sales: readRows<Sale>(source.sales, 'sales', ['invoice_number', 'customer_id', 'total_amount']),
        saleItems: readRows<SaleItem>(source.saleItems, 'sale items', ['sale_id', 'medicine_id', 'qty']),
        priceHistory: readRows<PriceHistory>(source.priceHistory, 'price history', ['customer_id', 'medicine_id', 'selling_price']),
        payments: source.payments === undefined ? [] : readRows<PaymentEntry>(source.payments, 'payments', ['reference_type', 'reference_id', 'party_id', 'date', 'amount']),
        quotations: source.quotations === undefined ? [] : readRows<Quotation>(source.quotations, 'quotations', ['quotation_number', 'customer_id']),
        quotationItems: source.quotationItems === undefined ? [] : readRows<QuotationItem>(source.quotationItems, 'quotation items', ['quotation_id', 'medicine_id']),
        creditLedger: source.creditLedger === undefined ? [] : readRows<CreditEntry>(source.creditLedger, 'credit ledger', ['customer_id', 'date']),
        bankAccounts: source.bankAccounts === undefined ? [] : readRows<BankAccount>(source.bankAccounts, 'bank accounts', ['account_name', 'bank_name']),
      };
      await db.transaction('rw', [db.medicines, db.medicineVariations, db.customers, db.suppliers, db.batches, db.stockLedger, db.purchases, db.purchaseItems, db.sales, db.saleItems, db.priceHistory, db.payments, db.quotations, db.quotationItems, db.creditLedger, db.bankAccounts], async () => {
        await db.medicines.clear(); await db.medicineVariations.clear(); await db.customers.clear(); await db.suppliers.clear();
        await db.batches.clear(); await db.stockLedger.clear(); await db.purchases.clear();
        await db.purchaseItems.clear(); await db.sales.clear(); await db.saleItems.clear(); await db.priceHistory.clear();
        await db.payments.clear(); await db.quotations.clear(); await db.quotationItems.clear(); await db.creditLedger.clear(); await db.bankAccounts.clear();
        await db.medicines.bulkPut(restored.medicines);
        if (restored.medicineVariations?.length) await db.medicineVariations.bulkPut(restored.medicineVariations);
        await db.customers.bulkPut(restored.customers);
        await db.suppliers.bulkPut(restored.suppliers); await db.batches.bulkPut(restored.batches);
        await db.stockLedger.bulkPut(restored.stockLedger); await db.purchases.bulkPut(restored.purchases);
        await db.purchaseItems.bulkPut(restored.purchaseItems); await db.sales.bulkPut(restored.sales);
        await db.saleItems.bulkPut(restored.saleItems); await db.priceHistory.bulkPut(restored.priceHistory);
        await db.payments.bulkPut(restored.payments);
        if (restored.quotations?.length) await db.quotations.bulkPut(restored.quotations);
        if (restored.quotationItems?.length) await db.quotationItems.bulkPut(restored.quotationItems);
        if (restored.creditLedger?.length) await db.creditLedger.bulkPut(restored.creditLedger);
        if (restored.bankAccounts?.length) await db.bankAccounts.bulkPut(restored.bankAccounts);
      });
      setMessage('Workspace restored successfully.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not restore this backup.'); }
    finally { setBusy(false); }
  };

  const filteredShortcuts = shortcuts.filter((s) =>
    !shortcutSearch.trim() || [s.label, s.keys, s.category].some((v) => v.toLowerCase().includes(shortcutSearch.toLowerCase()))
  );

  return (
    <div className="page settings-page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">WORKSPACE PREFERENCES</span>
          <h2>Settings, Themes &amp; Shortcuts</h2>
          <p>Customize colors, keyboard shortcuts, billing formats, and offline database backups.</p>
        </div>
      </div>

      {message && <div className="notice notice-info settings-message"><ShieldCheck size={16} />{message}</div>}
      {error && <div className="notice notice-error settings-message">{error}</div>}

      {/* Theme Presets & 15-Color Customization Panel */}
      <section className="card" style={{ padding: 20, marginBottom: 20 }}>
        <div className="card-heading" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h3><Palette size={17} style={{ verticalAlign: 'middle', marginRight: 6 }} />Theme Presets &amp; Advanced Color Customization</h3>
            <p>Choose a ready-made preset or customize all 15 application colors with live preview.</p>
          </div>
          <div className="toolbar">
            <button type="button" className="btn btn-outline" onClick={() => void restoreDefaultPinkTheme()}><RotateCcw size={14} /> Restore Default Pink</button>
            <button type="button" className="btn btn-primary" onClick={() => void saveCustomTheme()}><Save size={14} /> Save Custom Theme</button>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
          {(Object.keys(THEME_PRESETS) as Exclude<ThemePresetId, 'custom'>[]).map((presetKey) => (
            <button
              key={presetKey}
              type="button"
              className={`btn ${themeConfig.preset === presetKey ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => void selectPreset(presetKey)}
            >
              <span style={{ width: 12, height: 12, borderRadius: '50%', background: THEME_PRESETS[presetKey].colors.primary, border: '1px solid #fff' }} />
              {THEME_PRESETS[presetKey].label}
            </button>
          ))}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: 12 }}>
          {COLOR_FIELDS.map(({ key, label }) => (
            <div key={key} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 10px', border: '1px solid var(--line)', borderRadius: 8 }}>
              <label style={{ fontSize: 12, fontWeight: 600 }}>{label}</label>
              <input
                type="color"
                value={themeConfig.colors[key]}
                onChange={(e) => previewCustomColor(key, e.target.value)}
                style={{ width: 34, height: 26, border: 0, background: 'transparent', cursor: 'pointer' }}
              />
            </div>
          ))}
        </div>
      </section>

      {/* Keyboard Shortcut Management */}
      <section className="card" style={{ padding: 20, marginBottom: 20 }}>
        <div className="card-heading" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h3><Keyboard size={17} style={{ verticalAlign: 'middle', marginRight: 6 }} />Keyboard Shortcut Manager</h3>
            <p>Click "Change" and press any key combination. Duplicate conflicts are blocked automatically.</p>
          </div>
          <div className="toolbar">
            <input className="form-control" style={{ width: 200 }} placeholder="Search shortcuts..." value={shortcutSearch} onChange={(e) => setShortcutSearch(e.target.value)} />
            <button type="button" className="btn btn-outline" onClick={() => void resetShortcuts()}><RotateCcw size={14} /> Restore Defaults</button>
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Action</th><th>Category</th><th>Current Shortcut</th><th>Actions</th></tr></thead>
            <tbody>
              {filteredShortcuts.map((s) => (
                <tr key={s.id}>
                  <td className="table-primary">{s.label}</td>
                  <td><span className="pill">{s.category}</span></td>
                  <td>
                    {capturingId === s.id ? (
                      <input
                        autoFocus
                        readOnly
                        className="form-control"
                        style={{ width: 170 }}
                        value="Press key combo..."
                        onKeyDown={(e) => void handleShortcutKeyDown(s.id, e)}
                        onBlur={() => setCapturingId(null)}
                      />
                    ) : (
                      <kbd>{s.keys || 'Unassigned'}</kbd>
                    )}
                  </td>
                  <td>
                    <div className="table-actions">
                      <button type="button" className="btn btn-outline" style={{ minHeight: 28, padding: '0 8px', fontSize: 11 }} onClick={() => setCapturingId(s.id)}>Change</button>
                      {s.keys && (
                        <button type="button" className="btn btn-quiet" style={{ minHeight: 28, padding: '0 8px', fontSize: 11 }} onClick={() => void removeShortcut(s.id)}>Remove</button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="settings-layout">
        <section className="card settings-card">
          <div className="card-heading"><div><h3>Business &amp; invoice details</h3><p>Printed on customer invoices and receipts.</p></div></div>
          <form onSubmit={save}>
            <div className="form-grid">
              <div className="form-group"><label className="form-label">Business name *</label><input required className="form-control" value={profile.name} onChange={(event) => setProfile({ ...profile, name: event.target.value })} /></div>
              <div className="form-group"><label className="form-label">Phone</label><input className="form-control" value={profile.phone} onChange={(event) => setProfile({ ...profile, phone: event.target.value })} /></div>
              <div className="form-group"><label className="form-label">GSTIN</label><input className="form-control" value={profile.gstin} onChange={(event) => setProfile({ ...profile, gstin: event.target.value.toUpperCase() })} /></div>
              <div className="form-group"><label className="form-label">Drug license number</label><input className="form-control" value={profile.license} onChange={(event) => setProfile({ ...profile, license: event.target.value })} /></div>
              <div className="form-group" style={{ gridColumn: '1 / -1' }}><label className="form-label">Business address</label><textarea rows={3} className="form-control" value={profile.address} onChange={(event) => setProfile({ ...profile, address: event.target.value })} /></div>
              <div className="form-group" style={{ gridColumn: '1 / -1' }}><label className="form-label">Invoice footer message</label><input className="form-control" value={profile.footer} onChange={(event) => setProfile({ ...profile, footer: event.target.value })} /></div>
            </div>
            <div className="form-actions"><button className="btn btn-primary"><Save size={14} /> Save business details</button></div>
          </form>
        </section>

        <section className="card settings-card" style={{ gridColumn: '1 / -1' }}>
          <div className="card-heading" style={{ flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h3>Complete Bill Settings (Edit Everything on Your Tax Invoice)</h3>
              <p>Edit firm name, D.L. numbers (20B &amp; 21B), GSTIN, address, headers, columns, blank rows, footers &amp; download an empty bill preview.</p>
            </div>
            <div className="toolbar">
              <button type="button" className="btn btn-outline" onClick={() => setShowEmptyPreview(!showEmptyPreview)}>
                <Eye size={14} /> {showEmptyPreview ? 'Hide Empty Bill Preview' : 'Preview Empty Bill'}
              </button>
              <button type="button" className="btn btn-primary" onClick={() => void downloadEmptyBill()}>
                <Download size={14} /> Download Empty Bill PDF
              </button>
            </div>
          </div>
          <form onSubmit={saveBilling}>
            <div className="form-grid form-grid-3">
              <div className="form-group"><label className="form-label">Firm / Business Name *</label><input required className="form-control" value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} /></div>
              <div className="form-group"><label className="form-label">GSTIN</label><input className="form-control" value={profile.gstin} onChange={(e) => setProfile({ ...profile, gstin: e.target.value.toUpperCase() })} /></div>
              <div className="form-group"><label className="form-label">Mobile / Phone</label><input className="form-control" value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} /></div>
              <div className="form-group"><label className="form-label">D.L. No. 1 (Form 20B)</label><input className="form-control" value={billing.dl_no_1} onChange={(e) => setBilling({ ...billing, dl_no_1: e.target.value })} /></div>
              <div className="form-group"><label className="form-label">D.L. No. 2 (Form 21B)</label><input className="form-control" value={billing.dl_no_2} onChange={(e) => setBilling({ ...billing, dl_no_2: e.target.value })} /></div>
              <div className="form-group"><label className="form-label">Document Title</label><input className="form-control" value={billing.document_title} onChange={(e) => setBilling({ ...billing, document_title: e.target.value })} /></div>
              <div className="form-group"><label className="form-label">Billed To Label</label><input className="form-control" value={billing.billed_to_label} onChange={(e) => setBilling({ ...billing, billed_to_label: e.target.value })} /></div>
              <div className="form-group"><label className="form-label">Invoice Prefix</label><input className="form-control" value={billing.invoice_prefix} onChange={(e) => setBilling({ ...billing, invoice_prefix: e.target.value.toUpperCase() })} /></div>
              <div className="form-group"><label className="form-label">Default Payment Terms</label><select className="form-control" value={billing.default_payment_terms} onChange={(e) => setBilling({ ...billing, default_payment_terms: e.target.value })}><option>Due on receipt</option><option>7 days</option><option>15 days</option><option>30 days</option></select></div>
              <div className="form-group"><label className="form-label">Default Goods Through</label><input className="form-control" value={billing.goods_through_default} onChange={(e) => setBilling({ ...billing, goods_through_default: e.target.value })} /></div>
              <div className="form-group"><label className="form-label">Blank Rows on Bill</label><input type="number" min="6" max="20" className="form-control" value={billing.blank_rows_count} onChange={(e) => setBilling({ ...billing, blank_rows_count: Number(e.target.value) })} /></div>
              <div className="form-group"><label className="form-label">Paper Size</label><select className="form-control" value={billing.paper_size} onChange={(e) => setBilling({ ...billing, paper_size: e.target.value as BillingSettings['paper_size'] })}><option value="A4">A4 Landscape (Standard)</option><option value="A5">A5 Landscape</option><option value="thermal">Thermal (80mm)</option></select></div>
              <div className="form-group" style={{ gridColumn: '1 / -1' }}><label className="form-label">Business Address (2 lines)</label><textarea rows={2} className="form-control" value={profile.address} onChange={(e) => setProfile({ ...profile, address: e.target.value })} /></div>
              <div className="form-group" style={{ gridColumn: '1 / -1' }}><label className="form-label">Footer Line 1 (Jurisdiction &amp; Terms)</label><input className="form-control" value={billing.footer_line_1} onChange={(e) => setBilling({ ...billing, footer_line_1: e.target.value })} /></div>
              <div className="form-group" style={{ gridColumn: 'span 2' }}><label className="form-label">Footer Line 2 (Payment &amp; Notes)</label><input className="form-control" value={billing.footer_line_2} onChange={(e) => setBilling({ ...billing, footer_line_2: e.target.value })} /></div>
              <div className="form-group"><label className="form-label">Signatory Text</label><input className="form-control" value={billing.signatory_text} onChange={(e) => setBilling({ ...billing, signatory_text: e.target.value })} /></div>
              <div className="form-group" style={{ gridColumn: '1 / -1', display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}><input type="checkbox" checked={billing.show_logo_on_bill} onChange={(e) => setBilling({ ...billing, show_logo_on_bill: e.target.checked })} /> Show Logo on Bill</label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}><input type="checkbox" checked={billing.show_mrp_column} onChange={(e) => setBilling({ ...billing, show_mrp_column: e.target.checked })} /> Show MRP</label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}><input type="checkbox" checked={billing.show_batch_column} onChange={(e) => setBilling({ ...billing, show_batch_column: e.target.checked })} /> Show Batch</label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}><input type="checkbox" checked={billing.show_hsn_column} onChange={(e) => setBilling({ ...billing, show_hsn_column: e.target.checked })} /> Show HSN</label>
              </div>
            </div>
            <div className="form-actions">
              <button type="submit" className="btn btn-primary"><Save size={14} /> Save All Bill Settings</button>
            </div>
          </form>

          {showEmptyPreview && (
            <div style={{ marginTop: 18, padding: 12, border: '1px solid var(--line)', borderRadius: 10, overflowX: 'auto', background: '#fff' }}>
              <div className="tax-invoice-sheet" style={{ minWidth: 860 }}>
                <div className="ti-header">
                  <div className="ti-supplier">
                    <div className="ti-gstin">GSTIN : {profile.gstin || '—'}</div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 2 }}>
                      {billing.show_logo_on_bill && <img src="./logo.svg" alt="Logo" style={{ width: 58, height: 58, objectFit: 'contain', flexShrink: 0 }} />}
                      <div>
                        <div className="ti-name">{(profile.name || 'MASS DRUGS SUPPLIER').toUpperCase()}</div>
                        <div className="ti-addr">{profile.address}</div>
                        {profile.phone && <div className="ti-line">Mobile : {profile.phone}</div>}
                        {(billing.dl_no_1 || billing.dl_no_2) && (
                          <div className="ti-line">D.L.No. : {billing.dl_no_1}{billing.dl_no_2 ? ` / ${billing.dl_no_2}` : ''}</div>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="ti-billed-to">
                    <div className="ti-label">{billing.billed_to_label}</div>
                    <div className="ti-cust-meta"><div>D.L.No. :</div><div>GSTIN :</div></div>
                  </div>
                  <div className="ti-meta">
                    <div className="ti-title">{billing.document_title}</div>
                    <div className="ti-meta-rows">
                      <div><span>Inv. No.</span><span>:</span></div>
                      <div><span>Terms</span><span>:</span></div>
                      <div><span>Date</span><span>:</span></div>
                      <div><span>Due Date</span><span>:</span></div>
                    </div>
                  </div>
                </div>
                <table className="ti-table">
                  <thead>
                    <tr><th>MRP</th><th>Batch</th><th>Exp.Dt.</th><th>Product Name</th><th>MFR</th><th>HSN No.</th><th>Pack</th><th>Qty</th><th>F/R</th><th>Rate</th><th>CGST %</th><th>SGST %</th><th>Amount</th></tr>
                  </thead>
                  <tbody>
                    {Array.from({ length: Math.max(4, Math.min(20, billing.blank_rows_count)) }).map((_, i) => (
                      <tr key={i} className="ti-empty-row"><td /><td /><td /><td /><td /><td /><td /><td /><td /><td /><td /><td /><td /></tr>
                    ))}
                  </tbody>
                </table>
                <div className="ti-bottom">
                  <div className="ti-words"><span>Rupees</span><div className="ti-words-line">&nbsp;</div></div>
                  <div className="ti-stats"><div>Total Items :</div><div>Total Qty. :</div><div>Goods through :</div></div>
                  <div className="ti-totals">
                    <div><span>Sub Total</span><span /></div>
                    <div><span>Add : CGST</span><span>%</span></div>
                    <div><span>Add : SGST</span><span>%</span></div>
                    <div><span>Round off</span><span /></div>
                    <div className="ti-grand"><span>Grand Total</span><span /></div>
                  </div>
                </div>
                <div className="ti-footer">
                  <div><div>{billing.footer_line_1}</div><div>{billing.footer_line_2}</div></div>
                  <div className="ti-sign">{billing.signatory_text}</div>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>

      <section className="card settings-card print-settings" style={{ marginBottom: 18 }}>
        <span className="settings-big-icon"><Printer size={20} /></span>
        <h3>Printer &amp; invoice output</h3>
        <p>Invoices use your browser's print dialog or direct PDF download.</p>
        <button className="btn btn-outline" onClick={() => window.print()}><Printer size={15} /> Test print dialog</button>
      </section>

      <section className="card backup-card">
        <div className="backup-card-copy">
          <span className="settings-big-icon backup-icon"><HardDrive size={19} /></span>
          <div>
            <h3>Offline Data, Scheduled Backups &amp; History</h3>
            <p>All inventory, sales, masters, theme &amp; shortcuts are stored locally on this device.</p>
          </div>
        </div>
        <div className="form-group" style={{ maxWidth: 260, marginBottom: 12 }}>
          <label className="form-label">Auto-Backup Reminder Schedule</label>
          <select className="form-control" value={autoBackupFreq} onChange={(e) => { setAutoBackupFreq(e.target.value); localStorage.setItem('medledger.auto-backup', e.target.value); }}>
            <option value="off">Off</option>
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
          </select>
        </div>
        <div className="backup-actions">
          <button className="btn btn-outline" disabled={busy} onClick={() => void exportBackup()}><Download size={15} /> Export workspace backup</button>
          <button className="btn btn-primary" disabled={busy} onClick={() => fileInput.current?.click()}><Upload size={15} /> Restore from backup</button>
          <input ref={fileInput} type="file" accept=".json,application/json" hidden onChange={(event) => void restoreBackup(event)} />
        </div>
        {backupHistory.length > 0 && (
          <div style={{ marginTop: 14, fontSize: 12 }}>
            <strong>Backup History</strong>
            <ul style={{ margin: '6px 0 0', paddingLeft: 18, color: 'var(--muted)' }}>
              {backupHistory.map((h, i) => <li key={i}>{h}</li>)}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}
