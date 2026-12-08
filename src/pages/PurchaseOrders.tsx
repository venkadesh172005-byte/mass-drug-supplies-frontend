import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, ClipboardCheck, Download, Plus, Search, Trash2, Truck } from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { QuickSupplierModal } from '../components/QuickMasterModals';
import db, { type PurchaseOrderItem } from '../db';
import { savePurchase, type PurchaseLineInput } from '../operations';
import { currency, dateAfterDays, getBusinessProfile, invoiceNumber, roundMoney, today } from '../utils';

interface DraftPoLine {
  key: string;
  medicineId: number;
  variationId: number;
  qty: number;
  rate: number;
  gstPercent: number;
}

interface GrnLine {
  poItemId: number;
  medicineId: number;
  variationId: number;
  medicineName: string;
  pendingQty: number;
  receiveQty: number;
  freeQty: number;
  batchNumber: string;
  mfgDate: string;
  expiryDate: string;
  rate: number;
  mrp: number;
  sellingPrice: number;
  gstPercent: number;
}

export default function PurchaseOrders() {
  const [supplierId, setSupplierId] = useState<number | ''>('');
  const [poDate, setPoDate] = useState(today());
  const [expectedDate, setExpectedDate] = useState(dateAfterDays(7));
  const [notes, setNotes] = useState('');
  const [medicineId, setMedicineId] = useState<number | ''>('');
  const [variationId, setVariationId] = useState<number>(0);
  const [qty, setQty] = useState(1);
  const [rate, setRate] = useState(0);
  const [gstPercent, setGstPercent] = useState(12);
  const [lines, setLines] = useState<DraftPoLine[]>([]);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [supplierModalOpen, setSupplierModalOpen] = useState(false);

  // GRN Modal
  const [grnPoId, setGrnPoId] = useState<number | null>(null);
  const [grnLines, setGrnLines] = useState<GrnLine[]>([]);
  const [grnDate, setGrnDate] = useState(today());
  const [grnPaid, setGrnPaid] = useState(0);
  const [grnMethod, setGrnMethod] = useState('Bank transfer');

  const data = useLiveQuery(async () => {
    const [suppliers, medicines, variations, pos, poItems] = await Promise.all([
      db.suppliers.toArray(),
      db.medicines.toArray(),
      db.medicineVariations.toArray(),
      db.purchaseOrders.toArray(),
      db.purchaseOrderItems.toArray(),
    ]);
    return { suppliers, medicines, variations, pos, poItems };
  });

  const medVariations = useMemo(
    () => (data?.variations ?? []).filter((v) => v.medicine_id === Number(medicineId) && v.status === 'active'),
    [data, medicineId]
  );

  const chooseMedicine = (id: number | '') => {
    setMedicineId(id);
    setVariationId(0);
    const m = data?.medicines.find((x) => x.id === Number(id));
    if (m) {
      setGstPercent(m.gst_percent);
      setRate(0);
    }
  };

  const addLine = () => {
    if (!medicineId) { setError('Select a medicine.'); return; }
    if (qty < 1 || rate < 0) { setError('Enter valid quantity and rate.'); return; }
    setLines((p) => [
      ...p,
      { key: crypto.randomUUID(), medicineId: Number(medicineId), variationId, qty, rate, gstPercent },
    ]);
    setMedicineId('');
    setVariationId(0);
    setQty(1);
    setRate(0);
    setError('');
  };

  const poTotal = roundMoney(lines.reduce((s, l) => s + l.qty * l.rate * (1 + l.gstPercent / 100), 0));

  const savePo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplierId) { setError('Select a supplier.'); return; }
    if (!lines.length) { setError('Add at least one medicine line.'); return; }
    const poNum = invoiceNumber('PO');
    await db.transaction('rw', [db.purchaseOrders, db.purchaseOrderItems], async () => {
      const poId = await db.purchaseOrders.add({
        po_number: poNum,
        supplier_id: Number(supplierId),
        po_date: poDate,
        expected_date: expectedDate,
        status: 'SENT',
        total_amount: poTotal,
        notes: notes.trim(),
        created_at: new Date().toISOString(),
      });
      if (typeof poId !== 'number') throw new Error('Could not save PO.');
      for (const l of lines) {
        await db.purchaseOrderItems.add({
          po_id: poId,
          medicine_id: l.medicineId,
          variation_id: l.variationId,
          ordered_qty: l.qty,
          received_qty: 0,
          rate: l.rate,
          gst_percent: l.gstPercent,
        });
      }
    });
    setSuccess(`Purchase Order ${poNum} created.`);
    setLines([]);
    setSupplierId('');
    setNotes('');
    setError('');
  };

  const downloadPoPdf = (poId: number) => {
    const po = data?.pos.find((x) => x.id === poId);
    if (!po) return;
    const sup = data?.suppliers.find((s) => s.id === po.supplier_id);
    const items = (data?.poItems ?? []).filter((i) => i.po_id === poId);
    const business = getBusinessProfile();
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    doc.setFontSize(15);
    doc.setFont('helvetica', 'bold');
    doc.text(business.name, 14, 18);
    doc.setFontSize(11);
    doc.text('PURCHASE ORDER', 196, 18, { align: 'right' });
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.text(`PO #: ${po.po_number}   Date: ${po.po_date}   Expected: ${po.expected_date}`, 14, 26);
    doc.text(`Supplier: ${sup?.company_name || sup?.name || 'Supplier'} (${sup?.gst_number || 'No GSTIN'})`, 14, 32);

    autoTable(doc, {
      startY: 38,
      head: [['#', 'Medicine / Variant', 'Ordered Qty', 'Rate', 'GST %', 'Est. Total']],
      body: items.map((it, idx) => {
        const med = data?.medicines.find((m) => m.id === it.medicine_id);
        const v = it.variation_id ? data?.variations.find((x) => x.id === it.variation_id) : undefined;
        return [
          idx + 1,
          `${med?.name ?? 'Medicine'}${v ? ` (${v.variation_name})` : ''}`,
          it.ordered_qty,
          currency(it.rate),
          `${it.gst_percent}%`,
          currency(it.ordered_qty * it.rate * (1 + it.gst_percent / 100)),
        ];
      }),
    });
    doc.save(`${po.po_number}.pdf`);
  };

  const openGrnModal = (poId: number) => {
    const items = (data?.poItems ?? []).filter((i) => i.po_id === poId && i.received_qty < i.ordered_qty);
    if (!items.length) { setError('All items on this PO have already been received.'); return; }
    setGrnPoId(poId);
    setGrnDate(today());
    setGrnPaid(0);
    setGrnLines(
      items.map((it) => {
        const med = data?.medicines.find((m) => m.id === it.medicine_id);
        const v = it.variation_id ? data?.variations.find((x) => x.id === it.variation_id) : undefined;
        const pending = it.ordered_qty - it.received_qty;
        return {
          poItemId: it.id!,
          medicineId: it.medicine_id,
          variationId: it.variation_id,
          medicineName: `${med?.name ?? 'Medicine'}${v ? ` (${v.variation_name})` : ''}`,
          pendingQty: pending,
          receiveQty: pending,
          freeQty: 0,
          batchNumber: '',
          mfgDate: '',
          expiryDate: '',
          rate: it.rate,
          mrp: v?.mrp ?? roundMoney(it.rate * 1.3),
          sellingPrice: v?.selling_price ?? roundMoney(it.rate * 1.2),
          gstPercent: it.gst_percent,
        };
      })
    );
    setError('');
  };

  const submitGrn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!grnPoId) return;
    const po = data?.pos.find((x) => x.id === grnPoId);
    if (!po) return;
    const toReceive = grnLines.filter((l) => l.receiveQty > 0);
    if (!toReceive.length) { setError('Enter received quantity (> 0) for at least one item.'); return; }

    try {
      const purchaseLines: PurchaseLineInput[] = [];
      for (const l of toReceive) {
        const med = data?.medicines.find((m) => m.id === l.medicineId);
        if (!med) throw new Error('Medicine not found.');
        if (!l.batchNumber.trim() || !l.expiryDate) {
          throw new Error(`Batch number and expiry date are required for ${l.medicineName}.`);
        }
        purchaseLines.push({
          medicine: med,
          variationId: l.variationId,
          batchNumber: l.batchNumber.trim(),
          expiryDate: l.expiryDate,
          mfgDate: l.mfgDate,
          qty: l.receiveQty,
          freeQty: l.freeQty,
          purchasePrice: l.rate,
          mrp: l.mrp,
          sellingPrice: l.sellingPrice,
          gstPercent: l.gstPercent,
        });
      }

      const res = await savePurchase({
        supplierId: po.supplier_id,
        date: grnDate,
        discount: 0,
        otherCharges: 0,
        paid: grnPaid,
        paymentMethod: grnMethod,
        lines: purchaseLines,
      });

      // Update PO item received_qty and PO status (supports Partial Delivery!)
      for (const l of toReceive) {
        const poItem = await db.purchaseOrderItems.get(l.poItemId) as PurchaseOrderItem | undefined;
        if (poItem) {
          await db.purchaseOrderItems.update(l.poItemId, { received_qty: poItem.received_qty + l.receiveQty });
        }
      }
      const updatedItems = await db.purchaseOrderItems.where('po_id').equals(grnPoId).toArray();
      const allDone = updatedItems.every((it) => it.received_qty >= it.ordered_qty);
      await db.purchaseOrders.update(grnPoId, { status: allDone ? 'RECEIVED' : 'PARTIAL_RECEIVED' });

      setGrnPoId(null);
      setSuccess(`GRN recorded as ${res.invoice}. PO status: ${allDone ? 'RECEIVED' : 'PARTIAL_RECEIVED'}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record GRN.');
    }
  };

  const filteredPos = useMemo(() => {
    return [...(data?.pos ?? [])]
      .filter((po) => {
        if (!search.trim()) return true;
        const sup = data?.suppliers.find((s) => s.id === po.supplier_id);
        return [po.po_number, sup?.company_name, sup?.name].some((v) => v?.toLowerCase().includes(search.toLowerCase()));
      })
      .sort((a, b) => (b.id ?? 0) - (a.id ?? 0));
  }, [data, search]);

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">PROCUREMENT &amp; GRN</span>
          <h2>Purchase Orders &amp; Goods Receipt (GRN)</h2>
          <p>Create purchase orders, export PO PDFs, and receive full or partial deliveries into batch stock.</p>
        </div>
      </div>

      {error && <div className="notice notice-error" style={{ marginBottom: 14 }}>{error}</div>}
      {success && <div className="notice notice-info" style={{ marginBottom: 14 }}><Check size={16} />{success}</div>}

      <section className="card" style={{ padding: 20, marginBottom: 20 }}>
        <div className="card-heading"><div><h3>Create Purchase Order</h3></div></div>
        <form onSubmit={savePo}>
          <div className="form-grid form-grid-3" style={{ marginBottom: 14 }}>
            <div className="form-group">
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                <label className="form-label" style={{ margin: 0 }}>Supplier *</label>
                <button type="button" className="text-link" style={{ background: 'none', border: 0, padding: 0, fontSize: 12, cursor: 'pointer' }} onClick={() => setSupplierModalOpen(true)}>+ New supplier</button>
              </div>
              <select required className="form-control" value={supplierId} onChange={(e) => setSupplierId(e.target.value ? Number(e.target.value) : '')}>
                <option value="">Select supplier</option>
                {(data?.suppliers ?? []).filter((s) => s.status === 'active').map((s) => <option key={s.id} value={s.id}>{s.company_name || s.name}</option>)}
              </select>
            </div>
            <div className="form-group"><label className="form-label">PO Date</label><input type="date" max={today()} className="form-control" value={poDate} onChange={(e) => setPoDate(e.target.value)} /></div>
            <div className="form-group"><label className="form-label">Expected Delivery</label><input type="date" min={poDate} className="form-control" value={expectedDate} onChange={(e) => setExpectedDate(e.target.value)} /></div>
          </div>

          <div className="form-grid form-grid-3" style={{ marginBottom: 12, alignItems: 'end' }}>
            <div className="form-group">
              <label className="form-label">Medicine</label>
              <select className="form-control" value={medicineId} onChange={(e) => chooseMedicine(e.target.value ? Number(e.target.value) : '')}>
                <option value="">Select medicine</option>
                {(data?.medicines ?? []).filter((m) => m.status === 'active').map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </div>
            {medVariations.length > 0 && (
              <div className="form-group">
                <label className="form-label">Variant</label>
                <select className="form-control" value={variationId} onChange={(e) => {
                  const vid = Number(e.target.value);
                  setVariationId(vid);
                  const v = medVariations.find((x) => x.id === vid);
                  if (v) setRate(v.purchase_price ?? 0);
                }}>
                  <option value={0}>Standard</option>
                  {medVariations.map((v) => <option key={v.id} value={v.id}>{v.variation_name} ({v.sku})</option>)}
                </select>
              </div>
            )}
            <div className="form-group"><label className="form-label">Order Qty</label><input type="number" min="1" className="form-control" value={qty} onChange={(e) => setQty(Number(e.target.value))} /></div>
            <div className="form-group" style={{ display: 'flex', gap: 8, alignItems: 'end' }}>
              <div style={{ flex: 1 }}><label className="form-label">Est. Rate (₹)</label><input type="number" min="0" step="0.01" className="form-control" value={rate} onChange={(e) => setRate(Number(e.target.value))} /></div>
              <button type="button" className="btn btn-outline" onClick={addLine}><Plus size={14} /> Add</button>
            </div>
          </div>

          {lines.length > 0 && (
            <div className="table-wrap" style={{ marginBottom: 12 }}>
              <table>
                <thead><tr><th>Medicine</th><th>Qty</th><th className="number-col">Rate</th><th className="number-col">Est. Total</th><th /></tr></thead>
                <tbody>
                  {lines.map((l) => {
                    const m = data?.medicines.find((x) => x.id === l.medicineId);
                    const v = l.variationId ? data?.variations.find((x) => x.id === l.variationId) : undefined;
                    return (
                      <tr key={l.key}>
                        <td>{m?.name}{v ? ` (${v.variation_name})` : ''}</td>
                        <td>{l.qty}</td>
                        <td className="number-col">{currency(l.rate)}</td>
                        <td className="number-col">{currency(l.qty * l.rate * (1 + l.gstPercent / 100))}</td>
                        <td><button type="button" className="icon-button" onClick={() => setLines((p) => p.filter((x) => x.key !== l.key))}><Trash2 size={13} /></button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <input className="form-control" style={{ maxWidth: 360 }} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="PO notes / delivery instructions..." />
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <span>Est. Total: <b>{currency(poTotal)}</b></span>
              <button type="submit" className="btn btn-primary" disabled={!lines.length || !supplierId}><Check size={15} /> Create PO</button>
            </div>
          </div>
        </form>
      </section>

      <div className="toolbar directory-toolbar">
        <div className="search-wrap"><Search size={16} /><input className="form-control" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search PO number or supplier..." /></div>
        <span className="results-count">{filteredPos.length} purchase order{filteredPos.length === 1 ? '' : 's'}</span>
      </div>

      <div className="card table-card">
        <div className="table-wrap">
          <table>
            <thead><tr><th>PO #</th><th>Supplier</th><th>Date</th><th>Expected</th><th>Status</th><th className="number-col">Est. Total</th><th>Actions</th></tr></thead>
            <tbody>
              {filteredPos.map((po) => {
                const sup = data?.suppliers.find((s) => s.id === po.supplier_id);
                return (
                  <tr key={po.id}>
                    <td className="table-primary">{po.po_number}</td>
                    <td>{sup?.company_name || sup?.name || 'Supplier'}</td>
                    <td>{po.po_date}</td>
                    <td>{po.expected_date}</td>
                    <td><span className={`pill ${po.status === 'RECEIVED' ? 'pill-success' : po.status === 'CANCELLED' ? 'pill-danger' : 'pill-warning'}`}>{po.status}</span></td>
                    <td className="number-col table-primary">{currency(po.total_amount)}</td>
                    <td>
                      <div className="table-actions">
                        <button className="btn btn-outline" style={{ minHeight: 28, padding: '0 8px', fontSize: 11 }} onClick={() => po.id && downloadPoPdf(po.id)}><Download size={12} /> PO PDF</button>
                        {(po.status === 'SENT' || po.status === 'PARTIAL_RECEIVED') && (
                          <>
                            <button className="btn btn-primary" style={{ minHeight: 28, padding: '0 8px', fontSize: 11 }} onClick={() => po.id && openGrnModal(po.id)}><ClipboardCheck size={12} /> Receive (GRN)</button>
                            <button className="btn btn-quiet" style={{ minHeight: 28, padding: '0 8px', fontSize: 11 }} onClick={() => po.id && void db.purchaseOrders.update(po.id, { status: 'CANCELLED' })}>Cancel</button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!filteredPos.length && <tr><td colSpan={7}><div className="empty-state"><Truck size={24} /><h2>No purchase orders yet</h2></div></td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {grnPoId && (
        <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setGrnPoId(null); }}>
          <div className="modal" style={{ maxWidth: 940 }}>
            <div className="modal-header">
              <div><h2>Goods Received Note (GRN)</h2><p>Enter batch number, expiry, and received quantity (supports partial delivery).</p></div>
              <button className="icon-button" onClick={() => setGrnPoId(null)} aria-label="Close">×</button>
            </div>
            <form onSubmit={submitGrn}>
              <div className="form-grid form-grid-3" style={{ marginBottom: 12 }}>
                <div className="form-group"><label className="form-label">GRN Date</label><input type="date" max={today()} className="form-control" value={grnDate} onChange={(e) => setGrnDate(e.target.value)} /></div>
                <div className="form-group"><label className="form-label">Paid Now (₹)</label><input type="number" min="0" step="0.01" className="form-control" value={grnPaid} onChange={(e) => setGrnPaid(Number(e.target.value))} /></div>
                <div className="form-group"><label className="form-label">Method</label><select className="form-control" value={grnMethod} onChange={(e) => setGrnMethod(e.target.value)}><option>Bank transfer</option><option>Cash</option><option>UPI</option><option>Cheque</option></select></div>
              </div>
              <div className="table-wrap" style={{ marginBottom: 14 }}>
                <table>
                  <thead><tr><th>Medicine</th><th>Pending</th><th>Receive Qty</th><th>Free</th><th>Batch # *</th><th>Expiry *</th><th>Rate</th><th>MRP</th></tr></thead>
                  <tbody>
                    {grnLines.map((l, idx) => (
                      <tr key={l.poItemId}>
                        <td className="table-primary">{l.medicineName}</td>
                        <td>{l.pendingQty}</td>
                        <td><input type="number" min="0" max={l.pendingQty} className="form-control" style={{ width: 65 }} value={l.receiveQty} onChange={(e) => setGrnLines((p) => p.map((x, i) => i === idx ? { ...x, receiveQty: Number(e.target.value) } : x))} /></td>
                        <td><input type="number" min="0" className="form-control" style={{ width: 55 }} value={l.freeQty} onChange={(e) => setGrnLines((p) => p.map((x, i) => i === idx ? { ...x, freeQty: Number(e.target.value) } : x))} /></td>
                        <td><input className="form-control" style={{ width: 95 }} value={l.batchNumber} onChange={(e) => setGrnLines((p) => p.map((x, i) => i === idx ? { ...x, batchNumber: e.target.value } : x))} /></td>
                        <td><input type="date" className="form-control" style={{ width: 130 }} value={l.expiryDate} onChange={(e) => setGrnLines((p) => p.map((x, i) => i === idx ? { ...x, expiryDate: e.target.value } : x))} /></td>
                        <td><input type="number" min="0" step="0.01" className="form-control" style={{ width: 80 }} value={l.rate} onChange={(e) => setGrnLines((p) => p.map((x, i) => i === idx ? { ...x, rate: Number(e.target.value) } : x))} /></td>
                        <td><input type="number" min="0" step="0.01" className="form-control" style={{ width: 80 }} value={l.mrp} onChange={(e) => setGrnLines((p) => p.map((x, i) => i === idx ? { ...x, mrp: Number(e.target.value) } : x))} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="form-actions">
                <button type="button" className="btn btn-outline" onClick={() => setGrnPoId(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Finalize GRN &amp; Update Stock</button>
              </div>
            </form>
          </div>
        </div>
      )}

      <QuickSupplierModal open={supplierModalOpen} onClose={() => setSupplierModalOpen(false)} onSaved={(id) => setSupplierId(id)} />
    </div>
  );
}
