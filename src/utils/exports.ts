import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import {
  amountToGrandTotalWords,
  formatExactNumberIN,
  formatGrandTotalNumberIN,
  formatNumberIN,
  getActiveFigureRoundMode,
  getFigureRoundRuleLabel,
  getGrandTotalRoundOff,
  isAllFiguresRoundMode,
  roundFigureValue,
} from '../data/indianStates';
import { resolveSupplierDetails } from '../data/supplierConfig';
import {
  Cmp08Summary,
  Gstr7MonthlySummary,
  GstInvoice,
  InvoiceLineItem,
  MonthlyReturnsSummary,
  ShopClient,
} from '../types/gst';
import {
  calculateTaxSplitByRegime,
  getInvoiceDocumentType,
  getInvoiceRateBuckets,
  getInvoiceSign,
  getInvoiceTaxSlabs,
  round2,
} from './gstCalculations';
import { formatExpiryDisplay } from './pharmacyUtils';

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function safeFileSlug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
}

function csvCell(val: string | number): string {
  const str = String(val ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function exportAmount(val: number): number {
  return roundFigureValue(val);
}

function exportCsvAmount(val: number): string {
  const rounded = roundFigureValue(val);
  return isAllFiguresRoundMode(getActiveFigureRoundMode())
    ? String(rounded)
    : rounded.toFixed(2);
}

function computeNetCashAfterTds(
  settlement: MonthlyReturnsSummary['gstr3b']['settlement'],
  tdsCredit?: { cgst: number; sgst: number }
) {
  const tdsCgst = Math.max(0, Math.round((tdsCredit?.cgst ?? 0) * 100) / 100);
  const tdsSgst = Math.max(0, Math.round((tdsCredit?.sgst ?? 0) * 100) / 100);
  const tdsTotal = Math.round((tdsCgst + tdsSgst) * 100) / 100;
  const igst = settlement.netCashPayable.igst;
  const cgst = Math.max(0, Math.round((settlement.netCashPayable.cgst - tdsCgst) * 100) / 100);
  const sgst = Math.max(0, Math.round((settlement.netCashPayable.sgst - tdsSgst) * 100) / 100);
  const total = Math.round((igst + cgst + sgst) * 100) / 100;
  return { tdsCgst, tdsSgst, tdsTotal, igst, cgst, sgst, total };
}

export function exportMonthlyGstrCsv(
  shop: ShopClient,
  month: string,
  summary: MonthlyReturnsSummary,
  tdsCredit?: { cgst: number; sgst: number },
  periodLabel?: string
) {
  const lines: string[] = [];
  const { gstr1, gstr3b } = summary;
  const { settlement } = gstr3b;
  const tdsSummary = computeNetCashAfterTds(settlement, tdsCredit);
  const isQuarterly = /-Q[1-4]$/.test(month);
  const displayPeriod = periodLabel || month;

  lines.push(
    isQuarterly
      ? `QUARTERLY GST RETURN SUMMARY (QRMP: GSTR-1 & GSTR-3B)`
      : `GST RETURN SUMMARY (GSTR-1 & GSTR-3B)`
  );
  lines.push(`Shop Name,${csvCell(shop.shopName)},GSTIN,${csvCell(shop.gstin)}`);
  lines.push(
    `Owner,${csvCell(shop.ownerName)},State,${csvCell(`${shop.stateName} (${shop.stateCode})`)}`
  );
  lines.push(`Return Period,${csvCell(displayPeriod)}`);
  lines.push('');

  lines.push('GSTR-3B: TABLE 3.1 & TABLE 4 SUMMARY');
  lines.push('Particulars,Taxable Value,IGST,CGST,SGST,Total Tax');
  lines.push(
    [
      '3.1(a) Outward Taxable Supplies (Forward Charge Sales)',
      exportCsvAmount(gstr3b.table31a.taxableValue),
      exportCsvAmount(gstr3b.table31a.igst),
      exportCsvAmount(gstr3b.table31a.cgst),
      exportCsvAmount(gstr3b.table31a.sgst),
      exportCsvAmount(gstr3b.table31a.totalTax),
    ].join(',')
  );
  if (gstr3b.table31d.taxableValue > 0 || gstr3b.table31d.totalTax > 0) {
    lines.push(
      [
        '3.1(d) Inward Supplies Liable to Reverse Charge (RCM - Cash Only)',
        exportCsvAmount(gstr3b.table31d.taxableValue),
        exportCsvAmount(gstr3b.table31d.igst),
        exportCsvAmount(gstr3b.table31d.cgst),
        exportCsvAmount(gstr3b.table31d.sgst),
        exportCsvAmount(gstr3b.table31d.totalTax),
      ].join(',')
    );
  }
  if (gstr3b.outwardRcm.taxableValue > 0 || gstr3b.outwardRcm.totalTax > 0) {
    lines.push(
      [
        'Info: Outward Sales Under RCM (Tax Payable by Recipient - Excluded from 3.1(a))',
        exportCsvAmount(gstr3b.outwardRcm.taxableValue),
        exportCsvAmount(gstr3b.outwardRcm.igst),
        exportCsvAmount(gstr3b.outwardRcm.cgst),
        exportCsvAmount(gstr3b.outwardRcm.sgst),
        exportCsvAmount(gstr3b.outwardRcm.totalTax),
      ].join(',')
    );
  }
  if (gstr3b.table4ItcRcm.totalTax > 0) {
    lines.push(
      [
        '4(A)(3) Inward Supplies Liable to Reverse Charge ITC (Available After Cash Payment)',
        exportCsvAmount(gstr3b.table4ItcRcm.taxableValue),
        exportCsvAmount(gstr3b.table4ItcRcm.igst),
        exportCsvAmount(gstr3b.table4ItcRcm.cgst),
        exportCsvAmount(gstr3b.table4ItcRcm.sgst),
        exportCsvAmount(gstr3b.table4ItcRcm.totalTax),
      ].join(',')
    );
    lines.push(
      [
        '4(A)(5) All Other Eligible ITC (Regular B2B Purchases)',
        exportCsvAmount(gstr3b.table4ItcOther.taxableValue),
        exportCsvAmount(gstr3b.table4ItcOther.igst),
        exportCsvAmount(gstr3b.table4ItcOther.cgst),
        exportCsvAmount(gstr3b.table4ItcOther.sgst),
        exportCsvAmount(gstr3b.table4ItcOther.totalTax),
      ].join(',')
    );
  }
  lines.push(
    [
      '4(A) Total Eligible ITC (Purchases)',
      exportCsvAmount(gstr3b.table4Itc.taxableValue),
      exportCsvAmount(gstr3b.table4Itc.igst),
      exportCsvAmount(gstr3b.table4Itc.cgst),
      exportCsvAmount(gstr3b.table4Itc.sgst),
      exportCsvAmount(gstr3b.table4Itc.totalTax),
    ].join(',')
  );
  lines.push('');

  lines.push('GSTR-3B: TABLE 6.1 PAYMENT OF TAX (RULE 88A OFFSET + RCM CASH)');
  lines.push('Tax Head,Total Tax Payable,Paid Through ITC,Net Cash Payable,Excess ITC C/F');
  lines.push(
    `IGST,${exportCsvAmount(settlement.outputIgst)},${exportCsvAmount(settlement.totalPaidThroughItc.igst)},${exportCsvAmount(settlement.netCashPayable.igst)},${exportCsvAmount(settlement.excessItcCarriedForward.igst)}`
  );
  lines.push(
    `CGST,${exportCsvAmount(settlement.outputCgst)},${exportCsvAmount(settlement.totalPaidThroughItc.cgst)},${exportCsvAmount(settlement.netCashPayable.cgst)},${exportCsvAmount(settlement.excessItcCarriedForward.cgst)}`
  );
  lines.push(
    `SGST,${exportCsvAmount(settlement.outputSgst)},${exportCsvAmount(settlement.totalPaidThroughItc.sgst)},${exportCsvAmount(settlement.netCashPayable.sgst)},${exportCsvAmount(settlement.excessItcCarriedForward.sgst)}`
  );
  lines.push(
    `TOTAL,${exportCsvAmount(settlement.outputTotal)},${exportCsvAmount(settlement.totalPaidThroughItc.total)},${exportCsvAmount(settlement.netCashPayable.total)},${exportCsvAmount(settlement.excessItcCarriedForward.total)}`
  );
  if ((settlement.rcmCashPayable?.total ?? 0) > 0) {
    lines.push(
      `Includes Table 3.1(d) Mandatory RCM Cash (IGST ${exportCsvAmount(settlement.rcmCashPayable.igst)} / CGST ${exportCsvAmount(settlement.rcmCashPayable.cgst)} / SGST ${exportCsvAmount(settlement.rcmCashPayable.sgst)}),${exportCsvAmount(settlement.rcmCashPayable.total)},${exportCsvAmount(0)},${exportCsvAmount(settlement.rcmCashPayable.total)},${exportCsvAmount(0)}`
    );
  }
  if (tdsSummary.tdsTotal > 0) {
    lines.push(
      `Less: GST TDS Credit (2%) [CGST ${exportCsvAmount(tdsSummary.tdsCgst)} + SGST ${exportCsvAmount(tdsSummary.tdsSgst)}],${exportCsvAmount(0)},${exportCsvAmount(0)},-${exportCsvAmount(tdsSummary.tdsTotal)},${exportCsvAmount(0)}`
    );
    lines.push(
      `NET CASH PAYABLE AFTER TDS (IGST ${exportCsvAmount(tdsSummary.igst)} / CGST ${exportCsvAmount(tdsSummary.cgst)} / SGST ${exportCsvAmount(tdsSummary.sgst)}),${exportCsvAmount(0)},${exportCsvAmount(0)},${exportCsvAmount(tdsSummary.total)},${exportCsvAmount(0)}`
    );
  }
  lines.push('');

  lines.push('GSTR-1: B2B OUTWARD INVOICES (TABLE 4A)');
  lines.push(
    'Invoice Date,Invoice No,RCM,Receiver Name,Receiver GSTIN,Place of Supply,Rate %,Taxable Value,IGST,CGST,SGST,Invoice Value'
  );
  for (const inv of gstr1.b2bInvoices) {
    const rateBuckets = getInvoiceRateBuckets(inv);
    rateBuckets.forEach((slab, idx) => {
      lines.push(
        [
          inv.date,
          csvCell(inv.invoiceNo),
          inv.isReverseCharge ? 'Y' : 'N',
          csvCell(inv.partyName),
          csvCell(inv.partyGstin),
          csvCell(`${inv.partyStateCode}-${inv.partyStateName}`),
          `${slab.gstRate}%`,
          exportCsvAmount(slab.taxableValue),
          exportCsvAmount(slab.igst),
          exportCsvAmount(slab.cgst),
          exportCsvAmount(slab.sgst),
          idx === 0 ? exportCsvAmount(inv.totalAmount) : '',
        ].join(',')
      );
    });
  }
  lines.push('');

  if (gstr1.cdnrNotes.length > 0 || gstr1.cdnurNotes.length > 0) {
    lines.push('GSTR-1: CREDIT / DEBIT NOTES (TABLE 9B - CDNR & CDNUR)');
    lines.push(
      'Note Type,Table,Note Date,Note No,Orig Inv No,Orig Inv Date,Receiver Name,Receiver GSTIN,Reason,Place of Supply,Rate %,Signed Taxable Value,Signed IGST,Signed CGST,Signed SGST,Signed Note Value'
    );
    for (const inv of [...gstr1.cdnrNotes, ...gstr1.cdnurNotes]) {
      const sign = getInvoiceSign(inv);
      const docType = getInvoiceDocumentType(inv);
      const tableCode = inv.partyGstin ? 'CDNR' : 'CDNUR';
      const rateBuckets = getInvoiceRateBuckets(inv);
      rateBuckets.forEach((slab, idx) => {
        lines.push(
          [
            docType === 'CREDIT_NOTE' ? 'Credit Note' : 'Debit Note',
            tableCode,
            inv.date,
            csvCell(inv.invoiceNo),
            csvCell(inv.originalInvoiceNo ?? ''),
            csvCell(inv.originalInvoiceDate ?? ''),
            csvCell(inv.partyName),
            csvCell(inv.partyGstin || 'Unregistered'),
            csvCell(inv.noteReason ?? ''),
            csvCell(`${inv.partyStateCode}-${inv.partyStateName}`),
            `${slab.gstRate}%`,
            exportCsvAmount(sign * slab.taxableValue),
            exportCsvAmount(sign * slab.igst),
            exportCsvAmount(sign * slab.cgst),
            exportCsvAmount(sign * slab.sgst),
            idx === 0 ? exportCsvAmount(sign * inv.totalAmount) : '',
          ].join(',')
        );
      });
    }
    lines.push('');
  }

  lines.push('GSTR-1: B2C SUMMARY BY STATE & RATE (TABLE 7)');
  lines.push(
    'Place of Supply,Supply Type,GST Rate %,Invoices,Taxable Value,IGST,CGST,SGST,Total Invoice Value'
  );
  for (const row of gstr1.b2cOthersRows) {
    lines.push(
      [
        csvCell(`${row.stateCode}-${row.stateName}`),
        row.supplyType,
        `${row.gstRate}%`,
        row.invoiceCount,
        exportCsvAmount(row.taxableValue),
        exportCsvAmount(row.igst),
        exportCsvAmount(row.cgst),
        exportCsvAmount(row.sgst),
        exportCsvAmount(row.totalAmount),
      ].join(',')
    );
  }
  lines.push('');

  lines.push('PURCHASE ITC REGISTER (B2B INWARD)');
  lines.push(
    'Invoice Date,Invoice No,Doc Type,RCM,Supplier Name,Supplier GSTIN,Origin State,Rate %,Taxable Value,IGST,CGST,SGST,Invoice Value'
  );
  for (const inv of summary.purchasesB2B) {
    const sign = getInvoiceSign(inv);
    const docType = getInvoiceDocumentType(inv);
    const rateBuckets = getInvoiceRateBuckets(inv);
    rateBuckets.forEach((slab, idx) => {
      lines.push(
        [
          inv.date,
          csvCell(inv.invoiceNo),
          docType === 'CREDIT_NOTE' ? 'Credit Note' : docType === 'DEBIT_NOTE' ? 'Debit Note' : 'Invoice',
          inv.isReverseCharge ? 'RCM' : 'N',
          csvCell(inv.partyName),
          csvCell(inv.partyGstin),
          csvCell(`${inv.partyStateCode}-${inv.partyStateName}`),
          `${slab.gstRate}%`,
          exportCsvAmount(sign * slab.taxableValue),
          exportCsvAmount(sign * slab.igst),
          exportCsvAmount(sign * slab.cgst),
          exportCsvAmount(sign * slab.sgst),
          idx === 0 ? exportCsvAmount(sign * inv.totalAmount) : '',
        ].join(',')
      );
    });
  }
  lines.push('');

  lines.push('GSTR-1: HSN-WISE SUMMARY OF OUTWARD SUPPLIES (TABLE 12)');
  lines.push('HSN/SAC,Description,UQC,Total Quantity,GST Rate %,Taxable Value,IGST,CGST,SGST,Total Value');
  for (const row of gstr1.hsnRows) {
    lines.push(
      [
        csvCell(row.hsnCode),
        csvCell(row.description),
        csvCell(row.uqc),
        String(row.totalQty),
        `${row.gstRate}%`,
        exportCsvAmount(row.taxableValue),
        exportCsvAmount(row.igst),
        exportCsvAmount(row.cgst),
        exportCsvAmount(row.sgst),
        exportCsvAmount(row.totalAmount),
      ].join(',')
    );
  }

  const bom = '\uFEFF';
  const blob = new Blob([bom + lines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  triggerDownload(blob, `GST_Return_${safeFileSlug(shop.shopName)}_${month}.csv`);
}

export function exportMonthlyGstrExcel(
  shop: ShopClient,
  month: string,
  summary: MonthlyReturnsSummary,
  tdsCredit?: { cgst: number; sgst: number },
  periodLabel?: string
) {
  const wb = XLSX.utils.book_new();
  const { gstr1, gstr3b } = summary;
  const { settlement } = gstr3b;
  const tdsSummary = computeNetCashAfterTds(settlement, tdsCredit);
  const isQuarterly = /-Q[1-4]$/.test(month);
  const displayPeriod = periodLabel || month;

  // Sheet 1: GSTR-3B Summary
  const gstr3bRows = [
    [
      isQuarterly
        ? 'GSTR-3B QUARTERLY RETURN SUMMARY (QRMP)'
        : 'GSTR-3B MONTHLY RETURN SUMMARY',
    ],
    ['Shop Name', shop.shopName, 'GSTIN', shop.gstin],
    ['Owner Name', shop.ownerName, 'State', `${shop.stateCode} - ${shop.stateName}`],
    ['Return Period', displayPeriod, 'Generated On', new Date().toISOString().slice(0, 10)],
    [],
    ['TABLE 3.1 & TABLE 4 - TAXABLE SUPPLIES & ELIGIBLE ITC'],
    ['Section', 'Taxable Value (INR)', 'IGST (INR)', 'CGST (INR)', 'SGST (INR)', 'Total Tax (INR)'],
    [
      '3.1(a) Outward Taxable Supplies (Forward Charge Sales)',
      exportAmount(gstr3b.table31a.taxableValue),
      exportAmount(gstr3b.table31a.igst),
      exportAmount(gstr3b.table31a.cgst),
      exportAmount(gstr3b.table31a.sgst),
      exportAmount(gstr3b.table31a.totalTax),
    ],
    ...(gstr3b.table31d.taxableValue > 0 || gstr3b.table31d.totalTax > 0
      ? [
          [
            '3.1(d) Inward Supplies Liable to Reverse Charge (RCM · Cash Only)',
            exportAmount(gstr3b.table31d.taxableValue),
            exportAmount(gstr3b.table31d.igst),
            exportAmount(gstr3b.table31d.cgst),
            exportAmount(gstr3b.table31d.sgst),
            exportAmount(gstr3b.table31d.totalTax),
          ],
        ]
      : []),
    ...(gstr3b.outwardRcm.taxableValue > 0
      ? [
          [
            'Info: Outward RCM Sales (Tax Paid by Buyer)',
            exportAmount(gstr3b.outwardRcm.taxableValue),
            exportAmount(gstr3b.outwardRcm.igst),
            exportAmount(gstr3b.outwardRcm.cgst),
            exportAmount(gstr3b.outwardRcm.sgst),
            exportAmount(gstr3b.outwardRcm.totalTax),
          ],
        ]
      : []),
    ...(gstr3b.table4ItcRcm.totalTax > 0
      ? [
          [
            '4(A)(3) Inward RCM Eligible ITC',
            exportAmount(gstr3b.table4ItcRcm.taxableValue),
            exportAmount(gstr3b.table4ItcRcm.igst),
            exportAmount(gstr3b.table4ItcRcm.cgst),
            exportAmount(gstr3b.table4ItcRcm.sgst),
            exportAmount(gstr3b.table4ItcRcm.totalTax),
          ],
          [
            '4(A)(5) All Other Eligible ITC (Regular Purchases)',
            exportAmount(gstr3b.table4ItcOther.taxableValue),
            exportAmount(gstr3b.table4ItcOther.igst),
            exportAmount(gstr3b.table4ItcOther.cgst),
            exportAmount(gstr3b.table4ItcOther.sgst),
            exportAmount(gstr3b.table4ItcOther.totalTax),
          ],
        ]
      : []),
    [
      '4(A) Total Eligible ITC (Purchases)',
      exportAmount(gstr3b.table4Itc.taxableValue),
      exportAmount(gstr3b.table4Itc.igst),
      exportAmount(gstr3b.table4Itc.cgst),
      exportAmount(gstr3b.table4Itc.sgst),
      exportAmount(gstr3b.table4Itc.totalTax),
    ],
    [],
    ['TABLE 6.1 - PAYMENT OF TAX (RULE 88A OFFSET + RCM CASH)'],
    ['Tax Head', 'Output Tax Payable', 'Paid via ITC', 'Net Cash Payable', 'Excess ITC Carried Forward'],
    [
      'IGST',
      exportAmount(settlement.outputIgst),
      exportAmount(settlement.totalPaidThroughItc.igst),
      exportAmount(settlement.netCashPayable.igst),
      exportAmount(settlement.excessItcCarriedForward.igst),
    ],
    [
      'CGST',
      exportAmount(settlement.outputCgst),
      exportAmount(settlement.totalPaidThroughItc.cgst),
      exportAmount(settlement.netCashPayable.cgst),
      exportAmount(settlement.excessItcCarriedForward.cgst),
    ],
    [
      'SGST',
      exportAmount(settlement.outputSgst),
      exportAmount(settlement.totalPaidThroughItc.sgst),
      exportAmount(settlement.netCashPayable.sgst),
      exportAmount(settlement.excessItcCarriedForward.sgst),
    ],
    [
      'TOTAL',
      exportAmount(settlement.outputTotal),
      exportAmount(settlement.totalPaidThroughItc.total),
      exportAmount(settlement.netCashPayable.total),
      exportAmount(settlement.excessItcCarriedForward.total),
    ],
    ...((settlement.rcmCashPayable?.total ?? 0) > 0
      ? [
          [
            `Mandatory RCM Cash 3.1(d) (IGST ${exportCsvAmount(settlement.rcmCashPayable.igst)} / CGST ${exportCsvAmount(settlement.rcmCashPayable.cgst)} / SGST ${exportCsvAmount(settlement.rcmCashPayable.sgst)})`,
            exportAmount(settlement.rcmCashPayable.total),
            0,
            exportAmount(settlement.rcmCashPayable.total),
            0,
          ],
        ]
      : []),
    ...(tdsSummary.tdsTotal > 0
      ? [
          [
            `Less: GST TDS Credit (2%) (CGST ${exportCsvAmount(tdsSummary.tdsCgst)} + SGST ${exportCsvAmount(tdsSummary.tdsSgst)})`,
            0,
            0,
            -exportAmount(tdsSummary.tdsTotal),
            0,
          ],
          [
            `Net Cash Payable After TDS (IGST ${exportCsvAmount(tdsSummary.igst)} / CGST ${exportCsvAmount(tdsSummary.cgst)} / SGST ${exportCsvAmount(tdsSummary.sgst)})`,
            0,
            0,
            exportAmount(tdsSummary.total),
            0,
          ],
        ]
      : []),
  ];
  const ws3b = XLSX.utils.aoa_to_sheet(gstr3bRows);
  XLSX.utils.book_append_sheet(wb, ws3b, 'GSTR-3B Summary');

  // Sheet 2: GSTR-1 B2B (Regular Invoices)
  const b2bSheetData = [
    [
      'Invoice Date',
      'Invoice No',
      'RCM',
      'Receiver Name',
      'Receiver GSTIN',
      'Place of Supply',
      'HSN',
      'GST Rate %',
      'Taxable Value',
      'IGST',
      'CGST',
      'SGST',
      'Total Tax',
      'Invoice Value',
    ],
    ...gstr1.b2bInvoices.flatMap((inv) =>
      getInvoiceRateBuckets(inv).map((slab, idx) => [
        inv.date,
        inv.invoiceNo,
        inv.isReverseCharge ? 'Y' : 'N',
        inv.partyName,
        inv.partyGstin,
        `${inv.partyStateCode}-${inv.partyStateName}`,
        slab.hsnCode,
        slab.gstRate,
        exportAmount(slab.taxableValue),
        exportAmount(slab.igst),
        exportAmount(slab.cgst),
        exportAmount(slab.sgst),
        exportAmount(slab.totalTax),
        idx === 0 ? exportAmount(inv.totalAmount) : '',
      ])
    ),
    [
      'TOTAL B2B',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      exportAmount(gstr1.b2bTotals.taxableValue),
      exportAmount(gstr1.b2bTotals.igst),
      exportAmount(gstr1.b2bTotals.cgst),
      exportAmount(gstr1.b2bTotals.sgst),
      exportAmount(gstr1.b2bTotals.totalTax),
      exportAmount(gstr1.b2bTotals.totalAmount),
    ],
  ];
  const wsB2b = XLSX.utils.aoa_to_sheet(b2bSheetData);
  XLSX.utils.book_append_sheet(wb, wsB2b, 'GSTR-1 B2B');

  // Sheet: GSTR-1 Table 9B CDNR / CDNUR Notes
  if (gstr1.cdnrNotes.length > 0 || gstr1.cdnurNotes.length > 0) {
    const notesSheetData = [
      [
        'Note Type',
        'Table',
        'Note Date',
        'Note No',
        'Orig Inv No',
        'Orig Inv Date',
        'Receiver Name',
        'Receiver GSTIN',
        'Reason',
        'Place of Supply',
        'GST Rate %',
        'Signed Taxable Value',
        'Signed IGST',
        'Signed CGST',
        'Signed SGST',
        'Signed Total Tax',
        'Signed Note Value',
      ],
      ...[...gstr1.cdnrNotes, ...gstr1.cdnurNotes].flatMap((inv) => {
        const sign = getInvoiceSign(inv);
        const docType = getInvoiceDocumentType(inv);
        const tableCode = inv.partyGstin ? 'CDNR' : 'CDNUR';
        return getInvoiceRateBuckets(inv).map((slab, idx) => [
          docType === 'CREDIT_NOTE' ? 'Credit Note' : 'Debit Note',
          tableCode,
          inv.date,
          inv.invoiceNo,
          inv.originalInvoiceNo ?? '',
          inv.originalInvoiceDate ?? '',
          inv.partyName,
          inv.partyGstin || 'Unregistered',
          inv.noteReason ?? '',
          `${inv.partyStateCode}-${inv.partyStateName}`,
          slab.gstRate,
          exportAmount(sign * slab.taxableValue),
          exportAmount(sign * slab.igst),
          exportAmount(sign * slab.cgst),
          exportAmount(sign * slab.sgst),
          exportAmount(sign * slab.totalTax),
          idx === 0 ? exportAmount(sign * inv.totalAmount) : '',
        ]);
      }),
    ];
    const wsNotes = XLSX.utils.aoa_to_sheet(notesSheetData);
    XLSX.utils.book_append_sheet(wb, wsNotes, 'GSTR-1 Notes 9B');
  }

  // Sheet 3: GSTR-1 B2C
  const b2cSheetData = [
    [
      'Place of Supply',
      'Supply Type',
      'GST Rate %',
      'Invoice Count',
      'Taxable Value',
      'IGST',
      'CGST',
      'SGST',
      'Total Tax',
      'Total Value',
    ],
    ...gstr1.b2cOthersRows.map((row) => [
      `${row.stateCode}-${row.stateName}`,
      row.supplyType,
      row.gstRate,
      row.invoiceCount,
      exportAmount(row.taxableValue),
      exportAmount(row.igst),
      exportAmount(row.cgst),
      exportAmount(row.sgst),
      exportAmount(row.totalTax),
      exportAmount(row.totalAmount),
    ]),
    [
      'TOTAL B2C',
      '',
      '',
      summary.salesB2C.length,
      exportAmount(gstr1.b2cTotals.taxableValue),
      exportAmount(gstr1.b2cTotals.igst),
      exportAmount(gstr1.b2cTotals.cgst),
      exportAmount(gstr1.b2cTotals.sgst),
      exportAmount(gstr1.b2cTotals.totalTax),
      exportAmount(gstr1.b2cTotals.totalAmount),
    ],
  ];
  const wsB2c = XLSX.utils.aoa_to_sheet(b2cSheetData);
  XLSX.utils.book_append_sheet(wb, wsB2c, 'GSTR-1 B2C');

  // Sheet 4: Purchases ITC
  const purchaseSheetData = [
    [
      'Invoice Date',
      'Invoice No',
      'Doc Type',
      'RCM',
      'Supplier Name',
      'Supplier GSTIN',
      'Origin State',
      'HSN',
      'GST Rate %',
      'Taxable Value',
      'IGST',
      'CGST',
      'SGST',
      'Total ITC',
      'Invoice Value',
    ],
    ...summary.purchasesB2B.flatMap((inv) => {
      const sign = getInvoiceSign(inv);
      const docType = getInvoiceDocumentType(inv);
      return getInvoiceRateBuckets(inv).map((slab, idx) => [
        inv.date,
        inv.invoiceNo,
        docType === 'CREDIT_NOTE' ? 'Credit Note' : docType === 'DEBIT_NOTE' ? 'Debit Note' : 'Invoice',
        inv.isReverseCharge ? 'RCM' : 'N',
        inv.partyName,
        inv.partyGstin,
        `${inv.partyStateCode}-${inv.partyStateName}`,
        slab.hsnCode,
        slab.gstRate,
        exportAmount(sign * slab.taxableValue),
        exportAmount(sign * slab.igst),
        exportAmount(sign * slab.cgst),
        exportAmount(sign * slab.sgst),
        exportAmount(sign * slab.totalTax),
        idx === 0 ? exportAmount(sign * inv.totalAmount) : '',
      ]);
    }),
    [
      'TOTAL ITC',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      exportAmount(gstr3b.table4Itc.taxableValue),
      exportAmount(gstr3b.table4Itc.igst),
      exportAmount(gstr3b.table4Itc.cgst),
      exportAmount(gstr3b.table4Itc.sgst),
      exportAmount(gstr3b.table4Itc.totalTax),
      exportAmount(gstr3b.table4Itc.totalAmount),
    ],
  ];
  const wsPur = XLSX.utils.aoa_to_sheet(purchaseSheetData);
  XLSX.utils.book_append_sheet(wb, wsPur, 'Purchase ITC');

  // Sheet 5: GSTR-1 HSN Summary (Table 12)
  const hsnSheetData = [
    [
      'HSN / SAC',
      'Description',
      'UQC',
      'Total Quantity',
      'GST Rate %',
      'Taxable Value',
      'IGST',
      'CGST',
      'SGST',
      'Total Tax',
      'Total Value',
    ],
    ...gstr1.hsnRows.map((row) => [
      row.hsnCode,
      row.description,
      row.uqc,
      row.totalQty,
      row.gstRate,
      exportAmount(row.taxableValue),
      exportAmount(row.igst),
      exportAmount(row.cgst),
      exportAmount(row.sgst),
      exportAmount(row.totalTax),
      exportAmount(row.totalAmount),
    ]),
    [
      'TOTAL HSN',
      '',
      '',
      gstr1.hsnRows.reduce((s, r) => round2(s + r.totalQty), 0),
      '',
      exportAmount(gstr1.overallOutwardTotals.taxableValue),
      exportAmount(gstr1.overallOutwardTotals.igst),
      exportAmount(gstr1.overallOutwardTotals.cgst),
      exportAmount(gstr1.overallOutwardTotals.sgst),
      exportAmount(gstr1.overallOutwardTotals.totalTax),
      exportAmount(gstr1.overallOutwardTotals.totalAmount),
    ],
  ];
  const wsHsn = XLSX.utils.aoa_to_sheet(hsnSheetData);
  XLSX.utils.book_append_sheet(wb, wsHsn, 'GSTR-1 HSN Summary');

  XLSX.writeFile(wb, `GST_Return_${safeFileSlug(shop.shopName)}_${month}.xlsx`);
}

export function exportMonthlyGstrPdf(
  shop: ShopClient,
  month: string,
  summary: MonthlyReturnsSummary,
  tdsCredit?: { cgst: number; sgst: number },
  periodLabel?: string
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const { gstr1, gstr3b } = summary;
  const { settlement } = gstr3b;
  const tdsSummary = computeNetCashAfterTds(settlement, tdsCredit);
  const isQuarterly = /-Q[1-4]$/.test(month);
  const displayPeriod = periodLabel || month;

  // Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text(
    isQuarterly
      ? 'QUARTERLY GST RETURN SUMMARY (QRMP: GSTR-1 & GSTR-3B)'
      : 'MONTHLY GST RETURN SUMMARY (GSTR-1 & GSTR-3B)',
    14,
    16
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  doc.text(`Client Shop: ${shop.shopName}`, 14, 23);
  doc.text(`GSTIN: ${shop.gstin}   |   State: ${shop.stateName} (Code ${shop.stateCode})`, 14, 28);
  doc.text(`Proprietor / Owner: ${shop.ownerName}   |   Return Period: ${displayPeriod}`, 14, 33);

  doc.setDrawColor(203, 213, 225);
  doc.line(14, 36, 196, 36);

  // GSTR-3B Table 3.1 & 4
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text('1. GSTR-3B Summary: Output Tax vs. Input Tax Credit (ITC)', 14, 43);

  autoTable(doc, {
    startY: 46,
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
    },
    head: [['Description', 'Taxable (Rs.)', 'IGST (Rs.)', 'CGST (Rs.)', 'SGST (Rs.)', 'Total Tax (Rs.)']],
    body: [
      [
        '3.1(a) Outward Taxable Supplies (Forward Charge)',
        formatNumberIN(gstr3b.table31a.taxableValue),
        formatNumberIN(gstr3b.table31a.igst),
        formatNumberIN(gstr3b.table31a.cgst),
        formatNumberIN(gstr3b.table31a.sgst),
        formatNumberIN(gstr3b.table31a.totalTax),
      ],
      ...(gstr3b.table31d.taxableValue > 0 || gstr3b.table31d.totalTax > 0
        ? [
            [
              '3.1(d) Inward Supplies Liable to RCM (Cash Only)',
              formatNumberIN(gstr3b.table31d.taxableValue),
              formatNumberIN(gstr3b.table31d.igst),
              formatNumberIN(gstr3b.table31d.cgst),
              formatNumberIN(gstr3b.table31d.sgst),
              formatNumberIN(gstr3b.table31d.totalTax),
            ],
          ]
        : []),
      ...(gstr3b.table4ItcRcm.totalTax > 0
        ? [
            [
              '4(A)(3) Eligible RCM ITC (Inward RCM)',
              formatNumberIN(gstr3b.table4ItcRcm.taxableValue),
              formatNumberIN(gstr3b.table4ItcRcm.igst),
              formatNumberIN(gstr3b.table4ItcRcm.cgst),
              formatNumberIN(gstr3b.table4ItcRcm.sgst),
              formatNumberIN(gstr3b.table4ItcRcm.totalTax),
            ],
            [
              '4(A)(5) All Other Eligible ITC (Purchases)',
              formatNumberIN(gstr3b.table4ItcOther.taxableValue),
              formatNumberIN(gstr3b.table4ItcOther.igst),
              formatNumberIN(gstr3b.table4ItcOther.cgst),
              formatNumberIN(gstr3b.table4ItcOther.sgst),
              formatNumberIN(gstr3b.table4ItcOther.totalTax),
            ],
          ]
        : []),
      [
        '4(A) Total Eligible ITC (B2B Purchases)',
        formatNumberIN(gstr3b.table4Itc.taxableValue),
        formatNumberIN(gstr3b.table4Itc.igst),
        formatNumberIN(gstr3b.table4Itc.cgst),
        formatNumberIN(gstr3b.table4Itc.sgst),
        formatNumberIN(gstr3b.table4Itc.totalTax),
      ],
    ],
  });

  // GSTR-3B Table 6.1
  const afterT1Y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 7;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('2. GSTR-3B Table 6.1: Net GST Payable (Rule 88A Offset + RCM Cash)', 14, afterT1Y);

  autoTable(doc, {
    startY: afterT1Y + 3,
    theme: 'grid',
    headStyles: { fillColor: [15, 118, 110], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
    },
    head: [['Tax Head', 'Output Tax (Rs.)', 'Paid via ITC (Rs.)', 'Net Cash Payable (Rs.)', 'Excess ITC C/F (Rs.)']],
    body: [
      [
        'IGST',
        formatNumberIN(settlement.outputIgst),
        formatNumberIN(settlement.totalPaidThroughItc.igst),
        formatNumberIN(settlement.netCashPayable.igst),
        formatNumberIN(settlement.excessItcCarriedForward.igst),
      ],
      [
        'CGST',
        formatNumberIN(settlement.outputCgst),
        formatNumberIN(settlement.totalPaidThroughItc.cgst),
        formatNumberIN(settlement.netCashPayable.cgst),
        formatNumberIN(settlement.excessItcCarriedForward.cgst),
      ],
      [
        'SGST',
        formatNumberIN(settlement.outputSgst),
        formatNumberIN(settlement.totalPaidThroughItc.sgst),
        formatNumberIN(settlement.netCashPayable.sgst),
        formatNumberIN(settlement.excessItcCarriedForward.sgst),
      ],
      [
        'TOTAL',
        formatNumberIN(settlement.outputTotal),
        formatNumberIN(settlement.totalPaidThroughItc.total),
        formatNumberIN(settlement.netCashPayable.total),
        formatNumberIN(settlement.excessItcCarriedForward.total),
      ],
      ...((settlement.rcmCashPayable?.total ?? 0) > 0
        ? [
            [
              `Includes RCM Cash 3.1(d) [IGST ${formatNumberIN(settlement.rcmCashPayable.igst)}, CGST ${formatNumberIN(settlement.rcmCashPayable.cgst)}, SGST ${formatNumberIN(settlement.rcmCashPayable.sgst)}]`,
              formatNumberIN(settlement.rcmCashPayable.total),
              '0.00',
              formatNumberIN(settlement.rcmCashPayable.total),
              '0.00',
            ],
          ]
        : []),
      ...(tdsSummary.tdsTotal > 0
        ? [
            [
              `Less: GST TDS (2%) [CGST ${formatNumberIN(tdsSummary.tdsCgst)} + SGST ${formatNumberIN(tdsSummary.tdsSgst)}]`,
              '0.00',
              '0.00',
              `-${formatNumberIN(tdsSummary.tdsTotal)}`,
              '0.00',
            ],
            [
              `NET CASH PAYABLE AFTER TDS (CGST ${formatNumberIN(tdsSummary.cgst)}, SGST ${formatNumberIN(tdsSummary.sgst)})`,
              '0.00',
              '0.00',
              formatNumberIN(tdsSummary.total),
              '0.00',
            ],
          ]
        : []),
    ],
  });

  // GSTR-1 B2B Table
  const afterT2Y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('3. GSTR-1 Table 4A: B2B Outward Supplies', 14, afterT2Y);

  autoTable(doc, {
    startY: afterT2Y + 3,
    theme: 'grid',
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 8 },
    bodyStyles: { fontSize: 7.8, textColor: [30, 41, 59] },
    columnStyles: {
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right' },
      7: { halign: 'right' },
      8: { halign: 'right' },
      9: { halign: 'right' },
    },
    head: [['Date', 'Inv No', 'Buyer / GSTIN', 'POS', 'Rate', 'Taxable', 'IGST', 'CGST', 'SGST', 'Inv Total']],
    body:
      gstr1.b2bInvoices.length > 0
        ? [
            ...gstr1.b2bInvoices.flatMap((inv) =>
              getInvoiceRateBuckets(inv).map((slab, idx) => [
                idx === 0 ? inv.date : '',
                idx === 0 && inv.isReverseCharge ? `${inv.invoiceNo}\n(RCM)` : inv.invoiceNo,
                idx === 0 ? `${inv.partyName}\n${inv.partyGstin}` : '',
                idx === 0 ? `${inv.partyStateCode}-${inv.partyStateName}` : '',
                `${slab.gstRate}%`,
                formatNumberIN(slab.taxableValue),
                formatNumberIN(slab.igst),
                formatNumberIN(slab.cgst),
                formatNumberIN(slab.sgst),
                idx === 0 ? formatNumberIN(inv.totalAmount) : '—',
              ])
            ),
            [
              'TOTAL',
              `${gstr1.b2bInvoices.length} Inv`,
              '',
              '',
              '',
              formatNumberIN(gstr1.b2bTotals.taxableValue),
              formatNumberIN(gstr1.b2bTotals.igst),
              formatNumberIN(gstr1.b2bTotals.cgst),
              formatNumberIN(gstr1.b2bTotals.sgst),
              formatNumberIN(gstr1.b2bTotals.totalAmount),
            ],
          ]
        : [['No regular B2B Sales recorded for this period', '', '', '', '', '0.00', '0.00', '0.00', '0.00', '0.00']],
  });

  // GSTR-1 Table 9B CDNR / CDNUR Notes
  const allNotes = [...gstr1.cdnrNotes, ...gstr1.cdnurNotes];
  if (allNotes.length > 0) {
    const afterB2bY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text('3B. GSTR-1 Table 9B: Credit / Debit Notes (CDNR & CDNUR)', 14, afterB2bY);

    autoTable(doc, {
      startY: afterB2bY + 3,
      theme: 'grid',
      headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 7.8 },
      bodyStyles: { fontSize: 7.5, textColor: [30, 41, 59] },
      columnStyles: {
        4: { halign: 'right' },
        5: { halign: 'right' },
        6: { halign: 'right' },
        7: { halign: 'right' },
        8: { halign: 'right' },
        9: { halign: 'right' },
      },
      head: [['Date', 'Note / Type', 'Buyer / Orig Inv', 'POS', 'Rate', 'Taxable', 'IGST', 'CGST', 'SGST', 'Note Val']],
      body: allNotes.flatMap((inv) => {
        const sign = getInvoiceSign(inv);
        const docType = getInvoiceDocumentType(inv);
        const badge = docType === 'CREDIT_NOTE' ? 'CR Note' : 'DR Note';
        return getInvoiceRateBuckets(inv).map((slab, idx) => [
          idx === 0 ? inv.date : '',
          idx === 0 ? `${inv.invoiceNo}\n(${badge})` : inv.invoiceNo,
          idx === 0
            ? `${inv.partyName}${inv.partyGstin ? `\n${inv.partyGstin}` : ''}${
                inv.originalInvoiceNo ? `\nOrig: ${inv.originalInvoiceNo}` : ''
              }`
            : '',
          idx === 0 ? `${inv.partyStateCode}-${inv.partyStateName}` : '',
          `${slab.gstRate}%`,
          formatNumberIN(sign * slab.taxableValue),
          formatNumberIN(sign * slab.igst),
          formatNumberIN(sign * slab.cgst),
          formatNumberIN(sign * slab.sgst),
          idx === 0 ? formatNumberIN(sign * inv.totalAmount) : '—',
        ]);
      }),
    });
  }

  // GSTR-1 B2C Summary
  const afterT3Y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('4. GSTR-1 Table 7: B2C Summary (Rate & State-wise)', 14, afterT3Y);

  autoTable(doc, {
    startY: afterT3Y + 3,
    theme: 'grid',
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 8 },
    bodyStyles: { fontSize: 8, textColor: [30, 41, 59] },
    columnStyles: {
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right' },
      7: { halign: 'right' },
    },
    head: [['Place of Supply', 'Type', 'Rate', 'Taxable', 'IGST', 'CGST', 'SGST', 'Total']],
    body:
      gstr1.b2cOthersRows.length > 0
        ? [
            ...gstr1.b2cOthersRows.map((row) => [
              `${row.stateCode}-${row.stateName}`,
              row.supplyType,
              `${row.gstRate}%`,
              formatNumberIN(row.taxableValue),
              formatNumberIN(row.igst),
              formatNumberIN(row.cgst),
              formatNumberIN(row.sgst),
              formatNumberIN(row.totalAmount),
            ]),
            [
              'TOTAL B2C',
              '',
              '',
              formatNumberIN(gstr1.b2cTotals.taxableValue),
              formatNumberIN(gstr1.b2cTotals.igst),
              formatNumberIN(gstr1.b2cTotals.cgst),
              formatNumberIN(gstr1.b2cTotals.sgst),
              formatNumberIN(gstr1.b2cTotals.totalAmount),
            ],
          ]
        : [['No B2C Sales recorded for this period', '', '', '0.00', '0.00', '0.00', '0.00', '0.00']],
  });

  // GSTR-1 HSN Summary (Table 12)
  if (gstr1.hsnRows.length > 0) {
    const afterB2cY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text('5. GSTR-1 Table 12: HSN-Wise Summary (with UQC & Quantity)', 14, afterB2cY);

    autoTable(doc, {
      startY: afterB2cY + 3,
      theme: 'grid',
      headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 8 },
      bodyStyles: { fontSize: 8, textColor: [30, 41, 59] },
      columnStyles: {
        2: { halign: 'center' },
        3: { halign: 'right' },
        4: { halign: 'right' },
        5: { halign: 'right' },
        6: { halign: 'right' },
        7: { halign: 'right' },
        8: { halign: 'right' },
        9: { halign: 'right' },
      },
      head: [['HSN', 'Description', 'UQC', 'Qty', 'Rate', 'Taxable', 'IGST', 'CGST', 'SGST', 'Total']],
      body: gstr1.hsnRows.map((row) => [
        row.hsnCode,
        row.description.slice(0, 32),
        row.uqc,
        String(row.totalQty),
        `${row.gstRate}%`,
        formatNumberIN(row.taxableValue),
        formatNumberIN(row.igst),
        formatNumberIN(row.cgst),
        formatNumberIN(row.sgst),
        formatNumberIN(row.totalAmount),
      ]),
    });
  }

  doc.save(`GST_Return_${safeFileSlug(shop.shopName)}_${month}.pdf`);
}

