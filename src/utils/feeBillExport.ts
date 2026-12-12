import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { amountToIndianWords, formatNumberIN } from '../data/indianStates';
import { FeePaymentStatus, FirmSettings, ShopClient } from '../types/gst';

export interface FeeBillPayload {
  billNo: string;
  billDate: string;
  month: string;
  serviceDescription: string;
  amount: number;
  paymentStatus: FeePaymentStatus;
}

export const OFFICIAL_LOGO_PATH = '/assets/aistudio/K9taxcare_Official_Logo_054557dd.png';

export const OFFICIAL_LETTERHEAD = {
  firmName: 'K9 TAX CARE',
  tagline: 'BILLING · RETURN · TAX CARE',
  taglineBullets: 'BILLING • RETURN • TAX CARE',
  consultantName: 'PUIA KHAWLHRING',
  consultantRole: 'Tax Consultant',
  phone: '+91 9774462943',
  email: 'puia4mlbb@gmail.com',
  web: 'k9-gst-desk-2.vercel.app',
  shortAddress: 'J77 Republic Veng, Aizawl - 796005',
  fullAddress: 'J77 Republic Veng, Aizawl, Mizoram - 796005',
  specialty: 'GST & Income Tax Consultancy',
} as const;

export function resolveLetterheadFirm(firm: FirmSettings) {
  const isLegacyName =
    !firm.firmName.trim() ||
    firm.firmName === 'Zoram Tax & Accounting Consultancy' ||
    firm.firmName === 'Tax Consultancy Firm';
  const isLegacyPhone =
    !firm.phone.trim() || firm.phone === '+91 98620 44120';
  const isLegacyAddress =
    !firm.address.trim() ||
    firm.address === 'Dawrpui Veng, Aizawl, Mizoram - 796001';

  return {
    payeeName: isLegacyName ? 'K9 Tax Care (Puia Khawlhring)' : firm.firmName.trim(),
    phone: isLegacyPhone ? OFFICIAL_LETTERHEAD.phone : firm.phone.trim(),
    shortAddress: isLegacyAddress ? OFFICIAL_LETTERHEAD.shortAddress : firm.address.trim(),
    fullAddress: isLegacyAddress ? OFFICIAL_LETTERHEAD.fullAddress : firm.address.trim(),
  };
}

const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function formatMonthLabel(month: string): string {
  const [y, m] = month.split('-');
  const idx = Number(m) - 1;
  if (!y || idx < 0 || idx > 11) return month;
  return `${MONTH_NAMES[idx]} ${y}`;
}

function safeSlug(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
}

function detectImageFormat(dataUrl: string): 'PNG' | 'JPEG' | 'WEBP' {
  if (dataUrl.startsWith('data:image/jpeg') || dataUrl.startsWith('data:image/jpg')) {
    return 'JPEG';
  }
  if (dataUrl.startsWith('data:image/webp')) {
    return 'WEBP';
  }
  return 'PNG';
}

let cachedLogoDataUrl: string | null = null;

async function loadImageElement(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function getOfficialLogoDataUrl(): Promise<string | null> {
  if (cachedLogoDataUrl) return cachedLogoDataUrl;
  const img = await loadImageElement(OFFICIAL_LOGO_PATH);
  if (!img) return null;
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth || 1316;
  canvas.height = img.naturalHeight || 1360;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0);
  cachedLogoDataUrl = canvas.toDataURL('image/png');
  return cachedLogoDataUrl;
}

function drawSplitAccentBarPdf(
  doc: jsPDF,
  x: number,
  y: number,
  width: number,
  height: number
) {
  // Emerald right base
  doc.setFillColor(0, 134, 72);
  doc.rect(x, y, width, height, 'F');

  // Deep Navy left with diagonal "/" edge matching official letterhead
  const navyBottomW = width * 0.545;
  const slashOffset = 3.2;
  doc.setFillColor(11, 28, 54);
  doc.rect(x, y, navyBottomW, height, 'F');
  doc.triangle(
    x + navyBottomW,
    y,
    x + navyBottomW + slashOffset,
    y,
    x + navyBottomW,
    y + height,
    'F'
  );
}

function drawRightAlignedLabelValuePdf(
  doc: jsPDF,
  rightX: number,
  y: number,
  label: string,
  value: string,
  fontSize = 8.4
) {
  doc.setFontSize(fontSize);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(11, 28, 54);
  doc.text(value, rightX, y, { align: 'right' });

  const valueWidth = doc.getTextWidth(value);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(0, 134, 72);
  doc.text(`${label} `, rightX - valueWidth - 0.6, y, { align: 'right' });
}

