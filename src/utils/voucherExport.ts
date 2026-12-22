import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  amountToGrandTotalWords,
  formatExactNumberIN,
  formatGrandTotalNumberIN,
  formatNumberIN,
  getActiveFigureRoundMode,
  getFigureRoundRuleLabel,
  getGrandTotalRoundOff,
} from '../data/indianStates';
import { VoucherRecord } from '../types/voucher';

function formatDisplayDate(isoDate: string): string {
  const parts = isoDate.trim().split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

function formatQty(val: number): string {
  if (!Number.isFinite(val)) return '0';
  return Number.isInteger(val) ? String(val) : String(Number(val.toFixed(3)));
}

function sanitizeFilePart(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'Voucher';
}

export function exportVoucherPdf(
  voucher: VoucherRecord,
  paperSize: 'A4' | 'A5' = 'A4'
) {
  const isA5 = paperSize === 'A5';
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: isA5 ? 'a5' : 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = isA5 ? 8 : 14;
  const contentWidth = pageWidth - marginX * 2;
  let y = isA5 ? 11 : 16;

  // Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isA5 ? 14 : 18);
  doc.setTextColor(15, 23, 42);
  doc.text('VOUCHER', pageWidth / 2, y, { align: 'center' });
  y += isA5 ? 5 : 6.5;

  // Divider line
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += isA5 ? 5 : 6.5;

  // Date only (no Dealer Name, Customer Name, or Voucher No.)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isA5 ? 8.5 : 10);
  doc.setTextColor(15, 23, 42);
  doc.text(`Date: ${formatDisplayDate(voucher.date)}`, pageWidth - marginX, y, {
    align: 'right',
  });
  y += isA5 ? 5 : 6.5;

  // Items Table: Sl. No., Particulars / Items, Rate, Qnty, Total Amount
  const activeItems = voucher.items.filter(
    (item) => item.description.trim() || item.rate > 0 || item.quantity > 0
  );
  const tableRows = activeItems.map((item, idx) => {
    const lineTotal = item.rate * item.quantity;
    return [
      String(idx + 1),
      item.description.trim() || '-',
      `Rs. ${formatNumberIN(item.rate)}`,
      formatQty(item.quantity),
      `Rs. ${formatNumberIN(lineTotal)}`,
    ];
  });

  if (tableRows.length === 0) {
    tableRows.push(['1', '-', 'Rs. 0.00', '0', 'Rs. 0.00']);
  }

  const grandTotal = activeItems.reduce(
    (sum, item) => sum + item.rate * item.quantity,
    0
  );
  const roundMode = getActiveFigureRoundMode();
  const { roundOffDiff } = getGrandTotalRoundOff(grandTotal, roundMode);
  const isRoundedTotal = roundMode !== 'exact';
  const roundRuleLabel = getFigureRoundRuleLabel(roundMode);
  const formattedRoundDiff = `${roundOffDiff >= 0 ? '+' : '-'}Rs. ${formatExactNumberIN(Math.abs(roundOffDiff))}`;

  const footerRows: string[][] = [];
  if (isRoundedTotal && roundOffDiff !== 0) {
    footerRows.push([
      '',
      'Sub Total',
      '',
      '',
      `Rs. ${formatExactNumberIN(grandTotal)}`,
    ]);
    footerRows.push([
      '',
      `Round Off (${roundRuleLabel})`,
      '',
      '',
      formattedRoundDiff,
    ]);
  }
  footerRows.push([
    '',
    'TOTAL',
    '',
    '',
    `Rs. ${formatGrandTotalNumberIN(grandTotal)}`,
  ]);

  const slW = isA5 ? 12 : 16;
  const rateW = isA5 ? 24 : 30;
  const qtyW = isA5 ? 15 : 20;
  const amtW = isA5 ? 28 : 34;
  const partW = contentWidth - slW - rateW - qtyW - amtW;

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    head: [['Sl. No.', 'Particulars / Items', 'Rate', 'Qnty', 'Total Amount']],
    body: tableRows,
    foot: footerRows,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: isA5 ? 7.8 : 9.2,
      textColor: [15, 23, 42],
      lineColor: [148, 163, 184],
      lineWidth: 0.25,
      cellPadding: isA5 ? 2.1 : 3,
      valign: 'middle',
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'left',
      lineColor: [15, 23, 42],
    },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      lineColor: [100, 116, 139],
      lineWidth: 0.35,
    },
    columnStyles: {
      0: { cellWidth: slW, halign: 'center' },
      1: { cellWidth: partW, halign: 'left' },
      2: { cellWidth: rateW, halign: 'right' },
      3: { cellWidth: qtyW, halign: 'center' },
      4: { cellWidth: amtW, halign: 'right', fontStyle: 'bold' },
    },
    didParseCell: (data) => {
      if (data.section === 'head' || data.section === 'foot') {
        if (data.column.index === 0 || data.column.index === 3) {
          data.cell.styles.halign = 'center';
        } else if (data.column.index === 2 || data.column.index === 4) {
          data.cell.styles.halign = 'right';
        }
      }
    },
  });

  const finalY =
    ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable
      ?.finalY ?? y + 30) + (isA5 ? 4 : 6);

  // Amount in words
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isA5 ? 7.5 : 8.8);
  doc.setTextColor(71, 85, 105);
  doc.text('Amount in words:', marginX, finalY);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  const words = amountToGrandTotalWords(grandTotal);
  const wordLines = doc.splitTextToSize(words, contentWidth - (isA5 ? 25 : 30));
  doc.text(wordLines, marginX + (isA5 ? 24 : 29), finalY);

  let footerY = finalY + wordLines.length * (isA5 ? 3.8 : 4.5) + (isA5 ? 4 : 6);

  if (voucher.note.trim()) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(isA5 ? 7.2 : 8.4);
    doc.setTextColor(71, 85, 105);
    doc.text('Note:', marginX, footerY);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    const noteLines = doc.splitTextToSize(voucher.note.trim(), contentWidth * 0.65);
    doc.text(noteLines, marginX + (isA5 ? 9 : 11), footerY);
    footerY += noteLines.length * (isA5 ? 3.5 : 4.2);
  }

  // Signatory: Treasurer ONLY
  const sigY = Math.min(pageHeight - (isA5 ? 14 : 18), Math.max(footerY + 14, isA5 ? 132 : 188));
  const sigX = pageWidth - marginX;
  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.3);
  doc.line(sigX - (isA5 ? 34 : 46), sigY, sigX, sigY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isA5 ? 8 : 9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Treasurer', sigX - (isA5 ? 17 : 23), sigY + (isA5 ? 4 : 4.8), {
    align: 'center',
  });

  const fileName = `Voucher_${sanitizeFilePart(voucher.date)}.pdf`;
  doc.save(fileName);
}
