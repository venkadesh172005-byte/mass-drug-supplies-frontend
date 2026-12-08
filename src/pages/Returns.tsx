import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, Download, RotateCcw, XCircle } from 'lucide-react';
import db, { type ReturnEntry } from '../db';
import { generateVendorReturnMemoPDF } from '../pdf';
import { currency, invoiceNumber, roundMoney, today } from '../utils';

export default function Returns() {
  const [returnType, setReturnType] = useState<'SALES_RETURN' | 'PURCHASE_RETURN'>('SALES_RETURN');
  const [partyId, setPartyId] = useState<number | ''>('');
  const [referenceInvoice, setReferenceInvoice] = useState('');
  const [medicineId, setMedicineId] = useState<number | ''>('');
  const [batchId, setBatchId] = useState<number | ''>('');
  const [qty, setQty] = useState(1);
  const [amount, setAmount] = useState(0);
  const [condition, setCondition] = useState<'RESALEABLE' | 'DAMAGED' | 'EXPIRED'>('RESALEABLE');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const data = useLiveQuery(async () => {
    const [customers, suppliers, medicines, batches, returns] = await Promise.all([
      db.customers.toArray(),
      db.suppliers.toArray(),
      db.medicines.toArray(),
      db.batches.toArray(),
      db.returns.toArray(),
    ]);
    return { customers, suppliers, medicines, batches, returns };
  });

  const medBatches = (data?.batches ?? []).filter((b) => b.medicine_id === Number(medicineId));

  const submitReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!partyId || !medicineId || !batchId) { setError('Select party, medicine, and batch.'); return; }
    if (qty < 1 || amount < 0) { setError('Enter valid quantity and refund/credit amount.'); return; }
    if (!reason.trim()) { setError('Enter a return reason.'); return; }

    const retNum = invoiceNumber('RET');
    await db.returns.add({
      return_number: retNum,
      return_type: returnType,
      party_id: Number(partyId),
      reference_invoice: referenceInvoice.trim(),
      date: today(),
      medicine_id: Number(medicineId),
      batch_id: Number(batchId),
      qty,
      amount: roundMoney(amount),
      reason: reason.trim(),
      condition,
      status: 'PENDING',
      created_at: new Date().toISOString(),
    });
    setSuccess(`Return ${retNum} logged and awaiting approval.`);
    setPartyId('');
    setMedicineId('');
    setBatchId('');
    setQty(1);
    setAmount(0);
    setReason('');
    setError('');
  };

  const approveReturn = async (ret: ReturnEntry) => {
    if (!ret.id) return;
    try {
      await db.transaction('rw', [db.returns, db.batches, db.stockLedger, db.creditLedger], async () => {
        const batch = await db.batches.get(ret.batch_id);
        if (!batch) throw new Error('Batch not found.');

        if (ret.return_type === 'SALES_RETURN') {
          // Only resaleable items go back into available_qty
          const newQty = ret.condition === 'RESALEABLE' ? batch.available_qty + ret.qty : batch.available_qty;
          await db.batches.update(batch.id!, { available_qty: newQty });
          await db.stockLedger.add({
            date: today(),
            medicine_id: ret.medicine_id,
            variation_id: batch.variation_id || 0,
            batch_id: batch.id!,
            transaction_type: ret.condition === 'RESALEABLE' ? 'RETURN' : ret.condition === 'EXPIRED' ? 'EXPIRED' : 'DAMAGE',
            reference_id: ret.id!,
            qty_in: ret.condition === 'RESALEABLE' ? ret.qty : 0,
            qty_out: 0,
            balance: newQty,
            notes: `Sales Return ${ret.return_number} (${ret.condition}): ${ret.reason}`,
          });
          // Credit customer ledger
          const entries = await db.creditLedger.where('customer_id').equals(ret.party_id).toArray();
          const prevBal = entries.length ? entries.sort((a, b) => (b.id ?? 0) - (a.id ?? 0))[0].balance : 0;
          await db.creditLedger.add({
            customer_id: ret.party_id,
            date: today(),
            type: 'ADJUSTMENT',
            reference_id: ret.id!,
            debit: 0,
            credit: ret.amount,
            balance: roundMoney(prevBal - ret.amount),
            notes: `Credit Note ${ret.return_number}`,
            created_at: new Date().toISOString(),
          });
        } else {
          // Purchase return deducts from batch
          if (ret.qty > batch.available_qty) throw new Error(`Only ${batch.available_qty} units left in batch ${batch.batch_number}.`);
          const newQty = batch.available_qty - ret.qty;
          await db.batches.update(batch.id!, { available_qty: newQty });
          await db.stockLedger.add({
            date: today(),
            medicine_id: ret.medicine_id,
            variation_id: batch.variation_id || 0,
            batch_id: batch.id!,
            transaction_type: 'RETURN',
            reference_id: ret.id!,
            qty_in: 0,
            qty_out: ret.qty,
            balance: newQty,
            notes: `Purchase Return ${ret.return_number}: ${ret.reason}`,
          });
        }
        await db.returns.update(ret.id!, { status: 'APPROVED' });
      });
      setSuccess(`Return ${ret.return_number} approved and stock updated.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Approval failed.');
    }
  };

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">CREDIT &amp; DEBIT NOTES</span>
          <h2>Returns &amp; Damaged Stock</h2>
          <p>Manage customer sales returns, supplier purchase returns, batch verification, and return approvals.</p>
        </div>
      </div>

      {error && <div className="notice notice-error" style={{ marginBottom: 14 }}>{error}</div>}
      {success && <div className="notice notice-info" style={{ marginBottom: 14 }}><Check size={16} />{success}</div>}

      <section className="card" style={{ padding: 20, marginBottom: 20 }}>
        <div className="card-heading"><div><h3>Record Return Request</h3></div></div>
        <form onSubmit={submitReturn}>
          <div className="form-grid form-grid-3">
            <div className="form-group">
              <label className="form-label">Return Type</label>
              <select className="form-control" value={returnType} onChange={(e) => { setReturnType(e.target.value as typeof returnType); setPartyId(''); }}>
                <option value="SALES_RETURN">Customer Sales Return (Credit Note)</option>
                <option value="PURCHASE_RETURN">Supplier Purchase Return (Debit Note)</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">{returnType === 'SALES_RETURN' ? 'Customer *' : 'Supplier *'}</label>
              <select required className="form-control" value={partyId} onChange={(e) => setPartyId(e.target.value ? Number(e.target.value) : '')}>
                <option value="">Select...</option>
                {returnType === 'SALES_RETURN'
                  ? (data?.customers ?? []).map((c) => <option key={c.id} value={c.id}>{c.business_name || c.name}</option>)
                  : (data?.suppliers ?? []).map((s) => <option key={s.id} value={s.id}>{s.company_name || s.name}</option>)}
              </select>
            </div>
            <div className="form-group"><label className="form-label">Ref. Invoice #</label><input className="form-control" value={referenceInvoice} onChange={(e) => setReferenceInvoice(e.target.value)} placeholder="INV-... or PUR-..." /></div>
            <div className="form-group">
              <label className="form-label">Medicine *</label>
              <select required className="form-control" value={medicineId} onChange={(e) => { setMedicineId(e.target.value ? Number(e.target.value) : ''); setBatchId(''); }}>
                <option value="">Select medicine</option>
                {(data?.medicines ?? []).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Batch *</label>
              <select required className="form-control" value={batchId} onChange={(e) => setBatchId(e.target.value ? Number(e.target.value) : '')}>
                <option value="">Select batch</option>
                {medBatches.map((b) => <option key={b.id} value={b.id}>{b.batch_number} (Exp: {b.expiry_date}, Avail: {b.available_qty})</option>)}
              </select>
            </div>
            <div className="form-group"><label className="form-label">Condition</label><select className="form-control" value={condition} onChange={(e) => setCondition(e.target.value as typeof condition)}><option value="RESALEABLE">Resaleable (Restock)</option><option value="DAMAGED">Damaged</option><option value="EXPIRED">Expired</option></select></div>
            <div className="form-group"><label className="form-label">Return Qty *</label><input required type="number" min="1" className="form-control" value={qty} onChange={(e) => setQty(Number(e.target.value))} /></div>
            <div className="form-group"><label className="form-label">Credit / Refund Amount (₹)</label><input type="number" min="0" step="0.01" className="form-control" value={amount} onChange={(e) => setAmount(Number(e.target.value))} /></div>
            <div className="form-group"><label className="form-label">Reason *</label><input required className="form-control" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Damaged in transit, near expiry, etc." /></div>
          </div>
          <div className="form-actions"><button type="submit" className="btn btn-primary"><RotateCcw size={14} /> Submit Return</button></div>
        </form>
      </section>

      <div className="card table-card">
        <div className="table-wrap">
          <table>
            <thead><tr><th>Return #</th><th>Type</th><th>Medicine / Batch</th><th>Condition</th><th>Qty</th><th className="number-col">Amount</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              {[...(data?.returns ?? [])].sort((a, b) => (b.id ?? 0) - (a.id ?? 0)).map((r) => {
                const med = data?.medicines.find((m) => m.id === r.medicine_id);
                const batch = data?.batches.find((b) => b.id === r.batch_id);
                return (
                  <tr key={r.id}>
                    <td className="table-primary">{r.return_number}</td>
                    <td><span className="pill">{r.return_type === 'SALES_RETURN' ? 'Sales Return' : 'Purchase Return'}</span></td>
                    <td><div>{med?.name ?? '—'}</div><div className="table-secondary">Batch {batch?.batch_number ?? '—'} · {r.reason}</div></td>
                    <td>{r.condition}</td>
                    <td>{r.qty}</td>
                    <td className="number-col table-primary">{currency(r.amount)}</td>
                    <td><span className={`pill ${r.status === 'APPROVED' ? 'pill-success' : r.status === 'REJECTED' ? 'pill-danger' : 'pill-warning'}`}>{r.status}</span></td>
                    <td>
                      <div className="table-actions">
                        <button
                          className="btn btn-outline"
                          style={{ minHeight: 28, padding: '0 8px', fontSize: 11 }}
                          title="Download VRM / Return Memo PDF"
                          onClick={() => {
                            const party = r.return_type === 'PURCHASE_RETURN'
                              ? data?.suppliers.find((s) => s.id === r.party_id)
                              : data?.customers.find((c) => c.id === r.party_id);
                            const partyName = r.return_type === 'PURCHASE_RETURN'
                              ? ((party as { company_name?: string; name?: string })?.company_name || party?.name || 'Supplier')
                              : ((party as { business_name?: string; name?: string })?.business_name || party?.name || 'Customer');
                            const doc = generateVendorReturnMemoPDF({
                              returnNumber: r.return_number,
                              returnType: r.return_type,
                              date: r.date,
                              referenceInvoice: r.reference_invoice,
                              partyName,
                              partyAddress: party?.address || '',
                              partyGstin: party?.gst_number || '',
                              medicineName: med?.name || 'Medicine',
                              batchNumber: batch?.batch_number || '—',
                              expiryDate: batch?.expiry_date || '—',
                              qty: r.qty,
                              condition: r.condition,
                              reason: r.reason,
                              amount: r.amount,
                              status: r.status,
                            });
                            doc.save(`${r.return_number}-VRM.pdf`);
                          }}
                        >
                          <Download size={12} /> VRM PDF
                        </button>
                        {r.status === 'PENDING' && (
                          <>
                            <button className="btn btn-primary" style={{ minHeight: 28, padding: '0 8px', fontSize: 11 }} onClick={() => void approveReturn(r)}><Check size={12} /> Approve</button>
                            <button className="btn btn-quiet" style={{ minHeight: 28, padding: '0 8px', fontSize: 11 }} onClick={() => r.id && void db.returns.update(r.id, { status: 'REJECTED' })}><XCircle size={12} /> Reject</button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!(data?.returns ?? []).length && <tr><td colSpan={8}><div className="empty-state"><RotateCcw size={24} /><h2>No return records yet</h2></div></td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