export function exportTaxInvoicePdf(
  shop: ShopClient,
  invoice: GstInvoice,
  paperSize: 'A4' | 'A5' = 'A4'
) {
  const isA5 = paperSize === 'A5';
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: isA5 ? 'a5' : 'a4',
  });
  const pageW = isA5 ? 148 : 210;
  const pageH = isA5 ? 210 : 297;
  const outerM = isA5 ? 7 : 12;
  const innerL = outerM + (isA5 ? 3 : 4);
  const innerR = pageW - outerM - (isA5 ? 3 : 4);
  const midX = pageW / 2;

  const supplier = resolveSupplierDetails(shop);
  const isPurchase = invoice.category === 'PURCHASE_B2B';
  const docType = getInvoiceDocumentType(invoice);
  const isNote = docType !== 'INVOICE';
  const isRcm = Boolean(invoice.isReverseCharge);
  const isCompositionSupply =
    shop.registrationType === 'COMPOSITION' && !isPurchase;

  const rateBuckets = getInvoiceRateBuckets(invoice);
  const items: InvoiceLineItem[] =
    invoice.lineItems && invoice.lineItems.length > 0
      ? invoice.lineItems
      : getInvoiceTaxSlabs(invoice).map((slab, idx) => ({
          id: slab.id || `slab-${idx}`,
          description:
            slab.description ||
            invoice.description ||
            `Goods / Services (${slab.gstRate}% GST)`,
          hsnSac: slab.hsnCode || invoice.hsnCode || '9997',
          quantity: 1,
          unit: 'Lot',
          ratePerUnit: slab.taxableValue,
          taxableValue: slab.taxableValue,
          gstRate: slab.gstRate,
        }));

  const isArmsInvoice =
    shop.businessMode === 'ARMS_DEALER' ||
    Boolean(shop.armsLicenseNumber) ||
    Boolean(invoice.armsBuyerDetails) ||
    items.some((i) => Boolean(i.boreCaliber || i.weaponSerialNo));
  const isPharmacyInvoice =
    !isArmsInvoice &&
    (shop.businessMode === 'PHARMACY' ||
      Boolean(shop.drugLicenseNumber) ||
      items.some((i) => Boolean(i.batchNo || i.expiryDate)));

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.4);
  doc.rect(outerM, outerM, pageW - outerM * 2, pageH - outerM * 2);

  const pdfTitle =
    docType === 'CREDIT_NOTE'
      ? isPurchase
        ? 'PURCHASE CREDIT NOTE'
        : 'CREDIT NOTE'
      : docType === 'DEBIT_NOTE'
        ? isPurchase
          ? 'PURCHASE DEBIT NOTE'
          : 'DEBIT NOTE'
        : isCompositionSupply
          ? 'BILL OF SUPPLY'
          : isPurchase
            ? 'PURCHASE TAX RECORD'
            : 'TAX INVOICE';

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isA5 ? 11 : 13);
  doc.setTextColor(15, 23, 42);
  doc.text(pdfTitle, midX, outerM + (isA5 ? 6 : 7), { align: 'center' });

  let headerTopY = outerM + (isA5 ? 12 : 15);
  if (isCompositionSupply) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(isA5 ? 7 : 8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(
      'Composition Taxable Person, not eligible to collect tax on supplies',
      midX,
      outerM + (isA5 ? 10 : 12.5),
      { align: 'center' }
    );
    headerTopY = outerM + (isA5 ? 15 : 20);
  }

  // Seller Left Column
  const splitColX = isA5 ? 86 : 120;
  const sellerTextWidth = splitColX - innerL - 3;
  let sellerY = headerTopY;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isA5 ? 9.5 : 11.5);
  doc.setTextColor(15, 23, 42);
  doc.text(supplier.shopName.toUpperCase(), innerL, sellerY);
  sellerY += isA5 ? 3.8 : 4.6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(isA5 ? 7 : 8.5);
  doc.setTextColor(51, 65, 85);
  const addressLines = doc.splitTextToSize(
    supplier.address || `${supplier.stateName} (${supplier.stateCode})`,
    sellerTextWidth
  );
  doc.text(addressLines, innerL, sellerY);
  sellerY += addressLines.length * (isA5 ? 3.1 : 3.8) + 0.5;

  doc.text(
    `GSTIN: ${supplier.gstin}  |  State: ${supplier.stateName} (${supplier.stateCode})`,
    innerL,
    sellerY
  );
  sellerY += isA5 ? 3.4 : 4.2;

  if (supplier.phone) {
    doc.text(`Phone: ${supplier.phone}`, innerL, sellerY);
    sellerY += isA5 ? 3.4 : 4.2;
  }

  if (shop.armsLicenseNumber) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    const licLines = doc.splitTextToSize(
      `Arms Lic. No.: ${shop.armsLicenseNumber}`,
      sellerTextWidth
    );
    doc.text(licLines, innerL, sellerY);
    sellerY += licLines.length * (isA5 ? 3.3 : 4) + 0.3;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
  }

  if (shop.ndalAlisDealerId) {
    doc.text(`NDAL-ALIS Dealer ID: ${shop.ndalAlisDealerId}`, innerL, sellerY);
    sellerY += isA5 ? 3.4 : 4.2;
  }

  if (shop.drugLicenseNumber) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    const dlLines = doc.splitTextToSize(
      `Drug Lic. No.: ${shop.drugLicenseNumber}`,
      sellerTextWidth
    );
    doc.text(dlLines, innerL, sellerY);
    sellerY += dlLines.length * (isA5 ? 3.3 : 4) + 0.3;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
  }

  // Invoice Metadata Right Column
  const metaX = splitColX + 3;
  let metaY = headerTopY;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isA5 ? 7.2 : 8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `${isNote ? 'Note No' : 'Bill / Inv No'}: ${invoice.invoiceNo}`,
    metaX,
    metaY
  );
  metaY += isA5 ? 4 : 5;
  doc.setFont('helvetica', 'normal');
  doc.text(`Date: ${invoice.date}`, metaX, metaY);
  metaY += isA5 ? 4 : 5;
  if (isNote && (invoice.originalInvoiceNo || invoice.originalInvoiceDate)) {
    const origText = `Orig. Inv: ${invoice.originalInvoiceNo || '—'}${
      invoice.originalInvoiceDate ? ` (${invoice.originalInvoiceDate})` : ''
    }`;
    const origLines = doc.splitTextToSize(origText, innerR - metaX);
    doc.text(origLines, metaX, metaY);
    metaY += origLines.length * (isA5 ? 3.5 : 4.4);
  }
  if (!isCompositionSupply) {
    doc.text(
      `Supply: ${invoice.isInterState ? 'Inter-State (IGST)' : 'Intra-State (CGST+SGST)'}`,
      metaX,
      metaY
    );
    metaY += isA5 ? 4 : 5;
    doc.text(
      `Place of Supply: ${invoice.partyStateName} (${invoice.partyStateCode})`,
      metaX,
      metaY
    );
    metaY += isA5 ? 4 : 5;
    if (isRcm) {
      doc.setFont('helvetica', 'bold');
      doc.text('Reverse Charge: Yes (RCM)', metaX, metaY);
      doc.setFont('helvetica', 'normal');
      metaY += isA5 ? 4 : 5;
    }
  } else {
    doc.text(
      `Place of Supply: ${invoice.partyStateName} (${invoice.partyStateCode})`,
      metaX,
      metaY
    );
    metaY += isA5 ? 4 : 5;
    doc.text('Scheme: Composition Dealer (Sec 10)', metaX, metaY);
    metaY += isA5 ? 4 : 5;
  }

  const dividerY = Math.max(sellerY, metaY) + 1.5;
  doc.setDrawColor(203, 213, 225);
  doc.line(splitColX, headerTopY - 3, splitColX, dividerY);
  doc.line(outerM, dividerY, pageW - outerM, dividerY);

  // Bill To & Arms Buyer Compliance Details
  let buyerY = dividerY + (isA5 ? 4.5 : 5.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isA5 ? 7.5 : 9);
  doc.setTextColor(15, 23, 42);
  doc.text('BILL TO / RECEIVER DETAILS:', innerL, buyerY);
  buyerY += isA5 ? 3.8 : 4.8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isA5 ? 7.5 : 9);
  doc.text(invoice.partyName || '—', innerL, buyerY);
  buyerY += isA5 ? 3.5 : 4.4;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(isA5 ? 6.8 : 8.2);
  doc.setTextColor(51, 65, 85);

  if (invoice.partyAddress) {
    const partyAddrLines = doc.splitTextToSize(
      `Address: ${invoice.partyAddress}`,
      innerR - innerL
    );
    doc.text(partyAddrLines, innerL, buyerY);
    buyerY += partyAddrLines.length * (isA5 ? 3 : 3.7);
  }

  const gstinLine = !isCompositionSupply
    ? `${invoice.partyGstin ? `Party GSTIN: ${invoice.partyGstin}` : 'Party GSTIN: Unregistered (B2C)'}  |  State: ${invoice.partyStateName} (${invoice.partyStateCode})`
    : `State: ${invoice.partyStateName} (${invoice.partyStateCode})`;
  const phoneSuffix = invoice.partyPhone ? `  |  Ph: ${invoice.partyPhone}` : '';
  doc.text(`${gstinLine}${phoneSuffix}`, innerL, buyerY);
  buyerY += isA5 ? 3.4 : 4.2;

  const armsBuyer = invoice.armsBuyerDetails;
  if (
    armsBuyer &&
    (armsBuyer.armsLicenseNo ||
      armsBuyer.uin ||
      armsBuyer.licenseValidUpto ||
      armsBuyer.idProofType ||
      armsBuyer.idProofNumber ||
      armsBuyer.nocPermitNo)
  ) {
    const licParts: string[] = [];
    if (armsBuyer.armsLicenseNo) licParts.push(`Arms Lic No: ${armsBuyer.armsLicenseNo}`);
    if (armsBuyer.uin) licParts.push(`UIN: ${armsBuyer.uin}`);
    if (armsBuyer.licenseValidUpto) licParts.push(`Valid Upto: ${armsBuyer.licenseValidUpto}`);
    if (licParts.length > 0) {
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42);
      const line1 = doc.splitTextToSize(licParts.join('  |  '), innerR - innerL);
      doc.text(line1, innerL, buyerY);
      buyerY += line1.length * (isA5 ? 3.1 : 3.9);
    }

    const extraParts: string[] = [];
    if (armsBuyer.idProofType || armsBuyer.idProofNumber) {
      extraParts.push(
        `${armsBuyer.idProofType || 'ID Proof'}: ${armsBuyer.idProofNumber || 'Verified'}`
      );
    }
    if (armsBuyer.nocPermitNo) {
      extraParts.push(`NOC / Transport Permit: ${armsBuyer.nocPermitNo}`);
    }
    if (extraParts.length > 0) {
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(51, 65, 85);
      const line2 = doc.splitTextToSize(extraParts.join('  |  '), innerR - innerL);
      doc.text(line2, innerL, buyerY);
      buyerY += line2.length * (isA5 ? 3.1 : 3.9);
    }
  }

  const getUnitExGstRate = (item: (typeof items)[number]) =>
    item.ratePerUnit > 0
      ? item.ratePerUnit
      : item.quantity > 0
        ? round2(item.taxableValue / item.quantity)
        : 0;

  const tableStartY = buyerY + 2;
  const tableMargin = { left: innerL, right: outerM + (isA5 ? 3 : 4) };

  if (isArmsInvoice) {
    const armsHead = isCompositionSupply
      ? [['#', 'Make & Model', 'Bore', 'Serial No.', 'HSN', 'Qty', 'Rate', 'Total (Rs.)']]
      : [
          [
            '#',
            'Make & Model',
            'Bore',
            'Serial No.',
            'HSN',
            'Qty',
            'Rate',
            'Taxable',
            invoice.isInterState ? 'IGST' : 'CGST+SGST',
            'Total',
          ],
        ];

    const armsBody = items.map((item, idx) => {
      const split = calculateTaxSplitByRegime(
        item.taxableValue,
        item.gstRate,
        invoice.isInterState
      );
      if (isCompositionSupply) {
        return [
          String(idx + 1),
          item.description,
          item.boreCaliber || '-',
          item.weaponSerialNo || '-',
          item.hsnSac || '-',
          `${item.quantity} ${item.unit}`,
          formatNumberIN(item.ratePerUnit),
          formatNumberIN(item.taxableValue),
        ];
      }
      const taxText = invoice.isInterState
        ? `${formatNumberIN(split.igst)}\n(${item.gstRate}%)`
        : `${formatNumberIN(split.cgst)}+${formatNumberIN(split.sgst)}\n(${item.gstRate / 2}%+${item.gstRate / 2}%)`;

      return [
        String(idx + 1),
        item.description,
        item.boreCaliber || '-',
        item.weaponSerialNo || '-',
        item.hsnSac || '-',
        `${item.quantity} ${item.unit}`,
        formatNumberIN(item.ratePerUnit),
        formatNumberIN(item.taxableValue),
        taxText,
        formatNumberIN(split.totalAmount),
      ];
    });

    autoTable(doc, {
      startY: tableStartY,
      margin: tableMargin,
      theme: 'grid',
      headStyles: {
        fillColor: [15, 23, 42],
        textColor: 255,
        fontSize: isA5 ? 5.8 : 7.2,
        cellPadding: isA5 ? 0.9 : 1.4,
      },
      bodyStyles: {
        fontSize: isA5 ? 5.8 : 7.3,
        textColor: [15, 23, 42],
        cellPadding: isA5 ? 0.9 : 1.4,
      },
      columnStyles: isCompositionSupply
        ? {
            0: { halign: 'center', cellWidth: isA5 ? 5.5 : 8 },
            2: { halign: 'center', cellWidth: isA5 ? 11 : 15 },
            3: { cellWidth: isA5 ? 19 : 26 },
            4: { halign: 'center', cellWidth: isA5 ? 10 : 13 },
            5: { halign: 'right', cellWidth: isA5 ? 11 : 15 },
            6: { halign: 'right', cellWidth: isA5 ? 15 : 21 },
            7: { halign: 'right', cellWidth: isA5 ? 17 : 23 },
          }
        : {
            0: { halign: 'center', cellWidth: isA5 ? 5 : 6.5 },
            2: { halign: 'center', cellWidth: isA5 ? 9 : 13 },
            3: { cellWidth: isA5 ? 15 : 21 },
            4: { halign: 'center', cellWidth: isA5 ? 8.5 : 11 },
            5: { halign: 'right', cellWidth: isA5 ? 9.5 : 13 },
            6: { halign: 'right', cellWidth: isA5 ? 12.5 : 17 },
            7: { halign: 'right', cellWidth: isA5 ? 13 : 18 },
            8: { halign: 'right', cellWidth: isA5 ? 17.5 : 23 },
            9: { halign: 'right', cellWidth: isA5 ? 14 : 20 },
          },
      head: armsHead,
      body: armsBody,
    });
  } else if (isCompositionSupply) {
    autoTable(doc, {
      startY: tableStartY,
      margin: tableMargin,
      theme: 'grid',
      headStyles: {
        fillColor: [15, 23, 42],
        textColor: 255,
        fontSize: isPharmacyInvoice ? (isA5 ? 6 : 7.4) : isA5 ? 6.8 : 8,
        ...(isPharmacyInvoice ? { cellPadding: isA5 ? 1 : 1.5 } : {}),
      },
      bodyStyles: {
        fontSize: isPharmacyInvoice ? (isA5 ? 6.1 : 7.6) : isA5 ? 7 : 8.5,
        textColor: [15, 23, 42],
        ...(isPharmacyInvoice ? { cellPadding: isA5 ? 1 : 1.5 } : {}),
      },
      columnStyles: isPharmacyInvoice
        ? {
            0: { halign: 'center', cellWidth: isA5 ? 5.5 : 8 },
            2: { cellWidth: isA5 ? 16.5 : 22 },
            3: { halign: 'center', cellWidth: isA5 ? 12 : 16 },
            4: { halign: 'center', cellWidth: isA5 ? 11 : 15 },
            5: { halign: 'right', cellWidth: isA5 ? 11 : 16 },
            6: { halign: 'right', cellWidth: isA5 ? 16 : 21 },
            7: { halign: 'right', cellWidth: isA5 ? 17 : 22 },
          }
        : {
            0: { halign: 'center', cellWidth: isA5 ? 7 : 10 },
            2: { halign: 'center', cellWidth: isA5 ? 15 : 22 },
            3: { halign: 'right', cellWidth: isA5 ? 14 : 20 },
            4: { halign: 'right', cellWidth: isA5 ? 20 : 28 },
            5: { halign: 'right', cellWidth: isA5 ? 22 : 30 },
          },
      head: isPharmacyInvoice
        ? [
            [
              '#',
              'Medicine / Description',
              'Batch No.',
              'Exp.',
              'HSN',
              'Qty',
              'Rate (Rs.)',
              'Amount (Rs.)',
            ],
          ]
        : [['#', 'Description of Goods / Services', 'HSN/SAC', 'Qty', 'Rate (Rs.)', 'Amount (Rs.)']],
      body: items.map((item, idx) => {
        const unitExGst = getUnitExGstRate(item);
        return isPharmacyInvoice
          ? [
              String(idx + 1),
              item.description,
              item.batchNo || '-',
              item.expiryDate ? formatExpiryDisplay(item.expiryDate) : '-',
              item.hsnSac || '-',
              `${item.quantity} ${item.unit}`,
              formatNumberIN(unitExGst),
              formatNumberIN(item.taxableValue),
            ]
          : [
              String(idx + 1),
              item.description,
              item.hsnSac || '-',
              `${item.quantity} ${item.unit}`,
              formatNumberIN(unitExGst),
              formatNumberIN(item.taxableValue),
            ];
      }),
    });
  } else {
    autoTable(doc, {
      startY: tableStartY,
      margin: tableMargin,
      theme: 'grid',
      headStyles: {
        fillColor: [15, 23, 42],
        textColor: 255,
        fontSize: isPharmacyInvoice ? (isA5 ? 5.9 : 7.4) : isA5 ? 6.8 : 8,
        ...(isPharmacyInvoice ? { cellPadding: isA5 ? 1 : 1.5 } : {}),
      },
      bodyStyles: {
        fontSize: isPharmacyInvoice ? (isA5 ? 6 : 7.6) : isA5 ? 7 : 8.5,
        textColor: [15, 23, 42],
        ...(isPharmacyInvoice ? { cellPadding: isA5 ? 1 : 1.5 } : {}),
      },
      columnStyles: isPharmacyInvoice
        ? {
            0: { halign: 'center', cellWidth: isA5 ? 5 : 7.5 },
            2: { cellWidth: isA5 ? 15.5 : 21 },
            3: { halign: 'center', cellWidth: isA5 ? 11.5 : 15 },
            4: { halign: 'center', cellWidth: isA5 ? 10.5 : 14.5 },
            5: { halign: 'right', cellWidth: isA5 ? 10.5 : 15 },
            6: { halign: 'right', cellWidth: isA5 ? 14.5 : 19 },
            7: { halign: 'right', cellWidth: isA5 ? 15.5 : 20 },
            8: { halign: 'center', cellWidth: isA5 ? 9 : 12 },
          }
        : {
            0: { halign: 'center', cellWidth: isA5 ? 7 : 10 },
            2: { halign: 'center', cellWidth: isA5 ? 14 : 20 },
            3: { halign: 'right', cellWidth: isA5 ? 13 : 18 },
            4: { halign: 'right', cellWidth: isA5 ? 18 : 26 },
            5: { halign: 'right', cellWidth: isA5 ? 19 : 26 },
            6: { halign: 'center', cellWidth: isA5 ? 11 : 16 },
          },
      head: isPharmacyInvoice
        ? [
            [
              '#',
              'Medicine / Description',
              'Batch No.',
              'Exp.',
              'HSN',
              'Qty',
              'Rate (Rs.)',
              'Taxable (Rs.)',
              'GST %',
            ],
          ]
        : [['#', 'Description of Goods / Services', 'HSN/SAC', 'Qty', 'Rate (Rs.)', 'Taxable (Rs.)', 'GST %']],
      body: items.map((item, idx) => {
        const unitExGst = getUnitExGstRate(item);
        return isPharmacyInvoice
          ? [
              String(idx + 1),
              item.description,
              item.batchNo || '-',
              item.expiryDate ? formatExpiryDisplay(item.expiryDate) : '-',
              item.hsnSac || '-',
              `${item.quantity} ${item.unit}`,
              formatNumberIN(unitExGst),
              formatNumberIN(item.taxableValue),
              `${item.gstRate}%`,
            ]
          : [
              String(idx + 1),
              item.description,
              item.hsnSac || '-',
              `${item.quantity} ${item.unit}`,
              formatNumberIN(unitExGst),
              formatNumberIN(item.taxableValue),
              `${item.gstRate}%`,
            ];
      }),
    });
  }

  const afterItemsY =
    (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY +
    (isA5 ? 4 : 6);

  const totalBillValue = isCompositionSupply
    ? invoice.taxableValue
    : invoice.totalAmount;
  const roundMode = getActiveFigureRoundMode();
  const isRoundedGrandTotal = roundMode !== 'exact';
  const pdfRoundRuleLabel = getFigureRoundRuleLabel(roundMode).replace(
    '₹',
    'Rs. '
  );
  const { roundOffDiff } = getGrandTotalRoundOff(totalBillValue, roundMode);
  const roundOffRow: [string, string][] =
    isRoundedGrandTotal || roundOffDiff !== 0
      ? [
          [
            pdfRoundRuleLabel ? `Round Off (${pdfRoundRuleLabel})` : 'Round Off',
            roundOffDiff > 0
              ? `+Rs. ${formatExactNumberIN(roundOffDiff)}`
              : roundOffDiff < 0
                ? `-Rs. ${formatExactNumberIN(Math.abs(roundOffDiff))}`
                : `Rs. ${formatExactNumberIN(0)}`,
          ],
        ]
      : [];

  const totalsLeftMargin = isA5 ? 64 : 105;

  if (isCompositionSupply) {
    autoTable(doc, {
      startY: afterItemsY,
      margin: { left: totalsLeftMargin, right: tableMargin.right },
      theme: 'grid',
      bodyStyles: { fontSize: isA5 ? 7.5 : 9, textColor: [15, 23, 42] },
      columnStyles: {
        1: { halign: 'right', fontStyle: 'bold' },
      },
      body: [
        ...roundOffRow,
        [
          isRoundedGrandTotal ? 'Total Bill Value (Rounded)' : 'Total Bill Value',
          `Rs. ${formatGrandTotalNumberIN(totalBillValue)}`,
        ],
      ],
    });
  } else {
    autoTable(doc, {
      startY: afterItemsY,
      margin: { left: totalsLeftMargin, right: tableMargin.right },
      theme: 'grid',
      bodyStyles: {
        fontSize: isA5 ? 7 : 8.5,
        textColor: [15, 23, 42],
        cellPadding: isA5 ? 1.1 : 1.5,
      },
      columnStyles: {
        1: { halign: 'right', fontStyle: 'bold' },
      },
      body: [
        ['Total Taxable Value', `Rs. ${formatNumberIN(invoice.taxableValue)}`],
        ...(invoice.isInterState
          ? rateBuckets.map((bucket) => [
              `IGST @ ${bucket.gstRate}%`,
              `Rs. ${formatNumberIN(bucket.igst)}`,
            ])
          : rateBuckets.flatMap((bucket) => [
              [`CGST @ ${bucket.gstRate / 2}%`, `Rs. ${formatNumberIN(bucket.cgst)}`],
              [`SGST @ ${bucket.gstRate / 2}%`, `Rs. ${formatNumberIN(bucket.sgst)}`],
            ])),
        ['Total GST Tax', `Rs. ${formatNumberIN(invoice.totalTax)}`],
        ...roundOffRow,
        [
          isRoundedGrandTotal
            ? 'Grand Total Invoice Value (Rounded)'
            : 'Grand Total Invoice Value',
          `Rs. ${formatGrandTotalNumberIN(totalBillValue)}`,
        ],
      ],
    });
  }

  const afterTotalsY =
    (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY +
    (isA5 ? 4 : 6);
  let textCursorY = afterTotalsY;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isA5 ? 7 : 8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(
    isRoundedGrandTotal
      ? 'Amount Chargeable (in Words - Rounded):'
      : 'Amount Chargeable (in Words):',
    innerL,
    textCursorY
  );
  textCursorY += isA5 ? 3.5 : 4.5;

  doc.setFont('helvetica', 'normal');
  const wordsLines = doc.splitTextToSize(
    amountToGrandTotalWords(totalBillValue),
    innerR - innerL
  );
  doc.text(wordsLines, innerL, textCursorY);
  textCursorY += wordsLines.length * (isA5 ? 3.2 : 4) + 2;

  if (isNote && invoice.noteReason) {
    doc.setFont('helvetica', 'bold');
    doc.text('Reason for Note:', innerL, textCursorY);
    textCursorY += isA5 ? 3.4 : 4.2;
    doc.setFont('helvetica', 'normal');
    const reasonLines = doc.splitTextToSize(invoice.noteReason, innerR - innerL);
    doc.text(reasonLines, innerL, textCursorY);
    textCursorY += reasonLines.length * (isA5 ? 3.2 : 4) + 1.5;
  }

  if (isRcm && !isCompositionSupply) {
    doc.setFont('helvetica', 'bold');
    doc.text(
      'Reverse Charge Mechanism: Tax on this supply is payable by the Recipient.',
      innerL,
      textCursorY
    );
    textCursorY += isA5 ? 3.6 : 4.5;
  }

  if (invoice.notes) {
    doc.setFont('helvetica', 'bold');
    doc.text('Terms & Notes:', innerL, textCursorY);
    textCursorY += isA5 ? 3.4 : 4.2;
    doc.setFont('helvetica', 'normal');
    const noteLines = doc.splitTextToSize(
      invoice.notes,
      innerR - innerL
    );
    doc.text(noteLines, innerL, textCursorY);
    textCursorY += noteLines.length * (isA5 ? 3.2 : 4);
  }

  // Footer with Dealer Stamp Box & Authorized Signatory
  const footerTopY = pageH - outerM - (isA5 ? 20 : 25);
  if (textCursorY > footerTopY - 4) {
    doc.addPage();
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.4);
    doc.rect(outerM, outerM, pageW - outerM * 2, pageH - outerM * 2);
  }
  doc.setDrawColor(203, 213, 225);
  doc.line(innerL, footerTopY - 2, innerR, footerTopY - 2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(isA5 ? 6.5 : 8);
  doc.setTextColor(71, 85, 105);
  doc.text(`Subject to ${supplier.stateName} Jurisdiction`, innerL, footerTopY + 3);
  if (isArmsInvoice) {
    doc.text(
      'Buyer Signature: ___________________',
      innerL,
      footerTopY + (isA5 ? 13 : 17)
    );
  }

  // Dealer Stamp box
  const stampW = isA5 ? 28 : 34;
  const stampH = isA5 ? 14 : 18;
  const stampX = innerR - stampW - (isA5 ? 34 : 44);
  doc.setDrawColor(148, 163, 184);
  doc.rect(stampX, footerTopY + 1, stampW, stampH);
  doc.setFontSize(isA5 ? 5.8 : 7);
  doc.setTextColor(100, 116, 139);
  doc.text('Dealer Stamp / Seal', stampX + stampW / 2, footerTopY + stampH - 1.5, {
    align: 'center',
  });

  // Authorized Signatory
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isA5 ? 7 : 8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`For ${supplier.shopName}`, innerR, footerTopY + 4, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.text('Authorized Signatory', innerR, footerTopY + (isA5 ? 16 : 19), {
    align: 'right',
  });

  doc.save(
    `${isCompositionSupply ? 'Bill_of_Supply' : 'Tax_Invoice'}_${safeFileSlug(invoice.invoiceNo)}.pdf`
  );
}

export function exportQuarterlyCmp08Excel(
  shop: ShopClient,
  cmp08: Cmp08Summary
) {
  const wb = XLSX.utils.book_new();

  const summaryRows = [
    ['QUARTERLY FORM GST CMP-08 RETURN SUMMARY'],
    ['Client Shop', shop.shopName, 'GSTIN', shop.gstin],
    ['Owner Name', shop.ownerName, 'State', `${shop.stateCode} - ${shop.stateName}`],
    ['Registration Type', 'Composition Scheme (1%)', 'Return Period', `${cmp08.fiscalYearLabel} · ${cmp08.quarterLabel}`],
    [],
    ['CMP-08 TAX LIABILITY SUMMARY'],
    ['Particulars', 'Value / Turnover (INR)', 'IGST (INR)', 'CGST @ 0.5% (INR)', 'SGST @ 0.5% (INR)', 'Total Tax Payable (INR)'],
    [
      'Outward Supplies (Turnover including exempted/nil-rated)',
      exportAmount(cmp08.totalTurnover),
      0,
      exportAmount(cmp08.cgstPayable),
      exportAmount(cmp08.sgstPayable),
      exportAmount(cmp08.totalTaxPayable),
    ],
    [
      'Eligible Input Tax Credit (ITC)',
      0,
      0,
      0,
      0,
      0,
    ],
    [
      'Net Tax Payable in Cash (1% Composition Tax)',
      exportAmount(cmp08.totalTurnover),
      0,
      exportAmount(cmp08.cgstPayable),
      exportAmount(cmp08.sgstPayable),
      exportAmount(cmp08.totalTaxPayable),
    ],
  ];
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'CMP-08 Summary');

  const salesRows = [
    ['Bill Date', 'Bill of Supply No', 'Customer Name', 'Place of Supply', 'HSN', 'Description', 'Bill Value (INR)'],
    ...cmp08.salesInvoices.map((inv) => [
      inv.date,
      inv.invoiceNo,
      inv.partyName,
      `${inv.partyStateCode}-${inv.partyStateName}`,
      inv.hsnCode,
      inv.description,
      exportAmount(inv.taxableValue),
    ]),
    ['TOTAL QUARTERLY TURNOVER', '', '', '', '', '', exportAmount(cmp08.totalTurnover)],
  ];
  const wsSales = XLSX.utils.aoa_to_sheet(salesRows);
  XLSX.utils.book_append_sheet(wb, wsSales, 'Bills of Supply');

  const purRows = [
    ['Date', 'Invoice No', 'Supplier Name', 'Supplier GSTIN', 'Taxable Value', 'GST Paid (No ITC)', 'Total Value'],
    ...cmp08.purchaseInvoices.map((inv) => [
      inv.date,
      inv.invoiceNo,
      inv.partyName,
      inv.partyGstin,
      exportAmount(inv.taxableValue),
      exportAmount(inv.totalTax),
      exportAmount(inv.totalAmount),
    ]),
  ];
  const wsPur = XLSX.utils.aoa_to_sheet(purRows);
  XLSX.utils.book_append_sheet(wb, wsPur, 'Purchases (No ITC)');

  XLSX.writeFile(
    wb,
    `CMP08_${safeFileSlug(shop.shopName)}_${cmp08.fiscalYearLabel.replace(/\s+/g, '_')}_${cmp08.quarter}.xlsx`
  );
}

