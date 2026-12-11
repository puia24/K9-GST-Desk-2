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

export function exportFeeBillPdf(
  firm: FirmSettings,
  shop: ShopClient,
  bill: FeeBillPayload
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a5' });
  const pageW = 148;

  // Outer Frame
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.4);
  doc.rect(8, 8, pageW - 16, 194);

  // Header Band
  doc.setFillColor(15, 23, 42);
  doc.rect(8, 8, pageW - 16, 22, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(firm.firmName || 'Tax Consultancy Firm', 13, 17);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(203, 213, 225);
  doc.text(
    [firm.address, firm.phone ? `Ph: ${firm.phone}` : ''].filter(Boolean).join('  |  '),
    13,
    23.5
  );

  // Bill Title & Meta
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('SERVICE FEE BILL', 13, 38);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text('Professional Fee Statement (Non-GST)', 13, 42.5);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(`Bill No: ${bill.billNo}`, pageW - 13, 38, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.text(`Date: ${bill.billDate}`, pageW - 13, 42.5, { align: 'right' });

  doc.setDrawColor(226, 232, 240);
  doc.line(13, 46, pageW - 13, 46);

  // Bill To
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text('BILLED TO CLIENT', 13, 52);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(shop.shopName, 13, 57.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text(`Proprietor: ${shop.ownerName}  |  GSTIN: ${shop.gstin}`, 13, 62.5);
  if (shop.phone) {
    doc.text(`Phone: ${shop.phone}`, 13, 67);
  }

  // Status Pill-Free Tag
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  if (bill.paymentStatus === 'Paid') {
    doc.setTextColor(21, 128, 61);
    doc.text('STATUS: PAID', pageW - 13, 57.5, { align: 'right' });
  } else {
    doc.setTextColor(180, 83, 9);
    doc.text('STATUS: PAYMENT DUE', pageW - 13, 57.5, { align: 'right' });
  }

  // Particulars Table
  autoTable(doc, {
    startY: 73,
    margin: { left: 13, right: 13 },
    theme: 'grid',
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontSize: 8 },
    bodyStyles: { fontSize: 8.5, textColor: [15, 23, 42] },
    columnStyles: {
      1: { halign: 'right', cellWidth: 34, fontStyle: 'bold' },
    },
    head: [['Service Particulars', 'Amount (Rs.)']],
    body: [
      [bill.serviceDescription, `Rs. ${formatNumberIN(bill.amount)}`],
      ['Total Amount Payable (Without GST)', `Rs. ${formatNumberIN(bill.amount)}`],
    ],
  });

  const afterTableY =
    (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(100, 116, 139);
  doc.text('AMOUNT IN WORDS', 13, afterTableY);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  const words = doc.splitTextToSize(amountToIndianWords(bill.amount), pageW - 26);
  doc.text(words, 13, afterTableY + 4.5);

  // Payment / UPI QR Box
  const qrBoxY = Math.max(afterTableY + 16, 120);
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.rect(13, qrBoxY, pageW - 26, 54, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('PAYMENT DETAILS (GPay / PhonePe / UPI)', 18, qrBoxY + 8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text(`UPI ID: ${firm.upiId || 'Not configured'}`, 18, qrBoxY + 15);
  doc.text(`Payee: ${firm.firmName}`, 18, qrBoxY + 21);
  if (firm.phone) {
    doc.text(`Support: ${firm.phone}`, 18, qrBoxY + 27);
  }
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Scan QR code using any UPI app to pay.', 18, qrBoxY + 38);

  if (firm.qrCodeDataUrl) {
    try {
      const fmt = detectImageFormat(firm.qrCodeDataUrl);
      doc.addImage(firm.qrCodeDataUrl, fmt, pageW - 58, qrBoxY + 5, 40, 40);
    } catch {
      // ignore invalid image data
    }
  } else {
    doc.setDrawColor(203, 213, 225);
    doc.rect(pageW - 58, qrBoxY + 5, 40, 40);
    doc.setFontSize(7);
    doc.text('QR Not Uploaded', pageW - 38, qrBoxY + 26, { align: 'center' });
  }

  // Footer
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Thank you for your continued business.', pageW / 2, 196, { align: 'center' });

  doc.save(`Fee_Bill_${safeSlug(shop.shopName)}_${bill.month}.pdf`);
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

export async function exportFeeBillImage(
  firm: FirmSettings,
  shop: ShopClient,
  bill: FeeBillPayload
): Promise<void> {
  const width = 900;
  const height = 1140;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // White background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  // Outer border
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.strokeRect(24, 24, width - 48, height - 48);

  // Header Slate Band
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(24, 24, width - 48, 130);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 30px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(firm.firmName || 'Tax Consultancy Firm', 56, 80);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '18px "Public Sans", system-ui, sans-serif';
  const contactLine = [firm.address, firm.phone ? `Ph: ${firm.phone}` : '']
    .filter(Boolean)
    .join('  ·  ');
  ctx.fillText(contactLine, 56, 116);

  // Title Row
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 26px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('SERVICE FEE BILL', 56, 206);

  ctx.fillStyle = '#64748b';
  ctx.font = '16px "Public Sans", system-ui, sans-serif';
  ctx.fillText('Professional Consultancy Bill (Without GST)', 56, 234);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 18px "IBM Plex Mono", monospace';
  ctx.fillText(`Bill No: ${bill.billNo}`, width - 56, 204);
  ctx.font = '16px "IBM Plex Mono", monospace';
  ctx.fillStyle = '#475569';
  ctx.fillText(`Date: ${bill.billDate}`, width - 56, 232);
  ctx.textAlign = 'left';

  // Divider
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(56, 258);
  ctx.lineTo(width - 56, 258);
  ctx.stroke();

  // Client Details
  ctx.fillStyle = '#64748b';
  ctx.font = 'bold 14px "Public Sans", system-ui, sans-serif';
  ctx.fillText('BILLED TO CLIENT SHOP', 56, 294);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 24px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(shop.shopName, 56, 330);

  ctx.fillStyle = '#475569';
  ctx.font = '17px "Public Sans", system-ui, sans-serif';
  ctx.fillText(`Owner: ${shop.ownerName}  ·  GSTIN: ${shop.gstin}`, 56, 360);
  if (shop.phone) {
    ctx.fillText(`Phone: ${shop.phone}`, 56, 388);
  }

  // Payment Status right side
  ctx.textAlign = 'right';
  ctx.fillStyle = bill.paymentStatus === 'Paid' ? '#15803d' : '#b45309';
  ctx.font = 'bold 20px "Public Sans", system-ui, sans-serif';
  ctx.fillText(
    bill.paymentStatus === 'Paid' ? 'STATUS: PAID' : 'STATUS: PAYMENT DUE',
    width - 56,
    330
  );
  ctx.textAlign = 'left';

  // Fee Box
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(56, 424, width - 112, 180);
  ctx.strokeStyle = '#cbd5e1';
  ctx.strokeRect(56, 424, width - 112, 180);

  ctx.fillStyle = '#64748b';
  ctx.font = 'bold 14px "Public Sans", system-ui, sans-serif';
  ctx.fillText('SERVICE DESCRIPTION', 80, 460);

  ctx.fillStyle = '#0f172a';
  ctx.font = '600 20px "Public Sans", system-ui, sans-serif';
  const descLines = wrapCanvasText(ctx, bill.serviceDescription, width - 350);
  descLines.slice(0, 3).forEach((line, idx) => {
    ctx.fillText(line, 80, 496 + idx * 28);
  });

  ctx.textAlign = 'right';
  ctx.fillStyle = '#64748b';
  ctx.font = 'bold 14px "Public Sans", system-ui, sans-serif';
  ctx.fillText('AMOUNT PAYABLE', width - 80, 460);

  ctx.fillStyle = '#0f766e';
  ctx.font = 'bold 34px "IBM Plex Mono", monospace';
  ctx.fillText(`Rs. ${formatNumberIN(bill.amount)}`, width - 80, 506);
  ctx.textAlign = 'left';

  // Words line inside box
  ctx.fillStyle = '#475569';
  ctx.font = '15px "Public Sans", system-ui, sans-serif';
  ctx.fillText(amountToIndianWords(bill.amount), 80, 582);

  // Payment / UPI QR Section
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(56, 636, width - 112, 380);
  ctx.strokeStyle = '#cbd5e1';
  ctx.strokeRect(56, 636, width - 112, 380);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('Pay via GPay / PhonePe / UPI', 84, 684);

  ctx.fillStyle = '#475569';
  ctx.font = '18px "Public Sans", system-ui, sans-serif';
  ctx.fillText('UPI ID:', 84, 732);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 22px "IBM Plex Mono", monospace';
  ctx.fillText(firm.upiId || 'Not configured', 84, 766);

  ctx.fillStyle = '#475569';
  ctx.font = '17px "Public Sans", system-ui, sans-serif';
  ctx.fillText(`Payee: ${firm.firmName}`, 84, 816);
  if (firm.phone) {
    ctx.fillText(`Contact: ${firm.phone}`, 84, 846);
  }
  ctx.fillStyle = '#64748b';
  ctx.font = '15px "Public Sans", system-ui, sans-serif';
  ctx.fillText('Scan the QR code to complete payment.', 84, 920);
  ctx.fillText('Please share payment screenshot on WhatsApp.', 84, 946);

  // Draw QR Image if uploaded
  const qrSize = 270;
  const qrX = width - 84 - qrSize;
  const qrY = 690;

  if (firm.qrCodeDataUrl) {
    await new Promise<void>((resolve) => {
      const img = new Image();
      img.onload = () => {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(qrX - 8, qrY - 8, qrSize + 16, qrSize + 16);
        ctx.strokeStyle = '#e2e8f0';
        ctx.strokeRect(qrX - 8, qrY - 8, qrSize + 16, qrSize + 16);
        ctx.drawImage(img, qrX, qrY, qrSize, qrSize);
        resolve();
      };
      img.onerror = () => resolve();
      img.src = firm.qrCodeDataUrl;
    });
  } else {
    ctx.strokeStyle = '#cbd5e1';
    ctx.strokeRect(qrX, qrY, qrSize, qrSize);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '16px "Public Sans", system-ui, sans-serif';
    ctx.fillText('QR Code Not Uploaded', qrX + qrSize / 2, qrY + qrSize / 2);
    ctx.textAlign = 'left';
  }

  // Footer
  ctx.textAlign = 'center';
  ctx.fillStyle = '#64748b';
  ctx.font = '15px "Public Sans", system-ui, sans-serif';
  ctx.fillText(
    'Thank you for your business — Generated via K9 Tax Care · Billing · Returns · Tax Care',
    width / 2,
    1068
  );

  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Fee_Bill_${safeSlug(shop.shopName)}_${bill.month}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 'image/png');
}
