import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  type BusinessProfile,
  type BillingSettings,
  currency,
  getBillingSettings,
  getBusinessProfile,
  numberToWords,
  roundMoney,
} from './utils';

export interface InvoiceLine {
  name: string;
  batch: string;
  expDate?: string;
  mfr?: string;
  hsn: string;
  pack?: string;
  qty: number;
  freeQty: number;
  rate: number;
  mrp: number;
  discount: number;
  gstPercent: number;
  amount: number;
}

export interface InvoiceData {
  invoiceNumber: string;
  date: string;
  dueDate?: string;
  paymentTerms?: string;
  goodsThrough?: string;
  customerName: string;
  customerAddress: string;
  customerGstin: string;
  customerLicense: string;
  lines: InvoiceLine[];
  subtotal: number;
  gstAmount: number;
  discount: number;
  total: number;
  amountPaid: number;
  paymentMethod: string;
}

function addHeader(doc: jsPDF, business: BusinessProfile, _settings: BillingSettings, title: string) {
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.text(business.name || 'MASS DRUGS SUPPLIER', 14, 20);
  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  const details = [
    business.address.replaceAll('\n', ', '),
    business.phone,
    business.gstin ? `GSTIN: ${business.gstin}` : '',
    business.license ? `Drug Lic: ${business.license}` : '',
  ].filter(Boolean);
  if (details.length) doc.text(details.join(' | '), 14, 27);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text(title, pageWidth - 14, 20, { align: 'right' });
  doc.setDrawColor(21, 123, 88);
  doc.setLineWidth(0.5);
  doc.line(14, 32, pageWidth - 14, 32);
  return 36;
}

let cachedLogoDataUrl: string | null = null;

async function getLogoPngDataUrl(): Promise<string | null> {
  if (cachedLogoDataUrl) return cachedLogoDataUrl;
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Logo load failed'));
      img.src = './logo.svg';
    });
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 320;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, 320, 320);
    cachedLogoDataUrl = canvas.toDataURL('image/png');
    return cachedLogoDataUrl;
  } catch {
    return null;
  }
}

