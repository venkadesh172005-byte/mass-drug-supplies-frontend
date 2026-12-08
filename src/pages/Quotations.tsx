import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowRightCircle, Check, Download, FileText, Plus, Search, Trash2, UserPlus } from 'lucide-react';
import { QuickCustomerModal } from '../components/QuickMasterModals';
import db from '../db';
import { convertQuotationToSale, saveQuotation, type QuotationLineInput } from '../operations';
import { generateQuotationPDF } from '../pdf';
import { currency, dateAfterDays, today } from '../utils';

type DraftLine = QuotationLineInput & { key: string };

export default function Quotations() {
  const [customerId, setCustomerId] = useState<number | ''>('');
  const [quotationDate, setQuotationDate] = useState(today());
  const [validUntil, setValidUntil] = useState(dateAfterDays(15));
  const [medicineId, setMedicineId] = useState<number | ''>('');
  const [qty, setQty] = useState(1);
  const [rate, setRate] = useState(0);
  const [gstPercent, setGstPercent] = useState(12);
  const [discount, setDiscount] = useState(0);
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [convertTarget, setConvertTarget] = useState<{ id: number; number: string; total: number } | null>(null);
  const [convertPaid, setConvertPaid] = useState(0);
  const [convertMethod, setConvertMethod] = useState('Cash');
  const [customerModalOpen, setCustomerModalOpen] = useState(false);

  const data = useLiveQuery(async () => {
    const [customers, medicines, batches, quotations, quotationItems] = await Promise.all([
      db.customers.toArray(),
      db.medicines.toArray(),
      db.batches.toArray(),
      db.quotations.toArray(),
      db.quotationItems.toArray(),
    ]);
    return { customers, medicines, batches, quotations, quotationItems };
  });

  const activeCustomers = useMemo(
    () => (data?.customers ?? []).filter((c) => c.status === 'active' && !c.hidden),
    [data]
  );

  const activeMedicines = useMemo(
    () => (data?.medicines ?? []).filter((m) => m.status === 'active'),
    [data]
  );

  const subtotal = lines.reduce((sum, l) => sum + l.qty * l.rate, 0);
  const gstAmount = lines.reduce((sum, l) => sum + (l.qty * l.rate * l.gstPercent) / 100, 0);
  const total = Math.max(0, subtotal + gstAmount - discount);

  const chooseMedicine = (id: number | '') => {
    setMedicineId(id);
    const med = activeMedicines.find((m) => m.id === Number(id));
    if (med) {
      setGstPercent(med.gst_percent);
      const latestBatch = (data?.batches ?? [])
        .filter((b) => b.medicine_id === med.id && b.available_qty > 0)
        .sort((a, b) => (b.id ?? 0) - (a.id ?? 0))[0];
      setRate(latestBatch?.selling_price ?? 0);
    } else {
      setRate(0);
    }
  };

  const addLine = () => {
    const med = activeMedicines.find((m) => m.id === Number(medicineId));
    if (!med) { setError('Select a medicine first.'); return; }
    if (!Number.isInteger(qty) || qty < 1) { setError('Quantity must be at least 1.'); return; }
    if (!Number.isFinite(rate) || rate < 0) { setError('Enter a valid rate.'); return; }
    setLines((prev) => [...prev, { key: crypto.randomUUID(), medicine: med, qty, rate, gstPercent, discount: 0 }]);
    setMedicineId('');
    setQty(1);
    setRate(0);
    setError('');
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerId) { setError('Select a customer.'); return; }
    if (!lines.length) { setError('Add at least one medicine to the quotation.'); return; }
    try {
      const res = await saveQuotation({
        customerId: Number(customerId),
        date: quotationDate,
        validUntil,
        discount,
        notes,
        lines,
      });
      setSuccess(`Quotation ${res.quotationNumber} created.`);
      setLines([]);
      setCustomerId('');
      setDiscount(0);
      setNotes('');
      setError('');
      window.setTimeout(() => setSuccess(''), 5000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save quotation.');
    }
  };

  const downloadPdf = (qId: number) => {
    const q = data?.quotations.find((x) => x.id === qId);
    if (!q) return;
    const customer = data?.customers.find((c) => c.id === q.customer_id);
    const items = (data?.quotationItems ?? []).filter((i) => i.quotation_id === qId);
    const mapped = items.map((item) => {
      const med = data?.medicines.find((m) => m.id === item.medicine_id);
      return {
        name: med?.name ?? 'Medicine',
        qty: item.qty,
        rate: item.rate,
        gstPercent: item.gst_percent,
        amount: item.total,
      };
    });
    const sub = items.reduce((s, i) => s + i.qty * i.rate, 0);
    const doc = generateQuotationPDF({
      quotationNumber: q.quotation_number,
      date: q.quotation_date,
      validUntil: q.valid_until,
      customerName: customer?.business_name || customer?.name || 'Customer',
      customerAddress: customer?.address || '',
      customerGstin: customer?.gst_number || '',
      lines: mapped,
      subtotal: sub,
      gstAmount: q.gst_amount,
      discount: q.discount,
      total: q.total_amount,
      notes: q.notes,
    });
    doc.save(`${q.quotation_number}.pdf`);
  };

  const handleConvert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!convertTarget) return;
    try {
      const res = await convertQuotationToSale(convertTarget.id, convertPaid, convertMethod);
      setSuccess(`Converted to invoice ${res.invoice}.`);
      setConvertTarget(null);
      setError('');
      window.setTimeout(() => setSuccess(''), 5000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not convert quotation.');
    }
  };

  const updateStatus = async (id: number, status: 'SENT' | 'ACCEPTED' | 'REJECTED') => {
    await db.quotations.update(id, { status });
  };

  const filteredQuotations = useMemo(() => {
    return [...(data?.quotations ?? [])]
      .filter((q) => {
        if (!search.trim()) return true;
        const cust = data?.customers.find((c) => c.id === q.customer_id);
        return [q.quotation_number, cust?.business_name, cust?.name]
          .some((v) => v?.toLowerCase().includes(search.toLowerCase()));
      })
      .sort((a, b) => b.quotation_date.localeCompare(a.quotation_date) || (b.id ?? 0) - (a.id ?? 0));
  }, [data, search]);

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">ESTIMATES & PROPOSALS</span>
          <h2>Quotations</h2>
          <p>Create price quotations, export PDFs, and convert approved quotes to invoices.</p>
        </div>
      </div>

      {success && <div className="notice notice-info" style={{ marginBottom: 14 }}><Check size={16} />{success}</div>}
      {error && <div className="notice notice-error" style={{ marginBottom: 14 }}>{error}</div>}

      <section className="card" style={{ padding: 20, marginBottom: 20 }}>
        <div className="card-heading"><div><h3>New quotation</h3><p>Prepare a formal price quote for a wholesale customer.</p></div></div>
        <form onSubmit={submit}>
          <div className="form-grid form-grid-3" style={{ marginBottom: 14 }}>
            <div className="form-group">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                <label className="form-label" style={{ margin: 0 }}>Customer *</label>
                <button
                  type="button"
                  className="text-link"
                  style={{ background: 'none', border: 0, padding: 0, fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}
                  onClick={() => setCustomerModalOpen(true)}
                >
                  <UserPlus size={13} /> + New customer
                </button>
              </div>
              <select required className="form-control" value={customerId} onChange={(e) => setCustomerId(e.target.value ? Number(e.target.value) : '')}>
                <option value="">Select customer</option>
                {activeCustomers.map((c) => <option key={c.id} value={c.id}>{c.business_name || c.name}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Quotation date</label>
              <input type="date" max={today()} className="form-control" value={quotationDate} onChange={(e) => setQuotationDate(e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">Valid until</label>
              <input type="date" min={quotationDate} className="form-control" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />
            </div>
          </div>

          <div className="form-grid form-grid-3" style={{ marginBottom: 12, alignItems: 'end' }}>
            <div className="form-group">
              <label className="form-label">Medicine</label>
              <select className="form-control" value={medicineId} onChange={(e) => chooseMedicine(e.target.value ? Number(e.target.value) : '')}>
                <option value="">Select medicine</option>
                {activeMedicines.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.gst_percent}% GST)</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Qty</label>
              <input type="number" min="1" className="form-control" value={qty} onChange={(e) => setQty(Number(e.target.value))} />
            </div>
            <div className="form-group" style={{ display: 'flex', gap: 8, alignItems: 'end' }}>
              <div style={{ flex: 1 }}>
                <label className="form-label">Rate (₹)</label>
                <input type="number" min="0" step="0.01" className="form-control" value={rate} onChange={(e) => setRate(Number(e.target.value))} />
              </div>
              <button type="button" className="btn btn-outline" onClick={addLine}><Plus size={14} /> Add</button>
            </div>
          </div>

          <div className="table-wrap" style={{ marginBottom: 14 }}>
            <table>
              <thead><tr><th>Medicine</th><th>Qty</th><th className="number-col">Rate</th><th className="number-col">GST</th><th className="number-col">Amount</th><th /></tr></thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.key}>
                    <td className="table-primary">{l.medicine.name}</td>
                    <td>{l.qty}</td>
                    <td className="number-col">{currency(l.rate)}</td>
                    <td className="number-col">{l.gstPercent}%</td>
                    <td className="number-col table-primary">{currency(l.qty * l.rate * (1 + l.gstPercent / 100))}</td>
                    <td><button type="button" className="icon-button" onClick={() => setLines((p) => p.filter((x) => x.key !== l.key))}><Trash2 size={14} /></button></td>
                  </tr>
                ))}
                {!lines.length && <tr><td colSpan={6}><div className="sale-empty"><FileText size={22} /><span>No items added yet</span></div></td></tr>}
              </tbody>
            </table>
          </div>

          <div className="form-grid" style={{ marginBottom: 14 }}>
            <div className="form-group">
              <label className="form-label">Discount (₹)</label>
              <input type="number" min="0" step="0.01" className="form-control" value={discount} onChange={(e) => setDiscount(Number(e.target.value))} />
            </div>
            <div className="form-group">
              <label className="form-label">Notes / Terms</label>
              <input className="form-control" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Delivery terms, validity notes..." />
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
            <div style={{ display: 'flex', gap: 18, fontSize: 13 }}>
              <span>Subtotal: <b>{currency(subtotal)}</b></span>
              <span>GST: <b>{currency(gstAmount)}</b></span>
              <span>Total: <b>{currency(total)}</b></span>
            </div>
            <button type="submit" className="btn btn-primary" disabled={!lines.length || !customerId}>
              <Check size={15} /> Save quotation
            </button>
          </div>
        </form>
      </section>

      <div className="toolbar directory-toolbar">
        <div className="search-wrap">
          <Search size={16} />
          <input className="form-control" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search quotation number or customer..." />
        </div>
        <span className="results-count">{filteredQuotations.length} quotation{filteredQuotations.length === 1 ? '' : 's'}</span>
      </div>

      <div className="card table-card">
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Quotation #</th><th>Customer</th><th>Date</th><th>Valid until</th><th>Status</th><th className="number-col">Total</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {filteredQuotations.map((q) => {
                const cust = data?.customers.find((c) => c.id === q.customer_id);
                return (
                  <tr key={q.id}>
                    <td className="table-primary">{q.quotation_number}</td>
                    <td>{cust?.business_name || cust?.name || 'Customer'}</td>
                    <td>{q.quotation_date}</td>
                    <td>{q.valid_until}</td>
                    <td>
                      <span className={`pill ${q.status === 'CONVERTED' || q.status === 'ACCEPTED' ? 'pill-success' : q.status === 'REJECTED' ? 'pill-danger' : 'pill-warning'}`}>
                        {q.status}
                      </span>
                    </td>
                    <td className="number-col table-primary">{currency(q.total_amount)}</td>
                    <td>
                      <div className="table-actions">
                        <button className="btn btn-outline" style={{ minHeight: 30, padding: '0 10px', fontSize: 12 }} onClick={() => q.id && downloadPdf(q.id)} title="Download PDF">
                          <Download size={13} /> PDF
                        </button>
                        {q.status !== 'CONVERTED' && q.status !== 'REJECTED' && (
                          <>
                            {q.status === 'DRAFT' && (
                              <button className="btn btn-quiet" style={{ minHeight: 30, padding: '0 8px', fontSize: 12 }} onClick={() => q.id && void updateStatus(q.id, 'ACCEPTED')}>
                                Approve
                              </button>
                            )}
                            <button
                              className="btn btn-primary"
                              style={{ minHeight: 30, padding: '0 10px', fontSize: 12 }}
                              onClick={() => {
                                setConvertTarget({ id: q.id!, number: q.quotation_number, total: q.total_amount });
                                setConvertPaid(0);
                                setConvertMethod('Cash');
                              }}
                            >
                              <ArrowRightCircle size={13} /> Convert to Invoice
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!filteredQuotations.length && (
                <tr><td colSpan={7}><div className="empty-state"><FileText size={26} /><h2>No quotations yet</h2><p>Create a quotation above to get started.</p></div></td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {convertTarget && (
        <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setConvertTarget(null); }}>
          <div className="modal">
            <div className="modal-header">
              <div><h2>Convert to Sales Invoice</h2><p>{convertTarget.number} · Total {currency(convertTarget.total)}</p></div>
              <button className="icon-button" onClick={() => setConvertTarget(null)} aria-label="Close">×</button>
            </div>
            <form onSubmit={handleConvert}>
              <div className="form-grid">
                <div className="form-group">
                  <label className="form-label">Amount received now (₹)</label>
                  <input type="number" min="0" max={convertTarget.total} step="0.01" className="form-control" value={convertPaid} onChange={(e) => setConvertPaid(Number(e.target.value))} />
                </div>
                <div className="form-group">
                  <label className="form-label">Payment method</label>
                  <select className="form-control" value={convertMethod} onChange={(e) => setConvertMethod(e.target.value)}>
                    <option>Cash</option><option>UPI</option><option>Bank transfer</option><option>Card</option><option>Cheque</option>
                  </select>
                </div>
              </div>
              <div className="form-actions">
                <button type="button" className="btn btn-outline" onClick={() => setConvertTarget(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Create Invoice & Deduct Stock</button>
              </div>
            </form>
          </div>
        </div>
      )}
      <QuickCustomerModal
        open={customerModalOpen}
        onClose={() => setCustomerModalOpen(false)}
        onSaved={(id) => setCustomerId(id)}
      />
    </div>
  );
}
