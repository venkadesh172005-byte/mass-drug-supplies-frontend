import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Download, Search, Wallet } from 'lucide-react';
import db from '../db';
import { generateCreditReportExcel } from '../excel';
import { currency, downloadBlob, roundMoney } from '../utils';

export default function Credit() {
  const [query, setQuery] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<number | null>(null);

  const data = useLiveQuery(async () => {
    const [customers, sales, creditLedger] = await Promise.all([
      db.customers.toArray(),
      db.sales.toArray(),
      db.creditLedger.toArray(),
    ]);
    return { customers, sales, creditLedger };
  });

  const customerCredits = useMemo(() => {
    return (data?.customers ?? []).map((customer) => {
      const customerSales = (data?.sales ?? []).filter((s) => s.customer_id === customer.id);
      const invoiceTotal = customerSales.reduce((s, x) => s + x.total_amount, 0);
      const invoicePaid = customerSales.reduce((s, x) => s + (x.amount_paid ?? (x.payment_status === 'PAID' ? x.total_amount : 0)), 0);
      const outstanding = roundMoney((customer.opening_balance || 0) + invoiceTotal - invoicePaid);
      const entries = (data?.creditLedger ?? [])
        .filter((e) => e.customer_id === customer.id)
        .sort((a, b) => a.date.localeCompare(b.date) || (a.id ?? 0) - (b.id ?? 0));
      return {
        customer,
        invoiceTotal,
        invoicePaid,
        outstanding,
        creditLimit: customer.credit_limit || 0,
        entries,
      };
    }).filter((row) =>
      [row.customer.name, row.customer.business_name, row.customer.phone]
        .some((v) => v?.toLowerCase().includes(query.toLowerCase()))
    );
  }, [data, query]);

  const totalOutstanding = roundMoney(customerCredits.reduce((s, r) => s + Math.max(0, r.outstanding), 0));
  const overLimitCount = customerCredits.filter((r) => r.creditLimit > 0 && r.outstanding > r.creditLimit).length;

  const exportExcel = () => {
    const payload = customerCredits.map((r) => ({
      customerName: r.customer.name,
      businessName: r.customer.business_name,
      entries: r.entries.map((e) => ({
        date: e.date,
        type: e.type,
        reference: String(e.reference_id || '—'),
        debit: e.debit,
        credit: e.credit,
        balance: e.balance,
        notes: e.notes,
      })),
    }));
    const blob = generateCreditReportExcel(payload);
    downloadBlob(`credit-report-${new Date().toISOString().slice(0, 10)}.xlsx`, blob);
  };

  const selectedDetail = customerCredits.find((c) => c.customer.id === selectedCustomerId);

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">RECEIVABLES & CREDIT CONTROL</span>
          <h2>Credit management</h2>
          <p>Monitor customer credit balances, credit limits, and ledger history.</p>
        </div>
        <button className="btn btn-outline" onClick={exportExcel}>
          <Download size={15} /> Export Credit Excel
        </button>
      </div>

      <section className="report-stats" style={{ marginBottom: 18 }}>
        <article className="card report-stat">
          <span className="report-stat-icon orange"><Wallet size={17} /></span>
          <span className="stat-label">Total Receivable Credit</span>
          <strong>{currency(totalOutstanding)}</strong>
          <small>Across {customerCredits.length} accounts</small>
        </article>
        <article className="card report-stat">
          <span className="report-stat-icon red">!</span>
          <span className="stat-label">Over Credit Limit</span>
          <strong>{overLimitCount}</strong>
          <small>Accounts exceeding limit</small>
        </article>
      </section>

      <div className="toolbar directory-toolbar">
        <div className="search-wrap">
          <Search size={16} />
          <input className="form-control" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search customer or business..." />
        </div>
        <span className="results-count">{customerCredits.length} account{customerCredits.length === 1 ? '' : 's'}</span>
      </div>

      <div className="card table-card">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Customer</th>
                <th className="number-col">Opening Bal</th>
                <th className="number-col">Total Billed</th>
                <th className="number-col">Total Paid</th>
                <th className="number-col">Credit Balance</th>
                <th className="number-col">Credit Limit</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {customerCredits.map(({ customer, invoiceTotal, invoicePaid, outstanding, creditLimit }) => {
                const overLimit = creditLimit > 0 && outstanding > creditLimit;
                return (
                  <tr key={customer.id}>
                    <td>
                      <div className="table-primary">{customer.business_name || customer.name}</div>
                      <div className="table-secondary">{customer.phone || '—'}</div>
                    </td>
                    <td className="number-col">{currency(customer.opening_balance || 0)}</td>
                    <td className="number-col">{currency(invoiceTotal)}</td>
                    <td className="number-col">{currency(invoicePaid)}</td>
                    <td className="number-col table-primary" style={{ color: outstanding > 0 ? 'var(--amber)' : 'var(--green)' }}>
                      {currency(outstanding)}
                    </td>
                    <td className="number-col">{creditLimit > 0 ? currency(creditLimit) : 'No limit'}</td>
                    <td>
                      <span className={`pill ${overLimit ? 'pill-danger' : outstanding > 0 ? 'pill-warning' : 'pill-success'}`}>
                        {overLimit ? 'Over Limit' : outstanding > 0 ? 'Due' : 'Clear'}
                      </span>
                    </td>
                    <td>
                      <button className="btn btn-outline" style={{ minHeight: 30, padding: '0 10px', fontSize: 12 }} onClick={() => setSelectedCustomerId(customer.id ?? null)}>
                        Ledger
                      </button>
                    </td>
                  </tr>
                );
              })}
              {!customerCredits.length && (
                <tr><td colSpan={8}><div className="empty-state"><Wallet size={26} /><h2>No credit records</h2><p>Customer credit details will appear here.</p></div></td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {selectedDetail && (
        <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setSelectedCustomerId(null); }}>
          <div className="modal" style={{ maxWidth: 720 }}>
            <div className="modal-header">
              <div>
                <h2>Credit Ledger — {selectedDetail.customer.business_name || selectedDetail.customer.name}</h2>
                <p>Current Credit Balance: {currency(selectedDetail.outstanding)}</p>
              </div>
              <button className="icon-button" onClick={() => setSelectedCustomerId(null)} aria-label="Close">×</button>
            </div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>Date</th><th>Type</th><th>Notes</th><th className="number-col">Debit</th><th className="number-col">Credit</th><th className="number-col">Balance</th></tr></thead>
                <tbody>
                  {selectedDetail.entries.map((entry) => (
                    <tr key={entry.id}>
                      <td>{entry.date}</td>
                      <td><span className="pill">{entry.type}</span></td>
                      <td>{entry.notes}</td>
                      <td className="number-col">{entry.debit > 0 ? currency(entry.debit) : '—'}</td>
                      <td className="number-col">{entry.credit > 0 ? currency(entry.credit) : '—'}</td>
                      <td className="number-col table-primary">{currency(entry.balance)}</td>
                    </tr>
                  ))}
                  {!selectedDetail.entries.length && (
                    <tr><td colSpan={6}><div className="empty-state"><p>No ledger entries recorded yet for this customer.</p></div></td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