export async function generateSaleInvoicePDF(data: InvoiceData, isEmptyTemplate = false): Promise<jsPDF> {
  const business = getBusinessProfile();
  const billing = getBillingSettings();
  const logoDataUrl = billing.show_logo_on_bill ? await getLogoPngDataUrl() : null;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: billing.paper_size === 'A5' ? 'a5' : 'a4' });

  const margin = 10;
  const pageW = doc.internal.pageSize.getWidth(); // 297mm
  const pageH = doc.internal.pageSize.getHeight(); // 210mm
  const contentW = pageW - margin * 2; // 277mm

  const x0 = margin;
  const xCol1End = x0 + 105;
  const xCol2End = x0 + 215;
  const xRight = x0 + contentW;

  const yTop = margin;
  const headerH = 38;
  const yHeaderEnd = yTop + headerH;

  doc.setDrawColor(0, 0, 0);
  doc.setTextColor(0, 0, 0);
  doc.setLineWidth(0.3);

  // Outer header box & vertical dividers
  doc.rect(x0, yTop, contentW, headerH);
  doc.line(xCol1End, yTop, xCol1End, yHeaderEnd);
  doc.line(xCol2End, yTop, xCol2End, yHeaderEnd);

  // --- Left Box: Supplier Info + Logo ---
  doc.setFontSize(7.5);
  doc.setFont('helvetica', 'bold');
  doc.text(`GSTIN : ${business.gstin || '—'}`, x0 + 2, yTop + 4.5);

  const textX = logoDataUrl ? x0 + 25 : x0 + 2;
  if (logoDataUrl) {
    doc.addImage(logoDataUrl, 'PNG', x0 + 2, yTop + 7.5, 21, 21);
  }

  doc.setFontSize(12);
  doc.text((business.name || 'MASS DRUGS SUPPLIER').toUpperCase(), textX, yTop + 11.5);

  doc.setFontSize(7.5);
  doc.setFont('helvetica', 'normal');
  const addrLines = (business.address || '').split('\n').filter(Boolean);
  let leftY = yTop + 16;
  for (const line of addrLines.slice(0, 2)) {
    doc.text(line, textX, leftY);
    leftY += 4;
  }
  if (business.phone) {
    doc.text(`Mobile : ${business.phone}`, textX, leftY);
    leftY += 4;
  }
  const dl1 = billing.dl_no_1 || business.license.split(',')[0]?.trim() || '';
  const dl2 = billing.dl_no_2 || business.license.split(',')[1]?.trim() || '';
  if (dl1 || dl2) {
    doc.text(`D.L.No. : ${dl1}`, textX, leftY);
    if (dl2) {
      doc.text(dl2, textX + 12.5, leftY + 3.6);
    }
  }

  // --- Middle Box: Billed To ---
  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.text(billing.billed_to_label || 'Billed To :', xCol1End + 2, yTop + 5);

  if (!isEmptyTemplate) {
    doc.setFontSize(9.5);
    doc.text(data.customerName || 'Customer', xCol1End + 2, yTop + 10.5);
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'normal');
    if (data.customerAddress) {
      const wrapped = doc.splitTextToSize(data.customerAddress, 104) as string[];
      doc.text(wrapped.slice(0, 3), xCol1End + 2, yTop + 15);
    }
  } else {
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'normal');
  }
  doc.text(`D.L.No. : ${isEmptyTemplate ? '' : (data.customerLicense || '')}`, xCol1End + 2, yHeaderEnd - 6);
  doc.text(`GSTIN   : ${isEmptyTemplate ? '' : (data.customerGstin || '')}`, xCol1End + 2, yHeaderEnd - 2);

  // --- Right Box: TAX INVOICE + Meta ---
  const titleBandH = 8;
  doc.line(xCol2End, yTop + titleBandH, xRight, yTop + titleBandH);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text(billing.document_title || 'TAX INVOICE', xCol2End + (xRight - xCol2End) / 2, yTop + 5.7, { align: 'center' });

  doc.setFontSize(8);
  const metaRows: [string, string][] = [
    ['Inv. No.', isEmptyTemplate ? '' : data.invoiceNumber],
    ['Terms', isEmptyTemplate ? '' : (data.paymentTerms || billing.default_payment_terms || 'Due on receipt')],
    ['Date', isEmptyTemplate ? '' : data.date],
    ['Due Date', isEmptyTemplate ? '' : (data.dueDate || data.date)],
  ];
  let metaY = yTop + titleBandH + 5.5;
  for (const [label, val] of metaRows) {
    doc.setFont('helvetica', 'bold');
    doc.text(label, xCol2End + 2, metaY);
    doc.text(':', xCol2End + 17, metaY);
    doc.setFont('helvetica', 'normal');
    doc.text(val, xCol2End + 20, metaY);
    metaY += 6;
  }

  // --- Items Table ---
  const rowsData = isEmptyTemplate
    ? []
    : data.lines.map((line) => {
        const cgstPct = roundMoney(line.gstPercent / 2);
        const sgstPct = roundMoney(line.gstPercent / 2);
        const taxable = roundMoney(line.qty * line.rate);
        return [
          line.mrp ? line.mrp.toFixed(2) : '',
          line.batch || '',
          line.expDate || '',
          line.name,
          line.mfr || '',
          line.hsn || '',
          line.pack || '',
          String(line.qty),
          line.freeQty > 0 ? String(line.freeQty) : '',
          line.rate.toFixed(2),
          `${cgstPct}%`,
          `${sgstPct}%`,
          taxable.toFixed(2),
        ];
      });

  const minRows = Math.max(6, Math.min(20, billing.blank_rows_count || 12));
  while (rowsData.length < minRows) {
    rowsData.push(['', '', '', '', '', '', '', '', '', '', '', '', '']);
  }

  autoTable(doc, {
    startY: yHeaderEnd,
    head: [[
      'MRP', 'Batch', 'Exp.Dt.', 'Product Name', 'MFR', 'HSN No.',
      'Pack', 'Qty', 'F/R', 'Rate', 'CGST %', 'SGST %', 'Amount',
    ]],
    body: rowsData,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.5,
      textColor: [0, 0, 0],
      lineColor: [0, 0, 0],
      lineWidth: 0.2,
      cellPadding: { top: 1.5, bottom: 1.5, left: 1.5, right: 1.5 },
      minCellHeight: 6.2,
    },
    headStyles: {
      fillColor: [242, 243, 245],
      textColor: [0, 0, 0],
      fontStyle: 'bold',
      fontSize: 7.5,
      halign: 'center',
    },
    columnStyles: {
      0: { cellWidth: 16, halign: 'right' },
      1: { cellWidth: 22 },
      2: { cellWidth: 17, halign: 'center' },
      3: { cellWidth: 66 },
      4: { cellWidth: 18 },
      5: { cellWidth: 19 },
      6: { cellWidth: 14, halign: 'center' },
      7: { cellWidth: 13, halign: 'right' },
      8: { cellWidth: 12, halign: 'right' },
      9: { cellWidth: 18, halign: 'right' },
      10: { cellWidth: 15, halign: 'right' },
      11: { cellWidth: 15, halign: 'right' },
      12: { cellWidth: 32, halign: 'right' },
    },
    margin: { left: margin, right: margin },
  });

  // @ts-expect-error jspdf-autotable extends doc
  const yTableEnd: number = doc.lastAutoTable.finalY;
  const summaryH = 34;
  const ySummaryEnd = Math.min(pageH - 18, yTableEnd + summaryH);
  const actualSummaryH = ySummaryEnd - yTableEnd;

  // --- Bottom Summary Box ---
  const xWordsEnd = x0 + 145;
  const xStatsEnd = x0 + 210;
  doc.rect(x0, yTableEnd, contentW, actualSummaryH);
  doc.line(xWordsEnd, yTableEnd, xWordsEnd, ySummaryEnd);
  doc.line(xStatsEnd, yTableEnd, xStatsEnd, ySummaryEnd);

  // Left: Rupees in words
  const roundedTotal = Math.round(data.total);
  const roundOff = roundMoney(roundedTotal - data.total);
  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.text('Rupees', x0 + 2, yTableEnd + actualSummaryH - 12);
  if (!isEmptyTemplate) {
    const words = numberToWords(roundedTotal);
    doc.setFont('helvetica', 'normal');
    const wordLines = doc.splitTextToSize(words, 124) as string[];
    doc.text(wordLines.slice(0, 2), x0 + 16, yTableEnd + actualSummaryH - 12);
  } else {
    doc.setDrawColor(140, 140, 140);
    doc.line(x0 + 16, yTableEnd + actualSummaryH - 12, xWordsEnd - 4, yTableEnd + actualSummaryH - 12);
    doc.line(x0 + 16, yTableEnd + actualSummaryH - 5, xWordsEnd - 4, yTableEnd + actualSummaryH - 5);
    doc.setDrawColor(0, 0, 0);
  }

  // Middle: Total Items, Total Qty, Goods through
  const totalQty = data.lines.reduce((s, l) => s + l.qty + l.freeQty, 0);
  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.text(`Total Items :  ${isEmptyTemplate ? '' : data.lines.length}`, xWordsEnd + 3, yTableEnd + 7);
  doc.text(`Total Qty.  :  ${isEmptyTemplate ? '' : totalQty}`, xWordsEnd + 3, yTableEnd + 14);
  doc.text(`Goods through :  ${isEmptyTemplate ? '' : (data.goodsThrough || billing.goods_through_default || 'Direct')}`, xWordsEnd + 3, yTableEnd + 21);

  // Right: Sub Total, CGST, SGST, Round off, Grand Total
  const cgstAmt = roundMoney(data.gstAmount / 2);
  const sgstAmt = roundMoney(data.gstAmount / 2);
  const rowH = actualSummaryH / 5;
  const summaryRows: [string, string, boolean][] = [
    ['Sub Total', isEmptyTemplate ? '' : data.subtotal.toFixed(2), false],
    ['Add : CGST', isEmptyTemplate ? '%' : cgstAmt.toFixed(2), false],
    ['Add : SGST', isEmptyTemplate ? '%' : sgstAmt.toFixed(2), false],
    ['Round off', isEmptyTemplate ? '' : (roundOff >= 0 ? `+${roundOff.toFixed(2)}` : roundOff.toFixed(2)), false],
    ['Grand Total', isEmptyTemplate ? '' : roundedTotal.toFixed(2), true],
  ];

  const xLabelEnd = xStatsEnd + 35;
  doc.line(xLabelEnd, yTableEnd, xLabelEnd, ySummaryEnd);

  summaryRows.forEach(([label, val, bold], idx) => {
    const ry = yTableEnd + rowH * idx;
    if (idx > 0) doc.line(xStatsEnd, ry, xRight, ry);
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(bold ? 9 : 8);
    doc.text(label, xStatsEnd + 2, ry + rowH - 2);
    doc.text(val, xRight - 2, ry + rowH - 2, { align: 'right' });
  });

  // --- Footer ---
  const yFooter = ySummaryEnd + 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(billing.footer_line_1 || 'E&OE • Subject to Sathyamangalam Jurisdiction • Check Batch No. on delivery.', x0, yFooter);
  doc.text(billing.footer_line_2 || '• Cash payment without receipt will not be accepted. ** Indicates goods supplied.', x0, yFooter + 4);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(billing.signatory_text || `For ${business.name || 'Mass Drugs Supplier'}`, xRight - 2, yFooter + 3, { align: 'right' });

  return doc;
}

