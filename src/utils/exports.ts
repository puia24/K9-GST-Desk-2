import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { amountToIndianWords, formatNumberIN } from '../data/indianStates';
import {
  Cmp08Summary,
  GstInvoice,
  MonthlyReturnsSummary,
  ShopClient,
} from '../types/gst';
import { getInvoiceRateBuckets, getInvoiceTaxSlabs } from './gstCalculations';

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
  tdsCredit?: { cgst: number; sgst: number }
) {
  const lines: string[] = [];
  const { gstr1, gstr3b } = summary;
  const { settlement } = gstr3b;
  const tdsSummary = computeNetCashAfterTds(settlement, tdsCredit);

  lines.push(`GST RETURN SUMMARY (GSTR-1 & GSTR-3B)`);
  lines.push(`Shop Name,${csvCell(shop.shopName)},GSTIN,${csvCell(shop.gstin)}`);
  lines.push(
    `Owner,${csvCell(shop.ownerName)},State,${csvCell(`${shop.stateName} (${shop.stateCode})`)}`
  );
  lines.push(`Return Period,${csvCell(month)}`);
  lines.push('');

  lines.push('GSTR-3B: TABLE 3.1 & TABLE 4 SUMMARY');
  lines.push('Particulars,Taxable Value,IGST,CGST,SGST,Total Tax');
  lines.push(
    [
      '3.1(a) Outward Taxable Supplies (Sales)',
      gstr3b.table31a.taxableValue.toFixed(2),
      gstr3b.table31a.igst.toFixed(2),
      gstr3b.table31a.cgst.toFixed(2),
      gstr3b.table31a.sgst.toFixed(2),
      gstr3b.table31a.totalTax.toFixed(2),
    ].join(',')
  );
  lines.push(
    [
      '4(A)(5) Eligible ITC (Purchases)',
      gstr3b.table4Itc.taxableValue.toFixed(2),
      gstr3b.table4Itc.igst.toFixed(2),
      gstr3b.table4Itc.cgst.toFixed(2),
      gstr3b.table4Itc.sgst.toFixed(2),
      gstr3b.table4Itc.totalTax.toFixed(2),
    ].join(',')
  );
  lines.push('');

  lines.push('GSTR-3B: TABLE 6.1 PAYMENT OF TAX (RULE 88A OFFSET)');
  lines.push('Tax Head,Total Tax Payable,Paid Through ITC,Net Cash Payable,Excess ITC C/F');
  lines.push(
    `IGST,${settlement.outputIgst.toFixed(2)},${settlement.totalPaidThroughItc.igst.toFixed(2)},${settlement.netCashPayable.igst.toFixed(2)},${settlement.excessItcCarriedForward.igst.toFixed(2)}`
  );
  lines.push(
    `CGST,${settlement.outputCgst.toFixed(2)},${settlement.totalPaidThroughItc.cgst.toFixed(2)},${settlement.netCashPayable.cgst.toFixed(2)},${settlement.excessItcCarriedForward.cgst.toFixed(2)}`
  );
  lines.push(
    `SGST,${settlement.outputSgst.toFixed(2)},${settlement.totalPaidThroughItc.sgst.toFixed(2)},${settlement.netCashPayable.sgst.toFixed(2)},${settlement.excessItcCarriedForward.sgst.toFixed(2)}`
  );
  lines.push(
    `TOTAL,${settlement.outputTotal.toFixed(2)},${settlement.totalPaidThroughItc.total.toFixed(2)},${settlement.netCashPayable.total.toFixed(2)},${settlement.excessItcCarriedForward.total.toFixed(2)}`
  );
  if (tdsSummary.tdsTotal > 0) {
    lines.push(
      `Less: GST TDS Credit (2%) [CGST ${tdsSummary.tdsCgst.toFixed(2)} + SGST ${tdsSummary.tdsSgst.toFixed(2)}],0.00,0.00,-${tdsSummary.tdsTotal.toFixed(2)},0.00`
    );
    lines.push(
      `NET CASH PAYABLE AFTER TDS (IGST ${tdsSummary.igst.toFixed(2)} / CGST ${tdsSummary.cgst.toFixed(2)} / SGST ${tdsSummary.sgst.toFixed(2)}),0.00,0.00,${tdsSummary.total.toFixed(2)},0.00`
    );
  }
  lines.push('');

  lines.push('GSTR-1: B2B OUTWARD INVOICES (TABLE 4A)');
  lines.push(
    'Invoice Date,Invoice No,Receiver Name,Receiver GSTIN,Place of Supply,Rate %,Taxable Value,IGST,CGST,SGST,Invoice Value'
  );
  for (const inv of summary.salesB2B) {
    const rateBuckets = getInvoiceRateBuckets(inv);
    rateBuckets.forEach((slab, idx) => {
      lines.push(
        [
          inv.date,
          csvCell(inv.invoiceNo),
          csvCell(inv.partyName),
          csvCell(inv.partyGstin),
          csvCell(`${inv.partyStateCode}-${inv.partyStateName}`),
          `${slab.gstRate}%`,
          slab.taxableValue.toFixed(2),
          slab.igst.toFixed(2),
          slab.cgst.toFixed(2),
          slab.sgst.toFixed(2),
          idx === 0 ? inv.totalAmount.toFixed(2) : '',
        ].join(',')
      );
    });
  }
  lines.push('');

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
        row.taxableValue.toFixed(2),
        row.igst.toFixed(2),
        row.cgst.toFixed(2),
        row.sgst.toFixed(2),
        row.totalAmount.toFixed(2),
      ].join(',')
    );
  }
  lines.push('');

  lines.push('PURCHASE ITC REGISTER (B2B INWARD)');
  lines.push(
    'Invoice Date,Invoice No,Supplier Name,Supplier GSTIN,Origin State,Rate %,Taxable Value,IGST,CGST,SGST,Invoice Value'
  );
  for (const inv of summary.purchasesB2B) {
    const rateBuckets = getInvoiceRateBuckets(inv);
    rateBuckets.forEach((slab, idx) => {
      lines.push(
        [
          inv.date,
          csvCell(inv.invoiceNo),
          csvCell(inv.partyName),
          csvCell(inv.partyGstin),
          csvCell(`${inv.partyStateCode}-${inv.partyStateName}`),
          `${slab.gstRate}%`,
          slab.taxableValue.toFixed(2),
          slab.igst.toFixed(2),
          slab.cgst.toFixed(2),
          slab.sgst.toFixed(2),
          idx === 0 ? inv.totalAmount.toFixed(2) : '',
        ].join(',')
      );
    });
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
  tdsCredit?: { cgst: number; sgst: number }
) {
  const wb = XLSX.utils.book_new();
  const { gstr1, gstr3b } = summary;
  const { settlement } = gstr3b;
  const tdsSummary = computeNetCashAfterTds(settlement, tdsCredit);

  // Sheet 1: GSTR-3B Summary
  const gstr3bRows = [
    ['GSTR-3B MONTHLY RETURN SUMMARY'],
    ['Shop Name', shop.shopName, 'GSTIN', shop.gstin],
    ['Owner Name', shop.ownerName, 'State', `${shop.stateCode} - ${shop.stateName}`],
    ['Return Period', month, 'Generated On', new Date().toISOString().slice(0, 10)],
    [],
    ['TABLE 3.1 & TABLE 4 - TAXABLE SUPPLIES & ELIGIBLE ITC'],
    ['Section', 'Taxable Value (INR)', 'IGST (INR)', 'CGST (INR)', 'SGST (INR)', 'Total Tax (INR)'],
    [
      '3.1(a) Outward Taxable Supplies (Sales)',
      gstr3b.table31a.taxableValue,
      gstr3b.table31a.igst,
      gstr3b.table31a.cgst,
      gstr3b.table31a.sgst,
      gstr3b.table31a.totalTax,
    ],
    [
      '4(A)(5) All Other Eligible ITC (Purchases)',
      gstr3b.table4Itc.taxableValue,
      gstr3b.table4Itc.igst,
      gstr3b.table4Itc.cgst,
      gstr3b.table4Itc.sgst,
      gstr3b.table4Itc.totalTax,
    ],
    [],
    ['TABLE 6.1 - PAYMENT OF TAX (RULE 88A OFFSET)'],
    ['Tax Head', 'Output Tax Payable', 'Paid via ITC', 'Net Cash Payable', 'Excess ITC Carried Forward'],
    [
      'IGST',
      settlement.outputIgst,
      settlement.totalPaidThroughItc.igst,
      settlement.netCashPayable.igst,
      settlement.excessItcCarriedForward.igst,
    ],
    [
      'CGST',
      settlement.outputCgst,
      settlement.totalPaidThroughItc.cgst,
      settlement.netCashPayable.cgst,
      settlement.excessItcCarriedForward.cgst,
    ],
    [
      'SGST',
      settlement.outputSgst,
      settlement.totalPaidThroughItc.sgst,
      settlement.netCashPayable.sgst,
      settlement.excessItcCarriedForward.sgst,
    ],
    [
      'TOTAL',
      settlement.outputTotal,
      settlement.totalPaidThroughItc.total,
      settlement.netCashPayable.total,
      settlement.excessItcCarriedForward.total,
    ],
    ...(tdsSummary.tdsTotal > 0
      ? [
          [
            `Less: GST TDS Credit (2%) (CGST ${tdsSummary.tdsCgst.toFixed(2)} + SGST ${tdsSummary.tdsSgst.toFixed(2)})`,
            0,
            0,
            -tdsSummary.tdsTotal,
            0,
          ],
          [
            `Net Cash Payable After TDS (IGST ${tdsSummary.igst.toFixed(2)} / CGST ${tdsSummary.cgst.toFixed(2)} / SGST ${tdsSummary.sgst.toFixed(2)})`,
            0,
            0,
            tdsSummary.total,
            0,
          ],
        ]
      : []),
  ];
  const ws3b = XLSX.utils.aoa_to_sheet(gstr3bRows);
  XLSX.utils.book_append_sheet(wb, ws3b, 'GSTR-3B Summary');

  // Sheet 2: GSTR-1 B2B
  const b2bSheetData = [
    [
      'Invoice Date',
      'Invoice No',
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
    ...summary.salesB2B.flatMap((inv) =>
      getInvoiceRateBuckets(inv).map((slab, idx) => [
        inv.date,
        inv.invoiceNo,
        inv.partyName,
        inv.partyGstin,
        `${inv.partyStateCode}-${inv.partyStateName}`,
        slab.hsnCode,
        slab.gstRate,
        slab.taxableValue,
        slab.igst,
        slab.cgst,
        slab.sgst,
        slab.totalTax,
        idx === 0 ? inv.totalAmount : '',
      ])
    ),
    [
      'TOTAL',
      '',
      '',
      '',
      '',
      '',
      '',
      gstr1.b2bTotals.taxableValue,
      gstr1.b2bTotals.igst,
      gstr1.b2bTotals.cgst,
      gstr1.b2bTotals.sgst,
      gstr1.b2bTotals.totalTax,
      gstr1.b2bTotals.totalAmount,
    ],
  ];
  const wsB2b = XLSX.utils.aoa_to_sheet(b2bSheetData);
  XLSX.utils.book_append_sheet(wb, wsB2b, 'GSTR-1 B2B');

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
      row.taxableValue,
      row.igst,
      row.cgst,
      row.sgst,
      row.totalTax,
      row.totalAmount,
    ]),
    [
      'TOTAL B2C',
      '',
      '',
      summary.salesB2C.length,
      gstr1.b2cTotals.taxableValue,
      gstr1.b2cTotals.igst,
      gstr1.b2cTotals.cgst,
      gstr1.b2cTotals.sgst,
      gstr1.b2cTotals.totalTax,
      gstr1.b2cTotals.totalAmount,
    ],
  ];
  const wsB2c = XLSX.utils.aoa_to_sheet(b2cSheetData);
  XLSX.utils.book_append_sheet(wb, wsB2c, 'GSTR-1 B2C');

  // Sheet 4: Purchases ITC
  const purchaseSheetData = [
    [
      'Invoice Date',
      'Invoice No',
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
    ...summary.purchasesB2B.flatMap((inv) =>
      getInvoiceRateBuckets(inv).map((slab, idx) => [
        inv.date,
        inv.invoiceNo,
        inv.partyName,
        inv.partyGstin,
        `${inv.partyStateCode}-${inv.partyStateName}`,
        slab.hsnCode,
        slab.gstRate,
        slab.taxableValue,
        slab.igst,
        slab.cgst,
        slab.sgst,
        slab.totalTax,
        idx === 0 ? inv.totalAmount : '',
      ])
    ),
    [
      'TOTAL ITC',
      '',
      '',
      '',
      '',
      '',
      '',
      gstr3b.table4Itc.taxableValue,
      gstr3b.table4Itc.igst,
      gstr3b.table4Itc.cgst,
      gstr3b.table4Itc.sgst,
      gstr3b.table4Itc.totalTax,
      gstr3b.table4Itc.totalAmount,
    ],
  ];
  const wsPur = XLSX.utils.aoa_to_sheet(purchaseSheetData);
  XLSX.utils.book_append_sheet(wb, wsPur, 'Purchase ITC');

  XLSX.writeFile(wb, `GST_Return_${safeFileSlug(shop.shopName)}_${month}.xlsx`);
}

