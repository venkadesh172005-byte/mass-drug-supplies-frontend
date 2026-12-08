import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CalendarDays, Download, FileBarChart, FileSpreadsheet, Plus, Receipt, TrendingDown, TrendingUp } from 'lucide-react';
import db from '../db';
import { generateGstSalesExcel } from '../excel';
import { recordPayment } from '../operations';
import { generatePaymentReceiptPDF } from '../pdf';
import { currency, dateAfterDays, downloadBlob, roundMoney, today } from '../utils';

const monthStart = `${today().slice(0, 7)}-01`;
const csvCell = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`;

export default function Reports() {
  const [expiryCutoff] = useState(() => dateAfterDays(180));
  const [from, setFrom] = useState(monthStart);
  const [to, setTo] = useState(today());
  const [type, setType] = useState<'all' | 'sales' | 'purchases'>('all');
  const [paymentTarget, setPaymentTarget] = useState<{ type: 'SALE' | 'PURCHASE'; id: number; invoice: string; party: string; balance: number } | null>(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(today());
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [paymentNote, setPaymentNote] = useState('');
  const [paymentError, setPaymentError] = useState('');

  const [stockReportTab, setStockReportTab] = useState<'medicine' | 'variant' | 'batch' | 'expiry' | 'movements' | 'pnl' | 'deadstock' | 'supplier'>('medicine');
  const data = useLiveQuery(async () => {
    const [sales, purchases, customers, suppliers, saleItems, purchaseItems, medicines, variations, batches, payments, stockLedger] = await Promise.all([
      db.sales.toArray(), db.purchases.toArray(), db.customers.toArray(), db.suppliers.toArray(),
      db.saleItems.toArray(), db.purchaseItems.toArray(), db.medicines.toArray(), db.medicineVariations.toArray(), db.batches.toArray(), db.payments.toArray(), db.stockLedger.toArray(),
    ]);
    return { sales, purchases, customers, suppliers, saleItems, purchaseItems, medicines, variations, batches, payments, stockLedger };
  });

  const reportableSales = useMemo(() => {
    const excludedIds = new Set(
      (data?.customers ?? [])
        .filter((c) => c.customer_type === 'farmer' || c.hidden)
        .map((c) => c.id)
    );
    return (data?.sales ?? []).filter((s) => !excludedIds.has(s.customer_id));
  }, [data]);

  const filteredSales = useMemo(() => reportableSales.filter((entry) => entry.sale_date >= from && entry.sale_date <= to), [reportableSales, from, to]);
  const filteredPurchases = useMemo(() => (data?.purchases ?? []).filter((entry) => entry.purchase_date >= from && entry.purchase_date <= to), [data, from, to]);

  const filteredActivity = [
    ...(type !== 'purchases' ? filteredSales.map((item) => ({
      id: `s-${item.id}`, recordId: item.id!, date: item.sale_date, reference: item.invoice_number,
      party: data?.customers.find((party) => party.id === item.customer_id)?.business_name || data?.customers.find((party) => party.id === item.customer_id)?.name || 'Customer',
      kind: 'Sale' as const, type: 'SALE' as const, status: item.payment_status,
      total: item.total_amount, paid: item.amount_paid ?? 0,
      balance: Math.max(0, roundMoney(item.total_amount - (item.amount_paid ?? 0))),
    })) : []),
    ...(type !== 'sales' ? filteredPurchases.map((item) => ({
      id: `p-${item.id}`, recordId: item.id!, date: item.purchase_date, reference: item.invoice_number,
      party: data?.suppliers.find((party) => party.id === item.supplier_id)?.company_name || data?.suppliers.find((party) => party.id === item.supplier_id)?.name || 'Supplier',
      kind: 'Purchase' as const, type: 'PURCHASE' as const, status: item.payment_status,
      total: item.total_amount, paid: item.amount_paid ?? 0,
      balance: Math.max(0, roundMoney(item.total_amount - (item.amount_paid ?? 0))),
    })) : []),
  ].sort((a, b) => b.date.localeCompare(a.date) || b.reference.localeCompare(a.reference));

  const salesTotal = filteredSales.reduce((sum, entry) => sum + entry.total_amount, 0);
  const purchasesTotal = filteredPurchases.reduce((sum, entry) => sum + entry.total_amount, 0);
  const receivables = reportableSales.reduce((sum, sale) => sum + Math.max(0, sale.total_amount - (sale.amount_paid ?? (sale.payment_status === 'PAID' ? sale.total_amount : 0))), 0);
  const payables = (data?.purchases ?? []).reduce((sum, purchase) => sum + Math.max(0, purchase.total_amount - (purchase.amount_paid ?? (purchase.payment_status === 'PAID' ? purchase.total_amount : 0))), 0);
  const unitsSold = filteredSales.reduce((sum, sale) => sum + (data?.saleItems ?? []).filter((line) => line.sale_id === sale.id).reduce((qty, line) => qty + line.qty + line.free_qty, 0), 0);

  const exportCsv = () => {
    const rows = [['Date', 'Type', 'Reference', 'Customer / supplier', 'Payment status', 'Total (INR)', 'Credit / Balance (INR)'], ...filteredActivity.map((item) => [item.date, item.kind, item.reference, item.party, item.status, item.total, item.balance])];
    const csv = rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
    downloadBlob(`medledger-report-${from}-to-${to}.csv`, blob);
  };

  const exportSalesExcel = () => {
    const payload = filteredSales.map((sale) => {
      const customer = data?.customers.find((c) => c.id === sale.customer_id);
      const items = (data?.saleItems ?? []).filter((i) => i.sale_id === sale.id);
      return {
        billNo: sale.invoice_number,
        invoiceDate: sale.sale_date,
        customerGstin: customer?.gst_number || '',
        receiverName: customer?.business_name || customer?.name || 'Customer',
        items: items.map((i) => ({ gstPercent: i.gst_percent, taxableValue: roundMoney(i.qty * i.selling_price), total: i.total })),
      };
    });
    downloadBlob(`auditor-sales-report-${from}-to-${to}.xlsx`, generateGstSalesExcel(payload, from, to));
  };

  const downloadPaymentPdf = (paymentId: number) => {
    const p = data?.payments.find((x) => x.id === paymentId);
    if (!p) return;
    let invoiceNumber = `REF-${p.reference_id}`;
    let partyName = 'Party';
    let balanceAfter = 0;
    if (p.reference_type === 'SALE') {
      const sale = data?.sales.find((s) => s.id === p.reference_id);
      const cust = data?.customers.find((c) => c.id === p.party_id);
      if (sale) {
        invoiceNumber = sale.invoice_number;
        balanceAfter = Math.max(0, roundMoney(sale.total_amount - (sale.amount_paid ?? 0)));
      }
      partyName = cust?.business_name || cust?.name || 'Customer';
    } else {
      const pur = data?.purchases.find((s) => s.id === p.reference_id);
      const sup = data?.suppliers.find((c) => c.id === p.party_id);
      if (pur) {
        invoiceNumber = pur.invoice_number;
        balanceAfter = Math.max(0, roundMoney(pur.total_amount - (pur.amount_paid ?? 0)));
      }
      partyName = sup?.company_name || sup?.name || 'Supplier';
    }
    const doc = generatePaymentReceiptPDF({
      receiptType: p.reference_type,
      invoiceNumber,
      partyName,
      date: p.date,
      amount: p.amount,
      method: p.method,
      note: p.note,
      balanceAfter,
    });
    doc.save(`receipt-${invoiceNumber}-${p.date}.pdf`);
  };

  const openPayment = (item: (typeof filteredActivity)[number]) => {
    setPaymentTarget({ type: item.type, id: item.recordId, invoice: item.reference, party: item.party, balance: item.balance });
    setPaymentAmount(String(item.balance.toFixed(2)));
    setPaymentDate(today());
    setPaymentMethod('Cash');
    setPaymentNote('');
    setPaymentError('');
  };

  const submitPayment = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!paymentTarget) return;
    try {
      await recordPayment({
        type: paymentTarget.type,
        referenceId: paymentTarget.id,
        date: paymentDate,
        amount: Number(paymentAmount),
        method: paymentMethod,
        note: paymentNote,
      });
      setPaymentTarget(null);
    } catch (reason) { setPaymentError(reason instanceof Error ? reason.message : 'Could not save this payment.'); }
  };

  const nearExpiry = (data?.batches ?? []).filter((batch) => batch.expiry_date >= today() && batch.expiry_date <= expiryCutoff);

  return (
    <div className="page">
      <div className="page-heading">
        <div><span className="eyebrow">BUSINESS PERFORMANCE</span><h2>Reports & analytics</h2><p>Review transaction activity, credit balances, stock movement and export reports.</p></div>
        <div className="toolbar">
          <button className="btn btn-outline" onClick={exportSalesExcel}><FileSpreadsheet size={15} /> Export Sales Excel</button>
          <button className="btn btn-outline" onClick={exportCsv}><Download size={15} /> Export CSV</button>
        </div>
      </div>

      <div className="report-filters card"><CalendarDays size={17} /><div className="form-group"><label className="form-label">From</label><input type="date" className="form-control" value={from} max={to} onChange={(event) => setFrom(event.target.value)} /></div><div className="form-group"><label className="form-label">To</label><input type="date" className="form-control" value={to} min={from} max={today()} onChange={(event) => setTo(event.target.value)} /></div><div className="form-group"><label className="form-label">Activity</label><select className="form-control" value={type} onChange={(event) => setType(event.target.value as typeof type)}><option value="all">Sales & purchases</option><option value="sales">Sales only</option><option value="purchases">Purchases only</option></select></div></div>

      <section className="report-stats">
        <article className="card report-stat"><span className="report-stat-icon green"><TrendingUp size={17} /></span><span className="stat-label">Sales in period</span><strong>{currency(salesTotal)}</strong><small>{filteredSales.length} invoices</small></article>
        <article className="card report-stat"><span className="report-stat-icon blue"><TrendingDown size={17} /></span><span className="stat-label">Purchases in period</span><strong>{currency(purchasesTotal)}</strong><small>{filteredPurchases.length} purchase receipts</small></article>
        <article className="card report-stat"><span className="report-stat-icon orange"><FileBarChart size={17} /></span><span className="stat-label">Units dispensed</span><strong>{unitsSold.toLocaleString('en-IN')}</strong><small>Including free quantities</small></article>
        <article className="card report-stat"><span className="report-stat-icon purple">₹</span><span className="stat-label">Open balances</span><strong>{currency(receivables + payables)}</strong><small>{currency(receivables)} receivable · {currency(payables)} payable</small></article>
      </section>

      <div className="reports-layout">
        <section className="card report-table-card">
          <div className="card-heading"><div><h3>Transaction activity</h3><p>{filteredActivity.length} records · {from} through {to}</p></div><span className="pill">{type === 'all' ? 'All activity' : type}</span></div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Date</th><th>Reference</th><th>Party</th><th>Type</th><th>Payment</th><th className="number-col">Total</th><th className="number-col">Credit / Due</th><th /></tr></thead>
              <tbody>
                {filteredActivity.map((item) => (
                  <tr key={item.id}>
                    <td>{item.date}</td>
                    <td className="table-primary">{item.reference}</td>
                    <td>{item.party}</td>
                    <td><span className={`pill ${item.kind === 'Sale' ? 'pill-success' : ''}`}>{item.kind}</span></td>
                    <td><span className={`pill ${item.status === 'PAID' ? 'pill-success' : item.status === 'PARTIAL' ? 'pill-warning' : 'pill-danger'}`}>{item.status}</span></td>
                    <td className="number-col table-primary">{currency(item.total)}</td>
                    <td className="number-col" style={{ color: item.balance > 0 ? 'var(--amber)' : 'var(--muted)' }}>{currency(item.balance)}</td>
                    <td>{item.balance > 0 && <button className="btn btn-quiet payment-action" onClick={() => openPayment(item)}><Plus size={13} /> Record payment</button>}</td>
                  </tr>
                ))}
                {!filteredActivity.length && <tr><td colSpan={8}><div className="empty-state"><FileBarChart size={25} /><h2>No activity in this period</h2><p>Try a wider date range or record your first transaction.</p></div></td></tr>}
              </tbody>
            </table>
          </div>
        </section>

        <aside className="card report-insights">
          <div className="card-heading"><div><h3>Inventory signals</h3><p>Near expiry in the next 6 months</p></div></div>
          {nearExpiry.length ? nearExpiry.slice(0, 8).map((batch) => { const medicine = data?.medicines.find((entry) => entry.id === batch.medicine_id); return <div className="expiry-report-row" key={batch.id}><div><strong>{medicine?.name ?? 'Medicine'}</strong><span>Batch {batch.batch_number} · {batch.available_qty} on hand</span></div><span>{batch.expiry_date}</span></div>; }) : <div className="all-clear"><span>✓</span><strong>No upcoming expiries</strong><small>There are no batches expiring soon.</small></div>}
          <hr className="divider" />
          <div className="outstanding-box"><strong>Payment follow-up</strong><div><span>Customer receivables</span><b>{currency(receivables)}</b></div><div><span>Supplier payables</span><b>{currency(payables)}</b></div><small>Outstanding amounts reflect all payments recorded against invoices.</small></div>
          {!!data?.payments.length && (
            <div className="payment-history">
              <strong>Recent payments</strong>
              {[...data.payments].sort((a, b) => b.date.localeCompare(a.date) || (b.id ?? 0) - (a.id ?? 0)).slice(0, 5).map((payment) => (
                <div key={payment.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span>{payment.reference_type === 'SALE' ? 'Received' : 'Paid'} · {payment.date}<small>{payment.method}{payment.note ? ` · ${payment.note}` : ''}</small></span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <b>{currency(payment.amount)}</b>
                    <button className="icon-button" style={{ width: 26, height: 26 }} title="Download Payment Receipt PDF" onClick={() => payment.id && downloadPaymentPdf(payment.id)}>
                      <Receipt size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </aside>
      </div>

      <section className="card" style={{ padding: 20, marginTop: 20 }}>
        <div className="card-heading" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div><h3>Warehouse &amp; Stock Reports</h3><p>Medicine-wise, Variant-wise, Batch-wise, Expiry, and Stock Movement reports.</p></div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {(['medicine', 'variant', 'batch', 'expiry', 'movements', 'pnl', 'deadstock', 'supplier'] as const).map((t) => (
              <button key={t} type="button" className={`btn ${stockReportTab === t ? 'btn-primary' : 'btn-outline'}`} style={{ minHeight: 30, padding: '0 10px', fontSize: 12 }} onClick={() => setStockReportTab(t)}>
                {t === 'medicine' ? 'Medicine-wise' : t === 'variant' ? 'Variant-wise' : t === 'batch' ? 'Batch-wise' : t === 'expiry' ? 'Expiry Report' : t === 'movements' ? 'Stock Movements' : t === 'pnl' ? 'Profit & Loss' : t === 'deadstock' ? 'Dead Stock' : 'Supplier Perf.'}
              </button>
            ))}
          </div>
        </div>
        <div className="table-wrap">
          {stockReportTab === 'medicine' && (
            <table>
              <thead><tr><th>Code</th><th>Medicine</th><th>Category</th><th className="number-col">Variants</th><th className="number-col">Total Stock</th><th className="number-col">Inventory Value</th></tr></thead>
              <tbody>
                {(data?.medicines ?? []).map((m) => {
                  const mBatches = (data?.batches ?? []).filter((b) => b.medicine_id === m.id);
                  const qty = mBatches.reduce((s, b) => s + b.available_qty, 0);
                  const val = mBatches.reduce((s, b) => s + b.available_qty * b.purchase_price, 0);
                  const vCount = (data?.variations ?? []).filter((v) => v.medicine_id === m.id).length;
                  return <tr key={m.id}><td>{m.medicine_code || '—'}</td><td className="table-primary">{m.name}</td><td>{m.category || '—'}</td><td className="number-col">{vCount}</td><td className="number-col">{qty}</td><td className="number-col table-primary">{currency(val)}</td></tr>;
                })}
              </tbody>
            </table>
          )}
          {stockReportTab === 'variant' && (
            <table>
              <thead><tr><th>SKU</th><th>Medicine</th><th>Variant</th><th>Form / Pack</th><th className="number-col">Selling Price</th><th className="number-col">Available Stock</th></tr></thead>
              <tbody>
                {(data?.variations ?? []).map((v) => {
                  const med = data?.medicines.find((m) => m.id === v.medicine_id);
                  const qty = (data?.batches ?? []).filter((b) => b.variation_id === v.id).reduce((s, b) => s + b.available_qty, 0);
                  return <tr key={v.id}><td className="table-primary">{v.sku || '—'}</td><td>{med?.name ?? '—'}</td><td>{v.variation_name}</td><td>{v.form} · {v.packing || '—'}</td><td className="number-col">{currency(v.selling_price)}</td><td className="number-col table-primary">{qty}</td></tr>;
                })}
              </tbody>
            </table>
          )}
          {stockReportTab === 'batch' && (
            <table>
              <thead><tr><th>Batch #</th><th>Medicine</th><th>Expiry</th><th className="number-col">Purchase Rate</th><th className="number-col">MRP</th><th className="number-col">Qty</th></tr></thead>
              <tbody>
                {[...(data?.batches ?? [])].sort((a, b) => a.expiry_date.localeCompare(b.expiry_date)).map((b) => {
                  const med = data?.medicines.find((m) => m.id === b.medicine_id);
                  return <tr key={b.id}><td className="table-primary">{b.batch_number}</td><td>{med?.name ?? '—'}</td><td>{b.expiry_date}</td><td className="number-col">{currency(b.purchase_price)}</td><td className="number-col">{currency(b.mrp)}</td><td className="number-col table-primary">{b.available_qty}</td></tr>;
                })}
              </tbody>
            </table>
          )}
          {stockReportTab === 'expiry' && (
            <table>
              <thead><tr><th>Batch #</th><th>Medicine</th><th>Expiry Date</th><th>Status</th><th className="number-col">Qty</th></tr></thead>
              <tbody>
                {[...(data?.batches ?? [])].filter((b) => b.available_qty > 0 && b.expiry_date <= expiryCutoff).sort((a, b) => a.expiry_date.localeCompare(b.expiry_date)).map((b) => {
                  const med = data?.medicines.find((m) => m.id === b.medicine_id);
                  const exp = b.expiry_date < today();
                  return <tr key={b.id}><td className="table-primary">{b.batch_number}</td><td>{med?.name ?? '—'}</td><td>{b.expiry_date}</td><td><span className={`pill ${exp ? 'pill-danger' : 'pill-warning'}`}>{exp ? 'EXPIRED' : 'NEAR EXPIRY'}</span></td><td className="number-col table-primary">{b.available_qty}</td></tr>;
                })}
              </tbody>
            </table>
          )}
          {stockReportTab === 'movements' && (
            <table>
              <thead><tr><th>Date</th><th>Medicine</th><th>Type</th><th>In</th><th>Out</th><th>Balance</th><th>Notes</th></tr></thead>
              <tbody>
                {[...(data?.stockLedger ?? [])].sort((a, b) => (b.id ?? 0) - (a.id ?? 0)).slice(0, 50).map((l) => {
                  const med = data?.medicines.find((m) => m.id === l.medicine_id);
                  return <tr key={l.id}><td>{l.date}</td><td>{med?.name ?? '—'}</td><td><span className="pill">{l.transaction_type}</span></td><td>{l.qty_in || '—'}</td><td>{l.qty_out || '—'}</td><td className="table-primary">{l.balance}</td><td>{l.notes}</td></tr>;
                })}
              </tbody>
            </table>
          )}
          {stockReportTab === 'pnl' && (
            <table>
              <thead><tr><th>Metric (Selected Period)</th><th className="number-col">Amount</th></tr></thead>
              <tbody>
                <tr><td>Total Reportable Sales Revenue</td><td className="number-col table-primary">{currency(salesTotal)}</td></tr>
                <tr><td>Total Purchases Cost</td><td className="number-col">{currency(purchasesTotal)}</td></tr>
                <tr><td>Closing Stock Valuation (On-Hand Cost)</td><td className="number-col">{currency((data?.batches ?? []).reduce((s, b) => s + b.available_qty * b.purchase_price, 0))}</td></tr>
                <tr><td className="table-primary">Gross Trading Margin (Sales − Purchases)</td><td className="number-col table-primary" style={{ color: salesTotal - purchasesTotal >= 0 ? 'var(--green)' : 'var(--red)' }}>{currency(salesTotal - purchasesTotal)}</td></tr>
              </tbody>
            </table>
          )}
          {stockReportTab === 'deadstock' && (
            <table>
              <thead><tr><th>Medicine</th><th>Available Stock</th><th className="number-col">Stock Value</th><th>Status</th></tr></thead>
              <tbody>
                {(data?.medicines ?? []).filter((m) => !(data?.saleItems ?? []).some((si) => si.medicine_id === m.id)).map((m) => {
                  const mBatches = (data?.batches ?? []).filter((b) => b.medicine_id === m.id);
                  const qty = mBatches.reduce((s, b) => s + b.available_qty, 0);
                  const val = mBatches.reduce((s, b) => s + b.available_qty * b.purchase_price, 0);
                  return <tr key={m.id}><td className="table-primary">{m.name}</td><td>{qty}</td><td className="number-col">{currency(val)}</td><td><span className="pill pill-warning">Zero Sales</span></td></tr>;
                })}
              </tbody>
            </table>
          )}
          {stockReportTab === 'supplier' && (
            <table>
              <thead><tr><th>Supplier</th><th className="number-col">Total Orders</th><th className="number-col">Total Purchased</th><th className="number-col">Outstanding Payable</th></tr></thead>
              <tbody>
                {(data?.suppliers ?? []).map((s) => {
                  const sPur = (data?.purchases ?? []).filter((p) => p.supplier_id === s.id);
                  const totalPur = sPur.reduce((sum, p) => sum + p.total_amount, 0);
                  const paid = sPur.reduce((sum, p) => sum + (p.amount_paid ?? 0), 0);
                  return <tr key={s.id}><td className="table-primary">{s.company_name || s.name}</td><td className="number-col">{sPur.length}</td><td className="number-col">{currency(totalPur)}</td><td className="number-col table-primary">{currency(Math.max(0, totalPur - paid))}</td></tr>;
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {paymentTarget && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setPaymentTarget(null); }}>
          <div className="modal payment-modal">
            <div className="modal-header"><div><h2>{paymentTarget.type === 'SALE' ? 'Receive customer payment' : 'Record supplier payment'}</h2><p>{paymentTarget.invoice} · {paymentTarget.party} · {currency(paymentTarget.balance)} outstanding</p></div><button className="icon-button" onClick={() => setPaymentTarget(null)} aria-label="Close">×</button></div>
            {paymentError && <div className="notice notice-error" style={{ marginBottom: 13 }}>{paymentError}</div>}
            <form onSubmit={submitPayment}>
              <div className="form-grid">
                <div className="form-group"><label className="form-label">Amount (₹) *</label><input required type="number" min="0.01" max={paymentTarget.balance} step="0.01" className="form-control" value={paymentAmount} onChange={(event) => setPaymentAmount(event.target.value)} /></div>
                <div className="form-group"><label className="form-label">Payment date *</label><input required type="date" max={today()} className="form-control" value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} /></div>
                <div className="form-group"><label className="form-label">Method</label><select className="form-control" value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}><option>Cash</option><option>UPI</option><option>Bank transfer</option><option>Card</option><option>Cheque</option></select></div>
                <div className="form-group"><label className="form-label">Note</label><input className="form-control" value={paymentNote} onChange={(event) => setPaymentNote(event.target.value)} placeholder="Optional reference" /></div>
              </div>
              <div className="form-actions"><button type="button" className="btn btn-outline" onClick={() => setPaymentTarget(null)}>Cancel</button><button type="submit" className="btn btn-primary">Save payment</button></div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
