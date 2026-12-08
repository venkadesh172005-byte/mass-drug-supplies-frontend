import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, Check, ShieldAlert, Snowflake, Thermometer } from 'lucide-react';
import db from '../db';

export default function ColdChain() {
  const [unitName, setUnitName] = useState('Vaccine Chiller #1');
  const [warehouseId, setWarehouseId] = useState<number>(0);
  const [temperatureC, setTemperatureC] = useState<number>(4.5);
  const [minAllowed, setMinAllowed] = useState<number>(2);
  const [maxAllowed, setMaxAllowed] = useState<number>(8);
  const [recordedBy, setRecordedBy] = useState('');
  const [notes, setNotes] = useState('');
  const [recallBatchNumber, setRecallBatchNumber] = useState('');
  const [message, setMessage] = useState('');

  const data = useLiveQuery(async () => {
    const [logs, warehouses, batches, medicines] = await Promise.all([
      db.coldChainLogs.toArray(),
      db.warehouses.toArray(),
      db.batches.toArray(),
      db.medicines.toArray(),
    ]);
    return { logs, warehouses, batches, medicines };
  });

  const logTemperature = async (e: React.FormEvent) => {
    e.preventDefault();
    const isDeviation = temperatureC < minAllowed || temperatureC > maxAllowed;
    await db.coldChainLogs.add({
      unit_name: unitName.trim(),
      warehouse_id: warehouseId,
      temperature_c: temperatureC,
      min_allowed_c: minAllowed,
      max_allowed_c: maxAllowed,
      is_deviation: isDeviation,
      recorded_by: recordedBy.trim() || 'Warehouse Staff',
      recorded_at: new Date().toISOString().replace('T', ' ').slice(0, 16),
      notes: notes.trim(),
    });
    setNotes('');
    setMessage(isDeviation ? `ALERT: Temperature ${temperatureC}°C is outside ${minAllowed}°C–${maxAllowed}°C!` : 'Temperature log saved.');
  };

  const toggleRecallBatch = async (batchId: number, recalled: boolean) => {
    await db.batches.update(batchId, { recalled });
    setMessage(recalled ? 'Batch quarantined / recalled. Blocked from sales.' : 'Batch recall lifted.');
  };

  const recalledBatches = (data?.batches ?? []).filter((b) => b.recalled);
  const matchingBatches = recallBatchNumber.trim()
    ? (data?.batches ?? []).filter((b) => b.batch_number.toLowerCase().includes(recallBatchNumber.toLowerCase()))
    : [];

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">VACCINES &amp; QUALITY COMPLIANCE</span>
          <h2>Cold-Chain &amp; Product Recalls</h2>
          <p>Monitor vaccine cold-storage temperatures (2°C–8°C), deviation alerts, and batch-level product recalls.</p>
        </div>
      </div>

      {message && <div className="notice notice-info" style={{ marginBottom: 14 }}><Check size={16} />{message}</div>}

      <div className="settings-layout" style={{ marginBottom: 20 }}>
        <section className="card" style={{ padding: 20 }}>
          <div className="card-heading"><div><h3>Log Cold-Storage Temperature</h3><p>Standard vaccine range: 2°C to 8°C.</p></div><Snowflake size={18} /></div>
          <form onSubmit={logTemperature}>
            <div className="form-grid">
              <div className="form-group"><label className="form-label">Storage Unit *</label><input required className="form-control" value={unitName} onChange={(e) => setUnitName(e.target.value)} /></div>
              <div className="form-group">
                <label className="form-label">Warehouse</label>
                <select className="form-control" value={warehouseId} onChange={(e) => setWarehouseId(Number(e.target.value))}>
                  <option value={0}>Main Facility</option>
                  {(data?.warehouses ?? []).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                </select>
              </div>
              <div className="form-group"><label className="form-label">Temperature (°C) *</label><input required type="number" step="0.1" className="form-control" value={temperatureC} onChange={(e) => setTemperatureC(Number(e.target.value))} /></div>
              <div className="form-group"><label className="form-label">Recorded By</label><input className="form-control" value={recordedBy} onChange={(e) => setRecordedBy(e.target.value)} placeholder="Staff name" /></div>
              <div className="form-group"><label className="form-label">Min Allowed (°C)</label><input type="number" step="0.1" className="form-control" value={minAllowed} onChange={(e) => setMinAllowed(Number(e.target.value))} /></div>
              <div className="form-group"><label className="form-label">Max Allowed (°C)</label><input type="number" step="0.1" className="form-control" value={maxAllowed} onChange={(e) => setMaxAllowed(Number(e.target.value))} /></div>
              <div className="form-group" style={{ gridColumn: '1 / -1' }}><label className="form-label">Notes</label><input className="form-control" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Power backup check, compressor status..." /></div>
            </div>
            <div className="form-actions"><button type="submit" className="btn btn-primary"><Thermometer size={14} /> Save Reading</button></div>
          </form>
        </section>

        <section className="card" style={{ padding: 20 }}>
          <div className="card-heading"><div><h3>Product Recall / Quarantine</h3><p>Search any batch number to quarantine or recall it immediately.</p></div><ShieldAlert size={18} /></div>
          <div className="form-group" style={{ marginBottom: 12 }}>
            <label className="form-label">Search Batch Number</label>
            <input className="form-control" value={recallBatchNumber} onChange={(e) => setRecallBatchNumber(e.target.value)} placeholder="Type batch number..." />
          </div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Batch</th><th>Medicine</th><th>Qty</th><th /></tr></thead>
              <tbody>
                {(matchingBatches.length ? matchingBatches : recalledBatches).map((b) => {
                  const med = data?.medicines.find((m) => m.id === b.medicine_id);
                  return (
                    <tr key={b.id}>
                      <td className="table-primary">{b.batch_number} {b.recalled && <span className="pill pill-danger">RECALLED</span>}</td>
                      <td>{med?.name ?? '—'}</td>
                      <td>{b.available_qty}</td>
                      <td>
                        <button className={`btn ${b.recalled ? 'btn-outline' : 'btn-danger'}`} style={{ minHeight: 28, padding: '0 8px', fontSize: 11 }} onClick={() => b.id && void toggleRecallBatch(b.id, !b.recalled)}>
                          {b.recalled ? 'Lift Recall' : 'Recall Batch'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {!matchingBatches.length && !recalledBatches.length && (
                  <tr><td colSpan={4} style={{ textAlign: 'center', color: 'var(--muted)', padding: 16 }}>No recalled batches. Search a batch above to initiate a recall.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <div className="card table-card">
        <div className="card-heading" style={{ padding: '16px 20px 8px' }}><div><h3>Temperature Monitoring History</h3></div></div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Timestamp</th><th>Unit</th><th>Reading</th><th>Allowed Range</th><th>Status</th><th>Recorded By</th><th>Notes</th></tr></thead>
            <tbody>
              {[...(data?.logs ?? [])].sort((a, b) => (b.id ?? 0) - (a.id ?? 0)).map((l) => (
                <tr key={l.id}>
                  <td>{l.recorded_at}</td>
                  <td className="table-primary">{l.unit_name}</td>
                  <td style={{ fontWeight: 700, color: l.is_deviation ? 'var(--red)' : 'var(--green)' }}>{l.temperature_c}°C</td>
                  <td>{l.min_allowed_c}°C – {l.max_allowed_c}°C</td>
                  <td>
                    <span className={`pill ${l.is_deviation ? 'pill-danger' : 'pill-success'}`}>
                      {l.is_deviation ? <><AlertTriangle size={11} style={{ marginRight: 3 }} /> DEVIATION</> : 'NORMAL'}
                    </span>
                  </td>
                  <td>{l.recorded_by}</td>
                  <td>{l.notes || '—'}</td>
                </tr>
              ))}
              {!(data?.logs ?? []).length && <tr><td colSpan={7}><div className="empty-state"><Snowflake size={24} /><h2>No temperature logs yet</h2></div></td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