export async function generateEmptyBillPDF(): Promise<jsPDF> {
  return generateSaleInvoicePDF(
    {
      invoiceNumber: '',
      date: '',
      customerName: '',
      customerAddress: '',
      customerGstin: '',
      customerLicense: '',
      lines: [],
      subtotal: 0,
      gstAmount: 0,
      discount: 0,
      total: 0,
      amountPaid: 0,
      paymentMethod: '',
    },
    true
  );
}

export function generatePaymentReceiptPDF(data: {
  receiptType: 'SALE' | 'PURCHASE';
  invoiceNumber: string;
  partyName: string;
  date: string;
  amount: number;
  method: string;
  note: string;
  balanceAfter: number;
}): jsPDF {
  const business = getBusinessProfile();
  const settings = getBillingSettings();
  const doc = new jsPDF({ unit: 'mm', format: 'a5' });
  let y = addHeader(doc, business, settings, 'PAYMENT RECEIPT');

  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  const lines: [string, string][] = [
    ['Receipt Type', data.receiptType === 'SALE' ? 'Customer Payment Received' : 'Supplier Payment Made'],
    ['Party', data.partyName],
    ['Invoice Ref', data.invoiceNumber],
    ['Date', data.date],
    ['Amount', currency(data.amount)],
    ['Method', data.method],
  ];
  if (data.note) lines.push(['Note', data.note]);
  lines.push(['Balance After Payment', currency(data.balanceAfter)]);

  for (const [label, value] of lines) {
    doc.setFont('helvetica', 'bold');
    doc.text(label + ':', 14, y);
    doc.setFont('helvetica', 'normal');
    doc.text(value, 55, y);
    y += 7;
  }

  y += 10;
  doc.setFontSize(8);
  doc.text(business.footer || 'Thank you for your business.', 14, y);

  return doc;
}

