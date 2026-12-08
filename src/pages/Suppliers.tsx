import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Edit2, Plus, Search, Trash2, Truck } from 'lucide-react';
import db, { type Supplier } from '../db';
import { currency, roundMoney } from '../utils';
import { validateSupplierForm } from '../validation';

type SupplierForm = Omit<Supplier, 'id'>;
const blank: SupplierForm = {
  name: '',
  company_name: '',
  phone: '',
  email: '',
  address: '',
  gst_number: '',
  drug_license: '',
  credit_limit: 0,
  bank_name: '',
  bank_account_no: '',
  bank_ifsc: '',
  opening_balance: 0,
  payment_terms: 'Due on receipt',
  status: 'active',
};

export default function Suppliers() {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [form, setForm] = useState<SupplierForm>(blank);
  const [error, setError] = useState('');

  const data = useLiveQuery(async () => {
    const [suppliers, purchases] = await Promise.all([db.suppliers.toArray(), db.purchases.toArray()]);
    return { suppliers, purchases };
  });

  const outstandingBySupplier = useMemo(() => {
    const map = new Map<number, number>();
    for (const s of data?.suppliers ?? []) {
      if (!s.id) continue;
      const supPurchases = (data?.purchases ?? []).filter((p) => p.supplier_id === s.id);
      const billed = supPurchases.reduce((sum, p) => sum + p.total_amount, 0);
      const paid = supPurchases.reduce((sum, p) => sum + (p.amount_paid ?? (p.payment_status === 'PAID' ? p.total_amount : 0)), 0);
      map.set(s.id, roundMoney((s.opening_balance || 0) + billed - paid));
    }
    return map;
  }, [data]);

  const visible = (data?.suppliers ?? []).filter((supplier) =>
    [supplier.name, supplier.company_name, supplier.phone, supplier.gst_number, supplier.drug_license]
      .some((value) => value?.toLowerCase().includes(query.toLowerCase()))
  );

  const startCreate = () => { setEditing(null); setForm(blank); setError(''); setOpen(true); };
  const startEdit = (supplier: Supplier) => { setEditing(supplier); setForm({ ...blank, ...supplier }); setError(''); setOpen(true); };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const validationError = validateSupplierForm(form);
    if (validationError) { setError(validationError); return; }
    try {
      const cleanForm: SupplierForm = {
        ...form,
        name: form.name.trim(),
        company_name: form.company_name.trim(),
        phone: form.phone.trim(),
        email: (form.email ?? '').trim(),
        gst_number: form.gst_number.trim().toUpperCase(),
        drug_license: (form.drug_license ?? '').trim(),
        address: form.address.trim(),
        bank_name: (form.bank_name ?? '').trim(),
        bank_account_no: (form.bank_account_no ?? '').trim(),
        bank_ifsc: (form.bank_ifsc ?? '').trim().toUpperCase(),
      };
      if (editing?.id) await db.suppliers.update(editing.id, cleanForm);
      else await db.suppliers.add(cleanForm);
      setOpen(false);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save this supplier.'); }
  };

  const remove = async (supplier: Supplier) => {
    if (!supplier.id) return;
    const hasPurchases = await db.purchases.where('supplier_id').equals(supplier.id).count();
    if (hasPurchases) { window.alert('This supplier has purchase history. Mark the account inactive instead of deleting it.'); return; }
    if (window.confirm(`Delete ${supplier.company_name || supplier.name}? This cannot be undone.`)) await db.suppliers.delete(supplier.id);
  };

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">VENDOR DIRECTORY</span>
          <h2>Suppliers</h2>
          <p>Manage supplier licenses, GSTIN, bank details, credit limits, and outstanding balances.</p>
        </div>
        <button className="btn btn-primary" onClick={startCreate}><Plus size={15} /> Add supplier</button>
      </div>

      <div className="toolbar directory-toolbar">
        <div className="search-wrap">
          <Search size={16} />
          <input className="form-control" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search supplier, company, GSTIN or drug license..." />
        </div>
        <span className="results-count">{visible.length} supplier{visible.length === 1 ? '' : 's'}</span>
      </div>

      <div className="card table-card">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Supplier / company</th>
                <th>Contact</th>
                <th>GSTIN / Drug License</th>
                <th>Payment terms</th>
                <th className="number-col">Outstanding</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {visible.map((supplier) => {
                const out = supplier.id ? (outstandingBySupplier.get(supplier.id) ?? 0) : 0;
                return (
                  <tr key={supplier.id}>
                    <td>
                      <div className="party-cell">
                        <span className="party-avatar supplier">{(supplier.company_name || supplier.name).slice(0, 1).toUpperCase()}</span>
                        <div>
                          <div className="table-primary">{supplier.company_name || supplier.name}</div>
                          <div className="table-secondary">{supplier.company_name ? supplier.name : supplier.address || 'Supplier'}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div>{supplier.phone || '—'}</div>
                      {supplier.email && <div className="table-secondary">{supplier.email}</div>}
                    </td>
                    <td>
                      <div>{supplier.gst_number || '—'}</div>
                      {supplier.drug_license && <div className="table-secondary">DL: {supplier.drug_license}</div>}
                    </td>
                    <td>{supplier.payment_terms || 'Due on receipt'}</td>
                    <td className="number-col table-primary" style={{ color: out > 0 ? 'var(--amber)' : 'var(--green)' }}>
                      {currency(out)}
                    </td>
                    <td><span className={`pill ${supplier.status === 'active' ? 'pill-success' : ''}`}>{supplier.status}</span></td>
                    <td>
                      <div className="table-actions">
                        <button title="Edit supplier" className="icon-button" onClick={() => startEdit(supplier)}><Edit2 size={14} /></button>
                        <button title="Delete supplier" className="icon-button" onClick={() => void remove(supplier)}><Trash2 size={14} /></button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!visible.length && (
                <tr>
                  <td colSpan={7}>
                    <div className="empty-state">
                      <Truck size={26} />
                      <h2>{data?.suppliers?.length ? 'No matching suppliers' : 'No suppliers added'}</h2>
                      <p>Add vendors before recording incoming stock purchases.</p>
                      {!data?.suppliers?.length && <button className="btn btn-primary" style={{ marginTop: 14 }} onClick={startCreate}><Plus size={14} /> Add supplier</button>}
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {open && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false); }}>
          <div className="modal" style={{ maxWidth: 740 }}>
            <div className="modal-header">
              <div><h2>{editing ? 'Edit supplier' : 'Add supplier'}</h2><p>Supplier contact, drug license, tax, and bank details.</p></div>
              <button className="icon-button" onClick={() => setOpen(false)} aria-label="Close">×</button>
            </div>
            {error && <div className="notice notice-error" style={{ marginBottom: 13 }}>{error}</div>}
            <form onSubmit={save}>
              <div className="form-grid form-grid-3">
                <div className="form-group"><label className="form-label">Contact person *</label><input required className="form-control" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></div>
                <div className="form-group"><label className="form-label">Company name</label><input className="form-control" value={form.company_name} onChange={(event) => setForm({ ...form, company_name: event.target.value })} /></div>
                <div className="form-group"><label className="form-label">Phone</label><input className="form-control" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></div>
                <div className="form-group"><label className="form-label">Email</label><input type="email" className="form-control" value={form.email ?? ''} onChange={(event) => setForm({ ...form, email: event.target.value })} /></div>
                <div className="form-group"><label className="form-label">GSTIN</label><input className="form-control" value={form.gst_number} onChange={(event) => setForm({ ...form, gst_number: event.target.value.toUpperCase() })} /></div>
                <div className="form-group"><label className="form-label">Drug Licence No.</label><input className="form-control" value={form.drug_license ?? ''} onChange={(event) => setForm({ ...form, drug_license: event.target.value })} /></div>
                <div className="form-group"><label className="form-label">Payment terms</label><select className="form-control" value={form.payment_terms} onChange={(event) => setForm({ ...form, payment_terms: event.target.value })}><option>Due on receipt</option><option>7 days</option><option>15 days</option><option>30 days</option><option>45 days</option></select></div>
                <div className="form-group"><label className="form-label">Credit limit (₹)</label><input type="number" min="0" className="form-control" value={form.credit_limit ?? 0} onChange={(event) => setForm({ ...form, credit_limit: Number(event.target.value) })} /></div>
                <div className="form-group"><label className="form-label">Opening balance (₹)</label><input type="number" className="form-control" value={form.opening_balance} onChange={(event) => setForm({ ...form, opening_balance: Number(event.target.value) })} /></div>
                <div className="form-group"><label className="form-label">Bank name</label><input className="form-control" value={form.bank_name ?? ''} onChange={(event) => setForm({ ...form, bank_name: event.target.value })} /></div>
                <div className="form-group"><label className="form-label">Bank A/C No.</label><input className="form-control" value={form.bank_account_no ?? ''} onChange={(event) => setForm({ ...form, bank_account_no: event.target.value })} /></div>
                <div className="form-group"><label className="form-label">Bank IFSC</label><input className="form-control" value={form.bank_ifsc ?? ''} onChange={(event) => setForm({ ...form, bank_ifsc: event.target.value.toUpperCase() })} /></div>
                <div className="form-group" style={{ gridColumn: 'span 2' }}><label className="form-label">Address</label><input className="form-control" value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} /></div>
                <div className="form-group"><label className="form-label">Account status</label><select className="form-control" value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value as SupplierForm['status'] })}><option value="active">Active</option><option value="inactive">Inactive</option></select></div>
              </div>
              <div className="form-actions"><button type="button" className="btn btn-outline" onClick={() => setOpen(false)}>Cancel</button><button className="btn btn-primary" type="submit">{editing ? 'Save changes' : 'Save supplier'}</button></div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
