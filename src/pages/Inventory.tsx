import { Fragment, useCallback, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowUpDown, ChevronLeft, ChevronRight, Edit2, Eye,
  History, Layers, Package, Plus, Search, ShieldAlert, Trash2,
} from 'lucide-react';
import db, { type Batch, type Medicine, type MedicineVariation } from '../db';
import { recordBatchMovement, validateUniqueSku } from '../operations';
import { currency, dateAfterDays, today } from '../utils';

const VET_CATEGORIES = [
  'Antibiotics',
  'Anthelmintics (Deworming)',
  'Vaccines',
  'Pain Relief',
  'Anti-inflammatory',
  'Fever & Infection',
  'Nutritional Supplements',
  'Vitamins & Minerals',
  'Dermatological Medicines',
  'External Applications',
  'Injections',
  'Animal Feed Supplements',
  'Other',
];

const DOSAGE_FORMS = [
  'Tablet', 'Capsule', 'Syrup', 'Oral Suspension', 'Injection',
  'Powder', 'Drops', 'Ointment', 'Bolus', 'Spray', 'Solution', 'Other',
];

const UNITS_OF_MEASURE = ['mg', 'ml', 'g', 'kg', 'IU', 'mcg', '%', 'Units', 'Vials', 'Bottles'];

type MedicineForm = {
  medicine_code: string;
  name: string;
  generic_name: string;
  brand: string;
  category: string;
  hsn_code: string;
  gst_percent: number;
  unit: string;
  pack_size: number;
  reorder_level: number;
  manufacturer: string;
  active_ingredient: string;
  composition: string;
  description: string;
  storage_instructions: string;
  prescription_required: boolean;
  status: 'active' | 'inactive';
};

type VariationForm = {
  sku: string;
  variation_name: string;
  strength: string;
  form: string;
  packing: string;
  unit_of_measurement: string;
  manufacturer: string;
  hsn_code: string;
  gst_percent: number;
  purchase_price: number;
  mrp: number;
  selling_price: number;
  min_stock_level: number;
  reorder_level: number;
  status: 'active' | 'inactive';
};

type BatchForm = {
  variation_id: number;
  batch_number: string;
  mfg_date: string;
  expiry_date: string;
  purchase_price: number;
  mrp: number;
  selling_price: number;
  available_qty: number;
};

const emptyMedicine = (nextCode = 'MED-0001'): MedicineForm => ({
  medicine_code: nextCode,
  name: '',
  generic_name: '',
  brand: '',
  category: '',
  hsn_code: '',
  gst_percent: 12,
  unit: 'Units',
  pack_size: 1,
  reorder_level: 10,
  manufacturer: '',
  active_ingredient: '',
  composition: '',
  description: '',
  storage_instructions: 'Store in a cool, dry place away from direct sunlight.',
  prescription_required: false,
  status: 'active',
});

const emptyVariation = (med?: Partial<MedicineForm>): VariationForm => ({
  sku: '',
  variation_name: '',
  strength: '',
  form: 'Tablet',
  packing: '',
  unit_of_measurement: 'mg',
  manufacturer: med?.manufacturer ?? '',
  hsn_code: med?.hsn_code ?? '',
  gst_percent: med?.gst_percent ?? 12,
  purchase_price: 0,
  mrp: 0,
  selling_price: 0,
  min_stock_level: 5,
  reorder_level: 10,
  status: 'active',
});

const emptyBatch: BatchForm = {
  variation_id: 0,
  batch_number: '',
  mfg_date: '',
  expiry_date: '',
  purchase_price: 0,
  mrp: 0,
  selling_price: 0,
  available_qty: 0,
};

