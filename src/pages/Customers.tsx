import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Edit2, Eye, EyeOff, Plus, Search, Trash2, Users } from 'lucide-react';
import db, { type Customer, type CustomerType } from '../db';
import { currency, roundMoney } from '../utils';
import { validateCustomerForm } from '../validation';

type CustomerForm = Omit<Customer, 'id'>;
const blank: CustomerForm = {
  name: '', business_name: '', customer_type: 'doctor', phone: '', address: '', gst_number: '',
  license_number: '', credit_limit: 0, opening_balance: 0,
  payment_terms: 'Due on receipt', status: 'active', hidden: false,
};

const customerTypeLabels: Record<CustomerType, string> = {
  doctor: 'Doctor',
  farmer: 'Farmer',
  pharmacy: 'Pharmacy',
  hospital: 'Hospital',
  other: 'Other',
};

export default function Customers() {
  const [query, setQuery] = useState('');
  const [showHidden, setShowHidden] = useState(false);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [form, setForm] = useState<CustomerForm>(blank);
  const [error, setError] = useState('');

  const data = useLiveQuery(async () => {
    const [customers, sales] = await Promise.all([db.customers.toArray(), db.sales.toArray()]);
    return { customers, sales };
  });

  const creditByCustomer = useMemo(() => {
    const map = new Map<number, number>();
    for (const customer of data?.customers ?? []) {
      if (!customer.id) continue;
      const custSales = (data?.sales ?? []).filter((s) => s.customer_id === customer.id);
      const billed = custSales.reduce((sum, s) => sum + s.total_amount, 0);
      const paid = custSales.reduce((sum, s) => sum + (s.amount_paid ?? (s.payment_status === 'PAID' ? s.total_amount : 0)), 0);
      map.set(customer.id, roundMoney((customer.opening_balance || 0) + billed - paid));
    }
    return map;
  }, [data]);

  const visible = (data?.customers ?? []).filter((customer) => {
    if (!showHidden && customer.hidden) return false;
    return [customer.name, customer.business_name, customer.phone, customer.gst_number]
      .some((value) => value?.toLowerCase().includes(query.toLowerCase()));
  });

  const hiddenCount = (data?.customers ?? []).filter((c) => c.hidden).length;

  const startCreate = () => { setEditing(null); setForm(blank); setError(''); setOpen(true); };
  const startEdit = (customer: Customer) => { setEditing(customer); setForm({ ...blank, ...customer }); setError(''); setOpen(true); };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const validationError = validateCustomerForm(form);
    if (validationError) { setError(validationError); return; }
    try {
      const cleanForm = {
        ...form,
        name: form.name.trim(),
        business_name: form.business_name.trim(),
        phone: form.phone.trim(),
        gst_number: form.gst_number.trim(),
        license_number: form.license_number.trim(),
        address: form.address.trim(),
      };
      if (editing?.id) await db.customers.update(editing.id, cleanForm);
      else await db.customers.add(cleanForm);
      setOpen(false);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save this customer.'); }
  };

  const toggleHidden = async (customer: Customer) => {
    if (!customer.id) return;
    await db.customers.update(customer.id, { hidden: !customer.hidden });
  };

  const remove = async (customer: Customer) => {
    if (!customer.id) return;
    const hasInvoices = await db.sales.where('customer_id').equals(customer.id).count();
    if (hasInvoices) { window.alert('This customer has invoice history. Mark the account inactive or hide it instead of deleting.'); return; }
    if (window.confirm(`Delete ${customer.business_name || customer.name}? This cannot be undone.`)) await db.customers.delete(customer.id);
  };

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">CUSTOMER DIRECTORY</span>
          <h2>Customers</h2>
          <p>Manage pharmacies, clinics, hospitals and veterinary accounts.</p>
        </div>
        <div className="toolbar">
          {hiddenCount > 0 && (
            <button className="btn btn-outline" onClick={() => setShowHidden(!showHidden)}>
              {showHidden ? <EyeOff size={15} /> : <Eye size={15} />}
              {showHidden ? 'Hide hidden' : `Show hidden (${hiddenCount})`}
            </button>
          )}
          <button className="btn btn-primary" onClick={startCreate}><Plus size={15} /> Add customer</button>
        </div>
      </div>

      <div className="toolbar directory-toolbar">
        <div className="search-wrap">
          <Search size={16} />
          <input className="form-control" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search customer, business or phone..." />
        </div>
        <span className="results-count">{visible.length} account{visible.length === 1 ? '' : 's'}</span>
      </div>

      <div className="card table-card">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Customer / business</th>
                <th>Phone</th>
                <th>GSTIN / license</th>
                <th>Payment terms</th>
                <th className="number-col">Credit</th>
                <th className="number-col">Credit limit</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {visible.map((customer) => {
                const creditBalance = customer.id ? (creditByCustomer.get(customer.id) ?? 0) : 0;
                return (
                  <tr key={customer.id} style={customer.hidden ? { opacity: 0.65 } : undefined}>
                    <td>
                      <div className="party-cell">
                        <span className="party-avatar">{(customer.business_name || customer.name).slice(0, 1).toUpperCase()}</span>
                        <div>
                          <div className="table-primary">
                            {customer.business_name || customer.name}
                            <span className="pill" style={{ marginLeft: 6, fontSize: 10 }}>
                              {customerTypeLabels[customer.customer_type ?? 'doctor']}
                            </span>
                            {customer.hidden && <span className="pill" style={{ marginLeft: 4, fontSize: 10 }}>Hidden</span>}
                          </div>
                          <div className="table-secondary">{customer.business_name ? customer.name : customer.address || 'Contact person'}</div>
                        </div>
                      </div>
                    </td>
                    <td>{customer.phone || '—'}</td>
                    <td>
                      <div>{customer.gst_number || '—'}</div>
                      <div className="table-secondary">{customer.license_number ? `Lic. ${customer.license_number}` : ''}</div>
                    </td>
                    <td>{customer.payment_terms || 'Due on receipt'}</td>
                    <td className="number-col table-primary" style={{ color: creditBalance > 0 ? 'var(--amber)' : 'var(--green)' }}>
                      {currency(creditBalance)}
                    </td>
                    <td className="number-col">₹{(customer.credit_limit || 0).toLocaleString('en-IN')}</td>
                    <td><span className={`pill ${customer.status === 'active' ? 'pill-success' : ''}`}>{customer.status}</span></td>
                    <td>
                      <div className="table-actions">
                        <button title={customer.hidden ? 'Unhide customer' : 'Hide customer'} className="icon-button" onClick={() => void toggleHidden(customer)}>
                          {customer.hidden ? <Eye size={14} /> : <EyeOff size={14} />}
                        </button>
                        <button title="Edit customer" className="icon-button" onClick={() => startEdit(customer)}><Edit2 size={14} /></button>
                        <button title="Delete customer" className="icon-button" onClick={() => void remove(customer)}><Trash2 size={14} /></button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!visible.length && (
                <tr>
                  <td colSpan={8}>
                    <div className="empty-state">
                      <Users size={26} />
                      <h2>{data?.customers?.length ? 'No matching customers' : 'No customers added'}</h2>
                      <p>Add your wholesale accounts to bill them and track receivables.</p>
                      {!data?.customers?.length && <button className="btn btn-primary" style={{ marginTop: 14 }} onClick={startCreate}><Plus size={14} /> Add customer</button>}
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
          <div className="modal">
            <div className="modal-header">
              <div><h2>{editing ? 'Edit customer' : 'Add customer'}</h2><p>Business and billing details for your account.</p></div>
              <button className="icon-button" onClick={() => setOpen(false)} aria-label="Close">×</button>
            </div>
            {error && <div className="notice notice-error" style={{ marginBottom: 13 }}>{error}</div>}
            <form onSubmit={save}>
              <div className="form-grid">
                <div className="form-group"><label className="form-label">Contact person *</label><input required className="form-control" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></div>
                <div className="form-group"><label className="form-label">Business / Clinic name</label><input className="form-control" value={form.business_name} onChange={(event) => setForm({ ...form, business_name: event.target.value })} /></div>
                <div className="form-group">
                  <label className="form-label">Customer type *</label>
                  <select className="form-control" value={form.customer_type ?? 'doctor'} onChange={(event) => setForm({ ...form, customer_type: event.target.value as CustomerType })}>
                    <option value="doctor">Doctor (Shown in reports)</option>
                    <option value="farmer">Farmer (Excluded from reports)</option>
                    <option value="pharmacy">Pharmacy / Medical Store</option>
                    <option value="hospital">Hospital / Clinic</option>
                    <option value="other">Other</option>
                  </select>
                </div>
                <div className="form-group"><label className="form-label">Phone</label><input className="form-control" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></div>
                <div className="form-group"><label className="form-label">GSTIN</label><input className="form-control" value={form.gst_number} onChange={(event) => setForm({ ...form, gst_number: event.target.value.toUpperCase() })} /></div>
                <div className="form-group"><label className="form-label">Drug license number</label><input className="form-control" value={form.license_number} onChange={(event) => setForm({ ...form, license_number: event.target.value })} /></div>
                <div className="form-group"><label className="form-label">Payment terms</label><select className="form-control" value={form.payment_terms} onChange={(event) => setForm({ ...form, payment_terms: event.target.value })}><option>Due on receipt</option><option>7 days</option><option>15 days</option><option>30 days</option><option>45 days</option></select></div>
                <div className="form-group"><label className="form-label">Credit limit (₹)</label><input type="number" min="0" className="form-control" value={form.credit_limit} onChange={(event) => setForm({ ...form, credit_limit: Number(event.target.value) })} /></div>
                <div className="form-group"><label className="form-label">Opening balance (₹)</label><input type="number" className="form-control" value={form.opening_balance} onChange={(event) => setForm({ ...form, opening_balance: Number(event.target.value) })} /></div>
                <div className="form-group" style={{ gridColumn: '1 / -1' }}><label className="form-label">Billing address</label><textarea rows={2} className="form-control" value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} /></div>
                <div className="form-group"><label className="form-label">Account status</label><select className="form-control" value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value as CustomerForm['status'] })}><option value="active">Active</option><option value="inactive">Inactive</option></select></div>
                <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: 8, paddingTop: 22 }}>
                  <input type="checkbox" id="hide-customer-check" checked={form.hidden} onChange={(event) => setForm({ ...form, hidden: event.target.checked })} />
                  <label htmlFor="hide-customer-check" className="form-label" style={{ margin: 0 }}>Hide from normal lists</label>
                </div>
              </div>
              <div className="form-actions">
                <button type="button" className="btn btn-outline" onClick={() => setOpen(false)}>Cancel</button>
                <button className="btn btn-primary" type="submit">{editing ? 'Save changes' : 'Save customer'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
