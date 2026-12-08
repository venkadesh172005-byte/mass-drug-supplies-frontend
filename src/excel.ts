import * as XLSX from 'xlsx';
import { roundMoney, splitGst } from './utils';

export interface AuditorSaleRow {
  billNo: string;
  invoiceDate: string; // YYYY-MM-DD
  customerGstin: string;
  receiverName: string;
  cancelled?: boolean;
  items: { gstPercent: number; taxableValue: number; total: number }[];
}

function formatAuditorDate(isoDate: string): string {
  if (!isoDate) return '';
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return isoDate;
  return `${m[3]}.${m[2]}.${m[1].slice(2)}`;
}

export function buildAuditorRows(sales: AuditorSaleRow[]): (string | number)[][] {
  const header = [
    'Bill No.',
    'Invoice date',
    'GSTIN/UIN of Recipient',
    'Receiver Name',
    'GST %',
    'Taxable Value',
    'CGST',
    'SGST',
    'Invoice Value',
  ];
  const rows: (string | number)[][] = [header];

  const sorted = [...sales].sort((a, b) => a.invoiceDate.localeCompare(b.invoiceDate) || a.billNo.localeCompare(b.billNo));

  for (const sale of sorted) {
    const dateStr = formatAuditorDate(sale.invoiceDate);

    if (sale.cancelled) {
      rows.push([sale.billNo, dateStr, 'cancelled', '', '', 0, 0, 0, 0]);
      continue;
    }

    // Group items by GST percentage and sort ascending (0, 5, 12, 18...)
    const gstGroups = new Map<number, { taxable: number }>();
    for (const item of sale.items) {
      const existing = gstGroups.get(item.gstPercent) ?? { taxable: 0 };
      existing.taxable = roundMoney(existing.taxable + item.taxableValue);
      gstGroups.set(item.gstPercent, existing);
    }

    const slabs = Array.from(gstGroups.entries()).sort((a, b) => a[0] - b[0]);
    if (!slabs.length) {
      rows.push([sale.billNo, dateStr, sale.customerGstin || '', sale.receiverName, 0, 0, 0, 0, 0]);
      continue;
    }

    slabs.forEach(([gstPercent, values], idx) => {
      const halfRate = gstPercent / 2;
      const cgst = Number((values.taxable * halfRate / 100).toFixed(5));
      const sgst = Number((values.taxable * halfRate / 100).toFixed(5));
      const invoiceValue = Number((values.taxable + cgst + sgst).toFixed(5));

      rows.push([
        idx === 0 ? sale.billNo : '',
        idx === 0 ? dateStr : '',
        idx === 0 ? (sale.customerGstin || '') : '',
        idx === 0 ? sale.receiverName : '',
        gstPercent,
        values.taxable,
        cgst,
        sgst,
        invoiceValue,
      ]);
    });
  }

  return rows;
}