export default function Inventory() {
  const [expiryCutoff] = useState(() => dateAfterDays(90));
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [alertFilter, setAlertFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE' | 'LOW_STOCK' | 'NEAR_EXPIRY' | 'EXPIRED'>('ALL');
  const [sortBy, setSortBy] = useState<'name' | 'stock_asc' | 'stock_desc' | 'variants'>('name');
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const [modal, setModal] = useState<'wizard' | 'medicine' | 'manage_variants' | 'variation_form' | 'batch' | 'movement' | 'details' | 'ledger' | null>(null);
  const [wizardStep, setWizardStep] = useState<1 | 2>(1);
  const [wizardVariants, setWizardVariants] = useState<VariationForm[]>([]);
  const [draftVariant, setDraftVariant] = useState<VariationForm>(emptyVariation());

  const [editing, setEditing] = useState<Medicine | null>(null);
  const [activeMedicine, setActiveMedicine] = useState<Medicine | null>(null);
  const [editingVariation, setEditingVariation] = useState<MedicineVariation | null>(null);
  const [adjustingBatch, setAdjustingBatch] = useState<Batch | null>(null);
  const [expandedMedicineId, setExpandedMedicineId] = useState<number | null>(null);

  const [movementType, setMovementType] = useState<'ADJ' | 'TRANSFER' | 'DAMAGE' | 'EXPIRED'>('ADJ');
  const [movementDirection, setMovementDirection] = useState<'IN' | 'OUT' | 'SET'>('SET');
  const [movementQty, setMovementQty] = useState(0);
  const [movementNotes, setMovementNotes] = useState('');

  const [selectedMedicine, setSelectedMedicine] = useState<number | ''>('');
  const [medicineForm, setMedicineForm] = useState<MedicineForm>(emptyMedicine());
  const [batchForm, setBatchForm] = useState<BatchForm>(emptyBatch);
  const [variationForm, setVariationForm] = useState<VariationForm>(emptyVariation());
  const [error, setError] = useState('');

  const data = useLiveQuery(async () => {
    const [medicines, batches, variations, stockLedger] = await Promise.all([
      db.medicines.toArray(),
      db.batches.toArray(),
      db.medicineVariations.toArray(),
      db.stockLedger.toArray(),
    ]);
    return { medicines, batches, variations, stockLedger };
  });

  const currentDate = today();

  const nextMedicineCode = () => {
    const count = (data?.medicines.length ?? 0) + 1;
    return `MED-${String(count).padStart(4, '0')}`;
  };

  const getMedicineStock = useCallback((medicineId: number) =>
    (data?.batches ?? [])
      .filter((b) => b.medicine_id === medicineId)
      .reduce((sum, b) => sum + b.available_qty, 0), [data]);

  const getVariantStock = (variationId: number) =>
    (data?.batches ?? [])
      .filter((b) => b.variation_id === variationId)
      .reduce((sum, b) => sum + b.available_qty, 0);

  const stats = useMemo(() => {
    const meds = data?.medicines ?? [];
    const vars = data?.variations ?? [];
    const batches = data?.batches ?? [];
    const totalUnits = batches.reduce((s, b) => s + b.available_qty, 0);
    const totalValue = batches.reduce((s, b) => s + b.available_qty * b.purchase_price, 0);
    const lowStock = meds.filter((m) => m.status === 'active' && getMedicineStock(m.id!) <= m.reorder_level).length;
    const nearExpiry = batches.filter((b) => b.available_qty > 0 && b.expiry_date >= currentDate && b.expiry_date <= expiryCutoff).length;
    const expired = batches.filter((b) => b.available_qty > 0 && b.expiry_date && b.expiry_date < currentDate).length;
    return { totalMeds: meds.length, totalVars: vars.length, totalUnits, totalValue, lowStock, nearExpiry, expired };
  }, [data, currentDate, expiryCutoff, getMedicineStock]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (data?.medicines ?? []).filter((medicine) => {
      const medVars = (data?.variations ?? []).filter((v) => v.medicine_id === medicine.id);
      const medBatches = (data?.batches ?? []).filter((b) => b.medicine_id === medicine.id);
      const qty = medBatches.reduce((s, b) => s + b.available_qty, 0);

      if (categoryFilter !== 'ALL' && medicine.category !== categoryFilter) return false;
      if (alertFilter === 'ACTIVE' && medicine.status !== 'active') return false;
      if (alertFilter === 'INACTIVE' && medicine.status !== 'inactive') return false;
      if (alertFilter === 'LOW_STOCK' && !(medicine.status === 'active' && qty <= medicine.reorder_level)) return false;
      if (alertFilter === 'NEAR_EXPIRY' && !medBatches.some((b) => b.available_qty > 0 && b.expiry_date >= currentDate && b.expiry_date <= expiryCutoff)) return false;
      if (alertFilter === 'EXPIRED' && !medBatches.some((b) => b.available_qty > 0 && b.expiry_date && b.expiry_date < currentDate)) return false;

      if (!q) return true;
      const matchesMed = [
        medicine.medicine_code, medicine.name, medicine.generic_name,
        medicine.brand, medicine.manufacturer, medicine.category, medicine.active_ingredient,
      ].some((v) => v?.toLowerCase().includes(q));
      const matchesVar = medVars.some((v) =>
        [v.variation_name, v.strength, v.form, v.sku, v.packing].some((f) => f?.toLowerCase().includes(q))
      );
      return matchesMed || matchesVar;
    });

    return list.sort((a, b) => {
      if (sortBy === 'stock_asc') return getMedicineStock(a.id!) - getMedicineStock(b.id!);
      if (sortBy === 'stock_desc') return getMedicineStock(b.id!) - getMedicineStock(a.id!);
      if (sortBy === 'variants') {
        const va = (data?.variations ?? []).filter((v) => v.medicine_id === a.id).length;
        const vb = (data?.variations ?? []).filter((v) => v.medicine_id === b.id).length;
        return vb - va;
      }
      return a.name.localeCompare(b.name);
    });
  }, [data, query, categoryFilter, alertFilter, sortBy, currentDate, expiryCutoff, getMedicineStock]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

  // --- Handlers ---
  const openWizard = () => {
    const code = nextMedicineCode();
    setEditing(null);
    setMedicineForm(emptyMedicine(code));
    setWizardVariants([]);
    setDraftVariant(emptyVariation());
    setWizardStep(1);
    setError('');
    setModal('wizard');
  };

  const openEdit = (medicine: Medicine) => {
    setEditing(medicine);
    setMedicineForm({ ...emptyMedicine(medicine.medicine_code || nextMedicineCode()), ...medicine });
    setError('');
    setModal('medicine');
  };

  const openManageVariants = (medicine: Medicine) => {
    setActiveMedicine(medicine);
    setError('');
    setModal('manage_variants');
  };

  const openVariationForm = (medicine: Medicine, variation?: MedicineVariation) => {
    setActiveMedicine(medicine);
    setSelectedMedicine(medicine.id ?? '');
    setEditingVariation(variation ?? null);
    setVariationForm(variation ? {
      sku: variation.sku ?? '',
      variation_name: variation.variation_name,
      strength: variation.strength,
      form: variation.form,
      packing: variation.packing,
      unit_of_measurement: variation.unit_of_measurement ?? 'mg',
      manufacturer: variation.manufacturer ?? medicine.manufacturer,
      hsn_code: variation.hsn_code,
      gst_percent: variation.gst_percent,
      purchase_price: variation.purchase_price ?? 0,
      mrp: variation.mrp,
      selling_price: variation.selling_price,
      min_stock_level: variation.min_stock_level ?? 5,
      reorder_level: variation.reorder_level ?? 10,
      status: variation.status,
    } : {
      ...emptyVariation({ manufacturer: medicine.manufacturer, hsn_code: medicine.hsn_code, gst_percent: medicine.gst_percent }),
      sku: `${medicine.medicine_code || 'VET'}-V${((data?.variations ?? []).filter((v) => v.medicine_id === medicine.id).length + 1)}`,
    });
    setError('');
    setModal('variation_form');
  };

  const openBatch = (medicineId?: number, variationId?: number) => {
    setSelectedMedicine(medicineId ?? '');
    const v = variationId ? data?.variations.find((x) => x.id === variationId) : undefined;
    setBatchForm({
      ...emptyBatch,
      variation_id: variationId ?? 0,
      purchase_price: v?.purchase_price ?? 0,
      mrp: v?.mrp ?? 0,
      selling_price: v?.selling_price ?? 0,
    });
    setError('');
    setModal('batch');
  };

  const openMovement = (batch: Batch, defaultType: 'ADJ' | 'TRANSFER' | 'DAMAGE' | 'EXPIRED' = 'ADJ') => {
    setAdjustingBatch(batch);
    setMovementType(defaultType);
    setMovementDirection(defaultType === 'ADJ' ? 'SET' : 'OUT');
    setMovementQty(defaultType === 'ADJ' ? batch.available_qty : 0);
    setMovementNotes(defaultType === 'EXPIRED' ? 'Expired stock removal' : defaultType === 'DAMAGE' ? 'Damaged stock write-off' : '');
    setError('');
    setModal('movement');
  };

  const addDraftVariant = async () => {
    if (!draftVariant.variation_name.trim()) { setError('Variant name is required (e.g. 250 mg Tablet).'); return; }
    const sku = draftVariant.sku.trim().toUpperCase() || `${medicineForm.medicine_code}-V${wizardVariants.length + 1}`;
    try {
      await validateUniqueSku(sku);
      if (wizardVariants.some((v) => v.sku.toUpperCase() === sku)) {
        setError(`SKU "${sku}" is already added in this wizard.`);
        return;
      }
      setWizardVariants((prev) => [...prev, { ...draftVariant, sku }]);
      setDraftVariant(emptyVariation(medicineForm));
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid SKU.');
    }
  };

  const saveWizard = async () => {
    if (!medicineForm.name.trim()) { setError('Medicine name is required.'); setWizardStep(1); return; }
    if (!wizardVariants.length) { setError('Add at least one variant in Step 2 before saving.'); return; }
    try {
      const now = new Date().toISOString();
      await db.transaction('rw', [db.medicines, db.medicineVariations], async () => {
        const medId = await db.medicines.add({
          ...medicineForm,
          created_at: now,
          updated_at: now,
        });
        if (typeof medId !== 'number') throw new Error('Could not save parent medicine.');
        for (const v of wizardVariants) {
          await validateUniqueSku(v.sku);
          await db.medicineVariations.add({
            ...v,
            medicine_id: medId,
            current_stock: 0,
            created_at: now,
          });
        }
      });
      setModal(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save medicine and variants.');
    }
  };

  const saveMedicine = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!medicineForm.name.trim()) { setError('Medicine name is required.'); return; }
    if (!Number.isFinite(medicineForm.gst_percent) || medicineForm.gst_percent < 0 || medicineForm.gst_percent > 100) { setError('GST must be between 0 and 100%.'); return; }
    try {
      const now = new Date().toISOString();
      if (editing?.id) await db.medicines.update(editing.id, { ...medicineForm, updated_at: now });
      else await db.medicines.add({ ...medicineForm, created_at: now, updated_at: now });
      setModal(null);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save this medicine.'); }
  };

  const saveVariation = async (event: React.FormEvent) => {
    event.preventDefault();
    const medId = Number(selectedMedicine);
    if (!medId) { setError('Select a parent medicine.'); return; }
    if (!variationForm.variation_name.trim()) { setError('Variation name is required.'); return; }
    try {
      const sku = variationForm.sku.trim().toUpperCase();
      await validateUniqueSku(sku, editingVariation?.id);
      if (editingVariation?.id) {
        await db.medicineVariations.update(editingVariation.id, { ...variationForm, sku });
      } else {
        await db.medicineVariations.add({
          ...variationForm,
          sku,
          medicine_id: medId,
          current_stock: 0,
          created_at: new Date().toISOString(),
        });
      }
      setModal('manage_variants');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save variation.'); }
  };

  const deleteVariation = async (variation: MedicineVariation) => {
    if (!variation.id) return;
    const hasBatches = await db.batches.where('variation_id').equals(variation.id).count();
    if (hasBatches) {
      window.alert('This variant has batch history. Mark it inactive instead of deleting.');
      return;
    }
    if (window.confirm(`Delete variant "${variation.variation_name}"?`)) {
      await db.medicineVariations.delete(variation.id);
    }
  };

  const saveBatch = async (event: React.FormEvent) => {
    event.preventDefault();
    const medicine = data?.medicines.find((entry) => entry.id === Number(selectedMedicine));
    if (!medicine?.id) { setError('Choose a medicine for this batch.'); return; }
    if (!batchForm.batch_number.trim()) { setError('Batch number is required.'); return; }
    if (!batchForm.expiry_date) { setError('Expiry date is required for every tracked batch.'); return; }
    if (batchForm.expiry_date < currentDate) { setError('Expiry date must be today or later.'); return; }
    if (!Number.isInteger(batchForm.available_qty) || batchForm.available_qty < 0) { setError('Stock quantity must be a whole number of zero or more.'); return; }
    if ([batchForm.purchase_price, batchForm.mrp, batchForm.selling_price].some((amount) => !Number.isFinite(amount) || amount < 0)) { setError('Prices must be zero or more.'); return; }
    if (batchForm.mfg_date && (batchForm.mfg_date > batchForm.expiry_date || batchForm.mfg_date > currentDate)) { setError('Manufacture date must be in the past and before expiry.'); return; }
    try {
      const batchId = await db.batches.add({
        ...batchForm,
        medicine_id: medicine.id,
        supplier_id: 0,
        manufacturer: medicine.manufacturer || medicine.brand,
        received_date: currentDate,
        free_qty: 0,
        created_at: new Date().toISOString(),
      });
      if (typeof batchId !== 'number') throw new Error('The new batch could not be saved.');
      await db.stockLedger.add({
        date: currentDate,
        medicine_id: medicine.id,
        variation_id: batchForm.variation_id || 0,
        batch_id: batchId,
        transaction_type: 'OPENING',
        reference_id: batchId,
        qty_in: batchForm.available_qty,
        qty_out: 0,
        balance: batchForm.available_qty,
        notes: 'Opening stock entry',
      });
      setModal(null);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save this batch.'); }
  };

  const submitMovement = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!adjustingBatch?.id) return;
    try {
      await recordBatchMovement({
        batchId: adjustingBatch.id,
        type: movementType,
        direction: movementDirection,
        qty: movementQty,
        notes: movementNotes,
      });
      setModal(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not record stock movement.');
    }
  };

  const deleteMedicine = async (medicine: Medicine) => {
    if (!medicine.id) return;
    const hasBatches = await db.batches.where('medicine_id').equals(medicine.id).count();
    if (hasBatches) {
      if (window.confirm(`"${medicine.name}" has stock/batch history. Deactivate it instead?`)) {
        await db.medicines.update(medicine.id, { status: 'inactive', updated_at: new Date().toISOString() });
      }
      return;
    }
    if (window.confirm(`Delete "${medicine.name}" and its variants? This cannot be undone.`)) {
      await db.transaction('rw', [db.medicines, db.medicineVariations], async () => {
        await db.medicineVariations.where('medicine_id').equals(medicine.id!).delete();
        await db.medicines.delete(medicine.id!);
      });
    }
  };

  const selectedMedVariations = (data?.variations ?? []).filter((v) => v.medicine_id === Number(selectedMedicine));
  const activeMedVariations = activeMedicine ? (data?.variations ?? []).filter((v) => v.medicine_id === activeMedicine.id) : [];
  const activeMedBatches = activeMedicine ? (data?.batches ?? []).filter((b) => b.medicine_id === activeMedicine.id).sort((a, b) => a.expiry_date.localeCompare(b.expiry_date)) : [];
  const activeMedMovements = activeMedicine ? (data?.stockLedger ?? []).filter((l) => l.medicine_id === activeMedicine.id).sort((a, b) => (b.id ?? 0) - (a.id ?? 0)).slice(0, 40) : [];

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">VETERINARY WAREHOUSE & VARIANTS</span>
          <h2>Medicine & Inventory Management</h2>
          <p>Centralized veterinary medicine catalog, variant SKUs, FEFO batches, and stock movements.</p>
        </div>
        <div className="toolbar">
          <button className="btn btn-outline" onClick={() => openBatch()}><Plus size={15} /> Add Stock Batch</button>
          <button className="btn btn-primary" onClick={openWizard}><Plus size={15} /> Add Medicine + Variants</button>
        </div>
      </div>

      {/* Warehouse KPIs */}
      <section className="report-stats" style={{ marginBottom: 16 }}>
        <article className="card report-stat">
          <span className="stat-label">Medicines / Variants</span>
          <strong>{stats.totalMeds} / {stats.totalVars}</strong>
          <small>Parent items &amp; SKUs</small>
        </article>
        <article className="card report-stat">
          <span className="stat-label">Total Stock Units</span>
          <strong>{stats.totalUnits.toLocaleString('en-IN')}</strong>
          <small>Value: {currency(stats.totalValue)}</small>
        </article>
        <article className="card report-stat">
          <span className="stat-label">Low Stock Alerts</span>
          <strong style={{ color: stats.lowStock > 0 ? 'var(--amber)' : undefined }}>{stats.lowStock}</strong>
          <small>At or below reorder level</small>
        </article>
        <article className="card report-stat">
          <span className="stat-label">Expiry Alerts</span>
          <strong style={{ color: stats.expired > 0 ? 'var(--red)' : stats.nearExpiry > 0 ? 'var(--amber)' : undefined }}>
            {stats.nearExpiry} near · {stats.expired} exp
          </strong>
          <small>Within 90 days / expired</small>
        </article>
      </section>

      {/* Advanced Search & Filters */}
      <div className="toolbar inventory-toolbar" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div className="search-wrap" style={{ flex: '1 1 260px' }}>
          <Search size={16} />
          <input
            className="form-control"
            value={query}
            onChange={(e) => { setQuery(e.target.value); setPage(1); }}
            placeholder="Search name, generic, brand, SKU, strength, dosage form..."
          />
        </div>
        <select className="form-control" style={{ width: 'auto' }} value={categoryFilter} onChange={(e) => { setCategoryFilter(e.target.value); setPage(1); }}>
          <option value="ALL">All Categories</option>
          {VET_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select className="form-control" style={{ width: 'auto' }} value={alertFilter} onChange={(e) => { setAlertFilter(e.target.value as typeof alertFilter); setPage(1); }}>
          <option value="ALL">All Statuses</option>
          <option value="ACTIVE">Active Only</option>
          <option value="INACTIVE">Inactive Only</option>
          <option value="LOW_STOCK">Low Stock</option>
          <option value="NEAR_EXPIRY">Near Expiry (90d)</option>
          <option value="EXPIRED">Has Expired Batches</option>
        </select>
        <button
          className="btn btn-outline"
          onClick={() => setSortBy((s) => s === 'name' ? 'stock_asc' : s === 'stock_asc' ? 'stock_desc' : s === 'stock_desc' ? 'variants' : 'name')}
          title="Cycle sort order"
        >
          <ArrowUpDown size={14} />
          {sortBy === 'name' ? 'Sort: Name' : sortBy === 'stock_asc' ? 'Sort: Stock ↑' : sortBy === 'stock_desc' ? 'Sort: Stock ↓' : 'Sort: Variants'}
        </button>
        <span className="results-count">{filtered.length} medicine{filtered.length === 1 ? '' : 's'}</span>
      </div>

      {/* Medicine Table */}
      <div className="card table-card">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Medicine</th>
                <th>Category</th>
                <th>Manufacturer</th>
                <th className="number-col">Variants</th>
                <th className="number-col">Total Stock</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {paginated.map((medicine) => {
                const batches = (data?.batches ?? []).filter((b) => b.medicine_id === medicine.id).sort((a, b) => a.expiry_date.localeCompare(b.expiry_date));
                const variations = (data?.variations ?? []).filter((v) => v.medicine_id === medicine.id);
                const quantity = batches.reduce((s, b) => s + b.available_qty, 0);
                const hasExpired = batches.some((b) => b.available_qty > 0 && b.expiry_date && b.expiry_date < currentDate);
                const hasNearExpiry = batches.some((b) => b.available_qty > 0 && b.expiry_date >= currentDate && b.expiry_date <= expiryCutoff);
                return (
                  <Fragment key={medicine.id}>
                    <tr>
                      <td>
                        <div className="medicine-cell">
                          <span className="medicine-avatar">{medicine.name.slice(0, 1).toUpperCase()}</span>
                          <div>
                            <div className="table-primary">
                              {medicine.name}
                              {medicine.medicine_code && <span className="pill" style={{ marginLeft: 6, fontSize: 10 }}>{medicine.medicine_code}</span>}
                              {medicine.prescription_required && <span className="pill pill-warning" style={{ marginLeft: 4, fontSize: 10 }}>Rx</span>}
                            </div>
                            <div className="table-secondary">
                              {medicine.generic_name || medicine.brand || 'No generic'}
                              {medicine.active_ingredient ? ` · ${medicine.active_ingredient}` : ''}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>{medicine.category || '—'}</td>
                      <td>{medicine.manufacturer || medicine.brand || '—'}</td>
                      <td className="number-col">
                        <button className="btn btn-quiet" style={{ padding: '2px 8px', fontSize: 12 }} onClick={() => openManageVariants(medicine)}>
                          <Layers size={13} /> {variations.length}
                        </button>
                      </td>
                      <td className="number-col">
                        <strong className={quantity <= medicine.reorder_level ? 'stock-low' : 'stock-ok'}>
                          {quantity.toLocaleString('en-IN')}
                        </strong>
                        <div className="table-secondary">
                          {hasExpired ? <span style={{ color: 'var(--red)' }}>Expired batch</span> : hasNearExpiry ? <span style={{ color: 'var(--amber)' }}>Near expiry</span> : `Reorder ≤ ${medicine.reorder_level}`}
                        </div>
                      </td>
                      <td><span className={`pill ${medicine.status === 'active' ? 'pill-success' : ''}`}>{medicine.status}</span></td>
                      <td>
                        <div className="table-actions">
                          <button title="View details" className="icon-button" onClick={() => { setActiveMedicine(medicine); setModal('details'); }}><Eye size={14} /></button>
                          <button title="Manage variants" className="icon-button" onClick={() => openManageVariants(medicine)}><Layers size={14} /></button>
                          <button title="Expand batches (FEFO)" className="icon-button" onClick={() => setExpandedMedicineId(expandedMedicineId === medicine.id ? null : medicine.id!)}><Package size={14} /></button>
                          <button title="Stock movement history" className="icon-button" onClick={() => { setActiveMedicine(medicine); setModal('ledger'); }}><History size={14} /></button>
                          <button title="Edit medicine" className="icon-button" onClick={() => openEdit(medicine)}><Edit2 size={14} /></button>
                          <button title="Delete / Deactivate" className="icon-button" onClick={() => void deleteMedicine(medicine)}><Trash2 size={14} /></button>
                        </div>
                      </td>
                    </tr>
                    {expandedMedicineId === medicine.id && (
                      <tr className="batch-detail-row">
                        <td colSpan={7}>
                          <div className="batch-detail-list">
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                              <strong style={{ fontSize: 12 }}>Batches (Sorted by FEFO — First Expiry, First Out)</strong>
                              <button className="btn btn-outline" style={{ minHeight: 28, padding: '0 10px', fontSize: 11 }} onClick={() => openBatch(medicine.id)}>+ Add Batch</button>
                            </div>
                            {batches.map((batch) => {
                              const v = variations.find((x) => x.id === batch.variation_id);
                              const isExpired = batch.expiry_date && batch.expiry_date < currentDate;
                              const isNear = !isExpired && batch.expiry_date && batch.expiry_date <= expiryCutoff;
                              return (
                                <div className="batch-detail" key={batch.id}>
                                  <div>
                                    <strong>
                                      {batch.batch_number}
                                      {v ? ` · ${v.variation_name} (${v.sku || 'No SKU'})` : ''}
                                      {isExpired && <span className="pill pill-danger" style={{ marginLeft: 6, fontSize: 10 }}>EXPIRED</span>}
                                      {isNear && <span className="pill pill-warning" style={{ marginLeft: 6, fontSize: 10 }}>NEAR EXPIRY</span>}
                                    </strong>
                                    <span>Exp: {batch.expiry_date || '—'} · MRP {currency(batch.mrp)} · Cost {currency(batch.purchase_price)} · Sell {currency(batch.selling_price)}</span>
                                  </div>
                                  <b>{batch.available_qty} {medicine.unit || 'units'}</b>
                                  <div className="table-actions">
                                    <button className="btn btn-outline" style={{ minHeight: 28, padding: '0 8px', fontSize: 11 }} onClick={() => openMovement(batch, isExpired ? 'EXPIRED' : 'ADJ')}>
                                      Stock Action
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                            {!batches.length && <div style={{ fontSize: 12, color: 'var(--muted)' }}>No batches recorded yet.</div>}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
              {!paginated.length && (
                <tr>
                  <td colSpan={7}>
                    <div className="empty-state">
                      <Package size={26} />
                      <h2>{data?.medicines.length ? 'No matching medicines' : 'Your veterinary catalog is empty'}</h2>
                      <p>Add your first medicine and its variants to start tracking warehouse inventory.</p>
                      {!data?.medicines.length && <button className="btn btn-primary" style={{ marginTop: 14 }} onClick={openWizard}><Plus size={14} /> Add Medicine + Variants</button>}
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {totalPages > 1 && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', borderTop: '1px solid var(--line)' }}>
            <span style={{ fontSize: 12, color: 'var(--muted)' }}>Page {page} of {totalPages}</span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button className="btn btn-outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}><ChevronLeft size={14} /> Prev</button>
              <button className="btn btn-outline" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>Next <ChevronRight size={14} /></button>
            </div>
          </div>
        )}
      </div>

      {/* 2-Step Add Medicine + Variants Wizard */}
      {modal === 'wizard' && (
        <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setModal(null); }}>
          <div className="modal" style={{ maxWidth: 820 }}>
            <div className="modal-header">
              <div>
                <h2>Add Veterinary Medicine — Step {wizardStep} of 2</h2>
                <p>{wizardStep === 1 ? 'Step 1: Enter Parent Medicine Master details.' : 'Step 2: Add one or more variants with unique SKUs & pricing.'}</p>
              </div>
              <button className="icon-button" onClick={() => setModal(null)} aria-label="Close">×</button>
            </div>
            {error && <div className="notice notice-error" style={{ marginBottom: 12 }}>{error}</div>}

            {wizardStep === 1 ? (
              <div>
                <div className="form-grid form-grid-3">
                  <div className="form-group"><label className="form-label">Medicine ID</label><input disabled className="form-control" value={medicineForm.medicine_code} /></div>
                  <div className="form-group"><label className="form-label">Medicine name *</label><input required className="form-control" placeholder="e.g. Veterinary Paracetamol" value={medicineForm.name} onChange={(e) => setMedicineForm({ ...medicineForm, name: e.target.value })} /></div>
                  <div className="form-group"><label className="form-label">Generic name</label><input className="form-control" value={medicineForm.generic_name} onChange={(e) => setMedicineForm({ ...medicineForm, generic_name: e.target.value })} /></div>
                  <div className="form-group"><label className="form-label">Brand name</label><input className="form-control" value={medicineForm.brand} onChange={(e) => setMedicineForm({ ...medicineForm, brand: e.target.value })} /></div>
                  <div className="form-group">
                    <label className="form-label">Veterinary category</label>
                    <select className="form-control" value={medicineForm.category} onChange={(e) => setMedicineForm({ ...medicineForm, category: e.target.value })}>
                      <option value="">Select category</option>
                      {VET_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                    </select>
                  </div>
                  <div className="form-group"><label className="form-label">Manufacturer</label><input className="form-control" value={medicineForm.manufacturer} onChange={(e) => setMedicineForm({ ...medicineForm, manufacturer: e.target.value })} /></div>
                  <div className="form-group"><label className="form-label">Active ingredient</label><input className="form-control" value={medicineForm.active_ingredient} onChange={(e) => setMedicineForm({ ...medicineForm, active_ingredient: e.target.value })} /></div>
                  <div className="form-group"><label className="form-label">Composition</label><input className="form-control" value={medicineForm.composition} onChange={(e) => setMedicineForm({ ...medicineForm, composition: e.target.value })} /></div>
                  <div className="form-group"><label className="form-label">HSN code</label><input className="form-control" value={medicineForm.hsn_code} onChange={(e) => setMedicineForm({ ...medicineForm, hsn_code: e.target.value })} /></div>
                  <div className="form-group"><label className="form-label">Default GST (%)</label><input type="number" min="0" max="100" step="0.01" className="form-control" value={medicineForm.gst_percent} onChange={(e) => setMedicineForm({ ...medicineForm, gst_percent: Number(e.target.value) })} /></div>
                  <div className="form-group"><label className="form-label">Reorder alert at</label><input type="number" min="0" className="form-control" value={medicineForm.reorder_level} onChange={(e) => setMedicineForm({ ...medicineForm, reorder_level: Number(e.target.value) })} /></div>
                  <div className="form-group"><label className="form-label">Status</label><select className="form-control" value={medicineForm.status} onChange={(e) => setMedicineForm({ ...medicineForm, status: e.target.value as 'active' | 'inactive' })}><option value="active">Active</option><option value="inactive">Inactive</option></select></div>
                  <div className="form-group" style={{ gridColumn: '1 / -1' }}><label className="form-label">Storage instructions</label><input className="form-control" value={medicineForm.storage_instructions} onChange={(e) => setMedicineForm({ ...medicineForm, storage_instructions: e.target.value })} /></div>
                  <div className="form-group" style={{ gridColumn: '1 / -1' }}><label className="form-label">Description</label><textarea rows={2} className="form-control" value={medicineForm.description} onChange={(e) => setMedicineForm({ ...medicineForm, description: e.target.value })} /></div>
                  <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <input type="checkbox" id="wiz-rx" checked={medicineForm.prescription_required} onChange={(e) => setMedicineForm({ ...medicineForm, prescription_required: e.target.checked })} />
                    <label htmlFor="wiz-rx" className="form-label" style={{ margin: 0 }}>Prescription Required (Rx)</label>
                  </div>
                </div>
                <div className="form-actions">
                  <button type="button" className="btn btn-outline" onClick={() => setModal(null)}>Cancel</button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      if (!medicineForm.name.trim()) { setError('Medicine name is required.'); return; }
                      setError('');
                      setDraftVariant(emptyVariation(medicineForm));
                      setWizardStep(2);
                    }}
                  >
                    Next: Add Variants →
                  </button>
                </div>
              </div>
            ) : (
              <div>
                <div className="form-grid form-grid-3" style={{ padding: 12, background: 'var(--surface-soft)', borderRadius: 8, marginBottom: 12 }}>
                  <div className="form-group"><label className="form-label">Variant name *</label><input className="form-control" placeholder="e.g. 500 mg Tablet" value={draftVariant.variation_name} onChange={(e) => setDraftVariant({ ...draftVariant, variation_name: e.target.value })} /></div>
                  <div className="form-group"><label className="form-label">SKU / Barcode *</label><input className="form-control" placeholder="Auto or custom SKU" value={draftVariant.sku} onChange={(e) => setDraftVariant({ ...draftVariant, sku: e.target.value.toUpperCase() })} /></div>
                  <div className="form-group"><label className="form-label">Strength</label><input className="form-control" placeholder="e.g. 500 mg" value={draftVariant.strength} onChange={(e) => setDraftVariant({ ...draftVariant, strength: e.target.value })} /></div>
                  <div className="form-group"><label className="form-label">Dosage form</label><select className="form-control" value={draftVariant.form} onChange={(e) => setDraftVariant({ ...draftVariant, form: e.target.value })}>{DOSAGE_FORMS.map((f) => <option key={f}>{f}</option>)}</select></div>
                  <div className="form-group"><label className="form-label">Packaging size</label><input className="form-control" placeholder="e.g. Strip of 10" value={draftVariant.packing} onChange={(e) => setDraftVariant({ ...draftVariant, packing: e.target.value })} /></div>
                  <div className="form-group"><label className="form-label">Unit</label><select className="form-control" value={draftVariant.unit_of_measurement} onChange={(e) => setDraftVariant({ ...draftVariant, unit_of_measurement: e.target.value })}>{UNITS_OF_MEASURE.map((u) => <option key={u}>{u}</option>)}</select></div>
                  <div className="form-group"><label className="form-label">Purchase rate (₹)</label><input type="number" min="0" step="0.01" className="form-control" value={draftVariant.purchase_price} onChange={(e) => setDraftVariant({ ...draftVariant, purchase_price: Number(e.target.value) })} /></div>
                  <div className="form-group"><label className="form-label">MRP (₹)</label><input type="number" min="0" step="0.01" className="form-control" value={draftVariant.mrp} onChange={(e) => setDraftVariant({ ...draftVariant, mrp: Number(e.target.value) })} /></div>
                  <div className="form-group"><label className="form-label">Selling price (₹)</label><input type="number" min="0" step="0.01" className="form-control" value={draftVariant.selling_price} onChange={(e) => setDraftVariant({ ...draftVariant, selling_price: Number(e.target.value) })} /></div>
                  <div className="form-group" style={{ gridColumn: '1 / -1' }}>
                    <button type="button" className="btn btn-outline" onClick={() => void addDraftVariant()}><Plus size={14} /> Add Variant to List</button>
                  </div>
                </div>

                {wizardVariants.length > 0 && (
                  <div className="table-wrap" style={{ marginBottom: 14 }}>
                    <table>
                      <thead><tr><th>SKU</th><th>Variant</th><th>Form / Pack</th><th className="number-col">Purchase</th><th className="number-col">Selling</th><th className="number-col">MRP</th><th /></tr></thead>
                      <tbody>
                        {wizardVariants.map((v, idx) => (
                          <tr key={v.sku}>
                            <td className="table-primary">{v.sku}</td>
                            <td>{v.variation_name}</td>
                            <td>{v.form} · {v.packing || '—'}</td>
                            <td className="number-col">{currency(v.purchase_price)}</td>
                            <td className="number-col">{currency(v.selling_price)}</td>
                            <td className="number-col">{currency(v.mrp)}</td>
                            <td><button type="button" className="icon-button" onClick={() => setWizardVariants((p) => p.filter((_, i) => i !== idx))}><Trash2 size={13} /></button></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <div className="form-actions">
                  <button type="button" className="btn btn-outline" onClick={() => setWizardStep(1)}>← Back</button>
                  <button type="button" className="btn btn-primary" onClick={() => void saveWizard()}>Save Medicine &amp; {wizardVariants.length} Variant{wizardVariants.length === 1 ? '' : 's'}</button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Manage Variants Modal */}
      {modal === 'manage_variants' && activeMedicine && (
        <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setModal(null); }}>
          <div className="modal" style={{ maxWidth: 860 }}>
            <div className="modal-header">
              <div>
                <h2>Manage Variants — {activeMedicine.name}</h2>
                <p>{activeMedicine.medicine_code} · Each variant maintains independent SKU, pricing, and stock.</p>
              </div>
              <div className="toolbar">
                <button className="btn btn-primary" onClick={() => openVariationForm(activeMedicine)}><Plus size={14} /> Add Variant</button>
                <button className="icon-button" onClick={() => setModal(null)} aria-label="Close">×</button>
              </div>
            </div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>SKU</th><th>Variant</th><th>Form / Pack</th><th className="number-col">Purchase</th><th className="number-col">Selling</th><th className="number-col">Stock</th><th>Status</th><th /></tr></thead>
                <tbody>
                  {activeMedVariations.map((v) => {
                    const vStock = v.id ? getVariantStock(v.id) : 0;
                    return (
                      <tr key={v.id}>
                        <td className="table-primary">{v.sku || '—'}</td>
                        <td><div>{v.variation_name}</div><div className="table-secondary">{v.strength} {v.unit_of_measurement}</div></td>
                        <td>{v.form} · {v.packing || '—'}</td>
                        <td className="number-col">{currency(v.purchase_price ?? 0)}</td>
                        <td className="number-col">{currency(v.selling_price)}</td>
                        <td className="number-col"><strong className={vStock <= (v.reorder_level ?? 10) ? 'stock-low' : 'stock-ok'}>{vStock}</strong></td>
                        <td><span className={`pill ${v.status === 'active' ? 'pill-success' : ''}`}>{v.status}</span></td>
                        <td>
                          <div className="table-actions">
                            <button className="icon-button" title="Add stock batch for this variant" onClick={() => openBatch(activeMedicine.id, v.id)}><Plus size={14} /></button>
                            <button className="icon-button" title="Edit variant" onClick={() => openVariationForm(activeMedicine, v)}><Edit2 size={14} /></button>
                            <button className="icon-button" title="Delete variant" onClick={() => void deleteVariation(v)}><Trash2 size={14} /></button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {!activeMedVariations.length && (
                    <tr><td colSpan={8}><div className="empty-state"><Layers size={24} /><h2>No variants yet</h2><p>Add a variant to track independent SKUs, pricing, and stock.</p></div></td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Single Variant Modal */}
      {modal === 'variation_form' && activeMedicine && (
        <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setModal('manage_variants'); }}>
          <div className="modal">
            <div className="modal-header">
              <div><h2>{editingVariation ? 'Edit Variant' : 'Add Variant'} — {activeMedicine.name}</h2></div>
              <button className="icon-button" onClick={() => setModal('manage_variants')} aria-label="Close">×</button>
            </div>
            {error && <div className="notice notice-error" style={{ marginBottom: 12 }}>{error}</div>}
            <form onSubmit={saveVariation}>
              <div className="form-grid form-grid-3">
                <div className="form-group"><label className="form-label">SKU / Barcode *</label><input required className="form-control" value={variationForm.sku} onChange={(e) => setVariationForm({ ...variationForm, sku: e.target.value.toUpperCase() })} /></div>
                <div className="form-group"><label className="form-label">Variant name *</label><input required className="form-control" placeholder="e.g. 250 mg Tablet" value={variationForm.variation_name} onChange={(e) => setVariationForm({ ...variationForm, variation_name: e.target.value })} /></div>
                <div className="form-group"><label className="form-label">Strength</label><input className="form-control" value={variationForm.strength} onChange={(e) => setVariationForm({ ...variationForm, strength: e.target.value })} /></div>
                <div className="form-group"><label className="form-label">Dosage form</label><select className="form-control" value={variationForm.form} onChange={(e) => setVariationForm({ ...variationForm, form: e.target.value })}>{DOSAGE_FORMS.map((f) => <option key={f}>{f}</option>)}</select></div>
                <div className="form-group"><label className="form-label">Packaging size</label><input className="form-control" value={variationForm.packing} onChange={(e) => setVariationForm({ ...variationForm, packing: e.target.value })} /></div>
                <div className="form-group"><label className="form-label">Unit</label><select className="form-control" value={variationForm.unit_of_measurement} onChange={(e) => setVariationForm({ ...variationForm, unit_of_measurement: e.target.value })}>{UNITS_OF_MEASURE.map((u) => <option key={u}>{u}</option>)}</select></div>
                <div className="form-group"><label className="form-label">Manufacturer</label><input className="form-control" value={variationForm.manufacturer} onChange={(e) => setVariationForm({ ...variationForm, manufacturer: e.target.value })} /></div>
                <div className="form-group"><label className="form-label">HSN code</label><input className="form-control" value={variationForm.hsn_code} onChange={(e) => setVariationForm({ ...variationForm, hsn_code: e.target.value })} /></div>
                <div className="form-group"><label className="form-label">GST (%)</label><input type="number" min="0" max="100" step="0.01" className="form-control" value={variationForm.gst_percent} onChange={(e) => setVariationForm({ ...variationForm, gst_percent: Number(e.target.value) })} /></div>
                <div className="form-group"><label className="form-label">Purchase price (₹)</label><input type="number" min="0" step="0.01" className="form-control" value={variationForm.purchase_price} onChange={(e) => setVariationForm({ ...variationForm, purchase_price: Number(e.target.value) })} /></div>
                <div className="form-group"><label className="form-label">MRP (₹)</label><input type="number" min="0" step="0.01" className="form-control" value={variationForm.mrp} onChange={(e) => setVariationForm({ ...variationForm, mrp: Number(e.target.value) })} /></div>
                <div className="form-group"><label className="form-label">Selling price (₹)</label><input type="number" min="0" step="0.01" className="form-control" value={variationForm.selling_price} onChange={(e) => setVariationForm({ ...variationForm, selling_price: Number(e.target.value) })} /></div>
                <div className="form-group"><label className="form-label">Min stock level</label><input type="number" min="0" className="form-control" value={variationForm.min_stock_level} onChange={(e) => setVariationForm({ ...variationForm, min_stock_level: Number(e.target.value) })} /></div>
                <div className="form-group"><label className="form-label">Reorder level</label><input type="number" min="0" className="form-control" value={variationForm.reorder_level} onChange={(e) => setVariationForm({ ...variationForm, reorder_level: Number(e.target.value) })} /></div>
                <div className="form-group"><label className="form-label">Status</label><select className="form-control" value={variationForm.status} onChange={(e) => setVariationForm({ ...variationForm, status: e.target.value as 'active' | 'inactive' })}><option value="active">Active</option><option value="inactive">Inactive</option></select></div>
              </div>
              <div className="form-actions"><button type="button" className="btn btn-outline" onClick={() => setModal('manage_variants')}>Cancel</button><button type="submit" className="btn btn-primary">Save Variant</button></div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Parent Medicine Modal */}
      {modal === 'medicine' && (
        <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setModal(null); }}>
          <div className="modal">
            <div className="modal-header"><div><h2>Edit Medicine</h2></div><button className="icon-button" onClick={() => setModal(null)} aria-label="Close">×</button></div>
            {error && <div className="notice notice-error" style={{ marginBottom: 12 }}>{error}</div>}
            <form onSubmit={saveMedicine}>
              <div className="form-grid form-grid-3">
                <div className="form-group"><label className="form-label">Medicine ID</label><input disabled className="form-control" value={medicineForm.medicine_code} /></div>
                <div className="form-group"><label className="form-label">Medicine name *</label><input required className="form-control" value={medicineForm.name} onChange={(e) => setMedicineForm({ ...medicineForm, name: e.target.value })} /></div>
                <div className="form-group"><label className="form-label">Generic name</label><input className="form-control" value={medicineForm.generic_name} onChange={(e) => setMedicineForm({ ...medicineForm, generic_name: e.target.value })} /></div>
                <div className="form-group"><label className="form-label">Brand</label><input className="form-control" value={medicineForm.brand} onChange={(e) => setMedicineForm({ ...medicineForm, brand: e.target.value })} /></div>
                <div className="form-group"><label className="form-label">Category</label><select className="form-control" value={medicineForm.category} onChange={(e) => setMedicineForm({ ...medicineForm, category: e.target.value })}><option value="">Select</option>{VET_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></div>
                <div className="form-group"><label className="form-label">Manufacturer</label><input className="form-control" value={medicineForm.manufacturer} onChange={(e) => setMedicineForm({ ...medicineForm, manufacturer: e.target.value })} /></div>
                <div className="form-group"><label className="form-label">Active ingredient</label><input className="form-control" value={medicineForm.active_ingredient} onChange={(e) => setMedicineForm({ ...medicineForm, active_ingredient: e.target.value })} /></div>
                <div className="form-group"><label className="form-label">Composition</label><input className="form-control" value={medicineForm.composition} onChange={(e) => setMedicineForm({ ...medicineForm, composition: e.target.value })} /></div>
                <div className="form-group"><label className="form-label">HSN code</label><input className="form-control" value={medicineForm.hsn_code} onChange={(e) => setMedicineForm({ ...medicineForm, hsn_code: e.target.value })} /></div>
                <div className="form-group"><label className="form-label">GST (%)</label><input type="number" min="0" max="100" step="0.01" className="form-control" value={medicineForm.gst_percent} onChange={(e) => setMedicineForm({ ...medicineForm, gst_percent: Number(e.target.value) })} /></div>
                <div className="form-group"><label className="form-label">Reorder alert at</label><input type="number" min="0" className="form-control" value={medicineForm.reorder_level} onChange={(e) => setMedicineForm({ ...medicineForm, reorder_level: Number(e.target.value) })} /></div>
                <div className="form-group"><label className="form-label">Status</label><select className="form-control" value={medicineForm.status} onChange={(e) => setMedicineForm({ ...medicineForm, status: e.target.value as 'active' | 'inactive' })}><option value="active">Active</option><option value="inactive">Inactive</option></select></div>
                <div className="form-group" style={{ gridColumn: '1 / -1' }}><label className="form-label">Storage instructions</label><input className="form-control" value={medicineForm.storage_instructions} onChange={(e) => setMedicineForm({ ...medicineForm, storage_instructions: e.target.value })} /></div>
                <div className="form-group" style={{ gridColumn: '1 / -1' }}><label className="form-label">Description</label><textarea rows={2} className="form-control" value={medicineForm.description} onChange={(e) => setMedicineForm({ ...medicineForm, description: e.target.value })} /></div>
                <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input type="checkbox" id="edit-rx" checked={medicineForm.prescription_required} onChange={(e) => setMedicineForm({ ...medicineForm, prescription_required: e.target.checked })} />
                  <label htmlFor="edit-rx" className="form-label" style={{ margin: 0 }}>Prescription Required (Rx)</label>
                </div>
              </div>
              <div className="form-actions"><button type="button" className="btn btn-outline" onClick={() => setModal(null)}>Cancel</button><button type="submit" className="btn btn-primary">Save changes</button></div>
            </form>
          </div>
        </div>
      )}

      {/* Add Batch Modal */}
      {modal === 'batch' && (
        <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setModal(null); }}>
          <div className="modal">
            <div className="modal-header"><div><h2>Add Stock Batch</h2><p>Every batch requires a batch number and expiry date for FEFO tracking.</p></div><button className="icon-button" onClick={() => setModal(null)} aria-label="Close">×</button></div>
            {error && <div className="notice notice-error" style={{ marginBottom: 12 }}>{error}</div>}
            <form onSubmit={saveBatch}>
              <div className="form-grid form-grid-3">
                <div className="form-group" style={{ gridColumn: '1 / -1' }}><label className="form-label">Medicine *</label><select className="form-control" required value={selectedMedicine} onChange={(e) => { setSelectedMedicine(e.target.value ? Number(e.target.value) : ''); setBatchForm({ ...batchForm, variation_id: 0 }); }}><option value="">Choose medicine</option>{(data?.medicines ?? []).filter((m) => m.status === 'active').map((m) => <option value={m.id} key={m.id}>{m.name}</option>)}</select></div>
                {selectedMedVariations.length > 0 && (
                  <div className="form-group" style={{ gridColumn: '1 / -1' }}>
                    <label className="form-label">Variant *</label>
                    <select className="form-control" value={batchForm.variation_id} onChange={(e) => {
                      const vid = Number(e.target.value);
                      const v = selectedMedVariations.find((x) => x.id === vid);
                      setBatchForm({
                        ...batchForm,
                        variation_id: vid,
                        purchase_price: v?.purchase_price ?? batchForm.purchase_price,
                        mrp: v?.mrp ?? batchForm.mrp,
                        selling_price: v?.selling_price ?? batchForm.selling_price,
                      });
                    }}>
                      <option value={0}>Select variant...</option>
                      {selectedMedVariations.map((v) => <option key={v.id} value={v.id}>{v.variation_name} ({v.sku || 'No SKU'})</option>)}
                    </select>
                  </div>
                )}
                <div className="form-group"><label className="form-label">Batch number *</label><input required className="form-control" value={batchForm.batch_number} onChange={(e) => setBatchForm({ ...batchForm, batch_number: e.target.value })} /></div>
                <div className="form-group"><label className="form-label">Manufactured</label><input type="date" className="form-control" value={batchForm.mfg_date} onChange={(e) => setBatchForm({ ...batchForm, mfg_date: e.target.value })} /></div>
                <div className="form-group"><label className="form-label">Expiry date *</label><input type="date" required className="form-control" value={batchForm.expiry_date} onChange={(e) => setBatchForm({ ...batchForm, expiry_date: e.target.value })} /></div>
                <div className="form-group"><label className="form-label">Quantity on hand *</label><input type="number" min="0" required className="form-control" value={batchForm.available_qty} onChange={(e) => setBatchForm({ ...batchForm, available_qty: Number(e.target.value) })} /></div>
                <div className="form-group"><label className="form-label">Purchase rate (₹)</label><input type="number" min="0" step="0.01" className="form-control" value={batchForm.purchase_price} onChange={(e) => setBatchForm({ ...batchForm, purchase_price: Number(e.target.value) })} /></div>
                <div className="form-group"><label className="form-label">MRP (₹)</label><input type="number" min="0" step="0.01" className="form-control" value={batchForm.mrp} onChange={(e) => setBatchForm({ ...batchForm, mrp: Number(e.target.value) })} /></div>
                <div className="form-group"><label className="form-label">Selling price (₹)</label><input type="number" min="0" step="0.01" className="form-control" value={batchForm.selling_price} onChange={(e) => setBatchForm({ ...batchForm, selling_price: Number(e.target.value) })} /></div>
              </div>
              <div className="form-actions"><button type="button" className="btn btn-outline" onClick={() => setModal(null)}>Cancel</button><button type="submit" className="btn btn-primary">Add batch &amp; stock</button></div>
            </form>
          </div>
        </div>
      )}

      {/* Stock Movement Modal (Adjust, Transfer, Damage, Expired) */}
      {modal === 'movement' && adjustingBatch && (
        <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setModal(null); }}>
          <div className="modal">
            <div className="modal-header">
              <div><h2>Stock Movement — Batch {adjustingBatch.batch_number}</h2><p>Current available: {adjustingBatch.available_qty} units</p></div>
              <button className="icon-button" onClick={() => setModal(null)} aria-label="Close">×</button>
            </div>
            {error && <div className="notice notice-error" style={{ marginBottom: 12 }}>{error}</div>}
            <form onSubmit={submitMovement}>
              <div className="form-grid">
                <div className="form-group">
                  <label className="form-label">Movement type *</label>
                  <select className="form-control" value={movementType} onChange={(e) => {
                    const t = e.target.value as typeof movementType;
                    setMovementType(t);
                    setMovementDirection(t === 'ADJ' ? 'SET' : 'OUT');
                  }}>
                    <option value="ADJ">Stock Adjustment (Reconcile)</option>
                    <option value="TRANSFER">Stock Transfer (Out)</option>
                    <option value="DAMAGE">Damaged Stock Write-off</option>
                    <option value="EXPIRED">Expired Stock Removal</option>
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Action</label>
                  <select className="form-control" value={movementDirection} onChange={(e) => setMovementDirection(e.target.value as typeof movementDirection)}>
                    <option value="SET">Set Exact Count</option>
                    <option value="IN">Add Stock (+)</option>
                    <option value="OUT">Reduce Stock (−)</option>
                  </select>
                </div>
                <div className="form-group"><label className="form-label">Quantity *</label><input required type="number" min="0" className="form-control" value={movementQty} onChange={(e) => setMovementQty(Number(e.target.value))} /></div>
                <div className="form-group"><label className="form-label">Reason / Note *</label><input required className="form-control" value={movementNotes} onChange={(e) => setMovementNotes(e.target.value)} placeholder="Audit reason, transfer location, etc." /></div>
              </div>
              <div className="form-actions"><button type="button" className="btn btn-outline" onClick={() => setModal(null)}>Cancel</button><button type="submit" className="btn btn-primary">Record Movement</button></div>
            </form>
          </div>
        </div>
      )}

      {/* View Medicine Details Modal */}
      {modal === 'details' && activeMedicine && (
        <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setModal(null); }}>
          <div className="modal" style={{ maxWidth: 720 }}>
            <div className="modal-header">
              <div><h2>{activeMedicine.name}</h2><p>{activeMedicine.medicine_code} · {activeMedicine.category || 'Uncategorized'}</p></div>
              <button className="icon-button" onClick={() => setModal(null)} aria-label="Close">×</button>
            </div>
            <div className="form-grid" style={{ marginBottom: 14, fontSize: 13 }}>
              <div><strong>Generic Name:</strong> {activeMedicine.generic_name || '—'}</div>
              <div><strong>Brand:</strong> {activeMedicine.brand || '—'}</div>
              <div><strong>Manufacturer:</strong> {activeMedicine.manufacturer || '—'}</div>
              <div><strong>Active Ingredient:</strong> {activeMedicine.active_ingredient || '—'}</div>
              <div><strong>Composition:</strong> {activeMedicine.composition || '—'}</div>
              <div><strong>Prescription Required:</strong> {activeMedicine.prescription_required ? 'Yes (Rx)' : 'No'}</div>
              <div style={{ gridColumn: '1 / -1' }}><strong>Storage:</strong> {activeMedicine.storage_instructions || '—'}</div>
              <div style={{ gridColumn: '1 / -1' }}><strong>Description:</strong> {activeMedicine.description || '—'}</div>
            </div>
            <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>Variants ({activeMedVariations.length}) &amp; Batches ({activeMedBatches.length})</div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>SKU</th><th>Variant</th><th className="number-col">Selling</th><th className="number-col">Stock</th></tr></thead>
                <tbody>
                  {activeMedVariations.map((v) => (
                    <tr key={v.id}><td>{v.sku || '—'}</td><td>{v.variation_name} ({v.form})</td><td className="number-col">{currency(v.selling_price)}</td><td className="number-col">{getVariantStock(v.id!)}</td></tr>
                  ))}
                  {!activeMedVariations.length && <tr><td colSpan={4} style={{ textAlign: 'center', color: 'var(--muted)' }}>No variants defined</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Stock Movement History Modal */}
      {modal === 'ledger' && activeMedicine && (
        <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setModal(null); }}>
          <div className="modal" style={{ maxWidth: 780 }}>
            <div className="modal-header">
              <div><h2>Stock Movement History — {activeMedicine.name}</h2><p>Complete audit trail of all stock inflows and outflows.</p></div>
              <button className="icon-button" onClick={() => setModal(null)} aria-label="Close">×</button>
            </div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>Date</th><th>Type</th><th>In</th><th>Out</th><th>Balance</th><th>Notes</th></tr></thead>
                <tbody>
                  {activeMedMovements.map((m) => (
                    <tr key={m.id}>
                      <td>{m.date}</td>
                      <td><span className="pill">{m.transaction_type}</span></td>
                      <td style={{ color: m.qty_in > 0 ? 'var(--green)' : undefined }}>{m.qty_in > 0 ? `+${m.qty_in}` : '—'}</td>
                      <td style={{ color: m.qty_out > 0 ? 'var(--red)' : undefined }}>{m.qty_out > 0 ? `−${m.qty_out}` : '—'}</td>
                      <td className="table-primary">{m.balance}</td>
                      <td>{m.notes}</td>
                    </tr>
                  ))}
                  {!activeMedMovements.length && (
                    <tr><td colSpan={6}><div className="empty-state"><ShieldAlert size={22} /><h2>No movements yet</h2></div></td></tr>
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
