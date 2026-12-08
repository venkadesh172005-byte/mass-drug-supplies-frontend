import * as XLSX from 'xlsx';
import * as pdfjsLib from 'pdfjs-dist';
import { createWorker } from 'tesseract.js';
import mammoth from 'mammoth';
import db, { type Medicine, type MedicineVariation, type Supplier } from './db';
import { getBusinessProfile, roundMoney, today } from './utils';

// Configure PDF.js worker for Vite
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

export const SUPPORTED_EXTENSIONS = ['pdf', 'xls', 'xlsx', 'csv', 'jpg', 'jpeg', 'png', 'tiff', 'tif', 'webp', 'docx'];
export const MAX_IMPORT_FILE_SIZE = 25 * 1024 * 1024; // 25 MB

export type MatchStatus =
  | 'EXACT_SKU'
  | 'EXACT_CODE'
  | 'EXACT_NAME_VARIANT'
  | 'BRAND_COMPOSITION'
  | 'FUZZY_AMBIGUOUS'
  | 'NEW_PRODUCT';

export interface FieldConfidence {
  productName: number;
  qty: number;
  rate: number;
  batch: number;
  expiry: number;
  gst: number;
}

export interface ExtractedImportLine {
  key: string;
  include: boolean;
  // Editable extracted fields
  productName: string;
  genericName: string;
  brandName: string;
  strength: string;
  dosageForm: string;
  packing: string;
  sku: string;
  hsnCode: string;
  qty: number;
  freeQty: number;
  purchaseRate: number;
  sellingPrice: number;
  mrp: number;
  discount: number;
  gstPercent: number;
  taxAmount: number;
  batchNumber: string;
  mfgDate: string;
  expiryDate: string;
  lineTotal: number;
  // Smart matching
  matchStatus: MatchStatus;
  matchConfidence: number;
  matchedMedicineId: number | null;
  matchedVariationId: number | null;
  createAsNew: boolean;
  // Confidence & validation
  overallConfidence: number;
  fieldConfidence: FieldConfidence;
  warnings: string[];
  // Audit preservation
  rawExtracted: Record<string, string | number>;
}

export interface ExtractedSupplierDetails {
  companyName: string;
  address: string;
  phone: string;
  email: string;
  gstNumber: string;
  drugLicense: string;
  bankName: string;
  bankAccountNo: string;
  bankIfsc: string;
}

export interface ExtractedDocumentResult {
  fileName: string;
  fileHash: string;
  fileSize: number;
  mimeType: string;
  extractionMethod: 'EXCEL_CSV' | 'PDF_TEXT' | 'PDF_OCR' | 'IMAGE_OCR' | 'DOCX' | 'HYBRID_AI';
  documentKind: 'INVOICE' | 'QUOTATION' | 'PURCHASE_ORDER';
  vendorName: string;
  matchedSupplierId: number | null;
  extractedSupplier?: ExtractedSupplierDetails;
  vendorInvoiceNumber: string;
  invoiceDate: string;
  poNumber: string;
  extractedTotal: number;
  extractedDiscount: number;
  rawText: string;
  pageCount: number;
  lines: ExtractedImportLine[];
  documentWarnings: string[];
}

export type ProgressCallback = (stage: string, percent: number) => void;

