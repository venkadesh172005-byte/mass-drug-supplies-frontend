import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CalendarDays, Download, FileSpreadsheet } from 'lucide-react';
import db from '../db';
import { buildAuditorRows, generateAuditorCsv, generateGstPurchasesExcel, generateGstSalesExcel, type AuditorSaleRow } from '../excel';
import { currency, downloadBlob, roundMoney, splitGst, today } from '../utils';

const monthStart = `${today().slice(0, 7)}-01`;

export default function GST() {
  const [from, setFrom] = useState(monthStart);
  const [to, setTo] = useState(today());
  const [tab, setTab] = useState<'sales' | 'purchases'>('sales');

  const data = useLiveQuery(async () => {
    const [sales, saleItems, purchases, purchaseItems, customers, suppliers] = await Promise.all([
      db.sales.toArray(),
      db.saleItems.toArray(),
      db.purchases.toArray(),
      db.purchaseItems.toArray(),
      db.customers.toArray(),
      db.suppliers.toArray(),
    ]);
    return { sales, saleItems, purchases, purchaseItems, customers, suppliers };
  });

  const reportableSales = useMemo(() => {
    const excludedIds = new Set(
      (data?.customers ?? [])
        .filter((c) => c.customer_type === 'farmer' || c.hidden)
        .map((c) => c.id)
    );
    return (data?.sales ?? []).filter((s) => !excludedIds.has(s.customer_id));
  }, [data]);

  const auditorSalesPayload = useMemo((): AuditorSaleRow[] => {
    const filtered = reportableSales.filter((s) => s.sale_date >= from && s.sale_date <= to);
    return filtered.map((sale) => {
      const customer = data?.customers.find((c) => c.id === sale.customer_id);
      const items = (data?.saleItems ?? []).filter((i) => i.sale_id === sale.id);
      return {
        billNo: sale.invoice_number,
        invoiceDate: sale.sale_date,
        customerGstin: customer?.gst_number || '',
        receiverName: customer?.business_name || customer?.name || 'Customer',
        items: items.map((i) => ({
          gstPercent: i.gst_percent,
          taxableValue: roundMoney(i.qty * i.selling_price),
          total: i.total,
        })),
      };
    });
  }, [reportableSales, data, from, to]);

  const auditorSalesTableRows = useMemo(() => buildAuditorRows(auditorSalesPayload).slice(1), [auditorSalesPayload]);

  const salesRows = useMemo(() => {
    return auditorSalesTableRows.map((r, idx) => ({
      id: `${idx}-${r[0]}-${r[4]}`,
      billNo: String(r[0]),
      invoiceDate: String(r[1]),
      gstin: String(r[2]),
      partyName: String(r[3]),
      gstPercent: Number(r[4] || 0),
      taxableValue: Number(r[5] || 0),
      cgst: Number(r[6] || 0),
      sgst: Number(r[7] || 0),
      invoiceValue: Number(r[8] || 0),
    }));
  }, [auditorSalesTableRows]);

  const purchaseRows = useMemo(() => {
    const filtered = (data?.purchases ?? []).filter((p) => p.purchase_date >= from && p.purchase_date <= to);
    const rows: {
      id: string;
      billNo: string;
      invoiceDate: string;
      gstin: string;
      partyName: string;
      gstPercent: number;
      taxableValue: number;
      cgst: number;
      sgst: number;
      invoiceValue: number;
    }[] = [];
    for (const p of filtered) {
      const supplier = data?.suppliers.find((s) => s.id === p.supplier_id);
      const items = (data?.purchaseItems ?? []).filter((i) => i.purchase_id === p.id);
      const groups = new Map<number, { taxable: number; total: number }>();
      for (const item of items) {
        const g = groups.get(item.gst_percent) ?? { taxable: 0, total: 0 };
        g.taxable = roundMoney(g.taxable + item.qty * item.purchase_rate);
        g.total = roundMoney(g.total + item.total);
        groups.set(item.gst_percent, g);
      }
      for (const [gstPercent, vals] of groups) {
        const gst = splitGst(gstPercent, vals.taxable);
        rows.push({
          id: `${p.id}-${gstPercent}`,
          billNo: p.invoice_number,
          invoiceDate: p.purchase_date,
          partyName: supplier?.company_name || supplier?.name || 'Supplier',
          gstin: supplier?.gst_number || '',
          gstPercent,
          taxableValue: vals.taxable,
          cgst: gst.cgst,
          sgst: gst.sgst,
          invoiceValue: vals.total,
        });
      }
    }
    return rows.sort((a, b) => b.invoiceDate.localeCompare(a.invoiceDate));
  }, [data, from, to]);

  const activeRows = tab === 'sales' ? salesRows : purchaseRows;
  const totals = useMemo(() => ({
    taxable: roundMoney(activeRows.reduce((s, r) => s + r.taxableValue, 0)),
    cgst: roundMoney(activeRows.reduce((s, r) => s + r.cgst, 0)),
    sgst: roundMoney(activeRows.reduce((s, r) => s + r.sgst, 0)),
    invoice: roundMoney(activeRows.reduce((s, r) => s + r.invoiceValue, 0)),
  }), [activeRows]);

  const exportExcel = () => {
    if (tab === 'sales') {
      downloadBlob(`auditor-sales-report-${from}-to-${to}.xlsx`, generateGstSalesExcel(auditorSalesPayload, from, to));
    } else {
      const filtered = (data?.purchases ?? []).filter((p) => p.purchase_date >= from && p.purchase_date <= to);
      const payload = filtered.map((p) => {
        const supplier = data?.suppliers.find((s) => s.id === p.supplier_id);
        const items = (data?.purchaseItems ?? []).filter((i) => i.purchase_id === p.id);
        return {
          purchaseDate: p.purchase_date,
          invoiceNumber: p.invoice_number,
          supplierName: supplier?.company_name || supplier?.name || 'Supplier',
          supplierGstin: supplier?.gst_number || '',
          items: items.map((i) => ({ gstPercent: i.gst_percent, taxableValue: roundMoney(i.qty * i.purchase_rate), total: i.total })),
        };
      });
      downloadBlob(`gst-purchases-report-${from}-to-${to}.xlsx`, generateGstPurchasesExcel(payload, from, to));
    }
  };

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">TAX COMPLIANCE</span>
          <h2>GST Management & Reports</h2>
          <p>Review CGST/SGST tax breakdowns and export Excel GST reports.</p>
        </div>
        <div className="toolbar">
          {tab === 'sales' && (
            <button className="btn btn-outline" onClick={() => downloadBlob(`auditor-sales-report-${from}-to-${to}.csv`, generateAuditorCsv(auditorSalesPayload))}>
              <Download size={15} /> Download Auditor CSV
            </button>
          )}
          <button className="btn btn-primary" onClick={exportExcel}>
            <Download size={15} /> Download Excel ({tab === 'sales' ? 'Auditor Sales' : 'Purchases'})
          </button>
        </div>
      </div>

      <div className="report-filters card">
        <CalendarDays size={17} />
        <div className="form-group"><label className="form-label">From</label><input type="date" className="form-control" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></div>
        <div className="form-group"><label className="form-label">To</label><input type="date" className="form-control" value={to} min={from} max={today()} onChange={(e) => setTo(e.target.value)} /></div>
        <div className="form-group">
          <label className="form-label">Register</label>
          <select className="form-control" value={tab} onChange={(e) => setTab(e.target.value as 'sales' | 'purchases')}>
            <option value="sales">Outward Supplies (Sales)</option>
            <option value="purchases">Inward Supplies (Purchases)</option>
          </select>
        </div>
      </div>

      <section className="report-stats" style={{ marginBottom: 18 }}>
        <article className="card report-stat"><span className="stat-label">Taxable Value</span><strong>{currency(totals.taxable)}</strong></article>
        <article className="card report-stat"><span className="stat-label">Total CGST</span><strong>{currency(totals.cgst)}</strong></article>
        <article className="card report-stat"><span className="stat-label">Total SGST</span><strong>{currency(totals.sgst)}</strong></article>
        <article className="card report-stat"><span className="stat-label">Total Invoice Value</span><strong>{currency(totals.invoice)}</strong></article>
      </section>

      <div className="card table-card">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Bill No.</th>
                <th>Invoice date</th>
                <th>GSTIN/UIN of Recipient</th>
                <th>{tab === 'sales' ? 'Receiver Name' : 'Supplier Name'}</th>
                <th className="number-col">GST %</th>
                <th className="number-col">Taxable Value</th>
                <th className="number-col">CGST</th>
                <th className="number-col">SGST</th>
                <th className="number-col">Invoice Value</th>
              </tr>
            </thead>
            <tbody>
              {activeRows.map((row) => (
                <tr key={row.id}>
                  <td className="table-primary">{row.billNo}</td>
                  <td>{row.invoiceDate}</td>
                  <td>{row.gstin}</td>
                  <td>{row.partyName}</td>
                  <td className="number-col">{row.gstPercent}</td>
                  <td className="number-col">{row.taxableValue}</td>
                  <td className="number-col">{row.cgst}</td>
                  <td className="number-col">{row.sgst}</td>
                  <td className="number-col table-primary">{row.invoiceValue}</td>
                </tr>
              ))}
              {!activeRows.length && (
                <tr><td colSpan={9}><div className="empty-state"><FileSpreadsheet size={26} /><h2>No GST transactions in this period</h2><p>Adjust the date range or record invoices.</p></div></td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
