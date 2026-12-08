import { useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Download, FileCheck2, FolderOpen, Plus, Search, Trash2, UserPlus } from 'lucide-react';
import { QuickCustomerModal, QuickSupplierModal } from '../components/QuickMasterModals';
import db, { type Document } from '../db';
import { downloadBlob, formatDate } from '../utils';

export default function Documents() {
  const [filterType, setFilterType] = useState<'ALL' | Document['document_type']>('ALL');
  const [query, setQuery] = useState('');
  const [entityType, setEntityType] = useState<Document['entity_type']>('GENERAL');
  const [entityId, setEntityId] = useState<number>(0);
  const [docType, setDocType] = useState<Document['document_type']>('FORM_20');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [supplierModalOpen, setSupplierModalOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const data = useLiveQuery(async () => {
    const [documents, customers, suppliers, medicines] = await Promise.all([
      db.documents.toArray(),
      db.customers.toArray(),
      db.suppliers.toArray(),
      db.medicines.toArray(),
    ]);
    return { documents, customers, suppliers, medicines };
  });

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setError('File size must be under 10 MB.');
      return;
    }
    try {
      await db.documents.add({
        entity_type: entityType,
        entity_id: entityId,
        document_type: docType,
        file_name: file.name,
        file_data: file,
        file_size: file.size,
        mime_type: file.type || 'application/octet-stream',
        uploaded_at: new Date().toISOString().slice(0, 10),
        notes: notes.trim(),
      });
      setNotes('');
      setError('');
      setSuccess(`Uploaded "${file.name}".`);
      window.setTimeout(() => setSuccess(''), 4000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not upload document.');
    }
  };

  const getEntityName = (doc: Document) => {
    if (doc.entity_type === 'GENERAL' || !doc.entity_id) return 'General / Business';
    if (doc.entity_type === 'CUSTOMER') {
      const c = data?.customers.find((x) => x.id === doc.entity_id);
      return c?.business_name || c?.name || 'Customer';
    }
    if (doc.entity_type === 'SUPPLIER') {
      const s = data?.suppliers.find((x) => x.id === doc.entity_id);
      return s?.company_name || s?.name || 'Supplier';
    }
    if (doc.entity_type === 'MEDICINE') {
      const m = data?.medicines.find((x) => x.id === doc.entity_id);
      return m?.name || 'Medicine';
    }
    return '—';
  };

  const filtered = useMemo(() => {
    return [...(data?.documents ?? [])]
      .filter((d) => filterType === 'ALL' || d.document_type === filterType)
      .filter((d) => !query.trim() || d.file_name.toLowerCase().includes(query.toLowerCase()) || d.notes.toLowerCase().includes(query.toLowerCase()))
      .sort((a, b) => (b.id ?? 0) - (a.id ?? 0));
  }, [data, filterType, query]);

  const remove = async (doc: Document) => {
    if (!doc.id) return;
    if (window.confirm(`Delete "${doc.file_name}"?`)) {
      await db.documents.delete(doc.id);
    }
  };

  const docTypeLabel: Record<Document['document_type'], string> = {
    FORM_20: 'Form 20 (Retail Drug License)',
    FORM_21: 'Form 21 (Schedule C/C1)',
    LICENSE: 'Drug License',
    GST_CERT: 'GST Certificate',
    OTHER: 'Other Document',
  };

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">COMPLIANCE & ARCHIVES</span>
          <h2>Document Management</h2>
          <p>Upload and manage Form 20, Form 21, drug licenses, and GST certificates.</p>
        </div>
      </div>

      {error && <div className="notice notice-error" style={{ marginBottom: 14 }}>{error}</div>}
      {success && <div className="notice notice-info" style={{ marginBottom: 14 }}><FileCheck2 size={16} />{success}</div>}

      <section className="card" style={{ padding: 20, marginBottom: 20 }}>
        <div className="card-heading"><div><h3>Upload document</h3><p>Supports PDF, JPG, PNG and other standard document formats (max 10 MB).</p></div></div>
        <div className="form-grid form-grid-3">
          <div className="form-group">
            <label className="form-label">Document type</label>
            <select className="form-control" value={docType} onChange={(e) => setDocType(e.target.value as Document['document_type'])}>
              <option value="FORM_20">Form 20</option>
              <option value="FORM_21">Form 21</option>
              <option value="LICENSE">Drug License</option>
              <option value="GST_CERT">GST Certificate</option>
              <option value="OTHER">Other</option>
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Related to</label>
            <select className="form-control" value={entityType} onChange={(e) => { setEntityType(e.target.value as Document['entity_type']); setEntityId(0); }}>
              <option value="GENERAL">General / Business</option>
              <option value="CUSTOMER">Customer</option>
              <option value="SUPPLIER">Supplier</option>
              <option value="MEDICINE">Medicine</option>
            </select>
          </div>
          {entityType !== 'GENERAL' && (
            <div className="form-group">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                <label className="form-label" style={{ margin: 0 }}>Select {entityType.toLowerCase()}</label>
                {entityType === 'CUSTOMER' && (
                  <button type="button" className="text-link" style={{ background: 'none', border: 0, padding: 0, fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }} onClick={() => setCustomerModalOpen(true)}>
                    <UserPlus size={13} /> + New customer
                  </button>
                )}
                {entityType === 'SUPPLIER' && (
                  <button type="button" className="text-link" style={{ background: 'none', border: 0, padding: 0, fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }} onClick={() => setSupplierModalOpen(true)}>
                    <UserPlus size={13} /> + New supplier
                  </button>
                )}
              </div>
              <select className="form-control" value={entityId} onChange={(e) => setEntityId(Number(e.target.value))}>
                <option value={0}>Select...</option>
                {entityType === 'CUSTOMER' && (data?.customers ?? []).map((c) => <option key={c.id} value={c.id}>{c.business_name || c.name}</option>)}
                {entityType === 'SUPPLIER' && (data?.suppliers ?? []).map((s) => <option key={s.id} value={s.id}>{s.company_name || s.name}</option>)}
                {entityType === 'MEDICINE' && (data?.medicines ?? []).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </div>
          )}
          <div className="form-group" style={{ gridColumn: '1 / -1' }}>
            <label className="form-label">Notes (optional)</label>
            <input className="form-control" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="License number, validity date, remarks..." />
          </div>
        </div>
        <div style={{ marginTop: 12 }}>
          <input ref={fileInputRef} type="file" accept=".pdf,.jpg,.jpeg,.png,.doc,.docx" hidden onChange={(e) => void handleFileUpload(e)} />
          <button type="button" className="btn btn-primary" onClick={() => fileInputRef.current?.click()}>
            <Plus size={15} /> Choose file & upload
          </button>
        </div>
      </section>

      <div className="toolbar directory-toolbar">
        <div className="search-wrap">
          <Search size={16} />
          <input className="form-control" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search file name or notes..." />
        </div>
        <select className="form-control" style={{ width: 'auto' }} value={filterType} onChange={(e) => setFilterType(e.target.value as typeof filterType)}>
          <option value="ALL">All document types</option>
          <option value="FORM_20">Form 20</option>
          <option value="FORM_21">Form 21</option>
          <option value="LICENSE">Drug License</option>
          <option value="GST_CERT">GST Certificate</option>
          <option value="OTHER">Other</option>
        </select>
      </div>

      <div className="card table-card">
        <div className="table-wrap">
          <table>
            <thead><tr><th>File name</th><th>Document type</th><th>Linked to</th><th>Uploaded</th><th>Size</th><th>Notes</th><th /></tr></thead>
            <tbody>
              {filtered.map((doc) => (
                <tr key={doc.id}>
                  <td className="table-primary">{doc.file_name}</td>
                  <td><span className="pill">{docTypeLabel[doc.document_type]}</span></td>
                  <td>{getEntityName(doc)}</td>
                  <td>{formatDate(doc.uploaded_at)}</td>
                  <td>{(doc.file_size / 1024).toFixed(1)} KB</td>
                  <td>{doc.notes || '—'}</td>
                  <td>
                    <div className="table-actions">
                      <button className="btn btn-outline" style={{ minHeight: 30, padding: '0 10px', fontSize: 12 }} onClick={() => downloadBlob(doc.file_name, doc.file_data)}>
                        <Download size={13} /> Download
                      </button>
                      <button className="icon-button" onClick={() => void remove(doc)} title="Delete"><Trash2 size={14} /></button>
                    </div>
                  </td>
                </tr>
              ))}
              {!filtered.length && (
                <tr><td colSpan={7}><div className="empty-state"><FolderOpen size={26} /><h2>No documents uploaded</h2><p>Upload Form 20, Form 21 or license documents above.</p></div></td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      <QuickCustomerModal open={customerModalOpen} onClose={() => setCustomerModalOpen(false)} onSaved={(id) => setEntityId(id)} />
      <QuickSupplierModal open={supplierModalOpen} onClose={() => setSupplierModalOpen(false)} onSaved={(id) => setEntityId(id)} />
    </div>
  );
}
