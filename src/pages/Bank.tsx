import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Building2, Edit2, Landmark, Plus, Trash2 } from 'lucide-react';
import db, { type BankAccount } from '../db';
import { currency } from '../utils';

type BankForm = Omit<BankAccount, 'id' | 'created_at'>;
const blank: BankForm = {
  account_name: '',
  bank_name: '',
  account_number: '',
  ifsc_code: '',
  branch: '',
  opening_balance: 0,
  is_default: false,
  status: 'active',
};

export default function Bank() {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<BankAccount | null>(null);
  const [form, setForm] = useState<BankForm>(blank);
  const [error, setError] = useState('');

  const data = useLiveQuery(async () => {
    const [accounts, payments] = await Promise.all([
      db.bankAccounts.toArray(),
      db.payments.toArray(),
    ]);
    return { accounts, payments };
  });

  const startCreate = () => { setEditing(null); setForm(blank); setError(''); setOpen(true); };
  const startEdit = (acc: BankAccount) => { setEditing(acc); setForm({ ...blank, ...acc }); setError(''); setOpen(true); };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.account_name.trim() || !form.bank_name.trim()) {
      setError('Account name and bank name are required.');
      return;
    }
    try {
      if (form.is_default) {
        const all = await db.bankAccounts.toArray();
        for (const a of all) {
          if (a.id && a.is_default) await db.bankAccounts.update(a.id, { is_default: false });
        }
      }
      if (editing?.id) {
        await db.bankAccounts.update(editing.id, form);
      } else {
        await db.bankAccounts.add({ ...form, created_at: new Date().toISOString() });
      }
      setOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save bank account.');
    }
  };

  const remove = async (acc: BankAccount) => {
    if (!acc.id) return;
    if (window.confirm(`Delete bank account "${acc.account_name}"?`)) {
      await db.bankAccounts.delete(acc.id);
    }
  };

  const recentPayments = [...(data?.payments ?? [])]
    .sort((a, b) => b.date.localeCompare(a.date) || (b.id ?? 0) - (a.id ?? 0))
    .slice(0, 20);

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">BANKING & PAYMENTS</span>
          <h2>Bank & Payment Management</h2>
          <p>Manage business bank accounts and track incoming and outgoing payments.</p>
        </div>
        <button className="btn btn-primary" onClick={startCreate}><Plus size={15} /> Add bank account</button>
      </div>

      <div className="card table-card" style={{ marginBottom: 20 }}>
        <div className="card-heading" style={{ padding: '16px 20px 8px' }}>
          <div><h3>Bank accounts</h3><p>Accounts used for receiving customer payments and paying suppliers.</p></div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Account name</th><th>Bank & branch</th><th>Account number</th><th>IFSC</th><th className="number-col">Opening balance</th><th>Status</th><th /></tr>
            </thead>
            <tbody>
              {(data?.accounts ?? []).map((acc) => (
                <tr key={acc.id}>
                  <td>
                    <div className="table-primary">{acc.account_name} {acc.is_default && <span className="pill pill-success" style={{ marginLeft: 6 }}>Default</span>}</div>
                  </td>
                  <td><div>{acc.bank_name}</div><div className="table-secondary">{acc.branch || '—'}</div></td>
                  <td>{acc.account_number || '—'}</td>
                  <td>{acc.ifsc_code || '—'}</td>
                  <td className="number-col table-primary">{currency(acc.opening_balance)}</td>
                  <td><span className={`pill ${acc.status === 'active' ? 'pill-success' : ''}`}>{acc.status}</span></td>
                  <td>
                    <div className="table-actions">
                      <button className="icon-button" onClick={() => startEdit(acc)} title="Edit"><Edit2 size={14} /></button>
                      <button className="icon-button" onClick={() => void remove(acc)} title="Delete"><Trash2 size={14} /></button>
                    </div>
                  </td>
                </tr>
              ))}
              {!(data?.accounts ?? []).length && (
                <tr><td colSpan={7}><div className="empty-state"><Landmark size={26} /><h2>No bank accounts added</h2><p>Add your business bank accounts to link them with payments.</p></div></td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card table-card">
        <div className="card-heading" style={{ padding: '16px 20px 8px' }}>
          <div><h3>Recent payment records</h3><p>All customer receipts and supplier payments recorded in the system.</p></div>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Date</th><th>Type</th><th>Method</th><th>Bank Account</th><th>Note</th><th className="number-col">Amount</th></tr></thead>
            <tbody>
              {recentPayments.map((p) => {
                const bank = data?.accounts.find((a) => a.id === p.bank_account_id);
                return (
                  <tr key={p.id}>
                    <td>{p.date}</td>
                    <td><span className={`pill ${p.reference_type === 'SALE' ? 'pill-success' : 'pill-warning'}`}>{p.reference_type === 'SALE' ? 'Received' : 'Paid'}</span></td>
                    <td>{p.method}</td>
                    <td>{bank ? `${bank.account_name} (${bank.bank_name})` : '—'}</td>
                    <td>{p.note || '—'}</td>
                    <td className="number-col table-primary">{currency(p.amount)}</td>
                  </tr>
                );
              })}
              {!recentPayments.length && (
                <tr><td colSpan={6}><div className="empty-state"><Building2 size={24} /><h2>No payment records yet</h2></div></td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {open && (
        <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
          <div className="modal">
            <div className="modal-header">
              <div><h2>{editing ? 'Edit bank account' : 'Add bank account'}</h2></div>
              <button className="icon-button" onClick={() => setOpen(false)} aria-label="Close">×</button>
            </div>
            {error && <div className="notice notice-error" style={{ marginBottom: 12 }}>{error}</div>}
            <form onSubmit={save}>
              <div className="form-grid">
                <div className="form-group"><label className="form-label">Account name *</label><input required className="form-control" value={form.account_name} onChange={(e) => setForm({ ...form, account_name: e.target.value })} placeholder="e.g. HDFC Current Account" /></div>
                <div className="form-group"><label className="form-label">Bank name *</label><input required className="form-control" value={form.bank_name} onChange={(e) => setForm({ ...form, bank_name: e.target.value })} /></div>
                <div className="form-group"><label className="form-label">Account number</label><input className="form-control" value={form.account_number} onChange={(e) => setForm({ ...form, account_number: e.target.value })} /></div>
                <div className="form-group"><label className="form-label">IFSC code</label><input className="form-control" value={form.ifsc_code} onChange={(e) => setForm({ ...form, ifsc_code: e.target.value.toUpperCase() })} /></div>
                <div className="form-group"><label className="form-label">Branch</label><input className="form-control" value={form.branch} onChange={(e) => setForm({ ...form, branch: e.target.value })} /></div>
                <div className="form-group"><label className="form-label">Opening balance (₹)</label><input type="number" step="0.01" className="form-control" value={form.opening_balance} onChange={(e) => setForm({ ...form, opening_balance: Number(e.target.value) })} /></div>
                <div className="form-group"><label className="form-label">Status</label><select className="form-control" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as 'active' | 'inactive' })}><option value="active">Active</option><option value="inactive">Inactive</option></select></div>
                <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: 8, paddingTop: 22 }}>
                  <input type="checkbox" id="is-default-bank" checked={form.is_default} onChange={(e) => setForm({ ...form, is_default: e.target.checked })} />
                  <label htmlFor="is-default-bank" className="form-label" style={{ margin: 0 }}>Set as default account</label>
                </div>
              </div>
              <div className="form-actions">
                <button type="button" className="btn btn-outline" onClick={() => setOpen(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Save account</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