export function generateGstSalesExcel(sales: AuditorSaleRow[], _fromDate: string, _toDate: string): Blob {
  const aoa = buildAuditorRows(sales);
  const workbook = XLSX.utils.book_new();

  const salesSheet = XLSX.utils.aoa_to_sheet(aoa);
  salesSheet['!cols'] = [
    { wch: 16 }, // Bill No.
    { wch: 13 }, // Invoice date
    { wch: 22 }, // GSTIN/UIN of Recipient
    { wch: 32 }, // Receiver Name
    { wch: 8 },  // GST %
    { wch: 15 }, // Taxable Value
    { wch: 13 }, // CGST
    { wch: 13 }, // SGST
    { wch: 15 }, // Invoice Value
  ];
  XLSX.utils.book_append_sheet(workbook, salesSheet, 'Auditor Sales Report');

  // GST Summary sheet
  const gstSummary = new Map<number, { taxable: number; cgst: number; sgst: number; total: number }>();
  for (let i = 1; i < aoa.length; i++) {
    const r = aoa[i];
    if (r[4] === '' || r[4] == null) continue;
    const pct = Number(r[4]);
    const existing = gstSummary.get(pct) ?? { taxable: 0, cgst: 0, sgst: 0, total: 0 };
    existing.taxable = roundMoney(existing.taxable + Number(r[5]));
    existing.cgst = roundMoney(existing.cgst + Number(r[6]));
    existing.sgst = roundMoney(existing.sgst + Number(r[7]));
    existing.total = roundMoney(existing.total + Number(r[8]));
    gstSummary.set(pct, existing);
  }
  const summaryRows = Array.from(gstSummary.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([pct, v]) => ({
      'GST %': pct,
      'Taxable Value': v.taxable,
      'CGST': v.cgst,
      'SGST': v.sgst,
      'Total Tax': roundMoney(v.cgst + v.sgst),
      'Invoice Value': v.total,
    }));
  const summarySheet = XLSX.utils.json_to_sheet(summaryRows);
  summarySheet['!cols'] = [{ wch: 10 }, { wch: 15 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 15 }];
  XLSX.utils.book_append_sheet(workbook, summarySheet, 'GST Summary');

  const arrayBuffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
  return new Blob([arrayBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

export function generateAuditorCsv(sales: AuditorSaleRow[]): Blob {
  const aoa = buildAuditorRows(sales);
  const csv = aoa
    .map((row) =>
      row
        .map((cell) => {
          const str = String(cell ?? '');
          return str.includes(',') || str.includes('"') || str.includes('\n')
            ? `"${str.replaceAll('"', '""')}"`
            : str;
        })
        .join(',')
    )
    .join('\r\n');
  return new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
}

interface PurchaseRow {
  purchaseDate: string;
  invoiceNumber: string;
  supplierName: string;
  supplierGstin: string;
  items: { gstPercent: number; taxableValue: number; total: number }[];
}

export function generateGstPurchasesExcel(purchases: PurchaseRow[], _fromDate: string, _toDate: string): Blob {
  const rows: Record<string, string | number>[] = [];

  for (const purchase of purchases) {
    const gstGroups = new Map<number, { taxable: number; total: number }>();
    for (const item of purchase.items) {
      const existing = gstGroups.get(item.gstPercent) ?? { taxable: 0, total: 0 };
      existing.taxable = roundMoney(existing.taxable + item.taxableValue);
      existing.total = roundMoney(existing.total + item.total);
      gstGroups.set(item.gstPercent, existing);
    }

    for (const [gstPercent, values] of gstGroups) {
      const gst = splitGst(gstPercent, values.taxable);
      rows.push({
        'Purchase Date': purchase.purchaseDate,
        'Invoice Number': purchase.invoiceNumber,
        'Supplier Name': purchase.supplierName,
        'GSTIN': purchase.supplierGstin || '',
        'GST %': gstPercent,
        'Taxable Value': values.taxable,
        'CGST': gst.cgst,
        'SGST': gst.sgst,
        'Invoice Value': values.total,
      });
    }
  }

  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.json_to_sheet(rows);
  sheet['!cols'] = [
    { wch: 14 }, { wch: 24 }, { wch: 25 }, { wch: 20 },
    { wch: 10 }, { wch: 15 }, { wch: 14 }, { wch: 14 }, { wch: 15 },
  ];
  XLSX.utils.book_append_sheet(workbook, sheet, 'Purchase Report');

  const arrayBuffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
  return new Blob([arrayBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

export function generateCreditReportExcel(data: {
  customerName: string;
  businessName: string;
  entries: { date: string; type: string; reference: string; debit: number; credit: number; balance: number; notes: string }[];
}[]): Blob {
  const workbook = XLSX.utils.book_new();

  const summaryRows = data.map((c) => {
    const lastEntry = c.entries[c.entries.length - 1];
    return {
      'Customer': c.businessName || c.customerName,
      'Total Debit': roundMoney(c.entries.reduce((s, e) => s + e.debit, 0)),
      'Total Credit': roundMoney(c.entries.reduce((s, e) => s + e.credit, 0)),
      'Outstanding Balance': lastEntry?.balance ?? 0,
    };
  });
  const summarySheet = XLSX.utils.json_to_sheet(summaryRows);
  summarySheet['!cols'] = [{ wch: 30 }, { wch: 15 }, { wch: 15 }, { wch: 20 }];
  XLSX.utils.book_append_sheet(workbook, summarySheet, 'Credit Summary');

  const detailRows: Record<string, string | number>[] = [];
  for (const customer of data) {
    for (const entry of customer.entries) {
      detailRows.push({
        'Customer': customer.businessName || customer.customerName,
        'Date': entry.date,
        'Type': entry.type,
        'Reference': entry.reference,
        'Debit': entry.debit,
        'Credit': entry.credit,
        'Balance': entry.balance,
        'Notes': entry.notes,
      });
    }
  }
  const detailSheet = XLSX.utils.json_to_sheet(detailRows);
  detailSheet['!cols'] = [{ wch: 25 }, { wch: 14 }, { wch: 12 }, { wch: 24 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 30 }];
  XLSX.utils.book_append_sheet(workbook, detailSheet, 'Credit Details');

  const arrayBuffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
  return new Blob([arrayBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