export function generateQuotationPDF(data: {
  quotationNumber: string;
  date: string;
  validUntil: string;
  customerName: string;
  customerAddress: string;
  customerGstin: string;
  lines: { name: string; qty: number; rate: number; gstPercent: number; amount: number }[];
  subtotal: number;
  gstAmount: number;
  discount: number;
  total: number;
  notes: string;
}): jsPDF {
  const business = getBusinessProfile();
  const settings = getBillingSettings();
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  let y = addHeader(doc, business, settings, 'QUOTATION');

  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.text('QUOTED TO', 14, y);
  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(data.customerName, 14, y);
  doc.setFontSize(8);
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.text(`Quotation: ${data.quotationNumber}`, pageWidth - 14 - 60, y);
  y += 4;
  if (data.customerAddress) { doc.text(data.customerAddress, 14, y); }
  doc.text(`Date: ${data.date}`, pageWidth - 14 - 60, y);
  y += 4;
  if (data.customerGstin) { doc.text(`GSTIN: ${data.customerGstin}`, 14, y); }
  doc.text(`Valid Until: ${data.validUntil}`, pageWidth - 14 - 60, y);
  y += 8;

  autoTable(doc, {
    startY: y,
    head: [['#', 'Item', 'Qty', 'Rate', 'GST', 'Amount']],
    body: data.lines.map((line, i) => [
      i + 1, line.name, line.qty,
      currency(line.rate), `${line.gstPercent}%`, currency(line.amount),
    ]),
    theme: 'grid',
    headStyles: { fillColor: [21, 123, 88], fontSize: 8, fontStyle: 'bold' },
    bodyStyles: { fontSize: 8 },
    styles: { cellPadding: 2 },
    margin: { left: 14, right: 14 },
  });

  // @ts-expect-error jspdf-autotable extends doc
  y = doc.lastAutoTable.finalY + 8;
  const totalsX = pageWidth - 14 - 70;
  doc.setFontSize(9);
  const totals: [string, string][] = [
    ['Subtotal', currency(data.subtotal)],
    ['GST', currency(data.gstAmount)],
  ];
  if (data.discount > 0) totals.push(['Discount', `- ${currency(data.discount)}`]);
  totals.push(['Total', currency(data.total)]);

  for (const [label, value] of totals) {
    doc.setFont('helvetica', label === 'Total' ? 'bold' : 'normal');
    doc.text(label, totalsX, y);
    doc.text(value, pageWidth - 14, y, { align: 'right' });
    y += 5;
  }

  if (data.notes) {
    y += 6;
    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.text('Notes:', 14, y);
    y += 4;
    doc.setFont('helvetica', 'normal');
    doc.text(data.notes, 14, y);
  }

  y += 10;
  doc.setDrawColor(200, 200, 200);
  doc.line(14, y, pageWidth - 14, y);
  y += 6;
  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.text('This quotation is valid until the date mentioned above.', 14, y);

  return doc;
}

