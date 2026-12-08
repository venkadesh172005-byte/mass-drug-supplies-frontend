import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Database, Edit2, Plus, Search, Trash2 } from 'lucide-react';
import db, { type MasterRecord, type MasterType } from '../db';

const MASTER_TABS: { type: MasterType; label: string; valueLabel?: string }[] = [
  { type: 'CATEGORY', label: 'Product Categories' },
  { type: 'MANUFACTURER', label: 'Manufacturers' },
  { type: 'UNIT', label: 'Units of Measure', valueLabel: 'Abbreviation' },
  { type: 'GST_RATE', label: 'Tax / GST Rates', valueLabel: 'Rate (%)' },
  { type: 'PAYMENT_MODE', label: 'Payment Modes' },
  { type: 'TRANSPORT', label: 'Transport / Couriers', valueLabel: 'Contact / Vehicle' },
  { type: 'EXPENSE_CATEGORY', label: 'Expense Categories' },
];

export default function Masters() {
  const [activeType, setActiveType] = useState<MasterType>('CATEGORY');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<MasterRecord | null>(null);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [value, setValue] = useState('');
  const [status, setStatus] = useState<'active' | 'inactive'>('active');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const data = useLiveQuery(async () => {
    const [masters, medicines, payments, expenses] = await Promise.all([
      db.masters.toArray(),
      db.medicines.toArray(),
      db.payments.toArray(),
      db.expenses.toArray(),
    ]);
    return { masters, medicines, payments, expenses };
  });

  const activeTab = MASTER_TABS.find((t) => t.type === activeType)!;

  const filtered = useMemo(() => {
    return (data?.masters ?? [])
      .filter((m) => m.type === activeType)
      .filter((m) => !query.trim() || [m.name, m.code, m.value].some((v) => v?.toLowerCase().includes(query.toLowerCase())))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [data, activeType, query]);

  const startCreate = () => {
    setEditing(null);
    setName('');
    setCode('');
    setValue('');
    setStatus('active');
    setError('');
    setOpen(true);
  };

  const startEdit = (m: MasterRecord) => {
    setEditing(m);
    setName(m.name);
    setCode(m.code ?? '');
    setValue(m.value ?? '');
    setStatus(m.status);
    setError('');
    setOpen(true);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) { setError('Name is required.'); return; }
    if (activeType === 'GST_RATE') {
      const n = Number(value || cleanName);
      if (!Number.isFinite(n) || n < 0 || n > 100) {
        setError('GST rate must be between 0 and 100%.');
        return;
      }
    }

    // Duplicate prevention
    const duplicate = (data?.masters ?? []).find(
      (m) => m.type === activeType && m.id !== editing?.id && m.name.trim().toLowerCase() === cleanName.toLowerCase()
    );
    if (duplicate) {
      setError(`"${cleanName}" already exists in ${activeTab.label}.`);
      return;
    }

    if (editing?.id) {
      await db.masters.update(editing.id, { name: cleanName, code: code.trim(), value: value.trim(), status });
      setMessage(`Updated "${cleanName}".`);
    } else {
      await db.masters.add({
        type: activeType,
        name: cleanName,
        code: code.trim(),
        value: value.trim(),
        status,
        created_at: new Date().toISOString(),
      });
      setMessage(`Added "${cleanName}" to ${activeTab.label}.`);
    }
    setOpen(false);
  };

  const remove = async (m: MasterRecord) => {
    if (!m.id) return;
    // Referential integrity checks
    const nameLower = m.name.toLowerCase();
    const inUse =
      (m.type === 'CATEGORY' && (data?.medicines ?? []).some((med) => med.category.toLowerCase() === nameLower)) ||
      (m.type === 'MANUFACTURER' && (data?.medicines ?? []).some((med) => med.manufacturer.toLowerCase() === nameLower)) ||
      (m.type === 'UNIT' && (data?.medicines ?? []).some((med) => med.unit.toLowerCase() === nameLower)) ||
      (m.type === 'PAYMENT_MODE' && (data?.payments ?? []).some((p) => p.method.toLowerCase() === nameLower)) ||
      (m.type === 'EXPENSE_CATEGORY' && (data?.expenses ?? []).some((ex) => ex.category.toLowerCase() === nameLower));

    if (inUse) {
      window.alert(`"${m.name}" is currently used in existing transactions or medicines. Mark it inactive instead of deleting.`);
      return;
    }
    if (window.confirm(`Delete "${m.name}"?`)) {
      await db.masters.delete(m.id);
      setMessage(`Deleted "${m.name}".`);
    }
  };

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">REUSABLE BUSINESS DATA</span>
          <h2>Centralized Master Management</h2>
          <p>Manage categories, manufacturers, units, GST rates, payment modes, transport, and expense categories.</p>
        </div>
        <button className="btn btn-primary" onClick={startCreate}><Plus size={15} /> Add {activeTab.label.slice(0, -1)}</button>
      </div>

      {message && <div className="notice notice-info" style={{ marginBottom: 14 }}>{message}</div>}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
        {MASTER_TABS.map((tab) => (
          <button
            key={tab.type}
            type="button"
            className={`btn ${activeType === tab.type ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => { setActiveType(tab.type); setQuery(''); }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="toolbar directory-toolbar">
        <div className="search-wrap">
          <Search size={16} />
          <input className="form-control" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`Search ${activeTab.label.toLowerCase()}...`} />
        </div>
        <span className="results-count">{filtered.length} record{filtered.length === 1 ? '' : 's'}</span>
      </div>

      <div className="card table-card">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Code</th>
                {activeTab.valueLabel && <th>{activeTab.valueLabel}</th>}
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {filtered.map((m) => (
                <tr key={m.id}>
                  <td className="table-primary">{m.name}</td>
                  <td>{m.code || '—'}</td>
                  {activeTab.valueLabel && <td>{m.value || '—'}</td>}
                  <td><span className={`pill ${m.status === 'active' ? 'pill-success' : ''}`}>{m.status}</span></td>
                  <td>
                    <div className="table-actions">
                      <button className="icon-button" title="Edit" onClick={() => startEdit(m)}><Edit2 size={14} /></button>
                      <button className="icon-button" title="Delete" onClick={() => void remove(m)}><Trash2 size={14} /></button>
                    </div>
                  </td>
                </tr>
              ))}
              {!filtered.length && (
                <tr>
                  <td colSpan={activeTab.valueLabel ? 5 : 4}>
                    <div className="empty-state">
                      <Database size={26} />
                      <h2>No {activeTab.label.toLowerCase()} added yet</h2>
                      <p>Click the button above to create reusable master records.</p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {open && (
        <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
          <div className="modal">
            <div className="modal-header">
              <div><h2>{editing ? 'Edit' : 'Add'} {activeTab.label.slice(0, -1)}</h2></div>
              <button className="icon-button" onClick={() => setOpen(false)} aria-label="Close">×</button>
            </div>
            {error && <div className="notice notice-error" style={{ marginBottom: 12 }}>{error}</div>}
            <form onSubmit={save}>
              <div className="form-grid">
                <div className="form-group"><label className="form-label">Name *</label><input required className="form-control" value={name} onChange={(e) => setName(e.target.value)} /></div>
                <div className="form-group"><label className="form-label">Code (optional)</label><input className="form-control" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} /></div>
                {activeTab.valueLabel && (
                  <div className="form-group"><label className="form-label">{activeTab.valueLabel}</label><input className="form-control" value={value} onChange={(e) => setValue(e.target.value)} /></div>
                )}
                <div className="form-group">
                  <label className="form-label">Status</label>
                  <select className="form-control" value={status} onChange={(e) => setStatus(e.target.value as 'active' | 'inactive')}>
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
              </div>
              <div className="form-actions">
                <button type="button" className="btn btn-outline" onClick={() => setOpen(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Save</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
