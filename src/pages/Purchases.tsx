import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, Download, PackagePlus, Plus, Trash2, Truck, UserPlus } from 'lucide-react';
import { QuickSupplierModal } from '../components/QuickMasterModals';
import db, { type Medicine } from '../db';
import { savePurchase, type PurchaseLineInput } from '../operations';
import { generatePurchaseReceiptPDF } from '../pdf';
import { currency, today } from '../utils';

type DraftLine = PurchaseLineInput & { key: string };
const blankLine = (medicine: Medicine): PurchaseLineInput => ({
  medicine, variationId: 0, batchNumber: '', expiryDate: '', mfgDate: '', qty: 1, freeQty: 0,
  purchasePrice: 0, mrp: 0, sellingPrice: 0, gstPercent: medicine.gst_percent,
});

export default function Purchases() {
  const [supplierId, setSupplierId] = useState<number | ''>('');
  const [purchaseDate, setPurchaseDate] = useState(today());
  const [medicineId, setMedicineId] = useState<number | ''>('');
  const [lineForm, setLineForm] = useState<PurchaseLineInput | null>(null);
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [discount, setDiscount] = useState(0);
  const [otherCharges, setOtherCharges] = useState(0);
  const [paid, setPaid] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [supplierModalOpen, setSupplierModalOpen] = useState(false);
  const data = useLiveQuery(async () => {
    const [suppliers, medicines, variations, purchases] = await Promise.all([
      db.suppliers.toArray(),
      db.medicines.toArray(),
      db.medicineVariations.toArray(),
      db.purchases.toArray(),
    ]);
    return { suppliers, medicines, variations, purchases };
  });
  const subtotal = lines.reduce((sum, line) => sum + line.qty * line.purchasePrice, 0);
  const gst = lines.reduce((sum, line) => sum + line.qty * line.purchasePrice * line.gstPercent / 100, 0);
  const total = Math.max(0, subtotal + gst - discount + otherCharges);
  const recent = [...(data?.purchases ?? [])].sort((a, b) => b.purchase_date.localeCompare(a.purchase_date) || (b.id ?? 0) - (a.id ?? 0)).slice(0, 7);

  const chooseMedicine = (id: number | '') => {
    setMedicineId(id);
    const medicine = data?.medicines.find((entry) => entry.id === Number(id));
    setLineForm(medicine ? blankLine(medicine) : null);
  };
  const addLine = () => {
    if (!lineForm) { setError('Select a medicine to receive into stock.'); return; }
    if (!lineForm.batchNumber.trim() || !lineForm.expiryDate) { setError('Batch number and expiry date are required.'); return; }
    if (lineForm.expiryDate < purchaseDate) { setError('Expired batches cannot be received into stock.'); return; }
    if (!Number.isInteger(lineForm.qty) || lineForm.qty < 1 || !Number.isInteger(lineForm.freeQty) || lineForm.freeQty < 0) { setError('Quantities must be whole numbers; purchase quantity must be at least one.'); return; }
    if ([lineForm.purchasePrice, lineForm.mrp, lineForm.sellingPrice].some((amount) => !Number.isFinite(amount) || amount < 0)) { setError('Enter valid non-negative prices.'); return; }
    if (!Number.isFinite(lineForm.gstPercent) || lineForm.gstPercent < 0 || lineForm.gstPercent > 100) { setError('GST must be a number from 0 to 100%.'); return; }
    if (lineForm.mfgDate && (lineForm.mfgDate > lineForm.expiryDate || lineForm.mfgDate > purchaseDate)) { setError('Manufacture date must be before expiry and no later than purchase date.'); return; }
    if (lines.some((line) => line.medicine.id === lineForm.medicine.id && line.batchNumber.toLowerCase() === lineForm.batchNumber.toLowerCase())) { setError('This batch is already on the purchase.'); return; }
    setLines((current) => [...current, { ...lineForm, key: crypto.randomUUID() }]);
    setMedicineId('');
    setLineForm(null);
    setError('');
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!supplierId) { setError('Choose a supplier for this purchase.'); return; }
    if (!lines.length) { setError('Add at least one product batch to receive stock.'); return; }
    if (discount < 0 || discount > subtotal + gst || otherCharges < 0 || paid < 0 || paid > total) { setError('Check discount, other charges and amount paid values.'); return; }
    try {
      const result = await savePurchase({ supplierId: Number(supplierId), date: purchaseDate, discount, otherCharges, paid, paymentMethod, lines });
      setSuccess(`${result.invoice} saved. ${lines.reduce((sum, line) => sum + line.qty + line.freeQty, 0)} units added to stock.`);
      setSupplierId(''); setLines([]); setDiscount(0); setOtherCharges(0); setPaid(0); setError('');
      window.setTimeout(() => setSuccess(''), 6500);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save this purchase.'); }
  };

  return <div className="page purchases-page">
    <div className="page-heading"><div><span className="eyebrow">GOODS RECEIPT & STOCK IN</span><h2>Record a purchase</h2><p>Receive supplier stock into traceable batches with expiry dates.</p></div><span className="pill pill-success"><PackagePlus size={12} /> Stock updates automatically</span></div>
    {!data?.suppliers.length && <div className="notice notice-warning" style={{ marginBottom: 16 }}>Add a supplier before recording a purchase. <a className="text-link" href="/suppliers">Open supplier directory →</a></div>}
    {success && <div className="notice notice-info purchase-success"><Check size={16} />{success}</div>}
    <div className="purchase-layout">
      <section className="card purchase-workspace"><form onSubmit={submit}>
        <div className="sale-customer-row">
          <div className="form-group">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
              <label className="form-label" style={{ margin: 0 }}>Supplier *</label>
              <button
                type="button"
                className="text-link"
                style={{ background: 'none', border: 0, padding: 0, fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}
                onClick={() => setSupplierModalOpen(true)}
              >
                <UserPlus size={13} /> + New supplier
              </button>
            </div>
            <select required className="form-control" value={supplierId} onChange={(event) => setSupplierId(event.target.value ? Number(event.target.value) : '')}><option value="">Select supplier</option>{(data?.suppliers ?? []).filter((supplier) => supplier.status === 'active').map((supplier) => <option value={supplier.id} key={supplier.id}>{supplier.company_name || supplier.name}</option>)}</select>
          </div>
          <div className="form-group"><label className="form-label">Purchase date</label><input type="date" max={today()} className="form-control" value={purchaseDate} onChange={(event) => setPurchaseDate(event.target.value)} /></div>
        </div>
        <div className="sale-section-head"><div><h3>Received products</h3><p>Every received product is saved as a separate medicine batch.</p></div></div>
        <div className="purchase-product-form">
          <div className="form-group"><label className="form-label">Medicine *</label><select className="form-control" value={medicineId} onChange={(event) => chooseMedicine(event.target.value ? Number(event.target.value) : '')}><option value="">Select medicine</option>{(data?.medicines ?? []).filter((medicine) => medicine.status === 'active').map((medicine) => <option value={medicine.id} key={medicine.id}>{medicine.name}</option>)}</select></div>
          {lineForm && (data?.variations ?? []).filter((v) => v.medicine_id === lineForm.medicine.id).length > 0 && (
            <div className="form-group">
              <label className="form-label">Variant *</label>
              <select
                className="form-control"
                value={lineForm.variationId ?? 0}
                onChange={(e) => {
                  const vid = Number(e.target.value);
                  const v = (data?.variations ?? []).find((x) => x.id === vid);
                  setLineForm({
                    ...lineForm,
                    variationId: vid,
                    purchasePrice: v?.purchase_price ?? lineForm.purchasePrice,
                    mrp: v?.mrp ?? lineForm.mrp,
                    sellingPrice: v?.selling_price ?? lineForm.sellingPrice,
                    gstPercent: v?.gst_percent ?? lineForm.gstPercent,
                  });
                }}
              >
                <option value={0}>Standard / Default</option>
                {(data?.variations ?? []).filter((v) => v.medicine_id === lineForm.medicine.id && v.status === 'active').map((v) => (
                  <option key={v.id} value={v.id}>{v.variation_name} ({v.sku || 'No SKU'})</option>
                ))}
              </select>
            </div>
          )}
          <div className="form-group"><label className="form-label">Batch number *</label><input className="form-control" value={lineForm?.batchNumber ?? ''} onChange={(event) => lineForm && setLineForm({ ...lineForm, batchNumber: event.target.value })} /></div>
          <div className="form-group"><label className="form-label">Manufactured</label><input type="date" className="form-control" value={lineForm?.mfgDate ?? ''} onChange={(event) => lineForm && setLineForm({ ...lineForm, mfgDate: event.target.value })} /></div>
          <div className="form-group"><label className="form-label">Expiry date *</label><input type="date" className="form-control" value={lineForm?.expiryDate ?? ''} onChange={(event) => lineForm && setLineForm({ ...lineForm, expiryDate: event.target.value })} /></div>
          <div className="form-group"><label className="form-label">Qty</label><input type="number" min="1" className="form-control" value={lineForm?.qty ?? 1} onChange={(event) => lineForm && setLineForm({ ...lineForm, qty: Number(event.target.value) })} /></div>
          <div className="form-group"><label className="form-label">Free qty</label><input type="number" min="0" className="form-control" value={lineForm?.freeQty ?? 0} onChange={(event) => lineForm && setLineForm({ ...lineForm, freeQty: Number(event.target.value) })} /></div>
          <div className="form-group"><label className="form-label">Purchase rate (₹)</label><input type="number" min="0" step="0.01" className="form-control" value={lineForm?.purchasePrice ?? 0} onChange={(event) => lineForm && setLineForm({ ...lineForm, purchasePrice: Number(event.target.value) })} /></div>
          <div className="form-group"><label className="form-label">MRP (₹)</label><input type="number" min="0" step="0.01" className="form-control" value={lineForm?.mrp ?? 0} onChange={(event) => lineForm && setLineForm({ ...lineForm, mrp: Number(event.target.value) })} /></div>
          <div className="form-group"><label className="form-label">Selling price (₹)</label><input type="number" min="0" step="0.01" className="form-control" value={lineForm?.sellingPrice ?? 0} onChange={(event) => lineForm && setLineForm({ ...lineForm, sellingPrice: Number(event.target.value) })} /></div>
          <div className="form-group"><label className="form-label">GST (%)</label><input type="number" min="0" max="100" step="0.01" className="form-control" value={lineForm?.gstPercent ?? 0} onChange={(event) => lineForm && setLineForm({ ...lineForm, gstPercent: Number(event.target.value) })} /></div>
        </div>
        <div className="purchase-product-actions"><span className="field-hint">Manufacture date is optional. Product GST rate is prefilled from its catalog entry.</span><button type="button" className="btn btn-outline" onClick={addLine}><Plus size={14} /> Add batch to purchase</button></div>
        {error && <div className="notice notice-error purchase-error">{error}</div>}
        <div className="purchase-lines table-wrap"><table><thead><tr><th>Medicine / batch</th><th>Expiry</th><th>Qty / free</th><th className="number-col">Rate</th><th className="number-col">GST</th><th className="number-col">Amount</th><th /></tr></thead><tbody>
          {lines.map((line) => <tr key={line.key}><td><div className="table-primary">{line.medicine.name}</div><div className="table-secondary">Batch {line.batchNumber}</div></td><td>{line.expiryDate}</td><td>{line.qty} + {line.freeQty}</td><td className="number-col">{currency(line.purchasePrice)}</td><td className="number-col">{line.gstPercent}%</td><td className="number-col table-primary">{currency(line.qty * line.purchasePrice * (1 + line.gstPercent / 100))}</td><td><button type="button" className="icon-button remove-line" aria-label="Remove batch" onClick={() => setLines((current) => current.filter((entry) => entry.key !== line.key))}><Trash2 size={14} /></button></td></tr>)}
          {!lines.length && <tr><td colSpan={7}><div className="sale-empty"><Truck size={23} /><span>No received batches yet</span><small>Complete the product details and add a batch.</small></div></td></tr>}
        </tbody></table></div>
        <div className="purchase-bottom">
          <div className="purchase-adjustments"><div className="form-group"><label className="form-label">Discount (₹)</label><input type="number" min="0" step="0.01" className="form-control" value={discount} onChange={(event) => setDiscount(Number(event.target.value))} /></div><div className="form-group"><label className="form-label">Other charges (₹)</label><input type="number" min="0" step="0.01" className="form-control" value={otherCharges} onChange={(event) => setOtherCharges(Number(event.target.value))} /></div><div className="form-group"><label className="form-label">Paid now (₹)</label><input type="number" min="0" step="0.01" className="form-control" value={paid} onChange={(event) => setPaid(Number(event.target.value))} /></div><div className="form-group"><label className="form-label">Payment method</label><select className="form-control" value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}><option>Cash</option><option>UPI</option><option>Bank transfer</option><option>Card</option><option>Cheque</option></select></div></div>
          <div className="sale-totals"><div><span>Subtotal</span><b>{currency(subtotal)}</b></div><div><span>GST</span><b>{currency(gst)}</b></div><div><span>Balance due</span><b>{currency(Math.max(0, total - paid))}</b></div><div className="grand-total"><span>Total purchase</span><b>{currency(total)}</b></div></div>
        </div>
        <div className="purchase-submit"><span className="field-hint">Purchase, batch stock and stock ledger are saved together.</span><button className="btn btn-primary" disabled={!data?.suppliers.length || !lines.length}><Check size={16} /> Save purchase & receive stock</button></div>
      </form></section>
      <aside className="card purchase-aside"><div className="card-heading"><div><h3>Recent purchases</h3><p>Recorded supplier receipts</p></div></div>
        {recent.map((purchase) => {
          const supplier = data?.suppliers.find((entry) => entry.id === purchase.supplier_id);
          return (
            <div className="recent-invoice" key={purchase.id}>
              <div className="recent-invoice-mark purchase-mark"><Truck size={15} /></div>
              <div className="recent-invoice-copy"><strong>{purchase.invoice_number}</strong><span>{supplier?.company_name || supplier?.name} · {purchase.purchase_date}</span></div>
              <div className="recent-invoice-amount" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <div>
                  {currency(purchase.total_amount)}
                  <span className={`pill ${purchase.payment_status === 'PAID' ? 'pill-success' : purchase.payment_status === 'PARTIAL' ? 'pill-warning' : 'pill-danger'}`}>{purchase.payment_status}</span>
                </div>
                <button
                  type="button"
                  className="icon-button"
                  style={{ width: 28, height: 28 }}
                  title="Download Vendor Receipt (VRM) PDF"
                  onClick={async () => {
                    if (!purchase.id) return;
                    const [pItems, allBatches] = await Promise.all([
                      db.purchaseItems.where('purchase_id').equals(purchase.id).toArray(),
                      db.batches.toArray(),
                    ]);
                    const doc = generatePurchaseReceiptPDF({
                      invoiceNumber: purchase.invoice_number,
                      vendorInvoiceNumber: purchase.vendor_invoice_number,
                      date: purchase.purchase_date,
                      supplierName: supplier?.company_name || supplier?.name || 'Supplier',
                      supplierAddress: supplier?.address || '',
                      supplierGstin: supplier?.gst_number || '',
                      lines: pItems.map((pi) => {
                        const med = data?.medicines.find((m) => m.id === pi.medicine_id);
                        const b = allBatches.find((x) => x.id === pi.batch_id);
                        return {
                          name: med?.name || 'Medicine',
                          batch: b?.batch_number || '—',
                          expiry: b?.expiry_date || '—',
                          qty: pi.qty,
                          freeQty: pi.free_qty,
                          rate: pi.purchase_rate,
                          mrp: pi.mrp,
                          gstPercent: pi.gst_percent,
                          total: pi.total,
                        };
                      }),
                      gstAmount: purchase.gst_amount,
                      discount: purchase.discount,
                      otherCharges: purchase.other_charges,
                      totalAmount: purchase.total_amount,
                      amountPaid: purchase.amount_paid,
                    });
                    doc.save(`${purchase.invoice_number}-VRM.pdf`);
                  }}
                >
                  <Download size={12} />
                </button>
              </div>
            </div>
          );
        })}
        {!recent.length && <div className="empty-state"><Truck size={24} /><h2>No purchases yet</h2><p>Supplier receipts will appear here.</p></div>}
        <div className="aside-note"><span className="aside-note-icon"><Check size={15} /></span><span>Batch number, expiry, free stock and purchase rates are tracked per delivery.</span></div>
      </aside>
    </div>
    <QuickSupplierModal
      open={supplierModalOpen}
      onClose={() => setSupplierModalOpen(false)}
      onSaved={(id) => setSupplierId(id)}
    />
  </div>;
}