export function generateVendorReturnMemoPDF(data: {
  returnNumber: string;
  returnType: 'SALES_RETURN' | 'PURCHASE_RETURN';
  date: string;
  referenceInvoice: string;
  partyName: string;
  partyAddress: string;
  partyGstin: string;
  medicineName: string;
  batchNumber: string;
  expiryDate: string;
  qty: number;
  condition: string;
  reason: string;
  amount: number;
  status: string;
}): jsPDF {
  const business = getBusinessProfile();
  const settings = getBillingSettings();
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const title = data.returnType === 'PURCHASE_RETURN' ? 'VENDOR RETURN MEMO (VRM)' : 'SALES RETURN / CREDIT NOTE';
  let y = addHeader(doc, business, settings, title);

  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.text(data.returnType === 'PURCHASE_RETURN' ? 'SUPPLIER / VENDOR:' : 'CUSTOMER:', 14, y);
  doc.text(`MEMO NO: ${data.returnNumber}`, pageWidth - 14, y, { align: 'right' });
  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(data.partyName, 14, y);
  doc.setFontSize(8.5);
  doc.text(`Date: ${data.date}`, pageWidth - 14, y, { align: 'right' });
  y += 4.5;
  if (data.partyAddress) { doc.text(data.partyAddress, 14, y); }
  doc.text(`Ref. Invoice: ${data.referenceInvoice || '—'}`, pageWidth - 14, y, { align: 'right' });
  y += 4.5;
  if (data.partyGstin) { doc.text(`GSTIN: ${data.partyGstin}`, 14, y); }
  doc.text(`Status: ${data.status}`, pageWidth - 14, y, { align: 'right' });
  y += 8;

  autoTable(doc, {
    startY: y,
    head: [['Medicine', 'Batch No.', 'Expiry', 'Condition', 'Qty', 'Reason', 'Amount']],
    body: [[
      data.medicineName,
      data.batchNumber,
      data.expiryDate || '—',
      data.condition,
      String(data.qty),
      data.reason,
      currency(data.amount),
    ]],
    theme: 'grid',
    headStyles: { fillColor: [21, 123, 88], fontSize: 8, fontStyle: 'bold' },
    bodyStyles: { fontSize: 8 },
    margin: { left: 14, right: 14 },
  });

  // @ts-expect-error jspdf-autotable extends doc
  y = doc.lastAutoTable.finalY + 14;
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text(`Total Return Value: ${currency(data.amount)}`, pageWidth - 14, y, { align: 'right' });
  y += 16;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text('Receiver Signature', 14, y);
  doc.text(`For ${business.name || 'MASS DRUGS SUPPLIER'}`, pageWidth - 14, y, { align: 'right' });

  return doc;
}

