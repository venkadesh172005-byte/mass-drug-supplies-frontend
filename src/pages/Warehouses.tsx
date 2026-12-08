import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowRightLeft, Barcode, Building, Plus, Printer, Search, Trash2 } from 'lucide-react';
import db from '../db';
import { today } from '../utils';

export default function Warehouses() {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [location, setLocation] = useState('');
  const [managerName, setManagerName] = useState('');
  const [coldStorage, setColdStorage] = useState(false);

  // Stock Transfer
  const [transferBatchId, setTransferBatchId] = useState<number | ''>('');
  const [toWarehouseId, setToWarehouseId] = useState<number | ''>('');
  const [rackLocation, setRackLocation] = useState('');
  const [scanQuery, setScanQuery] = useState('');
  const [message, setMessage] = useState('');

  const data = useLiveQuery(async () => {
    const [warehouses, batches, medicines, variations] = await Promise.all([
      db.warehouses.toArray(),
      db.batches.toArray(),
      db.medicines.toArray(),
      db.medicineVariations.toArray(),
    ]);
    return { warehouses, batches, medicines, variations };
  });

  const addWarehouse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await db.warehouses.add({
      name: name.trim(),
      code: code.trim().toUpperCase() || `WH-${(data?.warehouses.length ?? 0) + 1}`,
      location: location.trim(),
      manager_name: managerName.trim(),
      cold_storage_available: coldStorage,
      status: 'active',
      created_at: new Date().toISOString(),
    });
    setName(''); setCode(''); setLocation(''); setManagerName(''); setColdStorage(false);
    setMessage('Warehouse / Godown added.');
  };

  const transferBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferBatchId || !toWarehouseId) return;
    const batch = await db.batches.get(Number(transferBatchId));
    const wh = await db.warehouses.get(Number(toWarehouseId));
    if (!batch || !wh) return;
    await db.transaction('rw', [db.batches, db.stockLedger], async () => {
      await db.batches.update(batch.id!, { warehouse_id: wh.id, rack_location: rackLocation.trim() });
      await db.stockLedger.add({
        date: today(),
        medicine_id: batch.medicine_id,
        variation_id: batch.variation_id || 0,
        batch_id: batch.id!,
        transaction_type: 'TRANSFER',
        reference_id: wh.id!,
        qty_in: 0,
        qty_out: 0,
        balance: batch.available_qty,
        notes: `Transferred to ${wh.name}${rackLocation ? ` (Rack ${rackLocation})` : ''}`,
      });
    });
    setMessage(`Batch ${batch.batch_number} assigned to ${wh.name}.`);
    setTransferBatchId(''); setToWarehouseId(''); setRackLocation('');
  };

  const scannedVariants = (data?.variations ?? []).filter((v) =>
    !scanQuery.trim() ||
    [v.sku, v.variation_name].some((x) => x?.toLowerCase().includes(scanQuery.toLowerCase()))
  );

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">GODOWNS, RACKS &amp; BARCODE LABELS</span>
          <h2>Warehouses &amp; Barcode Labels</h2>
          <p>Manage multiple godowns, rack/bin locations, stock transfers, and printable SKU/Batch barcodes.</p>
        </div>
        <button className="btn btn-outline" onClick={() => window.print()}><Printer size={15} /> Print Barcode Labels</button>
      </div>

      {message && <div className="notice notice-info" style={{ marginBottom: 14 }}>{message}</div>}

      <div className="settings-layout" style={{ marginBottom: 20 }}>
        <section className="card" style={{ padding: 20 }}>
          <div className="card-heading"><div><h3>Add Warehouse / Godown</h3></div><Building size={18} /></div>
          <form onSubmit={addWarehouse}>
            <div className="form-grid">
              <div className="form-group"><label className="form-label">Warehouse Name *</label><input required className="form-control" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Main Veterinary Godown" /></div>
              <div className="form-group"><label className="form-label">Code</label><input className="form-control" value={code} onChange={(e) => setCode(e.target.value)} placeholder="WH-01" /></div>
              <div className="form-group"><label className="form-label">Location</label><input className="form-control" value={location} onChange={(e) => setLocation(e.target.value)} /></div>
              <div className="form-group"><label className="form-label">Manager</label><input className="form-control" value={managerName} onChange={(e) => setManagerName(e.target.value)} /></div>
              <div className="form-group" style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', gap: 8 }}>
                <input type="checkbox" id="wh-cold" checked={coldStorage} onChange={(e) => setColdStorage(e.target.checked)} />
                <label htmlFor="wh-cold" className="form-label" style={{ margin: 0 }}>Cold Storage / Vaccine Facility Available</label>
              </div>
            </div>
            <div className="form-actions"><button type="submit" className="btn btn-primary"><Plus size={14} /> Add Warehouse</button></div>
          </form>
        </section>

        <section className="card" style={{ padding: 20 }}>
          <div className="card-heading"><div><h3>Assign / Transfer Batch to Rack</h3></div><ArrowRightLeft size={18} /></div>
          <form onSubmit={transferBatch}>
            <div className="form-grid">
              <div className="form-group" style={{ gridColumn: '1 / -1' }}>
                <label className="form-label">Select Batch *</label>
                <select required className="form-control" value={transferBatchId} onChange={(e) => setTransferBatchId(e.target.value ? Number(e.target.value) : '')}>
                  <option value="">Choose batch...</option>
                  {(data?.batches ?? []).map((b) => {
                    const med = data?.medicines.find((m) => m.id === b.medicine_id);
                    return <option key={b.id} value={b.id}>{med?.name} · Batch {b.batch_number} ({b.available_qty} avail)</option>;
                  })}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Destination Warehouse *</label>
                <select required className="form-control" value={toWarehouseId} onChange={(e) => setToWarehouseId(e.target.value ? Number(e.target.value) : '')}>
                  <option value="">Choose warehouse...</option>
                  {(data?.warehouses ?? []).map((w) => <option key={w.id} value={w.id}>{w.name} ({w.code})</option>)}
                </select>
              </div>
              <div className="form-group"><label className="form-label">Rack / Shelf / Bin</label><input className="form-control" value={rackLocation} onChange={(e) => setRackLocation(e.target.value)} placeholder="e.g. R2-S4-B1" /></div>
            </div>
            <div className="form-actions"><button type="submit" className="btn btn-primary"><ArrowRightLeft size={14} /> Transfer &amp; Log</button></div>
          </form>
        </section>
      </div>

      <div className="card table-card" style={{ marginBottom: 20 }}>
        <div className="card-heading" style={{ padding: '16px 20px 8px' }}><div><h3>Active Warehouses &amp; Godowns</h3></div></div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Code</th><th>Name</th><th>Location</th><th>Manager</th><th>Cold Storage</th><th>Batches Stored</th><th /></tr></thead>
            <tbody>
              {(data?.warehouses ?? []).map((w) => {
                const count = (data?.batches ?? []).filter((b) => b.warehouse_id === w.id).length;
                return (
                  <tr key={w.id}>
                    <td className="table-primary">{w.code}</td>
                    <td>{w.name}</td>
                    <td>{w.location || '—'}</td>
                    <td>{w.manager_name || '—'}</td>
                    <td><span className={`pill ${w.cold_storage_available ? 'pill-success' : ''}`}>{w.cold_storage_available ? 'Yes (2–8°C)' : 'Standard'}</span></td>
                    <td>{count}</td>
                    <td><button className="icon-button" onClick={() => w.id && void db.warehouses.delete(w.id)}><Trash2 size={14} /></button></td>
                  </tr>
                );
              })}
              {!(data?.warehouses ?? []).length && <tr><td colSpan={7}><div className="empty-state"><Building size={24} /><h2>No warehouses added yet</h2></div></td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {/* Barcode / SKU Scanner & Printable Labels */}
      <section className="card" style={{ padding: 20 }}>
        <div className="card-heading" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div><h3><Barcode size={16} style={{ verticalAlign: 'middle', marginRight: 6 }} />SKU Barcode Scanner &amp; Printable Labels</h3><p>Scan or type a SKU / Barcode to locate stock and print product labels.</p></div>
          <div className="search-wrap" style={{ minWidth: 260 }}>
            <Search size={15} />
            <input className="form-control" value={scanQuery} onChange={(e) => setScanQuery(e.target.value)} placeholder="Scan barcode / SKU..." />
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 12 }}>
          {scannedVariants.slice(0, 12).map((v) => {
            const med = data?.medicines.find((m) => m.id === v.medicine_id);
            const skuText = v.sku || `SKU-${v.id}`;
            return (
              <div key={v.id} style={{ border: '1px solid var(--line)', borderRadius: 8, padding: 12, textAlign: 'center', background: '#fff', color: '#111' }}>
                <div style={{ fontWeight: 700, fontSize: 12 }}>{med?.name}</div>
                <div style={{ fontSize: 11, color: '#555', marginBottom: 6 }}>{v.variation_name} · ₹{v.mrp}</div>
                <svg viewBox="0 0 180 38" width="160" height="34" aria-label={skuText}>
                  {Array.from(skuText).map((ch, i) => {
                    const codeVal = ch.charCodeAt(0);
                    return <rect key={i} x={10 + i * 12} y={2} width={(codeVal % 3) + 1.5} height={26} fill="#111" />;
                  })}
                </svg>
                <div style={{ fontFamily: 'monospace', fontSize: 11, fontWeight: 700, letterSpacing: 1 }}>{skuText}</div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
