import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { amountToIndianWords, formatNumberIN } from '../data/indianStates';
import { ShopClient } from '../types/gst';

function safeSlug(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
}

export function exportSamplePmt06Pdf(shop: ShopClient, selectedMonth: string): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210;
  const margin = 15;
  const contentW = pageW - margin * 2;

  const [yrStr, moStr] = selectedMonth.split('-');
  const yy = (yrStr || '2026').slice(-2);
  const mm = (moStr || '12').padStart(2, '0');
  const depositDate = `${yrStr || '2026'}-${mm}-20`;
  const cpin = `${yy}${mm}2000148291`;
  const cin = `SBIN${yy}${mm}15001482`;
  const brn = `BRN${yy}${mm}990184`;

  const cgst = 2500;
  const sgst = 2500;
  const igst = 1000;
  const total = cgst + sgst + igst;

  // Top Warning / Demo Banner
  doc.setFillColor(254, 243, 199);
  doc.setDrawColor(245, 158, 11);
  doc.rect(margin, 10, contentW, 9, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(146, 64, 14);
  doc.text(
    'SAMPLE TEST CHALLAN (DUMMY DEMO FILE) — FOR TESTING K9 TAX CARE APP ONLY',
    pageW / 2,
    15.8,
    { align: 'center' }
  );

  // Form Header
  doc.setDrawColor(30, 41, 59);
  doc.setLineWidth(0.4);
  doc.rect(margin, 22, contentW, 250);

  doc.setFillColor(15, 23, 42);
  doc.rect(margin, 22, contentW, 18, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('FORM GST PMT-06', pageW / 2, 29.5, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    'Challan for Deposit of Goods and Services Tax [See Rule 87(2)]',
    pageW / 2,
    35.5,
    { align: 'center' }
  );

  // Payment Status Strip
  doc.setFillColor(236, 253, 245);
  doc.rect(margin, 40, contentW, 9, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(4, 120, 87);
  doc.text('Payment Status: PAID (E-Payment Successful)', margin + 4, 45.8);
  doc.setTextColor(15, 23, 42);
  doc.text(`Deposit Date: ${depositDate}`, pageW - margin - 4, 45.8, {
    align: 'right',
  });

  // Taxpayer & Challan Metadata Table
  autoTable(doc, {
    startY: 53,
    margin: { left: margin + 4, right: margin + 4 },
    theme: 'grid',
    styles: {
      fontSize: 8.5,
      cellPadding: 3,
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
    },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 44, fillColor: [248, 250, 252] },
      1: { cellWidth: 45 },
      2: { fontStyle: 'bold', cellWidth: 38, fillColor: [248, 250, 252] },
      3: { cellWidth: 'auto' },
    },
    body: [
      ['CPIN', cpin, 'CIN', cin],
      ['GSTIN', shop.gstin, 'Payment Date', depositDate],
      ['Trade / Legal Name', shop.shopName, 'Bank Name', 'State Bank of India'],
      ['Proprietor', shop.ownerName, 'Bank Ref No (BRN)', brn],
      [
        'State / Jurisdiction',
        `${shop.stateName} (Code ${shop.stateCode})`,
        'Return Period',
        selectedMonth,
      ],
      [
        'Reason for Challan',
        { content: 'Monthly Payment for Quarterly Return (QRMP) — 35% / Self-Assessment', colSpan: 3 },
      ],
    ],
  });

  const afterMetaY =
    (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;

  // Tax Breakup Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Details of Deposit (Amount in INR)', margin + 4, afterMetaY);

  autoTable(doc, {
    startY: afterMetaY + 3,
    margin: { left: margin + 4, right: margin + 4 },
    theme: 'grid',
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontSize: 8.2,
    },
    styles: {
      fontSize: 8.5,
      cellPadding: 3,
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
    },
    columnStyles: {
      0: { cellWidth: 50, fontStyle: 'bold' },
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right', fontStyle: 'bold' },
    },
    head: [['Major Head', 'Tax', 'Interest', 'Penalty', 'Fee', 'Others', 'Total']],
    body: [
      ['IGST (0008)', formatNumberIN(igst), '0.00', '0.00', '0.00', '0.00', formatNumberIN(igst)],
      ['CGST (0005)', formatNumberIN(cgst), '0.00', '0.00', '0.00', '0.00', formatNumberIN(cgst)],
      ['SGST (0006)', formatNumberIN(sgst), '0.00', '0.00', '0.00', '0.00', formatNumberIN(sgst)],
      ['Cess (0009)', '0.00', '0.00', '0.00', '0.00', '0.00', '0.00'],
      [
        { content: 'Total Challan Amount Deposited', colSpan: 6, styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
        { content: `Rs. ${formatNumberIN(total)}`, styles: { fontStyle: 'bold', fillColor: [241, 245, 249], textColor: [4, 120, 87] } },
      ],
    ],
  });

  const afterTaxY =
    (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text('Total Amount in Words:', margin + 4, afterTaxY);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(amountToIndianWords(total), margin + 4, afterTaxY + 5);

  // Payment Summary Box
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.rect(margin + 4, afterTaxY + 14, contentW - 8, 28, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('Mode of Payment: E-Payment (UPI / NetBanking)', margin + 8, afterTaxY + 22);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(
    'This is a dummy PMT-06 challan generated solely for testing Smart File Upload & QRMP Cash Ledger credits.',
    margin + 8,
    afterTaxY + 29
  );
  doc.text(
    'Drop this PDF into Purchase & Sales > Smart File Upload to test automatic CPIN & tax credit extraction.',
    margin + 8,
    afterTaxY + 35
  );

  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'SAMPLE / DUMMY DOCUMENT — NOT ISSUED BY GSTN',
    pageW / 2,
    264,
    { align: 'center' }
  );

  doc.save(`Sample_PMT06_${selectedMonth}_${safeSlug(shop.shopName)}.pdf`);
}
