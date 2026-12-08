import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowDownLeft, ArrowRight, ArrowUpRight, Boxes, CircleAlert, Package, Plus, ShoppingCart, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import db from '../db';
import { currency, dateAfterDays, today } from '../utils';

export default function Dashboard() {
  const [renderDate] = useState(() => new Date());
  const [expiryCutoff] = useState(() => dateAfterDays(90));
  const data = useLiveQuery(async () => {
    const [medicines, variations, customers, suppliers, batches, sales, purchases, saleItems, purchaseOrders, coldLogs] = await Promise.all([
      db.medicines.toArray(), db.medicineVariations.toArray(), db.customers.toArray(), db.suppliers.toArray(),
      db.batches.toArray(), db.sales.toArray(), db.purchases.toArray(), db.saleItems.toArray(),
      db.purchaseOrders.toArray(), db.coldChainLogs.toArray(),
    ]);
    return { medicines, variations, customers, suppliers, batches, sales, purchases, saleItems, purchaseOrders, coldLogs };
  });

  if (!data) return <div className="page"><div className="loading-surface" /></div>;

  const date = today();
  const todaySales = data.sales.filter((sale) => sale.sale_date === date);
  const todayPurchases = data.purchases.filter((purchase) => purchase.purchase_date === date);
  const totalStock = data.batches.reduce((sum, batch) => sum + batch.available_qty, 0);
  const inventoryValue = data.batches.reduce((sum, batch) => sum + batch.available_qty * batch.purchase_price, 0);
  const expiredCount = data.batches.filter((batch) => batch.available_qty > 0 && batch.expiry_date && batch.expiry_date < date).length;
  const pendingPos = data.purchaseOrders.filter((po) => po.status === 'SENT' || po.status === 'PARTIAL_RECEIVED').length;
  const tempDeviations = data.coldLogs.filter((l) => l.is_deviation).length;
  const lowStock = data.medicines.map((medicine) => ({
    medicine,
    qty: data.batches.filter((batch) => batch.medicine_id === medicine.id).reduce((sum, batch) => sum + batch.available_qty, 0),
  })).filter(({ medicine, qty }) => qty <= medicine.reorder_level && medicine.status === 'active');
  const expiring = data.batches.filter((batch) => batch.expiry_date && batch.expiry_date >= date && batch.expiry_date <= expiryCutoff);
  const recentSales = [...data.sales].sort((a, b) => b.sale_date.localeCompare(a.sale_date) || (b.id ?? 0) - (a.id ?? 0)).slice(0, 5);
  const saleItemsBySale = data.saleItems;
  const monthLabel = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric' }).format(renderDate);

  return (
    <div className="page">
      <div className="page-heading">
        <div><span className="eyebrow">YOUR BUSINESS AT A GLANCE</span><h2>Good day. Here's your overview.</h2><p>{new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(renderDate)}</p></div>
        <div className="toolbar">
          <Link to="/purchases" className="btn btn-outline"><Plus size={15} /> Record purchase</Link>
          <Link to="/sales" className="btn btn-primary"><ShoppingCart size={15} /> New invoice</Link>
        </div>
      </div>

      <section className="dashboard-stats">
        <article className="card stat-card"><div className="stat-top"><span className="stat-icon green"><ShoppingCart size={17} /></span><span className="stat-period">TODAY</span></div><div className="stat-label">Sales</div><div className="stat-value">{currency(todaySales.reduce((sum, sale) => sum + sale.total_amount, 0))}</div><div className="stat-foot">{todaySales.length} invoice{todaySales.length === 1 ? '' : 's'} created</div></article>
        <article className="card stat-card"><div className="stat-top"><span className="stat-icon blue"><ArrowDownLeft size={17} /></span><span className="stat-period">TODAY</span></div><div className="stat-label">Purchases</div><div className="stat-value">{currency(todayPurchases.reduce((sum, purchase) => sum + purchase.total_amount, 0))}</div><div className="stat-foot">{todayPurchases.length} stock receipt{todayPurchases.length === 1 ? '' : 's'}</div></article>
        <article className="card stat-card"><div className="stat-top"><span className="stat-icon purple"><Package size={17} /></span><span className="stat-period">ON HAND</span></div><div className="stat-label">Stock units</div><div className="stat-value">{totalStock.toLocaleString('en-IN')}</div><div className="stat-foot">{data.medicines.length} medicines · {data.variations.length} variants · Val {currency(inventoryValue)}</div></article>
        <article className="card stat-card"><div className="stat-top"><span className="stat-icon orange"><Users size={17} /></span><span className="stat-period">WAREHOUSE</span></div><div className="stat-label">Suppliers &amp; POs</div><div className="stat-value">{data.suppliers.length} / {pendingPos}</div><div className="stat-foot">{lowStock.length} low · {expiring.length} near exp · {expiredCount} exp{tempDeviations ? ` · ${tempDeviations} cold alert` : ''}</div></article>
      </section>

      <section className="dashboard-grid">
        <article className="card dashboard-main-card">
          <div className="card-heading"><div><h3>Recent invoices</h3><p>Your latest sales activity</p></div><Link to="/reports" className="text-link">View reports <ArrowRight size={14} /></Link></div>
          {recentSales.length ? <div className="table-wrap"><table><thead><tr><th>Invoice</th><th>Date</th><th>Payment</th><th className="number-col">Total</th></tr></thead><tbody>
            {recentSales.map((sale) => {
              const customer = data.customers.find((item) => item.id === sale.customer_id);
              const itemCount = saleItemsBySale.filter((item) => item.sale_id === sale.id).length;
              return <tr key={sale.id}><td><div className="table-primary">{sale.invoice_number}</div><div className="table-secondary">{customer?.business_name || customer?.name || 'Customer'} · {itemCount} item{itemCount === 1 ? '' : 's'}</div></td><td>{sale.sale_date}</td><td><span className={`pill ${sale.payment_status === 'PAID' ? 'pill-success' : sale.payment_status === 'PARTIAL' ? 'pill-warning' : 'pill-danger'}`}>{sale.payment_status}</span></td><td className="number-col table-primary">{currency(sale.total_amount)}</td></tr>;
            })}
          </tbody></table></div> : <div className="empty-state"><ShoppingCart size={25} /><h2>No invoices yet</h2><p>Your sales will appear here after you create an invoice.</p></div>}
        </article>
        <article className="card attention-card">
          <div className="card-heading"><div><h3>Stock attention</h3><p>Items that may need action</p></div><CircleAlert size={18} color="#b7791f" /></div>
          {lowStock.length || expiring.length ? <div className="attention-list">
            {lowStock.slice(0, 4).map(({ medicine, qty }) => <Link to="/inventory" className="attention-row" key={`low-${medicine.id}`}><span className="attention-icon low"><Boxes size={15} /></span><span className="attention-copy"><strong>{medicine.name}</strong><small>Low stock · {qty} {medicine.unit || 'units'} left</small></span><ArrowRight size={14} /></Link>)}
            {expiring.slice(0, Math.max(0, 4 - Math.min(lowStock.length, 4))).map((batch) => {
              const medicine = data.medicines.find((item) => item.id === batch.medicine_id);
              return <Link to="/inventory" className="attention-row" key={`exp-${batch.id}`}><span className="attention-icon exp"><CircleAlert size={15} /></span><span className="attention-copy"><strong>{medicine?.name ?? 'Medicine'} · {batch.batch_number}</strong><small>Expires {batch.expiry_date}</small></span><ArrowRight size={14} /></Link>;
            })}
          </div> : <div className="all-clear"><span>✓</span><strong>All clear</strong><small>No low-stock or near-expiry items</small></div>}
          <Link to="/inventory" className="attention-footer">Open inventory <ArrowRight size={14} /></Link>
        </article>
      </section>

      <section className="dashboard-bottom">
        <div className="card month-card"><div className="card-heading"><div><h3>{monthLabel} snapshot</h3><p>Sales and purchase totals this month</p></div><span className="month-icon"><ChartGlyph /></span></div>        <div className="month-metrics"><div><span>Sales revenue</span><strong>{currency(data.sales.filter((sale) => sale.sale_date.slice(0, 7) === date.slice(0, 7)).reduce((sum, sale) => sum + sale.total_amount, 0))}</strong></div><div><span>Stock purchases</span><strong>{currency(data.purchases.filter((purchase) => purchase.purchase_date.slice(0, 7) === date.slice(0, 7)).reduce((sum, purchase) => sum + purchase.total_amount, 0))}</strong></div><div><span>Outstanding invoices</span><strong className="outstanding">{currency(data.sales.reduce((sum, sale) => sum + Math.max(0, sale.total_amount - (sale.amount_paid ?? (sale.payment_status === 'PAID' ? sale.total_amount : 0))), 0))}</strong></div></div></div>
        <div className="quick-actions"><span className="eyebrow">SHORTCUTS</span><Link to="/sales"><span><ShoppingCart size={16} /></span><b>Create a sale</b><ArrowUpRight size={15} /></Link><Link to="/purchases"><span><ArrowDownLeft size={16} /></span><b>Receive stock</b><ArrowUpRight size={15} /></Link><Link to="/inventory"><span><Package size={16} /></span><b>Add a medicine</b><ArrowUpRight size={15} /></Link></div>
      </section>
    </div>
  );
}

function ChartGlyph() {
  return <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 19V5M4 19h17" /><path d="m7 15 4-4 3 2 6-7" /></svg>;
}