export async function exportFeeBillPdf(
  firm: FirmSettings,
  shop: ShopClient,
  bill: FeeBillPayload
): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210;
  const margin = 16;
  const contentW = pageW - margin * 2;
  const rightX = pageW - margin;
  const resolved = resolveLetterheadFirm(firm);

  // White page base
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, pageW, 297, 'F');

  // 1. Official Letterhead Top Navy/Emerald Diagonal Bar
  drawSplitAccentBarPdf(doc, margin, 9, contentW, 3.4);

  // 2. Official Letterhead Header Left: Logo + Tagline
  const logoDataUrl = await getOfficialLogoDataUrl();
  if (logoDataUrl) {
    // Logo aspect ratio: 1316 x 1360 (~0.9676)
    const logoH = 31;
    const logoW = logoH * (1316 / 1360);
    doc.addImage(logoDataUrl, 'PNG', margin + 1, 15.5, logoW, logoH);
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(20);
    doc.setTextColor(11, 28, 54);
    doc.text('K9 TAX CARE', margin + 1, 30);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.6);
  doc.setTextColor(11, 28, 54);
  doc.text(OFFICIAL_LETTERHEAD.tagline, margin + 1, 49.5);

  // 3. Official Letterhead Header Right: Consultant Details
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.setTextColor(11, 28, 54);
  doc.text(OFFICIAL_LETTERHEAD.consultantName, rightX, 20.5, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(0, 134, 72);
  doc.text(OFFICIAL_LETTERHEAD.consultantRole, rightX, 25.8, { align: 'right' });

  drawRightAlignedLabelValuePdf(doc, rightX, 31.2, 'Phone:', resolved.phone);
  drawRightAlignedLabelValuePdf(doc, rightX, 36.2, 'Email:', OFFICIAL_LETTERHEAD.email);
  drawRightAlignedLabelValuePdf(doc, rightX, 41.2, 'Web:', OFFICIAL_LETTERHEAD.web);
  drawRightAlignedLabelValuePdf(doc, rightX, 46.2, 'Address:', resolved.shortAddress);

  // Header Emerald Divider Line
  doc.setDrawColor(0, 134, 72);
  doc.setLineWidth(0.75);
  doc.line(margin, 55.5, rightX, 55.5);

  // 4. Receipt Title & Bill Metadata
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(11, 28, 54);
  doc.text('SERVICE FEE BILL RECEIPT', margin, 67.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(96, 115, 145);
  doc.text('Professional Consultancy Fee Statement (Non-GST)', margin, 73);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(11, 28, 54);
  doc.text(`Bill No: ${bill.billNo}`, rightX, 67, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(67, 85, 115);
  doc.text(`Bill Date: ${bill.billDate}`, rightX, 72.5, { align: 'right' });
  doc.text(`Billing Month: ${formatMonthLabel(bill.month)}`, rightX, 77.5, {
    align: 'right',
  });

  doc.setDrawColor(220, 227, 238);
  doc.setLineWidth(0.35);
  doc.line(margin, 82, rightX, 82);

  // 5. Billed To Client & Payment Status
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(96, 115, 145);
  doc.text('BILLED TO CLIENT', margin, 90);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(11, 28, 54);
  doc.text(shop.shopName, margin, 96.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(67, 85, 115);
  let clientY = 102;
  doc.text(`Proprietor: ${shop.ownerName}  |  GSTIN: ${shop.gstin}`, margin, clientY);
  if (shop.phone) {
    clientY += 5;
    doc.text(`Phone: ${shop.phone}`, margin, clientY);
  }
  if (shop.address) {
    clientY += 5;
    const addrLines = doc.splitTextToSize(`Address: ${shop.address}`, 118);
    doc.text(addrLines, margin, clientY);
    clientY += (addrLines.length - 1) * 4.5;
  }

  // Payment Status right side
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(96, 115, 145);
  doc.text('PAYMENT STATUS', rightX, 90, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  if (bill.paymentStatus === 'Paid') {
    doc.setTextColor(0, 134, 72);
    doc.text('STATUS: PAID', rightX, 97, { align: 'right' });
  } else {
    doc.setTextColor(180, 83, 9);
    doc.text('STATUS: PAYMENT DUE', rightX, 97, { align: 'right' });
  }

  // 6. Fee Particulars Table
  const tableStartY = Math.max(clientY + 9, 116);
  autoTable(doc, {
    startY: tableStartY,
    margin: { left: margin, right: margin },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      cellPadding: 3.8,
      lineColor: [220, 227, 238],
      lineWidth: 0.3,
    },
    headStyles: {
      fillColor: [11, 28, 54],
      textColor: [255, 255, 255],
      fontSize: 9,
      fontStyle: 'bold',
    },
    bodyStyles: {
      fontSize: 9.5,
      textColor: [11, 28, 54],
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 14 },
      1: { cellWidth: 'auto' },
      2: { halign: 'center', cellWidth: 28 },
      3: { halign: 'right', cellWidth: 38, fontStyle: 'bold' },
    },
    head: [['Sl.', 'Service Particulars', 'Period', 'Amount (Rs.)']],
    body: [
      [
        '1',
        bill.serviceDescription,
        formatMonthLabel(bill.month),
        `Rs. ${formatNumberIN(bill.amount)}`,
      ],
      [
        { content: 'Total Amount Payable (Without GST)', colSpan: 3, styles: { fontStyle: 'bold', fillColor: [248, 250, 253] } },
        {
          content: `Rs. ${formatNumberIN(bill.amount)}`,
          styles: { fontStyle: 'bold', textColor: [0, 134, 72], fillColor: [248, 250, 253] },
        },
      ],
    ],
  });

  const afterTableY =
    (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;

  // Amount in Words
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(96, 115, 145);
  doc.text('AMOUNT IN WORDS', margin, afterTableY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(11, 28, 54);
  const words = doc.splitTextToSize(amountToIndianWords(bill.amount), contentW);
  doc.text(words, margin, afterTableY + 5);

  // 7. Payment Details & UPI QR Box (Always preserved)
  const wordsEndY = afterTableY + 5 + words.length * 4.5;
  const qrBoxY = Math.max(wordsEndY + 8, 174);
  const qrBoxH = 56;

  doc.setDrawColor(220, 227, 238);
  doc.setFillColor(248, 250, 253);
  doc.rect(margin, qrBoxY, contentW, qrBoxH, 'FD');

  // Emerald left accent bar on Payment Details box
  doc.setFillColor(0, 134, 72);
  doc.rect(margin, qrBoxY, 2.2, qrBoxH, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(11, 28, 54);
  doc.text('PAYMENT DETAILS (GPay / PhonePe / UPI)', margin + 7, qrBoxY + 9);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(0, 134, 72);
  doc.text(`UPI ID: ${firm.upiId || 'Not configured'}`, margin + 7, qrBoxY + 17.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(11, 28, 54);
  doc.text(`Payee Name: ${resolved.payeeName}`, margin + 7, qrBoxY + 24.5);
  doc.text(`Contact / WhatsApp: ${resolved.phone}`, margin + 7, qrBoxY + 31);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  if (bill.paymentStatus === 'Paid') {
    doc.setTextColor(0, 134, 72);
    doc.text('Payment Status: PAID — Thank you!', margin + 7, qrBoxY + 38);
  } else {
    doc.setTextColor(180, 83, 9);
    doc.text('Payment Status: PAYMENT DUE', margin + 7, qrBoxY + 38);
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(96, 115, 145);
  doc.text(
    'Scan the QR code using any UPI app and share payment confirmation on WhatsApp.',
    margin + 7,
    qrBoxY + 47.5
  );

  const qrSize = 44;
  const qrX = rightX - qrSize - 6;
  const qrY = qrBoxY + 6;
  if (firm.qrCodeDataUrl) {
    try {
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(220, 227, 238);
      doc.rect(qrX - 1.5, qrY - 1.5, qrSize + 3, qrSize + 3, 'FD');
      const fmt = detectImageFormat(firm.qrCodeDataUrl);
      doc.addImage(firm.qrCodeDataUrl, fmt, qrX, qrY, qrSize, qrSize);
    } catch {
      // ignore invalid QR image
    }
  } else {
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(203, 213, 225);
    doc.rect(qrX, qrY, qrSize, qrSize, 'FD');
    doc.setFontSize(7.5);
    doc.setTextColor(143, 161, 189);
    doc.text('QR Not Uploaded', qrX + qrSize / 2, qrY + qrSize / 2 + 1, {
      align: 'center',
    });
  }

  // Signatory line above footer
  const sigY = Math.max(qrBoxY + qrBoxH + 14, 248);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(96, 115, 145);
  doc.text('Computer-generated service fee receipt.', margin, sigY);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(11, 28, 54);
  doc.text(`For ${OFFICIAL_LETTERHEAD.firmName}`, rightX, sigY - 4, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(67, 85, 115);
  doc.text(`Authorized Signatory (${OFFICIAL_LETTERHEAD.consultantName})`, rightX, sigY + 1, {
    align: 'right',
  });

  // 8. Official Letterhead Bottom Footer + Diagonal Stripe
  doc.setDrawColor(0, 134, 72);
  doc.setLineWidth(0.35);
  doc.line(margin, 272, rightX, 272);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(11, 28, 54);
  doc.text(
    `${OFFICIAL_LETTERHEAD.firmName}  ·  ${OFFICIAL_LETTERHEAD.tagline}  ·  ${OFFICIAL_LETTERHEAD.specialty}`,
    pageW / 2,
    277,
    { align: 'center' }
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.9);
  doc.setTextColor(67, 85, 115);
  doc.text(
    `Office: ${resolved.fullAddress}  |  Contact: ${resolved.phone}  |  Email: ${OFFICIAL_LETTERHEAD.email}  |  Web: ${OFFICIAL_LETTERHEAD.web}`,
    pageW / 2,
    281.5,
    { align: 'center' }
  );

  drawSplitAccentBarPdf(doc, margin, 285.5, contentW, 3.2);

  doc.save(`Fee_Bill_${bill.billNo.replace(/[^A-Za-z0-9-_]/g, '_')}_${safeSlug(shop.shopName)}.pdf`);
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const w of words) {
    const test = current ? `${current} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = w;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawSplitAccentBarCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number
) {
  ctx.fillStyle = '#008648';
  ctx.fillRect(x, y, width, height);

  const navyBottomW = width * 0.545;
  const slashOffset = 16;
  ctx.fillStyle = '#0B1C36';
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + navyBottomW + slashOffset, y);
  ctx.lineTo(x + navyBottomW, y + height);
  ctx.lineTo(x, y + height);
  ctx.closePath();
  ctx.fill();
}

function drawRightAlignedLabelValueCanvas(
  ctx: CanvasRenderingContext2D,
  rightX: number,
  y: number,
  label: string,
  value: string,
  fontSize = 15
) {
  ctx.textAlign = 'right';
  ctx.font = `${fontSize}px "DM Sans", system-ui, sans-serif`;
  ctx.fillStyle = '#0B1C36';
  ctx.fillText(value, rightX, y);
  const valWidth = ctx.measureText(value).width;

  ctx.font = `bold ${fontSize}px "DM Sans", system-ui, sans-serif`;
  ctx.fillStyle = '#008648';
  ctx.fillText(`${label} `, rightX - valWidth - 3, y);
  ctx.textAlign = 'left';
}

export async function exportFeeBillImage(
  firm: FirmSettings,
  shop: ShopClient,
  bill: FeeBillPayload
): Promise<void> {
  const width = 940;
  const height = 1320;
  const margin = 56;
  const contentW = width - margin * 2;
  const rightX = width - margin;
  const resolved = resolveLetterheadFirm(firm);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // White background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  // 1. Top Official Navy/Emerald Diagonal Bar
  drawSplitAccentBarCanvas(ctx, margin, 32, contentW, 14);

  // 2. Left Official Logo + Tagline
  const logoImg = await loadImageElement(OFFICIAL_LOGO_PATH);
  if (logoImg) {
    const logoH = 136;
    const logoW = logoH * ((logoImg.naturalWidth || 1316) / (logoImg.naturalHeight || 1360));
    ctx.drawImage(logoImg, margin + 4, 62, logoW, logoH);
  } else {
    ctx.fillStyle = '#0B1C36';
    ctx.font = 'bold 38px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('K9 TAX CARE', margin + 4, 130);
  }

  ctx.fillStyle = '#0B1C36';
  ctx.font = 'bold 12px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(OFFICIAL_LETTERHEAD.taglineBullets, margin + 4, 214);

  // 3. Right Official Consultant Block
  ctx.textAlign = 'right';
  ctx.fillStyle = '#0B1C36';
  ctx.font = 'bold 26px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(OFFICIAL_LETTERHEAD.consultantName, rightX, 86);

  ctx.fillStyle = '#008648';
  ctx.font = 'bold 17px "DM Sans", system-ui, sans-serif';
  ctx.fillText(OFFICIAL_LETTERHEAD.consultantRole, rightX, 112);
  ctx.textAlign = 'left';

  drawRightAlignedLabelValueCanvas(ctx, rightX, 138, 'Phone:', resolved.phone);
  drawRightAlignedLabelValueCanvas(ctx, rightX, 162, 'Email:', OFFICIAL_LETTERHEAD.email);
  drawRightAlignedLabelValueCanvas(ctx, rightX, 186, 'Web:', OFFICIAL_LETTERHEAD.web);
  drawRightAlignedLabelValueCanvas(ctx, rightX, 210, 'Address:', resolved.shortAddress);

  // Emerald Header Divider
  ctx.strokeStyle = '#008648';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(margin, 236);
  ctx.lineTo(rightX, 236);
  ctx.stroke();

  // 4. Title & Meta
  ctx.fillStyle = '#0B1C36';
  ctx.font = 'bold 28px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('SERVICE FEE BILL RECEIPT', margin, 290);

  ctx.fillStyle = '#607391';
  ctx.font = '16px "DM Sans", system-ui, sans-serif';
  ctx.fillText('Professional Consultancy Statement (Without GST)', margin, 318);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#0B1C36';
  ctx.font = 'bold 20px "JetBrains Mono", monospace';
  ctx.fillText(`Bill No: ${bill.billNo}`, rightX, 288);
  ctx.font = '16px "JetBrains Mono", monospace';
  ctx.fillStyle = '#435573';
  ctx.fillText(`Date: ${bill.billDate}`, rightX, 316);
  ctx.fillText(`Period: ${formatMonthLabel(bill.month)}`, rightX, 340);
  ctx.textAlign = 'left';

  // Light Divider
  ctx.strokeStyle = '#DCE3EE';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(margin, 360);
  ctx.lineTo(rightX, 360);
  ctx.stroke();

  // 5. Client Details & Status
  ctx.fillStyle = '#607391';
  ctx.font = 'bold 14px "DM Sans", system-ui, sans-serif';
  ctx.fillText('BILLED TO CLIENT SHOP', margin, 396);

  ctx.fillStyle = '#0B1C36';
  ctx.font = 'bold 25px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(shop.shopName, margin, 432);

  ctx.fillStyle = '#435573';
  ctx.font = '17px "DM Sans", system-ui, sans-serif';
  ctx.fillText(`Owner: ${shop.ownerName}  ·  GSTIN: ${shop.gstin}`, margin, 464);
  if (shop.phone) {
    ctx.fillText(`Phone: ${shop.phone}`, margin, 492);
  }

  ctx.textAlign = 'right';
  ctx.fillStyle = '#607391';
  ctx.font = 'bold 13px "DM Sans", system-ui, sans-serif';
  ctx.fillText('PAYMENT STATUS', rightX, 396);
  ctx.fillStyle = bill.paymentStatus === 'Paid' ? '#008648' : '#b45309';
  ctx.font = 'bold 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    bill.paymentStatus === 'Paid' ? 'STATUS: PAID' : 'STATUS: PAYMENT DUE',
    rightX,
    432
  );
  ctx.textAlign = 'left';

  // 6. Fee Box
  ctx.fillStyle = '#F8FAFD';
  ctx.fillRect(margin, 526, contentW, 190);
  ctx.strokeStyle = '#DCE3EE';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(margin, 526, contentW, 190);

  // Header strip inside Fee Box
  ctx.fillStyle = '#0B1C36';
  ctx.fillRect(margin, 526, contentW, 44);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 14px "DM Sans", system-ui, sans-serif';
  ctx.fillText('SERVICE PARTICULARS', margin + 24, 553);
  ctx.textAlign = 'right';
  ctx.fillText('AMOUNT PAYABLE', rightX - 24, 553);
  ctx.textAlign = 'left';

  ctx.fillStyle = '#0B1C36';
  ctx.font = '600 20px "DM Sans", system-ui, sans-serif';
  const descLines = wrapCanvasText(ctx, bill.serviceDescription, contentW - 290);
  descLines.slice(0, 2).forEach((line, idx) => {
    ctx.fillText(line, margin + 24, 608 + idx * 28);
  });

  ctx.textAlign = 'right';
  ctx.fillStyle = '#008648';
  ctx.font = 'bold 34px "JetBrains Mono", monospace';
  ctx.fillText(`Rs. ${formatNumberIN(bill.amount)}`, rightX - 24, 616);
  ctx.textAlign = 'left';

  ctx.strokeStyle = '#DCE3EE';
  ctx.beginPath();
  ctx.moveTo(margin + 24, 668);
  ctx.lineTo(rightX - 24, 668);
  ctx.stroke();

  ctx.fillStyle = '#435573';
  ctx.font = '15px "DM Sans", system-ui, sans-serif';
  ctx.fillText(`In Words: ${amountToIndianWords(bill.amount)}`, margin + 24, 698);

  // 7. Payment / UPI QR Section
  const payBoxY = 746;
  const payBoxH = 380;
  ctx.fillStyle = '#F8FAFD';
  ctx.fillRect(margin, payBoxY, contentW, payBoxH);
  ctx.strokeStyle = '#DCE3EE';
  ctx.strokeRect(margin, payBoxY, contentW, payBoxH);

  // Emerald left bar
  ctx.fillStyle = '#008648';
  ctx.fillRect(margin, payBoxY, 10, payBoxH);

  ctx.fillStyle = '#0B1C36';
  ctx.font = 'bold 21px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('PAYMENT DETAILS (GPay / PhonePe / UPI)', margin + 32, payBoxY + 50);

  ctx.fillStyle = '#607391';
  ctx.font = '16px "DM Sans", system-ui, sans-serif';
  ctx.fillText('UPI ID:', margin + 32, payBoxY + 98);

  ctx.fillStyle = '#008648';
  ctx.font = 'bold 24px "JetBrains Mono", monospace';
  ctx.fillText(firm.upiId || 'Not configured', margin + 32, payBoxY + 132);

  ctx.fillStyle = '#0B1C36';
  ctx.font = '17px "DM Sans", system-ui, sans-serif';
  ctx.fillText(`Payee: ${resolved.payeeName}`, margin + 32, payBoxY + 182);
  ctx.fillText(`Contact / WhatsApp: ${resolved.phone}`, margin + 32, payBoxY + 214);

  ctx.fillStyle = bill.paymentStatus === 'Paid' ? '#008648' : '#b45309';
  ctx.font = 'bold 17px "DM Sans", system-ui, sans-serif';
  ctx.fillText(
    bill.paymentStatus === 'Paid' ? 'Status: PAID — Thank you!' : 'Status: PAYMENT DUE',
    margin + 32,
    payBoxY + 252
  );

  ctx.fillStyle = '#607391';
  ctx.font = '15px "DM Sans", system-ui, sans-serif';
  ctx.fillText('Scan the QR code to complete payment.', margin + 32, payBoxY + 312);
  ctx.fillText('Please share payment screenshot on WhatsApp.', margin + 32, payBoxY + 338);

  const qrSize = 264;
  const qrX = rightX - 32 - qrSize;
  const qrY = payBoxY + 58;

  if (firm.qrCodeDataUrl) {
    const qrImg = await loadImageElement(firm.qrCodeDataUrl);
    if (qrImg) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(qrX - 10, qrY - 10, qrSize + 20, qrSize + 20);
      ctx.strokeStyle = '#DCE3EE';
      ctx.strokeRect(qrX - 10, qrY - 10, qrSize + 20, qrSize + 20);
      ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);
    }
  } else {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(qrX, qrY, qrSize, qrSize);
    ctx.strokeStyle = '#c2cde0';
    ctx.strokeRect(qrX, qrY, qrSize, qrSize);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#8FA1BD';
    ctx.font = '16px "DM Sans", system-ui, sans-serif';
    ctx.fillText('QR Code Not Uploaded', qrX + qrSize / 2, qrY + qrSize / 2);
    ctx.textAlign = 'left';
  }

  // 8. Official Letterhead Bottom Footer + Diagonal Bar
  ctx.strokeStyle = '#008648';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(margin, 1184);
  ctx.lineTo(rightX, 1184);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#0B1C36';
  ctx.font = 'bold 14px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    `${OFFICIAL_LETTERHEAD.firmName}  •  ${OFFICIAL_LETTERHEAD.taglineBullets}  •  ${OFFICIAL_LETTERHEAD.specialty}`,
    width / 2,
    1214
  );

  ctx.fillStyle = '#435573';
  ctx.font = '12.5px "DM Sans", system-ui, sans-serif';
  ctx.fillText(
    `Office: ${resolved.fullAddress}  |  Contact: ${resolved.phone}  |  Email: ${OFFICIAL_LETTERHEAD.email}  |  Web: ${OFFICIAL_LETTERHEAD.web}`,
    width / 2,
    1240
  );
  ctx.textAlign = 'left';

  drawSplitAccentBarCanvas(ctx, margin, 1264, contentW, 14);

  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Fee_Bill_${bill.billNo.replace(/[^A-Za-z0-9-_]/g, '_')}_${safeSlug(shop.shopName)}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 'image/png');
}
