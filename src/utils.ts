export const currency = (amount: number) => new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
}).format(Number.isFinite(amount) ? amount : 0);

export const roundMoney = (amount: number) => Math.round((amount + Number.EPSILON) * 100) / 100;

export const today = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

export const dateAfterDays = (days: number) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

export const invoiceNumber = (prefix: string) =>
  `${prefix}-${today().replaceAll('-', '')}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

export const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char] ?? char));

export const downloadJson = (filename: string, value: unknown) => {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
};

export const downloadBlob = (filename: string, blob: Blob) => {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
};

export const formatDate = (dateStr: string) => {
  if (!dateStr) return '—';
  const date = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(date.getTime())) return dateStr;
  return new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }).format(date);
};

export const splitGst = (gstPercent: number, taxableValue: number) => {
  const halfRate = roundMoney(gstPercent / 2);
  const cgst = roundMoney(taxableValue * halfRate / 100);
  const sgst = roundMoney(taxableValue * halfRate / 100);
  return { cgst, sgst, cgstRate: halfRate, sgstRate: halfRate, total: roundMoney(cgst + sgst) };
};

export interface BusinessProfile {
  name: string;
  address: string;
  phone: string;
  gstin: string;
  license: string;
  footer: string;
}

export const getBusinessProfile = (): BusinessProfile => {
  const defaults: BusinessProfile = {
    name: 'MASS DRUGS SUPPLIER',
    address: '18/9, Thiruvalluvar Street,\nAriyappampalayam, Sathyamangalam - 638 402',
    phone: '81229 39594, 88834 17774',
    gstin: '33BSLPS7412L1ZA',
    license: 'TN/EDE/20B/00602, TN/EDE/21B/00602',
    footer: 'E&OE • Subject to Sathyamangalam Jurisdiction • Check Batch No. on delivery.',
  };
  const saved = localStorage.getItem('medledger.company-profile');
  if (!saved) return defaults;
  try { return { ...defaults, ...JSON.parse(saved) as Partial<BusinessProfile> }; }
  catch { return defaults; }
};

export function numberToWords(num: number): string {
  if (!Number.isFinite(num) || num <= 0) return 'Zero Only';
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const convertBelowThousand = (n: number): string => {
    if (n === 0) return '';
    if (n < 20) return ones[n];
    if (n < 100) return tens[Math.floor(n / 10)] + (n % 10 ? ' ' + ones[n % 10] : '');
    return ones[Math.floor(n / 100)] + ' Hundred' + (n % 100 ? ' ' + convertBelowThousand(n % 100) : '');
  };

  const whole = Math.floor(num);
  const paise = Math.round((num - whole) * 100);

  let result = '';
  let rem = whole;
  if (rem >= 10000000) {
    result += convertBelowThousand(Math.floor(rem / 10000000)) + ' Crore ';
    rem %= 10000000;
  }
  if (rem >= 100000) {
    result += convertBelowThousand(Math.floor(rem / 100000)) + ' Lakh ';
    rem %= 100000;
  }
  if (rem >= 1000) {
    result += convertBelowThousand(Math.floor(rem / 1000)) + ' Thousand ';
    rem %= 1000;
  }
  if (rem > 0) {
    result += convertBelowThousand(rem);
  }
  result = result.trim();
  if (paise > 0) {
    result += (result ? ' and ' : '') + convertBelowThousand(paise) + ' Paise';
  }
  return (result || 'Zero') + ' Only';
}

export interface BillingSettings {
  invoice_prefix: string;
  document_title: string;
  billed_to_label: string;
  dl_no_1: string;
  dl_no_2: string;
  goods_through_default: string;
  blank_rows_count: number;
  show_logo_on_bill: boolean;
  show_mrp_column: boolean;
  show_batch_column: boolean;
  show_hsn_column: boolean;
  show_discount_column: boolean;
  gst_display: 'combined' | 'split';
  print_header_text: string;
  print_footer_text: string;
  footer_line_1: string;
  footer_line_2: string;
  signatory_text: string;
  paper_size: 'A4' | 'A5' | 'thermal';
  show_bank_details: boolean;
  default_payment_terms: string;
  state_code: string;
}

export const defaultBillingSettings: BillingSettings = {
  invoice_prefix: 'INV',
  document_title: 'TAX INVOICE',
  billed_to_label: 'Billed To :',
  dl_no_1: 'TN/EDE/20B/00602',
  dl_no_2: 'TN/EDE/21B/00602',
  goods_through_default: 'Direct',
  blank_rows_count: 12,
  show_logo_on_bill: true,
  show_mrp_column: true,
  show_batch_column: true,
  show_hsn_column: true,
  show_discount_column: true,
  gst_display: 'split',
  print_header_text: '',
  print_footer_text: '',
  footer_line_1: 'E&OE • Subject to Sathyamangalam Jurisdiction • Check Batch No. on delivery.',
  footer_line_2: '• Cash payment without receipt will not be accepted. ** Indicates goods supplied.',
  signatory_text: 'For Mass Drugs Supplier',
  paper_size: 'A4',
  show_bank_details: false,
  default_payment_terms: 'Due on receipt',
  state_code: '',
};

export const getBillingSettings = (): BillingSettings => {
  const saved = localStorage.getItem('medledger.billing-settings');
  if (!saved) return defaultBillingSettings;
  try { return { ...defaultBillingSettings, ...JSON.parse(saved) as Partial<BillingSettings> }; }
  catch { return defaultBillingSettings; }
};

export const saveBillingSettings = (settings: BillingSettings) => {
  localStorage.setItem('medledger.billing-settings', JSON.stringify(settings));
};