export function exportQuarterlyCmp08Pdf(
  shop: ShopClient,
  cmp08: Cmp08Summary
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text('FORM GST CMP-08 — QUARTERLY RETURN SUMMARY', 14, 16);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  doc.text(`Client Shop: ${shop.shopName} (Composition Scheme - 1%)`, 14, 23);
  doc.text(`GSTIN: ${shop.gstin}   |   State: ${shop.stateName} (Code ${shop.stateCode})`, 14, 28);
  doc.text(
    `Owner: ${shop.ownerName}   |   Period: ${cmp08.fiscalYearLabel} · ${cmp08.quarterLabel}`,
    14,
    33
  );

  doc.setDrawColor(203, 213, 225);
  doc.line(14, 36, 196, 36);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text('1. CMP-08 Tax Liability & ITC Eligibility Summary', 14, 43);

  autoTable(doc, {
    startY: 46,
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
    },
    head: [['Description', 'Turnover (Rs.)', 'IGST (Rs.)', 'CGST 0.5%', 'SGST 0.5%', 'Total Tax (Rs.)']],
    body: [
      [
        'Outward Supplies (Composition @ 1%)',
        formatNumberIN(cmp08.totalTurnover),
        formatNumberIN(0),
        formatNumberIN(cmp08.cgstPayable),
        formatNumberIN(cmp08.sgstPayable),
        formatNumberIN(cmp08.totalTaxPayable),
      ],
      [
        'Input Tax Credit (Not Eligible u/s 10)',
        formatNumberIN(0),
        formatNumberIN(0),
        formatNumberIN(0),
        formatNumberIN(0),
        formatNumberIN(0),
      ],
      [
        'NET CASH TAX PAYABLE (CMP-08)',
        formatNumberIN(cmp08.totalTurnover),
        formatNumberIN(0),
        formatNumberIN(cmp08.cgstPayable),
        formatNumberIN(cmp08.sgstPayable),
        formatNumberIN(cmp08.totalTaxPayable),
      ],
    ],
  });

  const afterSummaryY =
    (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(
    `2. Outward Bills of Supply (${cmp08.salesInvoices.length} Bills in ${cmp08.quarter})`,
    14,
    afterSummaryY
  );

  autoTable(doc, {
    startY: afterSummaryY + 3,
    theme: 'grid',
    headStyles: { fillColor: [15, 118, 110], textColor: 255, fontSize: 8 },
    bodyStyles: { fontSize: 8, textColor: [30, 41, 59] },
    columnStyles: {
      4: { halign: 'right' },
    },
    head: [['Date', 'Bill No', 'Customer', 'Place of Supply', 'Bill Value (Rs.)']],
    body:
      cmp08.salesInvoices.length > 0
        ? [
            ...cmp08.salesInvoices.map((inv) => [
              inv.date,
              inv.invoiceNo,
              inv.partyName,
              `${inv.partyStateCode}-${inv.partyStateName}`,
              formatNumberIN(inv.taxableValue),
            ]),
            [
              'TOTAL',
              `${cmp08.salesInvoices.length} Bills`,
              '',
              '',
              formatNumberIN(cmp08.totalTurnover),
            ],
          ]
        : [['No Bills of Supply recorded in this quarter', '', '', '', formatNumberIN(0)]],
  });

  doc.save(
    `CMP08_${safeFileSlug(shop.shopName)}_${cmp08.fiscalYearLabel.replace(/\s+/g, '_')}_${cmp08.quarter}.pdf`
  );
}