export function exportMonthlyGstrPdf(
  shop: ShopClient,
  month: string,
  summary: MonthlyReturnsSummary,
  tdsCredit?: { cgst: number; sgst: number }
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const { gstr1, gstr3b } = summary;
  const { settlement } = gstr3b;
  const tdsSummary = computeNetCashAfterTds(settlement, tdsCredit);

  // Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text('MONTHLY GST RETURN SUMMARY (GSTR-1 & GSTR-3B)', 14, 16);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  doc.text(`Client Shop: ${shop.shopName}`, 14, 23);
  doc.text(`GSTIN: ${shop.gstin}   |   State: ${shop.stateName} (Code ${shop.stateCode})`, 14, 28);
  doc.text(`Proprietor / Owner: ${shop.ownerName}   |   Return Period: ${month}`, 14, 33);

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
        '3.1(a) Outward Taxable Supplies (Sales)',
        formatNumberIN(gstr3b.table31a.taxableValue),
        formatNumberIN(gstr3b.table31a.igst),
        formatNumberIN(gstr3b.table31a.cgst),
        formatNumberIN(gstr3b.table31a.sgst),
        formatNumberIN(gstr3b.table31a.totalTax),
      ],
      [
        '4(A)(5) Eligible ITC (B2B Purchases)',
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
  doc.text('2. GSTR-3B Table 6.1: Net GST Payable (Rule 88A ITC Offset)', 14, afterT1Y);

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
      summary.salesB2B.length > 0
        ? [
            ...summary.salesB2B.flatMap((inv) =>
              getInvoiceRateBuckets(inv).map((slab, idx) => [
                idx === 0 ? inv.date : '',
                inv.invoiceNo,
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
              `${summary.salesB2B.length} Inv`,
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
        : [['No B2B Sales recorded for this period', '', '', '', '', '0.00', '0.00', '0.00', '0.00', '0.00']],
  });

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

  doc.save(`GST_Return_${safeFileSlug(shop.shopName)}_${month}.pdf`);
}

export function exportTaxInvoicePdf(shop: ShopClient, invoice: GstInvoice) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const isPurchase = invoice.category === 'PURCHASE_B2B';
  const isCompositionSupply =
    shop.registrationType === 'COMPOSITION' && !isPurchase;

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.4);
  doc.rect(12, 12, 186, 273);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text(
    isCompositionSupply
      ? 'BILL OF SUPPLY'
      : isPurchase
        ? 'PURCHASE TAX RECORD'
        : 'TAX INVOICE',
    105,
    19,
    { align: 'center' }
  );

  let headerTopY = 27;
  if (isCompositionSupply) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(
      'Composition Taxable Person, not eligible to collect tax on supplies',
      105,
      24.5,
      { align: 'center' }
    );
    headerTopY = 32;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(15, 23, 42);
  doc.text(shop.shopName.toUpperCase(), 16, headerTopY);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  const addressLines = doc.splitTextToSize(
    shop.address || `${shop.stateName} (${shop.stateCode})`,
    95
  );
  doc.text(addressLines, 16, headerTopY + 5);
  doc.text(
    `GSTIN: ${shop.gstin}  |  State: ${shop.stateName} (Code ${shop.stateCode})`,
    16,
    headerTopY + 14
  );
  if (shop.phone) {
    doc.text(`Phone: ${shop.phone}`, 16, headerTopY + 19);
  }

  // Invoice Metadata right block
  doc.setDrawColor(203, 213, 225);
  doc.line(120, headerTopY - 4, 120, headerTopY + 23);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(`Bill / Inv No: ${invoice.invoiceNo}`, 124, headerTopY + 1);
  doc.setFont('helvetica', 'normal');
  doc.text(`Date: ${invoice.date}`, 124, headerTopY + 7);
  if (!isCompositionSupply) {
    doc.text(
      `Supply Type: ${invoice.isInterState ? 'Inter-State (IGST)' : 'Intra-State (CGST+SGST)'}`,
      124,
      headerTopY + 13
    );
    doc.text(
      `Place of Supply: ${invoice.partyStateName} (${invoice.partyStateCode})`,
      124,
      headerTopY + 19
    );
  } else {
    doc.text(
      `Place of Supply: ${invoice.partyStateName} (${invoice.partyStateCode})`,
      124,
      headerTopY + 13
    );
    doc.text('Scheme: Composition Dealer (Sec 10)', 124, headerTopY + 19);
  }

  const dividerY = headerTopY + 24;
  doc.line(12, dividerY, 198, dividerY);

  // Bill To
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('BILL TO / RECEIVER DETAILS:', 16, dividerY + 6);
  doc.setFont('helvetica', 'normal');
  doc.text(invoice.partyName || 'Walk-in / Cash Customer', 16, dividerY + 12);
  if (!isCompositionSupply) {
    doc.text(
      invoice.partyGstin
        ? `Party GSTIN: ${invoice.partyGstin}`
        : 'Party GSTIN: Unregistered (B2C)',
      16,
      dividerY + 17
    );
    doc.text(
      `State: ${invoice.partyStateName} (Code ${invoice.partyStateCode})`,
      16,
      dividerY + 22
    );
  } else {
    doc.text(
      `State: ${invoice.partyStateName} (Code ${invoice.partyStateCode})`,
      16,
      dividerY + 17
    );
  }

  const rateBuckets = getInvoiceRateBuckets(invoice);
  const items =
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

  const getDisplayMrp = (item: (typeof items)[number]) => {
    if ('mrp' in item && typeof item.mrp === 'number' && item.mrp > 0) {
      return item.mrp;
    }
    if (isCompositionSupply || item.gstRate <= 0) {
      return item.ratePerUnit;
    }
    return Math.round(item.ratePerUnit * (1 + item.gstRate / 100) * 100) / 100;
  };

  if (isCompositionSupply) {
    autoTable(doc, {
      startY: dividerY + 26,
      margin: { left: 16, right: 16 },
      theme: 'grid',
      headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8 },
      bodyStyles: { fontSize: 8.5, textColor: [15, 23, 42] },
      columnStyles: {
        0: { halign: 'center', cellWidth: 10 },
        2: { halign: 'center', cellWidth: 22 },
        3: { halign: 'right', cellWidth: 20 },
        4: { halign: 'right', cellWidth: 28 },
        5: { halign: 'right', cellWidth: 30 },
      },
      head: [['#', 'Description of Goods / Services', 'HSN/SAC', 'Qty', 'MRP (Rs.)', 'Amount (Rs.)']],
      body: items.map((item, idx) => [
        String(idx + 1),
        item.description,
        item.hsnSac || '-',
        `${item.quantity} ${item.unit}`,
        formatNumberIN(getDisplayMrp(item)),
        formatNumberIN(item.taxableValue),
      ]),
    });
  } else {
    autoTable(doc, {
      startY: dividerY + 28,
      margin: { left: 16, right: 16 },
      theme: 'grid',
      headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8 },
      bodyStyles: { fontSize: 8.5, textColor: [15, 23, 42] },
      columnStyles: {
        0: { halign: 'center', cellWidth: 10 },
        2: { halign: 'center', cellWidth: 20 },
        3: { halign: 'right', cellWidth: 18 },
        4: { halign: 'right', cellWidth: 26 },
        5: { halign: 'right', cellWidth: 26 },
        6: { halign: 'center', cellWidth: 16 },
      },
      head: [['#', 'Description of Goods / Services', 'HSN/SAC', 'Qty', 'MRP (Rs.)', 'Amount (Rs.)', 'GST %']],
      body: items.map((item, idx) => {
        const displayMrp = getDisplayMrp(item);
        const lineAmount = Math.round(item.quantity * displayMrp * 100) / 100;
        return [
          String(idx + 1),
          item.description,
          item.hsnSac || '-',
          `${item.quantity} ${item.unit}`,
          formatNumberIN(displayMrp),
          formatNumberIN(lineAmount),
          `${item.gstRate}%`,
        ];
      }),
    });
  }

  const afterItemsY =
    (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;

  const totalBillValue = isCompositionSupply
    ? invoice.taxableValue
    : invoice.totalAmount;

  if (isCompositionSupply) {
    autoTable(doc, {
      startY: afterItemsY,
      margin: { left: 105, right: 16 },
      theme: 'grid',
      bodyStyles: { fontSize: 9, textColor: [15, 23, 42] },
      columnStyles: {
        1: { halign: 'right', fontStyle: 'bold' },
      },
      body: [
        ['Total Bill Value', `Rs. ${formatNumberIN(totalBillValue)}`],
      ],
    });
  } else {
    autoTable(doc, {
      startY: afterItemsY,
      margin: { left: 105, right: 16 },
      theme: 'grid',
      bodyStyles: { fontSize: 8.5, textColor: [15, 23, 42] },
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
        ['Grand Total Invoice Value', `Rs. ${formatNumberIN(invoice.totalAmount)}`],
      ],
    });
  }

  const afterTotalsY =
    (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('Amount Chargeable (in Words):', 16, afterTotalsY);
  doc.setFont('helvetica', 'normal');
  const wordsLines = doc.splitTextToSize(amountToIndianWords(totalBillValue), 175);
  doc.text(wordsLines, 16, afterTotalsY + 5);

  if (invoice.notes) {
    doc.setFont('helvetica', 'bold');
    doc.text('Terms & Notes:', 16, afterTotalsY + 15);
    doc.setFont('helvetica', 'normal');
    doc.text(doc.splitTextToSize(invoice.notes, 110), 16, afterTotalsY + 20);
  }

  doc.setFont('helvetica', 'bold');
  doc.text(`For ${shop.shopName}`, 192, 260, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.text('Authorized Signatory', 192, 276, { align: 'right' });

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
      cmp08.totalTurnover,
      0,
      cmp08.cgstPayable,
      cmp08.sgstPayable,
      cmp08.totalTaxPayable,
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
      cmp08.totalTurnover,
      0,
      cmp08.cgstPayable,
      cmp08.sgstPayable,
      cmp08.totalTaxPayable,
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
      inv.taxableValue,
    ]),
    ['TOTAL QUARTERLY TURNOVER', '', '', '', '', '', cmp08.totalTurnover],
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
      inv.taxableValue,
      inv.totalTax,
      inv.totalAmount,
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
        '0.00',
        formatNumberIN(cmp08.cgstPayable),
        formatNumberIN(cmp08.sgstPayable),
        formatNumberIN(cmp08.totalTaxPayable),
      ],
      [
        'Input Tax Credit (Not Eligible u/s 10)',
        '0.00',
        '0.00',
        '0.00',
        '0.00',
        '0.00',
      ],
      [
        'NET CASH TAX PAYABLE (CMP-08)',
        formatNumberIN(cmp08.totalTurnover),
        '0.00',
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
        : [['No Bills of Supply recorded in this quarter', '', '', '', '0.00']],
  });

  doc.save(
    `CMP08_${safeFileSlug(shop.shopName)}_${cmp08.fiscalYearLabel.replace(/\s+/g, '_')}_${cmp08.quarter}.pdf`
  );
}
