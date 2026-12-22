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
import { CashMemoRecord } from '../types/cashMemo';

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
  return value.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'CashMemo';
}

export function exportCashMemoPdf(
  memo: CashMemoRecord,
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
  let y = isA5 ? 10 : 14;

  // Outer header title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isA5 ? 8 : 9);
  doc.setTextColor(71, 85, 105);
  doc.text('CASH MEMO', pageWidth / 2, y, { align: 'center' });
  y += isA5 ? 5 : 6.5;

  // Dealer Details (Header)
  const dealerName = memo.dealer.name.trim() || 'DEALER / SHOP NAME';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isA5 ? 13 : 16);
  doc.setTextColor(15, 23, 42);
  doc.text(dealerName, pageWidth / 2, y, { align: 'center' });
  y += isA5 ? 4.5 : 5.5;

  if (memo.dealer.tagline?.trim()) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(isA5 ? 7.5 : 9);
    doc.setTextColor(71, 85, 105);
    doc.text(memo.dealer.tagline.trim(), pageWidth / 2, y, { align: 'center' });
    y += isA5 ? 4 : 4.5;
  }

  if (memo.dealer.address.trim()) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(isA5 ? 7.5 : 9);
    doc.setTextColor(51, 65, 85);
    const addrLines = doc.splitTextToSize(memo.dealer.address.trim(), contentWidth - 8);
    doc.text(addrLines, pageWidth / 2, y, { align: 'center' });
    y += addrLines.length * (isA5 ? 3.5 : 4.2);
  }

  const contactParts: string[] = [];
  if (memo.dealer.phone.trim()) contactParts.push(`Ph: ${memo.dealer.phone.trim()}`);
  if (memo.dealer.email?.trim()) contactParts.push(`Email: ${memo.dealer.email.trim()}`);
  if (contactParts.length > 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(isA5 ? 7.5 : 8.5);
    doc.setTextColor(51, 65, 85);
    doc.text(contactParts.join('  |  '), pageWidth / 2, y, { align: 'center' });
    y += isA5 ? 4 : 4.8;
  }

  // Divider line
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += isA5 ? 4 : 5.5;

  // Meta Row: Memo No & Date + Customer (To)
  const metaStartY = y;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isA5 ? 7.5 : 9);
  doc.setTextColor(15, 23, 42);
  doc.text('To:', marginX, y);

  const toName = memo.customer.name.trim() || 'Cash Customer';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isA5 ? 8.5 : 10);
  doc.text(toName, marginX + (isA5 ? 7 : 8), y);

  // Right side: Memo No & Date
  const rightMetaX = pageWidth - marginX;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isA5 ? 7.5 : 9);
  doc.text(`Memo No.: ${memo.memoNo.trim() || '-'}`, rightMetaX, metaStartY, {
    align: 'right',
  });
  doc.setFont('helvetica', 'normal');
  doc.text(
    `Date: ${formatDisplayDate(memo.date)}`,
    rightMetaX,
    metaStartY + (isA5 ? 4 : 4.8),
    { align: 'right' }
  );

  y += isA5 ? 4 : 4.8;
  const maxCustWidth = contentWidth * 0.58;
  if (memo.customer.address.trim()) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(isA5 ? 7.5 : 8.5);
    doc.setTextColor(51, 65, 85);
    const custAddrLines = doc.splitTextToSize(memo.customer.address.trim(), maxCustWidth);
    doc.text(custAddrLines, marginX + (isA5 ? 7 : 8), y);
    y += custAddrLines.length * (isA5 ? 3.5 : 4.2);
  }
  if (memo.customer.phone.trim()) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(isA5 ? 7.5 : 8.5);
    doc.setTextColor(51, 65, 85);
    doc.text(`Ph: ${memo.customer.phone.trim()}`, marginX + (isA5 ? 7 : 8), y);
    y += isA5 ? 3.8 : 4.4;
  }

  y = Math.max(y, metaStartY + (isA5 ? 10 : 12)) + (isA5 ? 2 : 3);

  // Memo Items Table: Sl. No., Particulars / Items, Rate, Qnty, Total Amount
  const activeItems = memo.items.filter(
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

  if (memo.note.trim()) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(isA5 ? 7.2 : 8.4);
    doc.setTextColor(71, 85, 105);
    doc.text('Note:', marginX, footerY);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    const noteLines = doc.splitTextToSize(memo.note.trim(), contentWidth * 0.62);
    doc.text(noteLines, marginX + (isA5 ? 9 : 11), footerY);
    footerY += noteLines.length * (isA5 ? 3.5 : 4.2);
  }

  // Signature area
  const sigY = Math.min(pageHeight - (isA5 ? 12 : 16), Math.max(footerY + 12, isA5 ? 135 : 190));
  const sigX = pageWidth - marginX;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(isA5 ? 7.5 : 9);
  doc.setTextColor(51, 65, 85);
  doc.text(`For ${dealerName}`, sigX, sigY - (isA5 ? 9 : 12), { align: 'right' });
  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.3);
  doc.line(sigX - (isA5 ? 34 : 46), sigY, sigX, sigY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isA5 ? 7.2 : 8.2);
  doc.setTextColor(15, 23, 42);
  doc.text('Authorised Signatory', sigX, sigY + (isA5 ? 3.5 : 4.2), { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(isA5 ? 7 : 7.8);
  doc.setTextColor(100, 116, 139);
  doc.text('Receiver Signature', marginX, sigY + (isA5 ? 3.5 : 4.2));
  doc.line(marginX, sigY, marginX + (isA5 ? 30 : 40), sigY);

  const fileName = `Cash_Memo_${sanitizeFilePart(memo.memoNo)}_${sanitizeFilePart(memo.date)}.pdf`;
  doc.save(fileName);
}