export function exportSampleWholesalerInvoicePdf() {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();

  doc.setFillColor(11, 28, 54);
  doc.rect(10, 10, pageW - 20, 22, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('M/S ZORAM PHARMA DISTRIBUTORS (WHOLESALE)', 15, 18);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    'Chanmari West, Aizawl, Mizoram - 796007  |  Ph: +91 98620 44510  |  Email: billing@zorampharma.example',
    15,
    23.5
  );
  doc.text(
    'GSTIN: 15AAACZ4410K1Z2   |   Drug Lic. No: MZ-AZL-20B/21B-1042   |   State: 15 - Mizoram',
    15,
    28.5
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('TAX INVOICE', pageW - 15, 18, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text('Original for Recipient', pageW - 15, 23.5, { align: 'right' });
  doc.text('SAMPLE FORMAT (FOR REFERENCE)', pageW - 15, 28.5, { align: 'right' });

  doc.setTextColor(15, 23, 42);
  doc.setDrawColor(203, 213, 225);
  doc.rect(10, 35, 175, 24);
  doc.rect(188, 35, pageW - 198, 24);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('BILLED TO (RETAIL PHARMACY):', 13, 40);
  doc.setFontSize(10);
  doc.text('LALHMANGAIHA MEDICAL STORE (SAMPLE)', 13, 45.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text('Dawrpui Main Road, Aizawl, Mizoram - 796001  |  Ph: 94361-11223', 13, 50.5);
  doc.text(
    'Party GSTIN: 15BBBPL9021M1Z8   |   DL No: MZ-AZL-20/21-0788   |   POS: 15 - Mizoram',
    13,
    55.5
  );

  doc.setFont('helvetica', 'bold');
  doc.text('Invoice No:', 192, 40.5);
  doc.text('Invoice Date:', 192, 45.5);
  doc.text('Terms / Due:', 192, 50.5);
  doc.text('MR / Salesman:', 192, 55.5);
  doc.setFont('helvetica', 'normal');
  doc.text('ZPD/26-27/1842', 222, 40.5);
  doc.text('12-12-2026', 222, 45.5);
  doc.text('Credit - 15 Days', 222, 50.5);
  doc.text('R. Lalnuntluanga', 222, 55.5);

  const items = [
    {
      sno: '1',
      hsn: '3004',
      name: 'DOLO 650MG TABLET (MICRO LABS)',
      pack: '1x15',
      batch: 'DL2604A',
      exp: '08/27',
      qty: 20,
      free: 2,
      mrp: 34.0,
      ptr: 24.5,
      disc: 2,
      gst: 5,
    },
    {
      sno: '2',
      hsn: '3004',
      name: 'AUGMENTIN 625 DUO TAB (GSK)',
      pack: '1x10',
      batch: 'GS8841B',
      exp: '11/27',
      qty: 10,
      free: 1,
      mrp: 205.0,
      ptr: 148.0,
      disc: 0,
      gst: 5,
    },
    {
      sno: '3',
      hsn: '3004',
      name: 'PAN-D CAPSULE (ALKEM)',
      pack: '1x15',
      batch: 'AL2611C',
      exp: '05/28',
      qty: 15,
      free: 0,
      mrp: 210.0,
      ptr: 152.0,
      disc: 5,
      gst: 5,
    },
    {
      sno: '4',
      hsn: '3004',
      name: 'NORMAL SALINE IV FLUID 500ML',
      pack: '500ml',
      batch: 'NS2608X',
      exp: '12/28',
      qty: 40,
      free: 4,
      mrp: 58.0,
      ptr: 36.0,
      disc: 0,
      gst: 5,
    },
    {
      sno: '5',
      hsn: '9018',
      name: 'DISPOVAN 5ML SYRINGE W/ NEEDLE',
      pack: '1x100',
      batch: 'DV9042',
      exp: '09/29',
      qty: 5,
      free: 0,
      mrp: 550.0,
      ptr: 360.0,
      disc: 0,
      gst: 12,
    },
    {
      sno: '6',
      hsn: '2106',
      name: 'DEXORANGE SYRUP 200ML (FRANCO)',
      pack: '200ml',
      batch: 'DX4410',
      exp: '03/27',
      qty: 12,
      free: 1,
      mrp: 175.0,
      ptr: 124.0,
      disc: 2,
      gst: 18,
    },
  ];

  const rows = items.map((it) => {
    const gross = it.qty * it.ptr;
    const taxable = +(gross * (1 - it.disc / 100)).toFixed(2);
    const tax = +(taxable * (it.gst / 100)).toFixed(2);
    const net = +(taxable + tax).toFixed(2);
    return { ...it, taxable, tax, net };
  });

  autoTable(doc, {
    startY: 62,
    margin: { left: 10, right: 10 },
    theme: 'grid',
    styles: {
      fontSize: 7.8,
      cellPadding: 1.8,
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      halign: 'center',
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 9 },
      1: { halign: 'center', cellWidth: 14 },
      2: { halign: 'left', cellWidth: 66 },
      3: { halign: 'center', cellWidth: 14 },
      4: { halign: 'center', cellWidth: 22 },
      5: { halign: 'center', cellWidth: 14 },
      6: { halign: 'right', cellWidth: 13 },
      7: { halign: 'right', cellWidth: 12 },
      8: { halign: 'right', cellWidth: 18 },
      9: { halign: 'right', cellWidth: 18 },
      10: { halign: 'right', cellWidth: 13 },
      11: { halign: 'right', cellWidth: 23 },
      12: { halign: 'center', cellWidth: 14 },
      13: { halign: 'right', cellWidth: 27, fontStyle: 'bold' },
    },
    head: [
      [
        'S.No',
        'HSN',
        'Product / Medicine Name',
        'Pack',
        'Batch No.',
        'Exp.',
        'Qty',
        'Free',
        'MRP (Rs)',
        'PTR/Rate',
        'Disc%',
        'Taxable',
        'GST%',
        'Net Amt',
      ],
    ],
    body: rows.map((r) => [
      r.sno,
      r.hsn,
      r.name,
      r.pack,
      r.batch,
      r.exp,
      String(r.qty),
      String(r.free),
      r.mrp.toFixed(2),
      r.ptr.toFixed(2),
      `${r.disc}%`,
      r.taxable.toFixed(2),
      `${r.gst}%`,
      r.net.toFixed(2),
    ]),
  });

  const afterItemsY =
    (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5;

  const slabMap = new Map<number, { taxable: number; cgst: number; sgst: number }>();
  for (const r of rows) {
    const prev = slabMap.get(r.gst) ?? { taxable: 0, cgst: 0, sgst: 0 };
    const halfTax = +(r.tax / 2).toFixed(2);
    const otherHalf = +(r.tax - halfTax).toFixed(2);
    slabMap.set(r.gst, {
      taxable: +(prev.taxable + r.taxable).toFixed(2),
      cgst: +(prev.cgst + halfTax).toFixed(2),
      sgst: +(prev.sgst + otherHalf).toFixed(2),
    });
  }

  const totalTaxable = rows.reduce((s, r) => s + r.taxable, 0);
  const totalCgst = Array.from(slabMap.values()).reduce((s, v) => s + v.cgst, 0);
  const totalSgst = Array.from(slabMap.values()).reduce((s, v) => s + v.sgst, 0);
  const exactTotal = +(totalTaxable + totalCgst + totalSgst).toFixed(2);
  const grandTotal = Math.round(exactTotal);
  const roundOff = +(grandTotal - exactTotal).toFixed(2);

  autoTable(doc, {
    startY: afterItemsY,
    margin: { left: 10, right: 130 },
    theme: 'grid',
    styles: {
      fontSize: 7.8,
      cellPadding: 1.8,
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
    },
    head: [['GST Slab', 'Taxable Value', 'CGST', 'SGST', 'Total Tax']],
    body: Array.from(slabMap.entries()).map(([rate, v]) => [
      `${rate}% GST`,
      v.taxable.toFixed(2),
      v.cgst.toFixed(2),
      v.sgst.toFixed(2),
      (v.cgst + v.sgst).toFixed(2),
    ]),
  });

  const summaryX = 175;
  doc.setDrawColor(203, 213, 225);
  doc.rect(summaryX, afterItemsY, pageW - 10 - summaryX, 42);
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text('Total Taxable Value:', summaryX + 4, afterItemsY + 7);
  doc.text(`Rs. ${totalTaxable.toFixed(2)}`, pageW - 14, afterItemsY + 7, { align: 'right' });
  doc.text('Total CGST:', summaryX + 4, afterItemsY + 13);
  doc.text(`Rs. ${totalCgst.toFixed(2)}`, pageW - 14, afterItemsY + 13, { align: 'right' });
  doc.text('Total SGST:', summaryX + 4, afterItemsY + 19);
  doc.text(`Rs. ${totalSgst.toFixed(2)}`, pageW - 14, afterItemsY + 19, { align: 'right' });
  doc.text('Round Off:', summaryX + 4, afterItemsY + 25);
  doc.text(`${roundOff >= 0 ? '+' : ''}${roundOff.toFixed(2)}`, pageW - 14, afterItemsY + 25, {
    align: 'right',
  });

  doc.line(summaryX, afterItemsY + 29, pageW - 10, afterItemsY + 29);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('GRAND TOTAL:', summaryX + 4, afterItemsY + 37);
  doc.text(`Rs. ${grandTotal.toFixed(2)}`, pageW - 14, afterItemsY + 37, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Terms: Subject to Aizawl Jurisdiction. Check Batch No. & Expiry on delivery. Sample PDF for Pharma Wholesale format reference.',
    10,
    198
  );

  doc.save('Sample_Pharma_Wholesaler_Invoice.pdf');
}

export function exportMonthlyGstr7Json(
  shop: ShopClient,
  gstr7: Gstr7MonthlySummary
) {
  const [yr = '2026', mo = '01'] = gstr7.month.split('-');
  const fp = `${mo.padStart(2, '0')}${yr}`;

  const payload = {
    gstin: shop.gstin,
    fp,
    tds: gstr7.deducteeRows.map((row) => ({
      gstin_ded: row.partyGstin,
      amt_ded: exportAmount(row.taxableValue),
      iamt: exportAmount(row.igstTds),
      camt: exportAmount(row.cgstTds),
      samt: exportAmount(row.sgstTds),
    })),
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  triggerDownload(
    blob,
    `GSTR7_${safeFileSlug(shop.shopName)}_${gstr7.month}.json`
  );
}

export function exportMonthlyGstr7Excel(
  shop: ShopClient,
  gstr7: Gstr7MonthlySummary
) {
  const wb = XLSX.utils.book_new();

  const summaryRows = [
    ['FORM GSTR-7 — MONTHLY GST TDS RETURN SUMMARY (SEC 51)'],
    ['Govt Dept / DDO', shop.shopName, 'TDS GSTIN / TAN-GSTIN', shop.gstin],
    ['DDO / Officer', shop.ownerName, 'State', `${shop.stateCode} - ${shop.stateName}`],
    ['Registration Type', 'Govt Dept / DDO (GSTR-7 TDS · 2%)', 'Return Period', gstr7.month],
    ['Return Status', gstr7.isNilReturn ? 'NIL GSTR-7 Return (No TDS > Rs 2.5L)' : `${gstr7.eligibleCount} TDS-Eligible Bills`, '', ''],
    [],
    ['GSTR-7 TAX DEDUCTED AT SOURCE SUMMARY (2%)'],
    ['Particulars', 'Contract / Taxable Value (INR)', 'IGST 2% (INR)', 'CGST 1% (INR)', 'SGST 1% (INR)', 'Total TDS Payable (INR)'],
    [
      'Total Contractor / Purchase Bills Recorded',
      exportAmount(gstr7.totalPurchaseTaxable),
      0,
      0,
      0,
      0,
    ],
    [
      'Table 3: TDS-Eligible Contracts (> Rs 2,50,000 / Marked)',
      exportAmount(gstr7.eligibleTaxable),
      exportAmount(gstr7.igstTds),
      exportAmount(gstr7.cgstTds),
      exportAmount(gstr7.sgstTds),
      exportAmount(gstr7.totalTds),
    ],
  ];
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'GSTR-7 Summary');

  const table3Rows = [
    ['Supplier / Contractor GSTIN', 'Deductee Name', 'State', 'Bills Count', 'Amount Paid / Taxable (INR)', 'IGST TDS 2%', 'CGST TDS 1%', 'SGST TDS 1%', 'Total TDS 2%'],
    ...gstr7.deducteeRows.map((row) => [
      row.partyGstin,
      row.partyName,
      `${row.partyStateCode}-${row.partyStateName}`,
      row.billCount,
      exportAmount(row.taxableValue),
      exportAmount(row.igstTds),
      exportAmount(row.cgstTds),
      exportAmount(row.sgstTds),
      exportAmount(row.totalTds),
    ]),
    [
      'TOTAL TABLE 3',
      '',
      '',
      gstr7.eligibleCount,
      exportAmount(gstr7.eligibleTaxable),
      exportAmount(gstr7.igstTds),
      exportAmount(gstr7.cgstTds),
      exportAmount(gstr7.sgstTds),
      exportAmount(gstr7.totalTds),
    ],
  ];
  const wsTable3 = XLSX.utils.aoa_to_sheet(table3Rows);
  XLSX.utils.book_append_sheet(wb, wsTable3, 'Table 3 Deductee-wise');

  const billSheetRows = [
    ['Date', 'Bill / Inv No', 'Contractor / Supplier', 'GSTIN', 'State', 'Taxable Value', 'GST on Bill', 'TDS Status', 'IGST TDS', 'CGST TDS', 'SGST TDS', 'Total 2% TDS'],
    ...gstr7.billRows.map((b) => [
      b.invoice.date,
      b.invoice.invoiceNo,
      b.invoice.partyName,
      b.invoice.partyGstin,
      `${b.invoice.partyStateCode}-${b.invoice.partyStateName}`,
      exportAmount(b.taxableValue),
      exportAmount(b.invoice.totalTax),
      b.tdsEligible ? 'TDS 2% Applicable' : 'Exempt / Below Rs 2.5L',
      exportAmount(b.igstTds),
      exportAmount(b.cgstTds),
      exportAmount(b.sgstTds),
      exportAmount(b.totalTds),
    ]),
  ];
  const wsBills = XLSX.utils.aoa_to_sheet(billSheetRows);
  XLSX.utils.book_append_sheet(wb, wsBills, 'Contractor Bills');

  XLSX.writeFile(wb, `GSTR7_${safeFileSlug(shop.shopName)}_${gstr7.month}.xlsx`);
}

export function exportMonthlyGstr7Pdf(
  shop: ShopClient,
  gstr7: Gstr7MonthlySummary
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text('FORM GSTR-7 — MONTHLY GST TDS RETURN SUMMARY', 14, 16);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  doc.text(`Govt Dept / DDO: ${shop.shopName}`, 14, 23);
  doc.text(
    `Deductor GSTIN: ${shop.gstin}   |   State: ${shop.stateName} (Code ${shop.stateCode})`,
    14,
    28
  );
  doc.text(
    `DDO / Officer: ${shop.ownerName}   |   Period: ${gstr7.month}   |   ${
      gstr7.isNilReturn ? 'NIL RETURN' : `${gstr7.deducteeRows.length} Deductees`
    }`,
    14,
    33
  );

  doc.setDrawColor(203, 213, 225);
  doc.line(14, 36, 196, 36);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text('1. GSTR-7 Section 51 Tax Deducted at Source (2%) Summary', 14, 43);

  autoTable(doc, {
    startY: 46,
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
    },
    head: [
      ['Description', 'Taxable Value (Rs.)', 'IGST (2%)', 'CGST (1%)', 'SGST (1%)', 'Total TDS (Rs.)'],
    ],
    body: [
      [
        `All Contractor / Purchase Bills (${gstr7.allPurchases.length} Bills)`,
        formatNumberIN(gstr7.totalPurchaseTaxable),
        '—',
        '—',
        '—',
        '—',
      ],
      [
        `TDS-Eligible Contracts (${gstr7.eligibleCount} Bills)`,
        formatNumberIN(gstr7.eligibleTaxable),
        formatNumberIN(gstr7.igstTds),
        formatNumberIN(gstr7.cgstTds),
        formatNumberIN(gstr7.sgstTds),
        formatNumberIN(gstr7.totalTds),
      ],
    ],
  });

  const afterSummaryY =
    (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('2. GSTR-7 Table 3 — Deductee-wise TDS Details', 14, afterSummaryY);

  autoTable(doc, {
    startY: afterSummaryY + 3,
    theme: 'grid',
    headStyles: { fillColor: [15, 118, 110], textColor: 255, fontSize: 8 },
    bodyStyles: { fontSize: 8, textColor: [30, 41, 59] },
    columnStyles: {
      2: { halign: 'center' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right' },
      7: { halign: 'right' },
    },
    head: [
      ['Contractor / Supplier', 'GSTIN', 'Bills', 'Taxable (Rs.)', 'IGST (2%)', 'CGST (1%)', 'SGST (1%)', 'Total TDS'],
    ],
    body:
      gstr7.deducteeRows.length > 0
        ? [
            ...gstr7.deducteeRows.map((row) => [
              row.partyName,
              row.partyGstin,
              String(row.billCount),
              formatNumberIN(row.taxableValue),
              formatNumberIN(row.igstTds),
              formatNumberIN(row.cgstTds),
              formatNumberIN(row.sgstTds),
              formatNumberIN(row.totalTds),
            ]),
            [
              'TOTAL TABLE 3',
              `${gstr7.deducteeRows.length} GSTINs`,
              String(gstr7.eligibleCount),
              formatNumberIN(gstr7.eligibleTaxable),
              formatNumberIN(gstr7.igstTds),
              formatNumberIN(gstr7.cgstTds),
              formatNumberIN(gstr7.sgstTds),
              formatNumberIN(gstr7.totalTds),
            ],
          ]
        : [
            [
              'No TDS-eligible bills (> Rs 2,50,000) in this period — File NIL GSTR-7',
              '',
              '0',
              '0.00',
              '0.00',
              '0.00',
              '0.00',
              '0.00',
            ],
          ],
  });

  doc.save(`GSTR7_${safeFileSlug(shop.shopName)}_${gstr7.month}.pdf`);
}

function resolveGstr1FilingPeriod(periodKey: string): string {
  const qMatch = periodKey.match(/^(\d{4})-Q([1-4])$/);
  if (qMatch) {
    const fyStart = Number(qMatch[1]);
    const q = Number(qMatch[2]);
    if (q === 1) return `06${fyStart}`;
    if (q === 2) return `09${fyStart}`;
    if (q === 3) return `12${fyStart}`;
    return `03${fyStart + 1}`;
  }
  const [yr = '2026', mo = '01'] = periodKey.split('-');
  return `${mo.padStart(2, '0')}${yr}`;
}

function toGstPortalDate(isoDate: string): string {
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return isoDate;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

export function exportMonthlyGstr1Json(
  shop: ShopClient,
  periodKey: string,
  summary: MonthlyReturnsSummary
) {
  const fp = resolveGstr1FilingPeriod(periodKey);
  const { gstr1 } = summary;

  // Group Regular B2B invoices (Table 4A) by receiver GSTIN (ctin)
  const b2bByCtin = new Map<string, GstInvoice[]>();
  for (const inv of gstr1.b2bInvoices) {
    const ctin = inv.partyGstin.trim().toUpperCase();
    if (!ctin) continue;
    const list = b2bByCtin.get(ctin) ?? [];
    list.push(inv);
    b2bByCtin.set(ctin, list);
  }

  const b2b = Array.from(b2bByCtin.entries()).map(([ctin, invs]) => ({
    ctin,
    inv: invs.map((inv) => ({
      inum: inv.invoiceNo,
      idt: toGstPortalDate(inv.date),
      val: round2(inv.totalAmount),
      pos: inv.partyStateCode.padStart(2, '0'),
      rchrg: inv.isReverseCharge ? 'Y' : 'N',
      inv_typ: 'R',
      itms: getInvoiceRateBuckets(inv).map((slab, idx) => ({
        num: idx + 1,
        itm_det: inv.isInterState
          ? {
              rt: slab.gstRate,
              txval: round2(slab.taxableValue),
              iamt: round2(slab.igst),
              csamt: 0,
            }
          : {
              rt: slab.gstRate,
              txval: round2(slab.taxableValue),
              camt: round2(slab.cgst),
              samt: round2(slab.sgst),
              csamt: 0,
            },
      })),
    })),
  }));

  // Group B2B Credit / Debit Notes (Table 9B CDNR) by receiver GSTIN (ctin)
  const cdnrByCtin = new Map<string, GstInvoice[]>();
  for (const inv of gstr1.cdnrNotes) {
    const ctin = inv.partyGstin.trim().toUpperCase();
    if (!ctin) continue;
    const list = cdnrByCtin.get(ctin) ?? [];
    list.push(inv);
    cdnrByCtin.set(ctin, list);
  }

  const cdnr = Array.from(cdnrByCtin.entries()).map(([ctin, invs]) => ({
    ctin,
    nt: invs.map((inv) => ({
      ntty: getInvoiceDocumentType(inv) === 'CREDIT_NOTE' ? 'C' : 'D',
      nt_num: inv.invoiceNo,
      nt_dt: toGstPortalDate(inv.date),
      ...(inv.originalInvoiceNo ? { inum: inv.originalInvoiceNo } : {}),
      ...(inv.originalInvoiceDate ? { idt: toGstPortalDate(inv.originalInvoiceDate) } : {}),
      val: round2(inv.totalAmount),
      pos: inv.partyStateCode.padStart(2, '0'),
      rchrg: inv.isReverseCharge ? 'Y' : 'N',
      inv_typ: 'R',
      itms: getInvoiceRateBuckets(inv).map((slab, idx) => ({
        num: idx + 1,
        itm_det: inv.isInterState
          ? {
              rt: slab.gstRate,
              txval: round2(slab.taxableValue),
              iamt: round2(slab.igst),
              csamt: 0,
            }
          : {
              rt: slab.gstRate,
              txval: round2(slab.taxableValue),
              camt: round2(slab.cgst),
              samt: round2(slab.sgst),
              csamt: 0,
            },
      })),
    })),
  }));

  // B2CL Credit / Debit Notes > 2.5L Inter-State (Table 9B CDNUR)
  const cdnur = gstr1.cdnurNotes.map((inv) => ({
    ntty: getInvoiceDocumentType(inv) === 'CREDIT_NOTE' ? 'C' : 'D',
    nt_num: inv.invoiceNo,
    nt_dt: toGstPortalDate(inv.date),
    ...(inv.originalInvoiceNo ? { inum: inv.originalInvoiceNo } : {}),
    ...(inv.originalInvoiceDate ? { idt: toGstPortalDate(inv.originalInvoiceDate) } : {}),
    typ: 'B2CL',
    pos: inv.partyStateCode.padStart(2, '0'),
    val: round2(inv.totalAmount),
    itms: getInvoiceRateBuckets(inv).map((slab, idx) => ({
      num: idx + 1,
      itm_det: {
        rt: slab.gstRate,
        txval: round2(slab.taxableValue),
        iamt: round2(slab.igst),
        csamt: 0,
      },
    })),
  }));

  // Group B2CL (> 2.5L inter-state B2C) by POS if present
  const b2clByPos = new Map<string, GstInvoice[]>();
  for (const inv of gstr1.b2cLarge) {
    const pos = inv.partyStateCode.padStart(2, '0');
    const list = b2clByPos.get(pos) ?? [];
    list.push(inv);
    b2clByPos.set(pos, list);
  }
  const b2cl = Array.from(b2clByPos.entries()).map(([pos, invs]) => ({
    pos,
    inv: invs.map((inv) => ({
      inum: inv.invoiceNo,
      idt: toGstPortalDate(inv.date),
      val: round2(inv.totalAmount),
      itms: getInvoiceRateBuckets(inv).map((slab, idx) => ({
        num: idx + 1,
        itm_det: {
          rt: slab.gstRate,
          txval: round2(slab.taxableValue),
          iamt: round2(slab.igst),
          csamt: 0,
        },
      })),
    })),
  }));

  // B2CS Table 7
  const b2cs = gstr1.b2cOthersRows.map((row) =>
    row.supplyType === 'Inter-State'
      ? {
          sply_ty: 'INTER',
          rt: row.gstRate,
          typ: 'OE',
          pos: row.stateCode.padStart(2, '0'),
          txval: round2(row.taxableValue),
          iamt: round2(row.igst),
          csamt: 0,
        }
      : {
          sply_ty: 'INTRA',
          rt: row.gstRate,
          typ: 'OE',
          pos: row.stateCode.padStart(2, '0'),
          txval: round2(row.taxableValue),
          camt: round2(row.cgst),
          samt: round2(row.sgst),
          csamt: 0,
        }
  );

  // Table 12 HSN Summary
  const hsnData = gstr1.hsnRows.map((row, idx) => ({
    num: idx + 1,
    hsn_sc: row.hsnCode,
    desc: (row.description || 'Goods/Services').slice(0, 30),
    uqc: row.uqc || 'NOS',
    qty: round2(row.totalQty),
    rt: row.gstRate,
    val: round2(row.totalAmount),
    txval: round2(row.taxableValue),
    iamt: round2(row.igst),
    camt: round2(row.cgst),
    samt: round2(row.sgst),
    csamt: 0,
  }));

  const payload = {
    gstin: shop.gstin,
    fp,
    version: 'GST3.0.4',
    hash: 'hash',
    ...(b2b.length > 0 ? { b2b } : {}),
    ...(cdnr.length > 0 ? { cdnr } : {}),
    ...(cdnur.length > 0 ? { cdnur } : {}),
    ...(b2cl.length > 0 ? { b2cl } : {}),
    ...(b2cs.length > 0 ? { b2cs } : {}),
    ...(hsnData.length > 0 ? { hsn: { data: hsnData } } : {}),
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  triggerDownload(
    blob,
    `GSTR1_${safeFileSlug(shop.shopName)}_${periodKey}.json`
  );
}



