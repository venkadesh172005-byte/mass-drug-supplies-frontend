import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle, Check, CheckCircle2, Download, FileUp, History,
  Plus, RefreshCw, Sparkles, Trash2, UploadCloud, UserPlus, XCircle,
} from 'lucide-react';
import { QuickSupplierModal } from '../components/QuickMasterModals';
import { SearchableSelect } from '../components/SearchableSelect';
import db from '../db';
import { finalizeVendorImport } from '../operations';
import { currency, downloadBlob, roundMoney, today } from '../utils';
import {
  processVendorDocument,
  type ExtractedDocumentResult,
  type ExtractedImportLine,
} from '../vendorImport';

export default function VendorImport() {
  const [tab, setTab] = useState<'import' | 'history'>('import');
  const [aiApiKey, setAiApiKey] = useState(() => localStorage.getItem('medledger.gemini-api-key') ?? '');
  const [processing, setProcessing] = useState(false);
  const [progressStage, setProgressStage] = useState('');
  const [progressPct, setProgressPct] = useState(0);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [currentFile, setCurrentFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [importLogId, setImportLogId] = useState<number>(0);
  const [extracted, setExtracted] = useState<ExtractedDocumentResult | null>(null);

  // Editable header fields
  const [supplierId, setSupplierId] = useState<number | ''>('');
  const [vendorInvoiceNumber, setVendorInvoiceNumber] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(today());
  const [documentKind, setDocumentKind] = useState<'INVOICE' | 'QUOTATION' | 'PURCHASE_ORDER'>('INVOICE');
  const [discount, setDiscount] = useState(0);
  const [otherCharges, setOtherCharges] = useState(0);
  const [paid, setPaid] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState('Bank transfer');
  const [lines, setLines] = useState<ExtractedImportLine[]>([]);
  const [supplierModalOpen, setSupplierModalOpen] = useState(false);
  const [showRawText, setShowRawText] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const data = useLiveQuery(async () => {
    const [suppliers, medicines, variations, importLogs] = await Promise.all([
      db.suppliers.toArray(),
      db.medicines.toArray(),
      db.medicineVariations.toArray(),
      db.vendorImports.toArray(),
    ]);
    return { suppliers, medicines, variations, importLogs };
  });

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleFile = async (file: File) => {
    setError('');
    setSuccess('');
    setExtracted(null);
    setProcessing(true);
    setProgressStage('Initializing...');
    setProgressPct(5);
    setCurrentFile(file);

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const isImageOrPdf = file.type.startsWith('image/') || file.type === 'application/pdf';
    setPreviewUrl(isImageOrPdf ? URL.createObjectURL(file) : null);

    try {
      if (aiApiKey.trim()) {
        localStorage.setItem('medledger.gemini-api-key', aiApiKey.trim());
      }
      const result = await processVendorDocument(
        file,
        (stage, pct) => {
          setProgressStage(stage);
          setProgressPct(pct);
        },
        aiApiKey
      );

      const avgConf = result.lines.length
        ? Math.round(result.lines.reduce((s, l) => s + l.overallConfidence, 0) / result.lines.length)
        : 0;

      let resolvedSupplierId = result.matchedSupplierId;
      if (!resolvedSupplierId && result.extractedSupplier && (result.extractedSupplier.companyName || result.extractedSupplier.gstNumber)) {
        const supInfo = result.extractedSupplier;
        const supName = supInfo.companyName || `Supplier (${supInfo.gstNumber})`;
        const existingSup = await db.suppliers.toArray();
        const dupSup = existingSup.find(
          (s) =>
            (supInfo.gstNumber && s.gst_number.trim().toUpperCase() === supInfo.gstNumber.toUpperCase()) ||
            (supName && s.company_name.trim().toLowerCase() === supName.toLowerCase())
        );
        if (dupSup?.id) {
          resolvedSupplierId = dupSup.id;
        } else {
          const newSupId = await db.suppliers.add({
            name: supName,
            company_name: supName,
            phone: supInfo.phone || '',
            email: supInfo.email || '',
            address: supInfo.address || '',
            gst_number: supInfo.gstNumber || '',
            drug_license: supInfo.drugLicense || '',
            bank_name: supInfo.bankName || '',
            bank_account_no: supInfo.bankAccountNo || '',
            bank_ifsc: supInfo.bankIfsc || '',
            opening_balance: 0,
            payment_terms: 'Net 30',
            status: 'active',
          });
          if (typeof newSupId === 'number') {
            resolvedSupplierId = newSupId;
            setSuccess(`Auto-added new supplier "${supName}"${supInfo.gstNumber ? ` (GSTIN: ${supInfo.gstNumber})` : ''} to Suppliers.`);
          }
        }
      }

      // Save pending audit log (DOES NOT touch inventory or purchases)
      const logId = await db.vendorImports.add({
        file_name: result.fileName,
        file_hash: result.fileHash,
        file_size: result.fileSize,
        mime_type: result.mimeType,
        file_data: file,
        vendor_name: result.vendorName,
        vendor_invoice_number: result.vendorInvoiceNumber,
        invoice_date: result.invoiceDate,
        po_number: result.poNumber,
        document_kind: result.documentKind,
        extraction_method: result.extractionMethod,
        status: 'PENDING_REVIEW',
        supplier_id: resolvedSupplierId ?? 0,
        purchase_id: 0,
        item_count: result.lines.length,
        total_amount: result.extractedTotal,
        avg_confidence: avgConf,
        error_message: '',
        raw_text: result.rawText.slice(0, 20000),
        created_at: new Date().toISOString(),
        finalized_at: '',
      });

      setImportLogId(typeof logId === 'number' ? logId : 0);
      setExtracted(result);
      setSupplierId(resolvedSupplierId ?? '');
      setVendorInvoiceNumber(result.vendorInvoiceNumber);
      setInvoiceDate(result.invoiceDate);
      setDocumentKind(result.documentKind);
      setDiscount(result.extractedDiscount || 0);
      setLines(result.lines);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Document processing failed.';
      setError(msg);
      await db.vendorImports.add({
        file_name: file.name,
        file_hash: '',
        file_size: file.size,
        mime_type: file.type || 'application/octet-stream',
        file_data: file,
        vendor_name: '',
        vendor_invoice_number: '',
        invoice_date: today(),
        po_number: '',
        document_kind: 'INVOICE',
        extraction_method: 'PDF_TEXT',
        status: 'FAILED',
        supplier_id: 0,
        purchase_id: 0,
        item_count: 0,
        total_amount: 0,
        avg_confidence: 0,
        error_message: msg,
        raw_text: '',
        created_at: new Date().toISOString(),
        finalized_at: '',
      });
    } finally {
      setProcessing(false);
    }
  };

  const updateLine = (key: string, patch: Partial<ExtractedImportLine>) => {
    setLines((prev) =>
      prev.map((l) => {
        if (l.key !== key) return l;
        const next = { ...l, ...patch };
        next.lineTotal = roundMoney(next.qty * next.purchaseRate * (1 + next.gstPercent / 100) - next.discount);
        const warnings: string[] = [];
        if (!next.productName.trim()) warnings.push('Missing product name');
        if (next.qty <= 0) warnings.push('Qty must be > 0');
        if (!next.batchNumber.trim()) warnings.push('Missing batch');
        if (!next.expiryDate) warnings.push('Missing expiry');
        else if (next.expiryDate < today()) warnings.push('Expired batch');
        next.warnings = warnings;
        return next;
      })
    );
  };

  const addEmptyLine = () => {
    setLines((prev) => [
      ...prev,
      {
        key: crypto.randomUUID(),
        include: true,
        productName: '',
        genericName: '',
        brandName: '',
        strength: '',
        dosageForm: 'Tablet',
        packing: '',
        sku: '',
        hsnCode: '',
        qty: 1,
        freeQty: 0,
        purchaseRate: 0,
        sellingPrice: 0,
        mrp: 0,
        discount: 0,
        gstPercent: 12,
        taxAmount: 0,
        batchNumber: '',
        mfgDate: '',
        expiryDate: '',
        lineTotal: 0,
        matchStatus: 'NEW_PRODUCT',
        matchConfidence: 100,
        matchedMedicineId: null,
        matchedVariationId: null,
        createAsNew: true,
        overallConfidence: 100,
        fieldConfidence: { productName: 100, qty: 100, rate: 100, batch: 100, expiry: 100, gst: 100 },
        warnings: ['Missing product name', 'Missing batch', 'Missing expiry'],
        rawExtracted: { manual: 'Added by administrator' },
      },
    ]);
  };

  const includedLines = useMemo(() => lines.filter((l) => l.include), [lines]);
  const subtotal = roundMoney(includedLines.reduce((s, l) => s + l.qty * l.purchaseRate, 0));
  const gstTotal = roundMoney(includedLines.reduce((s, l) => s + (l.qty * l.purchaseRate * l.gstPercent) / 100, 0));
  const grandTotal = roundMoney(Math.max(0, subtotal + gstTotal - discount + otherCharges));

  const approveAndSave = async () => {
    setError('');
    if (documentKind !== 'INVOICE') {
      setError(`This document is marked as ${documentKind}. Only finalized Purchase Invoices can update warehouse stock.`);
      return;
    }
    if (!supplierId) {
      setError('Select or add a Supplier before finalizing this import.');
      return;
    }
    if (!includedLines.length) {
      setError('Include at least one line item to finalize.');
      return;
    }
    try {
      const res = await finalizeVendorImport({
        importLogId,
        supplierId: Number(supplierId),
        vendorInvoiceNumber,
        invoiceDate,
        discount,
        otherCharges,
        paid,
        paymentMethod,
        lines: includedLines,
      });
      setSuccess(`Approved & finalized as Purchase ${res.invoiceNumber}! ${res.itemCount} batch(es) added to inventory.`);
      setExtracted(null);
      setLines([]);
      setCurrentFile(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not finalize vendor import.');
    }
  };

  const rejectImport = async () => {
    if (importLogId) {
      await db.vendorImports.update(importLogId, { status: 'REJECTED', finalized_at: new Date().toISOString() });
    }
    setExtracted(null);
    setLines([]);
    setCurrentFile(null);
    setError('');
    setSuccess('Import rejected. No inventory or purchase records were modified.');
  };

  const sortedLogs = [...(data?.importLogs ?? [])].sort((a, b) => (b.id ?? 0) - (a.id ?? 0));

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">INTELLIGENT PURCHASE INGESTION</span>
          <h2>Universal Vendor Document Import</h2>
          <p>Upload PDF, Excel, CSV, Word, or Scanned Images. Review &amp; approve before stock is updated.</p>
        </div>
        <div className="toolbar">
          <button className={`btn ${tab === 'import' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setTab('import')}>
            <FileUp size={15} /> New Import
          </button>
          <button className={`btn ${tab === 'history' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setTab('history')}>
            <History size={15} /> Import Audit Logs ({sortedLogs.length})
          </button>
        </div>
      </div>

      {error && <div className="notice notice-error" style={{ marginBottom: 14 }}>{error}</div>}
      {success && <div className="notice notice-info" style={{ marginBottom: 14 }}><CheckCircle2 size={16} />{success}</div>}

      {tab === 'import' ? (
        <>
          {!extracted && (
            <section className="card" style={{ padding: 24, marginBottom: 20 }}>
              <div
                style={{
                  border: '2px dashed var(--line)',
                  borderRadius: 12,
                  padding: '36px 20px',
                  textAlign: 'center',
                  background: 'var(--surface-soft)',
                  cursor: 'pointer',
                }}
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const f = e.dataTransfer.files?.[0];
                  if (f) void handleFile(f);
                }}
              >
                <UploadCloud size={36} style={{ color: 'var(--green)', marginBottom: 10 }} />
                <h3 style={{ marginBottom: 6 }}>Drop vendor invoice, spreadsheet, or scanned bill here</h3>
                <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 14 }}>
                  Supports PDF (Digital &amp; Scanned), XLS, XLSX, CSV, DOCX, JPG, PNG, TIFF, WEBP (max 25 MB)
                </p>
                <button type="button" className="btn btn-primary" disabled={processing}>
                  {processing ? 'Processing...' : 'Select Vendor Document'}
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  hidden
                  accept=".pdf,.xls,.xlsx,.csv,.jpg,.jpeg,.png,.tiff,.tif,.webp,.docx"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) void handleFile(f);
                  }}
                />
              </div>

              <div className="form-group" style={{ marginTop: 16 }}>
                <label className="form-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Sparkles size={13} /> Optional Gemini AI Key (for complex/unstructured layouts — offline parser runs automatically without a key)
                </label>
                <input
                  type="password"
                  className="form-control"
                  value={aiApiKey}
                  onChange={(e) => setAiApiKey(e.target.value)}
                  placeholder="Optional: Paste Gemini API key for AI-enhanced table & multi-language extraction"
                />
              </div>

              {processing && (
                <div style={{ marginTop: 16 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 6 }}>
                    <span>{progressStage}</span>
                    <b>{progressPct}%</b>
                  </div>
                  <div style={{ height: 8, background: 'var(--line)', borderRadius: 99, overflow: 'hidden' }}>
                    <div style={{ width: `${progressPct}%`, height: '100%', background: 'var(--green)', transition: 'width 0.2s' }} />
                  </div>
                </div>
              )}
            </section>
          )}

          {extracted && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* Warnings & Method Banner */}
              <div className="card" style={{ padding: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    <strong>{extracted.fileName}</strong>{' '}
                    <span className="pill" style={{ marginLeft: 6 }}>{extracted.extractionMethod}</span>
                    <span className="pill" style={{ marginLeft: 6 }}>{extracted.pageCount} page(s)</span>
                    <span className="pill pill-warning" style={{ marginLeft: 6 }}>Pending Admin Approval (Stock NOT updated yet)</span>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button type="button" className="btn btn-outline" onClick={() => setShowRawText(!showRawText)}>
                      {showRawText ? 'Hide Raw Text' : 'Inspect Raw Text'}
                    </button>
                    {currentFile && (
                      <button type="button" className="btn btn-outline" onClick={() => void handleFile(currentFile)}>
                        <RefreshCw size={14} /> Reprocess
                      </button>
                    )}
                  </div>
                </div>
                {extracted.documentWarnings.map((w, i) => (
                  <div key={i} className="notice notice-warning" style={{ marginTop: 10, padding: '8px 12px', fontSize: 12 }}>
                    <AlertTriangle size={14} /> {w}
                  </div>
                ))}
              </div>

              {/* Split: Document Preview + Header Metadata */}
              <div className="sales-layout">
                <section className="card" style={{ padding: 18 }}>
                  <div className="card-heading"><div><h3>1. Verify Document Header</h3><p>Confirm supplier, invoice number, and document type.</p></div></div>
                  <div className="form-grid form-grid-3">
                    <div className="form-group">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                        <label className="form-label" style={{ margin: 0 }}>Supplier *</label>
                        <button type="button" className="text-link" style={{ background: 'none', border: 0, padding: 0, fontSize: 12, cursor: 'pointer' }} onClick={() => setSupplierModalOpen(true)}>
                          <UserPlus size={12} /> + New supplier
                        </button>
                      </div>
                      <SearchableSelect
                        ariaLabel="Select supplier"
                        value={supplierId}
                        onChange={(val) => setSupplierId(val ? Number(val) : '')}
                        options={(data?.suppliers ?? [])
                          .filter((s) => s.status === 'active')
                          .map((s) => ({
                            value: s.id ?? '',
                            label: s.company_name || s.name,
                            sublabel: [s.gst_number, s.phone].filter(Boolean).join(' · '),
                            keywords: `${s.company_name} ${s.name} ${s.gst_number} ${s.phone}`,
                          }))}
                        placeholder="Select supplier..."
                        searchPlaceholder="Search supplier by name or GSTIN..."
                      />
                      {extracted.vendorName && !supplierId && <span className="field-hint">Extracted: "{extracted.vendorName}"</span>}
                    </div>
                    <div className="form-group">
                      <label className="form-label">Vendor Invoice #</label>
                      <input className="form-control" value={vendorInvoiceNumber} onChange={(e) => setVendorInvoiceNumber(e.target.value)} />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Invoice Date</label>
                      <input type="date" max={today()} className="form-control" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Document Type</label>
                      <select className="form-control" value={documentKind} onChange={(e) => setDocumentKind(e.target.value as typeof documentKind)}>
                        <option value="INVOICE">Purchase Invoice (Updates Stock)</option>
                        <option value="QUOTATION">Quotation (Reference Only — No Stock)</option>
                        <option value="PURCHASE_ORDER">Purchase Order (Reference Only — No Stock)</option>
                      </select>
                    </div>
                    <div className="form-group"><label className="form-label">Discount (₹)</label><input type="number" min="0" step="0.01" className="form-control" value={discount} onChange={(e) => setDiscount(Number(e.target.value))} /></div>
                    <div className="form-group"><label className="form-label">Other Charges (₹)</label><input type="number" min="0" step="0.01" className="form-control" value={otherCharges} onChange={(e) => setOtherCharges(Number(e.target.value))} /></div>
                    <div className="form-group"><label className="form-label">Paid Now (₹)</label><input type="number" min="0" step="0.01" className="form-control" value={paid} onChange={(e) => setPaid(Number(e.target.value))} /></div>
                    <div className="form-group">
                      <label className="form-label">Payment Method</label>
                      <select className="form-control" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
                        <option>Bank transfer</option><option>Cash</option><option>UPI</option><option>Cheque</option>
                      </select>
                    </div>
                  </div>
                </section>

                <aside className="card" style={{ padding: 14 }}>
                  <div className="card-heading"><div><h3>Original Document</h3></div></div>
                  {previewUrl && currentFile?.type.startsWith('image/') && (
                    <img src={previewUrl} alt="Vendor document" style={{ width: '100%', maxHeight: 280, objectFit: 'contain', borderRadius: 8, border: '1px solid var(--line)' }} />
                  )}
                  {previewUrl && currentFile?.type === 'application/pdf' && (
                    <iframe title="PDF Preview" src={previewUrl} style={{ width: '100%', height: 280, border: '1px solid var(--line)', borderRadius: 8 }} />
                  )}
                  {!previewUrl && (
                    <pre style={{ maxHeight: 260, overflow: 'auto', fontSize: 11, background: 'var(--surface-soft)', padding: 10, borderRadius: 8 }}>
                      {extracted.rawText.slice(0, 2000) || 'Spreadsheet loaded'}
                    </pre>
                  )}
                </aside>
              </div>

              {showRawText && (
                <div className="card" style={{ padding: 14 }}>
                  <strong style={{ fontSize: 12 }}>Raw Extracted Text (Audit Reference)</strong>
                  <pre style={{ maxHeight: 220, overflow: 'auto', fontSize: 11, marginTop: 8, whiteSpace: 'pre-wrap' }}>{extracted.rawText}</pre>
                </div>
              )}

              {/* Editable Preview Table */}
              <section className="card table-card">
                <div className="card-heading" style={{ padding: '16px 20px 8px' }}>
                  <div>
                    <h3>2. Review &amp; Correct Extracted Line Items ({includedLines.length} approved)</h3>
                    <p>Verify low-confidence fields, match to existing medicines/variants, or approve as new products.</p>
                  </div>
                  <button type="button" className="btn btn-outline" onClick={addEmptyLine}><Plus size={14} /> Add Line</button>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Use</th>
                        <th>Product Name</th>
                        <th>Variant / Strength / SKU</th>
                        <th>Batch #</th>
                        <th>Expiry</th>
                        <th>Qty</th>
                        <th>Free</th>
                        <th>Rate / PTS (₹)</th>
                        <th>Sell / PTR (₹)</th>
                        <th>MRP (₹)</th>
                        <th>GST %</th>
                        <th>Confidence</th>
                        <th>Match Status</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {lines.map((line) => (
                        <tr key={line.key} style={!line.include ? { opacity: 0.45 } : line.overallConfidence < 60 || line.warnings.length > 0 ? { background: 'rgba(245, 158, 11, 0.06)' } : undefined}>
                          <td><input type="checkbox" checked={line.include} onChange={(e) => updateLine(line.key, { include: e.target.checked })} /></td>
                          <td>
                            <input className="form-control" style={{ minWidth: 160 }} value={line.productName} onChange={(e) => updateLine(line.key, { productName: e.target.value })} />
                            {line.warnings.length > 0 && <div style={{ fontSize: 10, color: 'var(--amber)', marginTop: 2 }}>{line.warnings.join(' · ')}</div>}
                          </td>
                          <td>
                            <div style={{ display: 'flex', gap: 4 }}>
                              <input className="form-control" style={{ width: 85 }} placeholder="Strength" value={line.strength} onChange={(e) => updateLine(line.key, { strength: e.target.value })} />
                              <input className="form-control" style={{ width: 85 }} placeholder="SKU" value={line.sku} onChange={(e) => updateLine(line.key, { sku: e.target.value.toUpperCase() })} />
                            </div>
                          </td>
                          <td><input className="form-control" style={{ width: 95 }} value={line.batchNumber} onChange={(e) => updateLine(line.key, { batchNumber: e.target.value })} /></td>
                          <td><input type="date" className="form-control" style={{ width: 130 }} value={line.expiryDate} onChange={(e) => updateLine(line.key, { expiryDate: e.target.value })} /></td>
                          <td><input type="number" min="0" className="form-control" style={{ width: 65 }} value={line.qty} onChange={(e) => updateLine(line.key, { qty: Number(e.target.value) })} /></td>
                          <td><input type="number" min="0" className="form-control" style={{ width: 55 }} value={line.freeQty} onChange={(e) => updateLine(line.key, { freeQty: Number(e.target.value) })} /></td>
                          <td><input type="number" min="0" step="0.01" className="form-control" style={{ width: 85 }} value={line.purchaseRate} onChange={(e) => updateLine(line.key, { purchaseRate: Number(e.target.value) })} /></td>
                          <td><input type="number" min="0" step="0.01" className="form-control" style={{ width: 85 }} value={line.sellingPrice} onChange={(e) => updateLine(line.key, { sellingPrice: Number(e.target.value) })} /></td>
                          <td><input type="number" min="0" step="0.01" className="form-control" style={{ width: 85 }} value={line.mrp} onChange={(e) => updateLine(line.key, { mrp: Number(e.target.value) })} /></td>
                          <td><input type="number" min="0" max="100" step="0.01" className="form-control" style={{ width: 65 }} value={line.gstPercent} onChange={(e) => updateLine(line.key, { gstPercent: Number(e.target.value) })} /></td>
                          <td>
                            <span className={`pill ${line.overallConfidence >= 80 ? 'pill-success' : line.overallConfidence >= 55 ? 'pill-warning' : 'pill-danger'}`}>
                              {line.overallConfidence}%
                            </span>
                          </td>
                          <td>
                            <select
                              className="form-control"
                              style={{ minWidth: 150, fontSize: 11 }}
                              value={line.matchedMedicineId ?? 0}
                              onChange={(e) => {
                                const mid = Number(e.target.value);
                                updateLine(line.key, {
                                  matchedMedicineId: mid || null,
                                  matchedVariationId: null,
                                  matchStatus: mid ? 'EXACT_NAME_VARIANT' : 'NEW_PRODUCT',
                                  createAsNew: !mid,
                                });
                              }}
                            >
                              <option value={0}>+ Create New Medicine</option>
                              {(data?.medicines ?? []).map((m) => (
                                <option key={m.id} value={m.id}>Match: {m.name}</option>
                              ))}
                            </select>
                            <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 2 }}>{line.matchStatus}</div>
                          </td>
                          <td>
                            <button type="button" className="icon-button" onClick={() => setLines((p) => p.filter((x) => x.key !== line.key))} title="Remove line"><Trash2 size={13} /></button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderTop: '1px solid var(--line)', flexWrap: 'wrap', gap: 12 }}>
                  <div style={{ display: 'flex', gap: 18, fontSize: 13 }}>
                    <span>Subtotal: <b>{currency(subtotal)}</b></span>
                    <span>GST: <b>{currency(gstTotal)}</b></span>
                    <span>Grand Total: <b>{currency(grandTotal)}</b></span>
                    {extracted.extractedTotal > 0 && Math.abs(grandTotal - extracted.extractedTotal) > 1 && (
                      <span style={{ color: 'var(--amber)' }}>Doc Total: {currency(extracted.extractedTotal)}</span>
                    )}
                  </div>
                  <div className="toolbar">
                    <button type="button" className="btn btn-outline" onClick={() => void rejectImport()}><XCircle size={15} /> Reject</button>
                    <button type="button" className="btn btn-primary" disabled={documentKind !== 'INVOICE' || !includedLines.length} onClick={() => void approveAndSave()}>
                      <Check size={15} /> Approve &amp; Finalize Purchase
                    </button>
                  </div>
                </div>
              </section>
            </div>
          )}
        </>
      ) : (
        <div className="card table-card">
          <div className="table-wrap">
            <table>
              <thead><tr><th>Date</th><th>File Name</th><th>Vendor / Inv #</th><th>Method</th><th>Items</th><th>Avg Conf.</th><th>Status</th><th /></tr></thead>
              <tbody>
                {sortedLogs.map((log) => (
                  <tr key={log.id}>
                    <td>{log.created_at.slice(0, 10)}</td>
                    <td className="table-primary">{log.file_name}</td>
                    <td><div>{log.vendor_name || '—'}</div><div className="table-secondary">{log.vendor_invoice_number || '—'}</div></td>
                    <td><span className="pill">{log.extraction_method}</span></td>
                    <td>{log.item_count}</td>
                    <td>{log.avg_confidence}%</td>
                    <td>
                      <span className={`pill ${log.status === 'APPROVED' ? 'pill-success' : log.status === 'FAILED' || log.status === 'REJECTED' ? 'pill-danger' : 'pill-warning'}`}>
                        {log.status}
                      </span>
                      {log.error_message && <div style={{ fontSize: 10, color: 'var(--red)' }}>{log.error_message}</div>}
                    </td>
                    <td>
                      <button className="btn btn-outline" style={{ minHeight: 28, padding: '0 8px', fontSize: 11 }} onClick={() => downloadBlob(log.file_name, log.file_data)}>
                        <Download size={12} /> File
                      </button>
                    </td>
                  </tr>
                ))}
                {!sortedLogs.length && <tr><td colSpan={8}><div className="empty-state"><History size={24} /><h2>No import history yet</h2></div></td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <QuickSupplierModal open={supplierModalOpen} onClose={() => setSupplierModalOpen(false)} onSaved={(id) => setSupplierId(id)} />
    </div>
  );
}