export function generatePurchaseReceiptPDF(data: {
  invoiceNumber: string;
  vendorInvoiceNumber?: string;
  date: string;
  supplierName: string;
  supplierAddress: string;
  supplierGstin: string;
  lines: {
    name: string;
    batch: string;
    expiry: string;
    qty: number;
    freeQty: number;
    rate: number;
    mrp: number;
    gstPercent: number;
    total: number;
  }[];
  gstAmount: number;
  discount: number;
  otherCharges: number;
  totalAmount: number;
  amountPaid: number;
}): jsPDF {
  const business = getBusinessProfile();
  const settings = getBillingSettings();
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  let y = addHeader(doc, business, settings, 'VENDOR RECEIPT MEMO (VRM)');

  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.text('RECEIVED FROM SUPPLIER:', 14, y);
  doc.text(`RECEIPT NO: ${data.invoiceNumber}`, pageWidth - 14, y, { align: 'right' });
  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(data.supplierName, 14, y);
  doc.setFontSize(8.5);
  doc.text(`Date: ${data.date}`, pageWidth - 14, y, { align: 'right' });
  y += 4.5;
  if (data.supplierAddress) { doc.text(data.supplierAddress, 14, y); }
  if (data.vendorInvoiceNumber) doc.text(`Vendor Inv: ${data.vendorInvoiceNumber}`, pageWidth - 14, y, { align: 'right' });
  y += 4.5;
  if (data.supplierGstin) { doc.text(`GSTIN: ${data.supplierGstin}`, 14, y); }
  y += 7;

  autoTable(doc, {
    startY: y,
    head: [['#', 'Medicine', 'Batch', 'Expiry', 'Qty', 'Free', 'Rate', 'MRP', 'GST', 'Total']],
    body: data.lines.map((l, idx) => [
      idx + 1,
      l.name,
      l.batch,
      l.expiry || '—',
      String(l.qty),
      String(l.freeQty),
      currency(l.rate),
      currency(l.mrp),
      `${l.gstPercent}%`,
      currency(l.total),
    ]),
    theme: 'grid',
    headStyles: { fillColor: [21, 123, 88], fontSize: 7.5, fontStyle: 'bold' },
    bodyStyles: { fontSize: 7.5 },
    margin: { left: 14, right: 14 },
  });

  // @ts-expect-error jspdf-autotable extends doc
  y = doc.lastAutoTable.finalY + 8;
  const totalsX = pageWidth - 14 - 70;
  doc.setFontSize(9);
  const rows: [string, string][] = [
    ['GST Total', currency(data.gstAmount)],
    ['Discount', `- ${currency(data.discount)}`],
    ['Other Charges', currency(data.otherCharges)],
    ['Total Amount', currency(data.totalAmount)],
    ['Amount Paid', currency(data.amountPaid)],
    ['Balance Due', currency(roundMoney(Math.max(0, data.totalAmount - data.amountPaid)))],
  ];
  for (const [label, val] of rows) {
    doc.setFont('helvetica', label === 'Total Amount' ? 'bold' : 'normal');
    doc.text(label, totalsX, y);
    doc.text(val, pageWidth - 14, y, { align: 'right' });
    y += 5;
  }

  return doc;
}