export async function computeFileHash(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const hashBuf = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(hashBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function validateImportFile(file: File): string | null {
  if (!file || file.size === 0) return 'The selected file is empty or unreadable.';
  if (file.size > MAX_IMPORT_FILE_SIZE) return 'File size exceeds the 25 MB limit.';
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!SUPPORTED_EXTENSIONS.includes(ext)) {
    return `Unsupported file format ".${ext}". Supported: PDF, XLS, XLSX, CSV, JPG, JPEG, PNG, TIFF, WEBP, DOCX.`;
  }
  return null;
}

// --- Date & Number Normalization ---
function normalizeDate(raw: unknown): string {
  if (raw == null || raw === '') return '';
  if (typeof raw === 'number' && raw > 25000 && raw < 75000) {
    // Excel serial date
    const utcDays = Math.floor(raw - 25569);
    const d = new Date(utcDays * 86400 * 1000);
    return d.toISOString().slice(0, 10);
  }
  const s = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = s.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})$/);
  if (dmy) {
    const day = dmy[1].padStart(2, '0');
    const month = dmy[2].padStart(2, '0');
    const year = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    if (Number(month) >= 1 && Number(month) <= 12 && Number(day) >= 1 && Number(day) <= 31) {
      return `${year}-${month}-${day}`;
    }
  }
  // MM/YYYY or MM-YY (common pharma expiry format)
  const my = s.match(/^(\d{1,2})[/\-.\s](\d{2,4})$/);
  if (my) {
    const month = Number(my[1]);
    const year = Number(my[2].length === 2 ? `20${my[2]}` : my[2]);
    if (month >= 1 && month <= 12) {
      const lastDay = new Date(year, month, 0).getDate();
      return `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    }
  }
  // Mon-YY or Mon YYYY (e.g. Oct-27, Nov 2026)
  const months: Record<string, string> = {
    jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
    jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
  };
  const monY = s.match(/^([a-z]{3})[/\-.\s]+(\d{2,4})$/i);
  if (monY) {
    const m = months[monY[1].toLowerCase()];
    if (m) {
      const year = Number(monY[2].length === 2 ? `20${monY[2]}` : monY[2]);
      const lastDay = new Date(year, Number(m), 0).getDate();
      return `${year}-${m}-${String(lastDay).padStart(2, '0')}`;
    }
  }
  return '';
}

function toNum(raw: unknown, fallback = 0): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : fallback;
  if (raw == null) return fallback;
  const cleaned = String(raw).replace(/[₹$,%\s]/g, '').replace(/,/g, '');
  const n = Number.parseFloat(cleaned);
  return Number.isFinite(n) ? n : fallback;
}

// --- Format-Independent Column Synonym Detection ---
const COLUMN_SYNONYMS: Record<string, string[]> = {
  productName: ['product description', 'product', 'medicine', 'item', 'description', 'particulars', 'drug', 'name', 'material'],
  genericName: ['generic', 'salt', 'composition', 'molecule'],
  brandName: ['brand', 'make', 'company', 'mfr', 'manufacturer'],
  strength: ['strength', 'conc', 'concentration', 'dose', 'mg', 'ml'],
  dosageForm: ['form', 'dosage', 'type'],
  packing: ['pack', 'packing', 'pkg', 'size', 'strip', 'uom'],
  sku: ['sku', 'barcode', 'code', 'item code', 'product code', 'part no'],
  hsnCode: ['hsn', 'sac', 'hsn/sac', 'hsn code'],
  qty: ['qty', 'quantity', 'qnty', 'units', 'nos', 'billed qty', 'shipped'],
  freeQty: ['free', 'f/r', 'free qty', 'bonus', 'sch'],
  purchaseRate: ['p t s', 'pts', 'pur rate', 'unit price', 'cost', 'net rate', 'rate', 'price'],
  sellingPrice: ['p t r', 'ptr', 'selling price', 'sale rate', 'sell rate'],
  mrp: ['mrp', 'm.r.p', 'retail price'],
  discountPercent: ['dis%', 'disc%', 'discount%', 'dis %'],
  discount: ['disc', 'discount'],
  sgstPercent: ['sgst', 'sgst%'],
  cgstPercent: ['cgst', 'cgst%'],
  gstPercent: ['gst', 'gst%', 'tax%', 'igst', 'cgst+sgst', 'vat'],
  taxAmount: ['tax amt', 'gst amt', 'tax amount'],
  batchNumber: ['batch', 'batch no', 'lot', 'lot no', 'b.no'],
  mfgDate: ['mfg', 'mfg dt', 'mfg date', 'manufactured'],
  expiryDate: ['exp', 'expiry', 'exp dt', 'exp date', 'valid'],
  lineTotal: ['amount', 'net amt', 'line total', 'total', 'taxable'],
};

function mapHeaderColumns(headers: string[]): Record<string, number> {
  const mapping: Record<string, number> = {};
  headers.forEach((rawHeader, colIdx) => {
    const h = String(rawHeader ?? '').toLowerCase().trim().replace(/[_.:]/g, ' ').replace(/\s+/g, ' ');
    if (!h || h === 'value') return;
    for (const [field, synonyms] of Object.entries(COLUMN_SYNONYMS)) {
      if (field in mapping) continue;
      if (synonyms.some((syn) => h === syn || h.includes(syn))) {
        mapping[field] = colIdx;
        break;
      }
    }
  });
  return mapping;
}

// --- Smart Medicine & Variant Matching Engine ---
function diceSimilarity(a: string, b: string): number {
  const s1 = a.toLowerCase().replace(/[^a-z0-9]/g, '');
  const s2 = b.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!s1 || !s2) return 0;
  if (s1 === s2) return 1;
  if (s1.length < 2 || s2.length < 2) return 0;
  const bigrams = new Map<string, number>();
  for (let i = 0; i < s1.length - 1; i++) {
    const bg = s1.slice(i, i + 2);
    bigrams.set(bg, (bigrams.get(bg) ?? 0) + 1);
  }
  let hits = 0;
  for (let i = 0; i < s2.length - 1; i++) {
    const bg = s2.slice(i, i + 2);
    const count = bigrams.get(bg) ?? 0;
    if (count > 0) {
      bigrams.set(bg, count - 1);
      hits++;
    }
  }
  return (2 * hits) / (s1.length + s2.length - 2);
}

function matchMedicineAndVariant(
  line: { productName: string; genericName: string; brandName: string; strength: string; dosageForm: string; sku: string },
  medicines: Medicine[],
  variations: MedicineVariation[]
): {
  status: MatchStatus;
  confidence: number;
  medicineId: number | null;
  variationId: number | null;
} {
  const skuClean = line.sku.trim().toUpperCase();
  // 1. Exact SKU / Barcode
  if (skuClean) {
    const exactVar = variations.find((v) => (v.sku ?? '').trim().toUpperCase() === skuClean);
    if (exactVar?.id) {
      return { status: 'EXACT_SKU', confidence: 99, medicineId: exactVar.medicine_id, variationId: exactVar.id };
    }
    // 2. Exact Medicine Code
    const exactMed = medicines.find((m) => (m.medicine_code ?? '').trim().toUpperCase() === skuClean);
    if (exactMed?.id) {
      return { status: 'EXACT_CODE', confidence: 95, medicineId: exactMed.id, variationId: null };
    }
  }

  const nameLower = line.productName.trim().toLowerCase();
  const strengthLower = line.strength.trim().toLowerCase();
  const formLower = line.dosageForm.trim().toLowerCase();

  // 3. Exact medicine name + strength + dosage form
  const exactNameMed = medicines.find((m) => m.name.trim().toLowerCase() === nameLower);
  if (exactNameMed?.id) {
    const medVars = variations.filter((v) => v.medicine_id === exactNameMed.id);
    const exactVar = medVars.find(
      (v) =>
        (!strengthLower || v.strength.toLowerCase().includes(strengthLower)) &&
        (!formLower || v.form.toLowerCase().includes(formLower))
    );
    return {
      status: 'EXACT_NAME_VARIANT',
      confidence: exactVar ? 94 : 88,
      medicineId: exactNameMed.id,
      variationId: exactVar?.id ?? null,
    };
  }

  // 4. Brand / Generic / Composition matching
  const genLower = line.genericName.trim().toLowerCase();
  if (genLower) {
    const compMed = medicines.find(
      (m) =>
        m.generic_name.trim().toLowerCase() === genLower ||
        (m.composition ?? '').trim().toLowerCase().includes(genLower)
    );
    if (compMed?.id) {
      return { status: 'BRAND_COMPOSITION', confidence: 80, medicineId: compMed.id, variationId: null };
    }
  }

  // 5. AI-assisted fuzzy matching (never auto-merged; flagged as FUZZY_AMBIGUOUS for review)
  let bestScore = 0;
  let bestMed: Medicine | null = null;
  for (const m of medicines) {
    const score = diceSimilarity(line.productName, m.name);
    if (score > bestScore) {
      bestScore = score;
      bestMed = m;
    }
  }
  if (bestScore >= 0.65 && bestMed?.id) {
    return {
      status: 'FUZZY_AMBIGUOUS',
      confidence: Math.round(bestScore * 100),
      medicineId: bestMed.id,
      variationId: null,
    };
  }

  return { status: 'NEW_PRODUCT', confidence: 0, medicineId: null, variationId: null };
}

function buildValidatedLine(
  raw: Record<string, string | number>,
  parsed: Partial<ExtractedImportLine> & { sgstPercent?: number; cgstPercent?: number; discountPercent?: number },
  baseConfidence: number,
  medicines: Medicine[],
  variations: MedicineVariation[]
): ExtractedImportLine {
  const productName = String(parsed.productName ?? '').trim();
  const qty = Math.max(0, Math.round(toNum(parsed.qty, 0)));
  const freeQty = Math.max(0, Math.round(toNum(parsed.freeQty, 0)));
  const purchaseRate = roundMoney(Math.max(0, toNum(parsed.purchaseRate, 0)));
  const sellingPrice = roundMoney(Math.max(0, toNum(parsed.sellingPrice, 0)));
  const mrp = roundMoney(Math.max(0, toNum(parsed.mrp, 0)));
  const disPct = Math.max(0, toNum(parsed.discountPercent, 0));
  const rawDiscount = Math.max(0, toNum(parsed.discount, 0));
  const discount = roundMoney(
    rawDiscount > 0 ? rawDiscount : disPct > 0 ? (qty * purchaseRate * disPct) / 100 : 0
  );
  const splitGst = roundMoney(Math.max(0, toNum(parsed.sgstPercent, 0)) + Math.max(0, toNum(parsed.cgstPercent, 0)));
  const gstPercent = roundMoney(
    Math.min(100, Math.max(0, parsed.gstPercent !== undefined ? toNum(parsed.gstPercent, 12) : splitGst > 0 ? splitGst : 12))
  );
  const lineTotal = roundMoney(
    toNum(parsed.lineTotal, qty * purchaseRate * (1 + gstPercent / 100) - discount)
  );
  const taxAmount = roundMoney(toNum(parsed.taxAmount, (qty * purchaseRate * gstPercent) / 100));
  const batchNumber = String(parsed.batchNumber ?? '').trim();
  const expiryDate = normalizeDate(parsed.expiryDate);
  const mfgDate = normalizeDate(parsed.mfgDate);

  const match = matchMedicineAndVariant(
    {
      productName,
      genericName: String(parsed.genericName ?? ''),
      brandName: String(parsed.brandName ?? ''),
      strength: String(parsed.strength ?? ''),
      dosageForm: String(parsed.dosageForm ?? ''),
      sku: String(parsed.sku ?? ''),
    },
    medicines,
    variations
  );

  const fieldConfidence: FieldConfidence = {
    productName: productName ? baseConfidence : 20,
    qty: qty > 0 ? baseConfidence : 25,
    rate: purchaseRate > 0 ? baseConfidence : 35,
    batch: batchNumber ? baseConfidence : 30,
    expiry: expiryDate ? baseConfidence : 30,
    gst: parsed.gstPercent !== undefined ? baseConfidence : 65,
  };

  const overallConfidence = Math.round(
    (fieldConfidence.productName +
      fieldConfidence.qty +
      fieldConfidence.rate +
      fieldConfidence.batch +
      fieldConfidence.expiry +
      fieldConfidence.gst) / 6
  );

  const warnings: string[] = [];
  if (!productName) warnings.push('Missing product name');
  if (qty <= 0) warnings.push('Quantity must be > 0');
  if (!batchNumber) warnings.push('Missing batch number');
  if (!expiryDate) warnings.push('Missing or invalid expiry date');
  else if (expiryDate < today()) warnings.push('Batch is already expired');
  if (match.status === 'FUZZY_AMBIGUOUS') warnings.push('Fuzzy match — verify product');
  if (match.status === 'NEW_PRODUCT') warnings.push('New product — will be created on approval');

  return {
    key: crypto.randomUUID(),
    include: true,
    productName,
    genericName: String(parsed.genericName ?? '').trim(),
    brandName: String(parsed.brandName ?? '').trim(),
    strength: String(parsed.strength ?? '').trim(),
    dosageForm: String(parsed.dosageForm ?? 'Tablet').trim(),
    packing: String(parsed.packing ?? '').trim(),
    sku: String(parsed.sku ?? '').trim().toUpperCase(),
    hsnCode: String(parsed.hsnCode ?? '').trim(),
    qty,
    freeQty,
    purchaseRate,
    sellingPrice,
    mrp,
    discount,
    gstPercent,
    taxAmount,
    batchNumber,
    mfgDate,
    expiryDate,
    lineTotal,
    matchStatus: match.status,
    matchConfidence: match.confidence,
    matchedMedicineId: match.medicineId,
    matchedVariationId: match.variationId,
    createAsNew: match.status === 'NEW_PRODUCT',
    overallConfidence,
    fieldConfidence,
    warnings,
    rawExtracted: raw,
  };
}

// --- Extract Document Metadata from Free Text ---
function extractDocumentMetadata(text: string): {
  vendorName: string;
  vendorGstin: string;
  vendorInvoiceNumber: string;
  invoiceDate: string;
  poNumber: string;
  documentKind: 'INVOICE' | 'QUOTATION' | 'PURCHASE_ORDER';
  extractedTotal: number;
  extractedDiscount: number;
} {
  const lower = text.toLowerCase();
  let documentKind: 'INVOICE' | 'QUOTATION' | 'PURCHASE_ORDER' = 'INVOICE';
  if (/\b(quotation|proforma\s*invoice|estimate)\b/i.test(lower)) documentKind = 'QUOTATION';
  else if (/\b(purchase\s*order|p\.?o\.?\s*no)\b/i.test(lower) && !/\b(?:tax|gst)\s*invoice\b/i.test(lower)) {
    documentKind = 'PURCHASE_ORDER';
  }

  const invMatch = text.match(/(?:[il]nv(?:oice)?\.?\s*(?:no|number|#)|bill\s*no\.?)\s*[:\-|]?\s*([A-Z0-9][A-Z0-9/-]{2,27})/i);
  const poMatch = text.match(/(?:p\.?o\.?\s*(?:no|number)|order\s*no\.?)\s*[:\-|]?\s*([A-Z0-9][A-Z0-9/-]{2,27})/i);
  const dateMatch = text.match(/(?:[il]nv(?:oice)?\s*date|bill\s*date|date)\s*[:\-|]?\s*(\d{1,4}[/\-.]\d{1,2}[/\-.]\d{2,4})/i);
  const totalMatch = text.match(/(?:grand\s*total|net\s*amount|total\s*payable|invoice\s*value)\s*[:\-|]?\s*[₹Rs.\s]*([\d,]+\.?\d*)/i);
  const itemDiscMatch = text.match(/item\s*discount\s*[:\-|]?\s*[₹Rs.\s]*([\d,]+\.?\d*)/i);
  const billDiscMatch = text.match(/bill\s*discount\s*[:\-|]?\s*[₹Rs.\s]*([\d,]+\.?\d*)/i);

  const ownProfile = getBusinessProfile();
  const ownNameLower = ownProfile.name.trim().toLowerCase();
  const ownGstin = ownProfile.gstin.trim().toUpperCase();

  const gstinMatches = Array.from(text.matchAll(/\b([0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z])\b/g)).map((m) => m[1]);
  const vendorGstin = gstinMatches.find((g) => g !== ownGstin && g !== '33BSLPS7412L1ZA') ?? '';

  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 2);
  const isIgnoredHeader = (l: string) => {
    const low = l.toLowerCase();
    if (/^(tax\s*invoice|gst\s*invoice|invoice|gstin|date|bill\s*to|party\s*nam[ae]|original|duplicate|s\.?no)/i.test(l)) return true;
    if (low.includes('mass drug') || (ownNameLower && low.includes(ownNameLower))) return true;
    return !/[a-z]{3,}/i.test(l);
  };
  const companyLine = lines.find((l) => !isIgnoredHeader(l) && /\b(pvt|ltd|limited|pharma|pharmaceuticals|enterprises|distributors|traders|agenc|medicals)\b/i.test(l));
  const vendorName = companyLine ?? lines.find((l) => !isIgnoredHeader(l)) ?? '';

  const extractedDiscount = roundMoney(
    (itemDiscMatch ? toNum(itemDiscMatch[1], 0) : 0) + (billDiscMatch ? toNum(billDiscMatch[1], 0) : 0)
  );

  return {
    vendorName: vendorName.slice(0, 80),
    vendorGstin,
    vendorInvoiceNumber: invMatch?.[1]?.trim() ?? '',
    invoiceDate: normalizeDate(dateMatch?.[1]) || today(),
    poNumber: poMatch?.[1]?.trim() ?? '',
    documentKind,
    extractedTotal: totalMatch ? toNum(totalMatch[1], 0) : 0,
    extractedDiscount,
  };
}

// --- Parse Unstructured Text Lines into Line Items ---
function parseTextLinesToItems(
  text: string,
  baseConfidence: number,
  medicines: Medicine[],
  variations: MedicineVariation[]
): ExtractedImportLine[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const items: ExtractedImportLine[] = [];

  // 1. Check if there's a tabular header line separated by tabs, pipes, or 2+ spaces
  let headerIdx = -1;
  let colMap: Record<string, number> = {};
  const splitCells = (line: string) =>
    line
      .replace(/^[|¦[\]]+|[|¦[\]]+$/g, '')
      .split(/\t|\s{2,}|\s*[|¦]\s*/)
      .map((t) => t.trim())
      .filter(Boolean);

  for (let i = 0; i < lines.length; i++) {
    const tokens = splitCells(lines[i]);
    if (tokens.length >= 3) {
      const candidate = mapHeaderColumns(tokens);
      if ('productName' in candidate && ('qty' in candidate || 'purchaseRate' in candidate || 'lineTotal' in candidate)) {
        headerIdx = i;
        colMap = candidate;
        break;
      }
    }
  }

  if (headerIdx >= 0) {
    for (let i = headerIdx + 1; i < lines.length; i++) {
      const row = lines[i];
      if (/^(sub\s*total|grand\s*total|total|add\s*:|rupees|e&oe|class\b|gst\s*\d)/i.test(row)) break;
      const cells = splitCells(row);
      if (cells.length < 2) continue;
      // Skip leading S.No cell if header had S.No
      const raw: Record<string, string | number> = { line: row };
      const pName = colMap.productName !== undefined ? cells[colMap.productName] : '';
      if (!pName || pName.length < 2 || /^\d+\.?$/.test(pName)) continue;
      items.push(
        buildValidatedLine(
          raw,
          {
            productName: pName,
            genericName: colMap.genericName !== undefined ? cells[colMap.genericName] : '',
            brandName: colMap.brandName !== undefined ? cells[colMap.brandName] : '',
            strength: colMap.strength !== undefined ? cells[colMap.strength] : '',
            dosageForm: colMap.dosageForm !== undefined ? cells[colMap.dosageForm] : '',
            packing: colMap.packing !== undefined ? cells[colMap.packing] : '',
            sku: colMap.sku !== undefined ? cells[colMap.sku] : '',
            hsnCode: colMap.hsnCode !== undefined ? cells[colMap.hsnCode] : '',
            qty: colMap.qty !== undefined ? toNum(cells[colMap.qty]) : 1,
            freeQty: colMap.freeQty !== undefined ? toNum(cells[colMap.freeQty]) : 0,
            purchaseRate: colMap.purchaseRate !== undefined ? toNum(cells[colMap.purchaseRate]) : 0,
            sellingPrice: colMap.sellingPrice !== undefined ? toNum(cells[colMap.sellingPrice]) : 0,
            mrp: colMap.mrp !== undefined ? toNum(cells[colMap.mrp]) : 0,
            discount: colMap.discount !== undefined ? toNum(cells[colMap.discount]) : 0,
            discountPercent: colMap.discountPercent !== undefined ? toNum(cells[colMap.discountPercent]) : 0,
            sgstPercent: colMap.sgstPercent !== undefined ? toNum(cells[colMap.sgstPercent]) : 0,
            cgstPercent: colMap.cgstPercent !== undefined ? toNum(cells[colMap.cgstPercent]) : 0,
            gstPercent: colMap.gstPercent !== undefined ? toNum(cells[colMap.gstPercent], 12) : undefined,
            batchNumber: colMap.batchNumber !== undefined ? cells[colMap.batchNumber] : '',
            mfgDate: colMap.mfgDate !== undefined ? cells[colMap.mfgDate] : '',
            expiryDate: colMap.expiryDate !== undefined ? cells[colMap.expiryDate] : '',
            lineTotal: colMap.lineTotal !== undefined ? toNum(cells[colMap.lineTotal]) : 0,
          },
          baseConfidence,
          medicines,
          variations
        )
      );
    }
  }

  // Fallback pattern matching for pharma OCR lines (HSN + Batch + Qty + Rates + Dates) and simple 4-col lines
  if (!items.length) {
    for (const rawRow of lines) {
      const row = rawRow.replace(/[|¦[\]]+/g, ' ').replace(/\s+/g, ' ').trim();
      if (!row || /^(sub\s*total|grand\s*total|gstin|phone|mobile|address|date|inv|page|tax\s*invoice|gst\s*invoice|class|s\.?no)/i.test(row)) continue;
      // Pharma GST line pattern: [S.No] Name [Pack] [Mfg MM/YY] HSN(6-8d) Batch Qty PTS [PTR] MRP Exp(MM/YY) ... Amount
      const pharmaMatch = row.match(
        /^(?:\d+\.?\s+)?([A-Za-z][A-Za-z0-9\s\-+./]{2,36}?)\s+(?:(\d+\s*(?:GM|ML|MG|TAB|CAP|KG|LTR|PCS|S|VIAL|BTL)[A-Z0-9]*)\s+)?(?:(\d{1,2}\/\d{2,4})\s+)?(\d{6,8})\s+([A-Z0-9#/-]{3,20})\s+(\d+)\s+(\d+(?:\.\d{1,2})?)\s+(?:(\d+(?:\.\d{1,2})?)\s+)?(\d+(?:\.\d{1,2})?)\s+(\d{1,2}\/\d{2,4})(.*)$/i
      );
      if (pharmaMatch) {
        const tailNums = (pharmaMatch[11] ?? '').match(/\d+(?:\.\d{1,2})?/g)?.map(Number) ?? [];
        // Tail in pharma GST invoices: [Dis%, SGST%, SGSTVal, CGST%, CGSTVal, Amount]
        const disPct = tailNums.length >= 2 ? tailNums[0] : 0;
        const sgst = tailNums.length >= 4 ? tailNums[1] : 0;
        const cgst = tailNums.length >= 5 ? tailNums[3] : 0;
        const amount = tailNums.length >= 1 ? tailNums[tailNums.length - 1] : 0;
        items.push(
          buildValidatedLine(
            { line: row },
            {
              productName: pharmaMatch[1].trim(),
              packing: (pharmaMatch[2] ?? '').trim(),
              mfgDate: pharmaMatch[3] ?? '',
              hsnCode: pharmaMatch[4],
              batchNumber: pharmaMatch[5],
              qty: Number(pharmaMatch[6]),
              purchaseRate: Number(pharmaMatch[7]),
              sellingPrice: pharmaMatch[8] ? Number(pharmaMatch[8]) : 0,
              mrp: Number(pharmaMatch[9]),
              expiryDate: pharmaMatch[10],
              discountPercent: disPct,
              sgstPercent: sgst,
              cgstPercent: cgst,
              gstPercent: sgst + cgst > 0 ? sgst + cgst : undefined,
              lineTotal: amount,
            },
            Math.max(55, baseConfidence),
            medicines,
            variations
          )
        );
        continue;
      }

      const m = row.match(/^([A-Za-z][A-Za-z0-9\s\-+./]{3,45}?)\s+(\d+)\s+(\d+(?:\.\d{1,2})?)\s+(\d+(?:\.\d{1,2})?)$/);
      if (m) {
        items.push(
          buildValidatedLine(
            { line: row },
            {
              productName: m[1].trim(),
              qty: Number(m[2]),
              purchaseRate: Number(m[3]),
              lineTotal: Number(m[4]),
            },
            Math.max(45, baseConfidence - 15),
            medicines,
            variations
          )
        );
      }
    }
  }

  return items;
}

// --- Image Preprocessing & Auto-Orientation Helper ---
async function renderImageToCanvas(
  file: File,
  angleDeg: 0 | 90 | 180 | 270
): Promise<{ canvas: HTMLCanvasElement; jpegBase64: string }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image.'));
      el.src = url;
    });
    const maxDim = 2200;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * scale);
    const h = Math.round(img.naturalHeight * scale);
    const rotated = angleDeg === 90 || angleDeg === 270;
    const canvas = document.createElement('canvas');
    canvas.width = rotated ? h : w;
    canvas.height = rotated ? w : h;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.save();
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((angleDeg * Math.PI) / 180);
      ctx.filter = 'grayscale(100%) contrast(1.35)';
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
      ctx.restore();
    }
    const jpegBase64 = canvas.toDataURL('image/jpeg', 0.88).split(',')[1] ?? '';
    return { canvas, jpegBase64 };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function scoreInvoiceText(text: string, confidence: number): number {
  const keywords = ['invoice', 'gstin', 'batch', 'hsn', 'mrp', 'qty', 'exp', 'total', 'amount', 'sgst', 'cgst', 'pts', 'ptr'];
  const lower = text.toLowerCase();
  const hits = keywords.reduce((acc, kw) => acc + (lower.includes(kw) ? 1 : 0), 0);
  return hits * 15 + confidence;
}

interface WordBox {
  left: number;
  top: number;
  width: number;
  height: number;
  text: string;
}

function parseTsvWords(tsv: string | null | undefined): WordBox[] {
  if (!tsv) return [];
  const words: WordBox[] = [];
  for (const line of tsv.split(/\r?\n/)) {
    const cols = line.split('\t');
    if (cols.length < 12 || cols[0] !== '5') continue;
    const text = cols.slice(11).join('\t').trim();
    if (!text || /^[|¦[\]]+$/.test(text)) continue;
    const left = Number(cols[6]);
    const top = Number(cols[7]);
    const width = Number(cols[8]);
    const height = Number(cols[9]);
    // Ignore tall thin vertical border lines misread as I/l
    if ((text === 'I' || text === 'l' || text === '!') && width <= 5 && height >= 26) continue;
    if (Number.isFinite(left) && Number.isFinite(top)) {
      words.push({ left, top, width, height, text });
    }
  }
  return words;
}

function groupTsvRows(words: WordBox[], toleranceScale = 0.65): { y: number; h: number; words: WordBox[] }[] {
  const rows: { y: number; h: number; words: WordBox[] }[] = [];
  for (const w of words) {
    const yCenter = w.top + w.height / 2;
    const match = rows.find((r) => Math.abs(r.y - yCenter) <= Math.max(12, Math.min(r.h, w.height) * toleranceScale));
    if (match) {
      match.words.push(w);
      match.y = (match.y * (match.words.length - 1) + yCenter) / match.words.length;
    } else {
      rows.push({ y: yCenter, h: w.height, words: [w] });
    }
  }
  rows.sort((a, b) => a.y - b.y);
  for (const r of rows) r.words.sort((a, b) => a.left - b.left);
  return rows;
}

function deskewTsvWords(words: WordBox[]): WordBox[] {
  if (words.length < 10) return words;
  const maxX = Math.max(...words.map((w) => w.left + w.width));
  const roughRows = groupTsvRows(words, 1.4);
  const slopes: number[] = [];
  for (const r of roughRows) {
    if (r.words.length < 4) continue;
    const span = r.words[r.words.length - 1].left - r.words[0].left;
    if (span < maxX * 0.35) continue;
    const n = r.words.length;
    let sumX = 0, sumY = 0, sumXX = 0, sumXY = 0;
    for (const w of r.words) {
      const x = w.left + w.width / 2;
      const y = w.top + w.height / 2;
      sumX += x; sumY += y; sumXX += x * x; sumXY += x * y;
    }
    const denom = n * sumXX - sumX * sumX;
    if (Math.abs(denom) > 1e-3) {
      const slope = (n * sumXY - sumX * sumY) / denom;
      if (Math.abs(slope) < 0.15) slopes.push(slope);
    }
  }
  if (!slopes.length) return words;
  slopes.sort((a, b) => a - b);
  const medianSlope = slopes[Math.floor(slopes.length / 2)];
  return words.map((w) => ({ ...w, top: w.top - medianSlope * (w.left + w.width / 2) }));
}

function reconstructTextFromTsv(tsv: string | null | undefined, fallbackText: string): { text: string; words: WordBox[] } {
  const rawWords = parseTsvWords(tsv);
  if (!rawWords.length) return { text: fallbackText, words: [] };
  const words = deskewTsvWords(rawWords);
  const rows = groupTsvRows(words, 0.65);
  const text = rows
    .map((r) => {
      let out = r.words[0].text;
      for (let i = 1; i < r.words.length; i++) {
        const prev = r.words[i - 1];
        const curr = r.words[i];
        const gap = curr.left - (prev.left + prev.width);
        out += (gap > Math.max(12, prev.height * 0.65) ? '  ' : ' ') + curr.text;
      }
      return out;
    })
    .join('\n');
  return { text, words };
}

function extractTableLinesFromTsv(
  words: WordBox[],
  baseConfidence: number,
  medicines: Medicine[],
  variations: MedicineVariation[]
): ExtractedImportLine[] {
  if (!words.length) return [];
  const rows = groupTsvRows(words, 0.65);
  let headerRowIdx = -1;
  let headerCols: { label: string; xStart: number; xEnd: number; field?: string }[] = [];

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    // Group adjacent header words into column headers
    const segments: { label: string; left: number; right: number }[] = [];
    for (const w of r.words) {
      const prev = segments[segments.length - 1];
      if (prev && w.left - prev.right <= Math.max(14, w.height * 0.75)) {
        prev.label += ` ${w.text}`;
        prev.right = w.left + w.width;
      } else {
        segments.push({ label: w.text, left: w.left, right: w.left + w.width });
      }
    }
    const candidate = mapHeaderColumns(segments.map((s) => s.label));
    const score = ['productName', 'qty', 'purchaseRate', 'mrp', 'batchNumber', 'hsnCode', 'lineTotal'].filter((k) => k in candidate).length;
    if ('productName' in candidate && score >= 3) {
      headerRowIdx = i;
      headerCols = segments.map((seg, idx) => {
        const prevRight = idx > 0 ? segments[idx - 1].right : 0;
        const nextLeft = idx < segments.length - 1 ? segments[idx + 1].left : Number.MAX_SAFE_INTEGER;
        const xStart = idx === 0 ? 0 : (prevRight + seg.left) / 2;
        const xEnd = idx === segments.length - 1 ? Number.MAX_SAFE_INTEGER : (seg.right + nextLeft) / 2;
        const colMap = mapHeaderColumns([seg.label]);
        const field = Object.keys(colMap)[0];
        return { label: seg.label, xStart, xEnd, field };
      });
      break;
    }
  }

  if (headerRowIdx < 0 || !headerCols.length) return [];

  const items: ExtractedImportLine[] = [];
  for (let i = headerRowIdx + 1; i < rows.length; i++) {
    const rowText = rows[i].words.map((w) => w.text).join(' ');
    if (/^(sub\s*total|grand\s*total|total|add\s*:|rupees|e&oe|class\b|gst\s*\d|gst\s*7)/i.test(rowText)) break;
    const byField: Record<string, string> = {};
    const raw: Record<string, string | number> = { line: rowText };
    for (const w of rows[i].words) {
      const xCenter = w.left + w.width / 2;
      const col = headerCols.find((c) => xCenter >= c.xStart && xCenter < c.xEnd);
      if (col) {
        raw[col.label] = raw[col.label] ? `${raw[col.label]} ${w.text}` : w.text;
        if (col.field) {
          byField[col.field] = byField[col.field] ? `${byField[col.field]} ${w.text}` : w.text;
        }
      }
    }
    const pName = (byField.productName ?? '').trim();
    if (!pName || pName.length < 2 || /^\d+\.?$/.test(pName)) continue;
    items.push(
      buildValidatedLine(
        raw,
        {
          productName: pName,
          genericName: byField.genericName ?? '',
          brandName: byField.brandName ?? '',
          strength: byField.strength ?? '',
          dosageForm: byField.dosageForm ?? '',
          packing: byField.packing ?? '',
          sku: byField.sku ?? '',
          hsnCode: byField.hsnCode ?? '',
          qty: byField.qty ? toNum(byField.qty) : 1,
          freeQty: byField.freeQty ? toNum(byField.freeQty) : 0,
          purchaseRate: byField.purchaseRate ? toNum(byField.purchaseRate) : 0,
          sellingPrice: byField.sellingPrice ? toNum(byField.sellingPrice) : 0,
          mrp: byField.mrp ? toNum(byField.mrp) : 0,
          discount: byField.discount ? toNum(byField.discount) : 0,
          discountPercent: byField.discountPercent ? toNum(byField.discountPercent) : 0,
          sgstPercent: byField.sgstPercent ? toNum(byField.sgstPercent) : 0,
          cgstPercent: byField.cgstPercent ? toNum(byField.cgstPercent) : 0,
          gstPercent: byField.gstPercent ? toNum(byField.gstPercent, 12) : undefined,
          batchNumber: byField.batchNumber ?? '',
          mfgDate: byField.mfgDate ?? '',
          expiryDate: byField.expiryDate ?? '',
          lineTotal: byField.lineTotal ? toNum(byField.lineTotal) : 0,
        },
        baseConfidence,
        medicines,
        variations
      )
    );
  }
  return items;
}

function extractSupplierDetails(rawText: string, words: WordBox[], fallbackName: string, fallbackGstin: string): ExtractedSupplierDetails {
  let leftHeaderText = rawText;
  if (words.length) {
    const maxX = Math.max(...words.map((w) => w.left + w.width));
    const maxY = Math.max(...words.map((w) => w.top + w.height));
    const leftWords = words.filter((w) => w.left < maxX * 0.42 && w.top < maxY * 0.35);
    if (leftWords.length >= 3) {
      leftHeaderText = groupTsvRows(leftWords, 0.65)
        .map((r) => r.words.map((w) => w.text).join(' '))
        .join('\n');
    }
  }

  const headerLines = leftHeaderText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const cleanCompany = (s: string) =>
    s.replace(/\b(?:gst\s*invoice|tax\s*invoice|party\s*nam[ae].*)$/i, '').trim();
  const companyLine = headerLines.find((l) => /\b(pvt|ltd|limited|pharma|pharmaceuticals|enterprises|distributors|traders|agenc|medicals)\b/i.test(l));
  const companyName = cleanCompany(companyLine ?? fallbackName ?? headerLines[0] ?? '').slice(0, 100);

  const phoneMatch = leftHeaderText.match(/(?:phone|ph|mob(?:ile)?|tel)\s*[:.\-]?\s*(\+?\d[\d\s\-]{8,14}\d)/i);
  const emailMatch = leftHeaderText.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
  const dlMatch = leftHeaderText.match(/(?:d\/?l\s*no\.?|drug\s*lic(?:ense)?\.?\s*no\.?)\s*[:.\-]?\s*([A-Z0-9/,\-\s]{5,60})/i);
  const gstMatch = leftHeaderText.match(/\b([0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z])\b/);

  const addrLines = headerLines.filter(
    (l) =>
      l !== companyLine &&
      !/^(phone|ph|mob|e-?mail|d\/?l|gstin|gst\s*invoice|tax\s*invoice)/i.test(l) &&
      !l.toLowerCase().includes('mass drug')
  );

  const bankNameMatch = rawText.match(/bank\s*name\s*[:.\-]?\s*([A-Za-z0-9\s.&]{3,50})/i);
  const accMatch = rawText.match(/(?:a\/?c\s*(?:no|number)|account\s*no)\s*[:.\-]?\s*(\d{6,20})/i);
  const ifscMatch = rawText.match(/ifsc\s*(?:code)?\s*[:.\-]?\s*([A-Z]{4}0[A-Z0-9]{6})/i);

  return {
    companyName,
    address: addrLines.slice(0, 4).join(', ').slice(0, 220),
    phone: (phoneMatch?.[1] ?? '').replace(/[^\d]/g, '').slice(-10),
    email: emailMatch?.[1] ?? '',
    gstNumber: gstMatch?.[1] ?? fallbackGstin ?? '',
    drugLicense: (dlMatch?.[1] ?? '').split(/\r?\n/)[0].trim().slice(0, 80),
    bankName: (bankNameMatch?.[1] ?? '').split(/\r?\n/)[0].trim().slice(0, 60),
    bankAccountNo: accMatch?.[1] ?? '',
    bankIfsc: ifscMatch?.[1] ?? '',
  };
}

// --- Optional AI Document Understanding (Gemini Text + Vision) ---
async function tryAiExtraction(
  rawText: string,
  apiKey: string,
  imageBase64?: string
): Promise<{ vendorName?: string; vendorInvoiceNumber?: string; invoiceDate?: string; poNumber?: string; extractedDiscount?: number; lines?: Partial<ExtractedImportLine>[] } | null> {
  if (!apiKey.trim()) return null;
  try {
    const prompt = `Extract pharmaceutical/veterinary medicine purchase invoice fields into strict JSON.
Map P.T.S (or Rate) to purchaseRate, P.T.R to sellingPrice, and sum SGST%+CGST% into gstPercent.
{"vendorName":"","vendorInvoiceNumber":"","invoiceDate":"YYYY-MM-DD","poNumber":"","extractedDiscount":0,"lines":[{"productName":"","genericName":"","brandName":"","strength":"","dosageForm":"","packing":"","sku":"","hsnCode":"","qty":0,"freeQty":0,"purchaseRate":0,"sellingPrice":0,"mrp":0,"discount":0,"gstPercent":12,"batchNumber":"","mfgDate":"YYYY-MM-DD","expiryDate":"YYYY-MM-DD","lineTotal":0}]}
Document text:
${rawText.slice(0, 12000)}`;

    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [{ text: prompt }];
    if (imageBase64) {
      parts.push({ inlineData: { mimeType: 'image/jpeg', data: imageBase64 } });
    }

    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey.trim())}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: { responseMimeType: 'application/json' },
      }),
    });
    if (!res.ok) return null;
    const json = await res.json() as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    const textOut = json.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!textOut) return null;
    return JSON.parse(textOut);
  } catch {
    return null;
  }
}

// --- Main Universal Import Processor ---
export async function processVendorDocument(
  file: File,
  onProgress: ProgressCallback,
  aiApiKey = ''
): Promise<ExtractedDocumentResult> {
  const validationError = validateImportFile(file);
  if (validationError) throw new Error(validationError);

  onProgress('Validating file & computing hash...', 10);
  const fileHash = await computeFileHash(file);
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';

  const [medicines, variations, suppliers, existingImports] = await Promise.all([
    db.medicines.toArray(),
    db.medicineVariations.toArray(),
    db.suppliers.toArray(),
    db.vendorImports.toArray(),
  ]);

  const docWarnings: string[] = [];
  if (existingImports.some((imp) => imp.file_hash === fileHash && imp.status === 'APPROVED')) {
    docWarnings.push('This exact file has already been imported and approved previously.');
  }

  let extractionMethod: ExtractedDocumentResult['extractionMethod'] = 'EXCEL_CSV';
  let rawText = '';
  let pageCount = 1;
  let lines: ExtractedImportLine[] = [];
  let meta = {
    vendorName: '',
    vendorGstin: '',
    vendorInvoiceNumber: '',
    invoiceDate: today(),
    poNumber: '',
    documentKind: 'INVOICE' as 'INVOICE' | 'QUOTATION' | 'PURCHASE_ORDER',
    extractedTotal: 0,
    extractedDiscount: 0,
  };
  let bestImageBase64 = '';
  let bestTsvWords: WordBox[] = [];

  if (ext === 'xls' || ext === 'xlsx' || ext === 'csv') {
    onProgress('Parsing spreadsheet rows & detecting columns...', 45);
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array' });
    if (!wb.SheetNames.length) throw new Error('The spreadsheet contains no readable sheets.');
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const matrix = XLSX.utils.sheet_to_json<(string | number)[]>(sheet, { header: 1, defval: '' });
    rawText = matrix.map((r) => r.join('\t')).join('\n');
    meta = extractDocumentMetadata(rawText);

    // Find header row dynamically
    let headerRowIdx = -1;
    let colMap: Record<string, number> = {};
    for (let i = 0; i < Math.min(30, matrix.length); i++) {
      const candidate = mapHeaderColumns(matrix[i].map(String));
      if ('productName' in candidate && ('qty' in candidate || 'purchaseRate' in candidate || 'lineTotal' in candidate)) {
        headerRowIdx = i;
        colMap = candidate;
        break;
      }
    }
    if (headerRowIdx < 0) {
      throw new Error('Could not detect medicine table columns in this spreadsheet.');
    }

    onProgress('Matching medicines & validating rows...', 75);
    for (let i = headerRowIdx + 1; i < matrix.length; i++) {
      const row = matrix[i];
      const pName = colMap.productName !== undefined ? String(row[colMap.productName] ?? '').trim() : '';
      if (!pName || /^(sub\s*total|grand\s*total|total)/i.test(pName)) continue;
      const rawRecord: Record<string, string | number> = {};
      matrix[headerRowIdx].forEach((h, idx) => {
        if (h) rawRecord[String(h)] = row[idx] ?? '';
      });
      lines.push(
        buildValidatedLine(
          rawRecord,
          {
            productName: pName,
            genericName: colMap.genericName !== undefined ? String(row[colMap.genericName] ?? '') : '',
            brandName: colMap.brandName !== undefined ? String(row[colMap.brandName] ?? '') : '',
            strength: colMap.strength !== undefined ? String(row[colMap.strength] ?? '') : '',
            dosageForm: colMap.dosageForm !== undefined ? String(row[colMap.dosageForm] ?? '') : '',
            packing: colMap.packing !== undefined ? String(row[colMap.packing] ?? '') : '',
            sku: colMap.sku !== undefined ? String(row[colMap.sku] ?? '') : '',
            hsnCode: colMap.hsnCode !== undefined ? String(row[colMap.hsnCode] ?? '') : '',
            qty: colMap.qty !== undefined ? toNum(row[colMap.qty]) : 1,
            freeQty: colMap.freeQty !== undefined ? toNum(row[colMap.freeQty]) : 0,
            purchaseRate: colMap.purchaseRate !== undefined ? toNum(row[colMap.purchaseRate]) : 0,
            sellingPrice: colMap.sellingPrice !== undefined ? toNum(row[colMap.sellingPrice]) : 0,
            mrp: colMap.mrp !== undefined ? toNum(row[colMap.mrp]) : 0,
            discount: colMap.discount !== undefined ? toNum(row[colMap.discount]) : 0,
            discountPercent: colMap.discountPercent !== undefined ? toNum(row[colMap.discountPercent]) : 0,
            sgstPercent: colMap.sgstPercent !== undefined ? toNum(row[colMap.sgstPercent]) : 0,
            cgstPercent: colMap.cgstPercent !== undefined ? toNum(row[colMap.cgstPercent]) : 0,
            gstPercent: colMap.gstPercent !== undefined ? toNum(row[colMap.gstPercent], 12) : undefined,
            taxAmount: colMap.taxAmount !== undefined ? toNum(row[colMap.taxAmount]) : 0,
            batchNumber: colMap.batchNumber !== undefined ? String(row[colMap.batchNumber] ?? '') : '',
            mfgDate: colMap.mfgDate !== undefined ? String(row[colMap.mfgDate] ?? '') : '',
            expiryDate: colMap.expiryDate !== undefined ? String(row[colMap.expiryDate] ?? '') : '',
            lineTotal: colMap.lineTotal !== undefined ? toNum(row[colMap.lineTotal]) : 0,
          },
          94,
          medicines,
          variations
        )
      );
    }
  } else if (ext === 'docx') {
    extractionMethod = 'DOCX';
    onProgress('Extracting text & tables from Word document...', 40);
    const buf = await file.arrayBuffer();
    const res = await mammoth.extractRawText({ arrayBuffer: buf });
    rawText = res.value;
    if (!rawText.trim()) throw new Error('The Word document appears to be empty.');
    meta = extractDocumentMetadata(rawText);
    onProgress('Parsing medicine lines...', 75);
    lines = parseTextLinesToItems(rawText, 82, medicines, variations);
  } else if (ext === 'pdf') {
    onProgress('Reading PDF structure...', 25);
    const buf = await file.arrayBuffer();
    let pdfDoc: pdfjsLib.PDFDocumentProxy;
    try {
      pdfDoc = await pdfjsLib.getDocument({ data: buf }).promise;
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.toLowerCase().includes('password')) {
        throw new Error('This PDF is password-protected. Please unlock it before uploading.');
      }
      throw new Error('Corrupted or unreadable PDF file.');
    }

    pageCount = pdfDoc.numPages;
    if (pageCount === 0) throw new Error('The PDF has no pages.');

    const pageTexts: string[] = [];
    for (let p = 1; p <= pageCount; p++) {
      onProgress(`Extracting text from PDF page ${p} of ${pageCount}...`, 25 + Math.round((p / pageCount) * 30));
      const page = await pdfDoc.getPage(p);
      const content = await page.getTextContent();
      const rowsByY = new Map<number, { x: number; str: string }[]>();
      for (const item of content.items) {
        if ('str' in item && item.str.trim()) {
          const y = Math.round(item.transform[5] / 4) * 4;
          const x = item.transform[4];
          const arr = rowsByY.get(y) ?? [];
          arr.push({ x, str: item.str });
          rowsByY.set(y, arr);
        }
      }
      const sortedYs = Array.from(rowsByY.keys()).sort((a, b) => b - a);
      const pageLines = sortedYs.map((y) =>
        (rowsByY.get(y) ?? []).sort((a, b) => a.x - b.x).map((t) => t.str).join('  ')
      );
      pageTexts.push(pageLines.join('\n'));
    }

    rawText = pageTexts.join('\n');

    // If PDF has very little selectable text, fall back to OCR on rendered pages
    if (rawText.replace(/\s/g, '').length < 60) {
      extractionMethod = 'PDF_OCR';
      onProgress('Scanned PDF detected — initializing OCR engine...', 55);
      const worker = await createWorker('eng');
      const ocrTexts: string[] = [];
      try {
        for (let p = 1; p <= pageCount; p++) {
          onProgress(`Running OCR on PDF page ${p} of ${pageCount}...`, 55 + Math.round((p / pageCount) * 30));
          const page = await pdfDoc.getPage(p);
          const viewport = page.getViewport({ scale: 2 });
          const canvas = document.createElement('canvas');
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            await page.render({ canvasContext: ctx, viewport, canvas }).promise;
            const { data } = await worker.recognize(canvas);
            ocrTexts.push(data.text);
          }
        }
      } finally {
        await worker.terminate();
      }
      rawText = ocrTexts.join('\n');
      meta = extractDocumentMetadata(rawText);
      lines = parseTextLinesToItems(rawText, 72, medicines, variations);
    } else {
      extractionMethod = 'PDF_TEXT';
      meta = extractDocumentMetadata(rawText);
      lines = parseTextLinesToItems(rawText, 85, medicines, variations);
    }
  } else {
    // Image OCR (JPG, PNG, TIFF, WEBP) with auto-orientation & contrast preprocessing
    extractionMethod = 'IMAGE_OCR';
    onProgress('Preprocessing image & detecting orientation...', 30);
    const worker = await createWorker('eng');
    try {
      const first = await renderImageToCanvas(file, 0);
      bestImageBase64 = first.jpegBase64;
      const firstRes = await worker.recognize(first.canvas, {}, { tsv: true, text: true });
      const firstRec = reconstructTextFromTsv(firstRes.data.tsv, firstRes.data.text);
      let bestText = firstRec.text;
      bestTsvWords = firstRec.words;
      let bestScore = scoreInvoiceText(bestText, firstRes.data.confidence);

      // If 0° yields weak invoice signals, test 90°, 270°, 180° rotations
      if (bestScore < 100) {
        const angles: Array<90 | 270 | 180> = [90, 270, 180];
        for (let idx = 0; idx < angles.length; idx++) {
          const angle = angles[idx];
          onProgress(`Checking ${angle}° orientation for clearer OCR...`, 40 + idx * 10);
          const rotated = await renderImageToCanvas(file, angle);
          const rotRes = await worker.recognize(rotated.canvas, {}, { tsv: true, text: true });
          const rotRec = reconstructTextFromTsv(rotRes.data.tsv, rotRes.data.text);
          const rotScore = scoreInvoiceText(rotRec.text, rotRes.data.confidence);
          if (rotScore > bestScore) {
            bestScore = rotScore;
            bestText = rotRec.text;
            bestTsvWords = rotRec.words;
            bestImageBase64 = rotated.jpegBase64;
          }
          if (bestScore >= 135) break;
        }
      }
      rawText = bestText;
    } catch {
      throw new Error('Image OCR failed. Ensure the image is clear and readable.');
    } finally {
      await worker.terminate();
    }
    if (!rawText.trim()) throw new Error('No readable text detected in the image.');
    meta = extractDocumentMetadata(rawText);
    onProgress('Parsing extracted OCR text...', 75);
    lines = extractTableLinesFromTsv(bestTsvWords, 76, medicines, variations);
    if (!lines.length) {
      lines = parseTextLinesToItems(rawText, 70, medicines, variations);
    }
  }

  // Optional AI Enhancement if API key is provided (uses Vision when image is available)
  if (aiApiKey.trim() && (rawText.trim() || bestImageBase64)) {
    onProgress('Enhancing extraction with AI document understanding...', 85);
    const aiResult = await tryAiExtraction(rawText, aiApiKey, bestImageBase64 || undefined);
    if (aiResult) {
      extractionMethod = 'HYBRID_AI';
      if (aiResult.vendorName) meta.vendorName = aiResult.vendorName;
      if (aiResult.vendorInvoiceNumber) meta.vendorInvoiceNumber = aiResult.vendorInvoiceNumber;
      if (aiResult.invoiceDate) meta.invoiceDate = normalizeDate(aiResult.invoiceDate) || meta.invoiceDate;
      if (aiResult.poNumber) meta.poNumber = aiResult.poNumber;
      if (typeof aiResult.extractedDiscount === 'number' && aiResult.extractedDiscount > 0) {
        meta.extractedDiscount = roundMoney(aiResult.extractedDiscount);
      }
      if (Array.isArray(aiResult.lines) && aiResult.lines.length > 0) {
        lines = aiResult.lines.map((l) =>
          buildValidatedLine({ ai: JSON.stringify(l) }, l, 88, medicines, variations)
        );
      }
    }
  }

  const extractedSupplier = extractSupplierDetails(rawText, bestTsvWords, meta.vendorName, meta.vendorGstin);
  if (extractedSupplier.companyName && (!meta.vendorName || /party\s*nam/i.test(meta.vendorName))) {
    meta.vendorName = extractedSupplier.companyName;
  }

  onProgress('Matching supplier & checking duplicates...', 95);
  // Match supplier by GSTIN first, then by company/contact name
  let matchedSupplier: Supplier | undefined;
  const gstToMatch = extractedSupplier.gstNumber || meta.vendorGstin;
  if (gstToMatch) {
    matchedSupplier = suppliers.find(
      (s) => s.gst_number.trim().toUpperCase() === gstToMatch.toUpperCase()
    );
  }
  if (!matchedSupplier && meta.vendorName) {
    const vLower = meta.vendorName.toLowerCase();
    matchedSupplier = suppliers.find(
      (s) =>
        s.company_name.toLowerCase().includes(vLower) ||
        vLower.includes(s.company_name.toLowerCase()) ||
        s.name.toLowerCase().includes(vLower)
    );
  }

  // Duplicate invoice detection
  if (meta.vendorInvoiceNumber) {
    const existingPurchases = await db.purchases.toArray();
    const dup = existingPurchases.find(
      (p) =>
        (p.vendor_invoice_number ?? '').toLowerCase() === meta.vendorInvoiceNumber.toLowerCase() &&
        (!matchedSupplier || p.supplier_id === matchedSupplier.id)
    );
    if (dup) {
      docWarnings.push(`Duplicate invoice detected: Vendor invoice "${meta.vendorInvoiceNumber}" already exists (${dup.invoice_number}).`);
    }
  }

  if (meta.documentKind !== 'INVOICE') {
    docWarnings.push(`Detected document type is ${meta.documentKind}. Quotations and Purchase Orders do NOT update warehouse stock.`);
  }

  if (!lines.length) {
    docWarnings.push('No structured line items were auto-detected. You can add or correct lines manually in the preview table.');
  }

  onProgress('Ready for administrator review', 100);

  return {
    fileName: file.name,
    fileHash,
    fileSize: file.size,
    mimeType: file.type || 'application/octet-stream',
    extractionMethod,
    documentKind: meta.documentKind,
    vendorName: meta.vendorName,
    matchedSupplierId: matchedSupplier?.id ?? null,
    extractedSupplier,
    vendorInvoiceNumber: meta.vendorInvoiceNumber,
    invoiceDate: meta.invoiceDate,
    poNumber: meta.poNumber,
    extractedTotal: meta.extractedTotal,
    extractedDiscount: meta.extractedDiscount,
    rawText,
    pageCount,
    lines,
    documentWarnings: docWarnings,
  };
}
