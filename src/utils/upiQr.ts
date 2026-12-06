import QRCode from 'qrcode';

export function isValidUpiId(upiId: string): boolean {
  const trimmed = upiId.trim();
  return /^[a-zA-Z0-9._-]{2,}@[a-zA-Z0-9.-]{2,}$/.test(trimmed);
}

export function buildUpiPaymentUri(
  upiId: string,
  payeeName: string,
  amount?: number,
  note?: string
): string {
  const pa = upiId.trim();
  const pn = (payeeName || 'Tax Consultancy Firm').trim();
  const params = new URLSearchParams({
    pa,
    pn,
    cu: 'INR',
  });

  if (typeof amount === 'number' && amount > 0) {
    params.set('am', amount.toFixed(2));
  }
  if (note && note.trim()) {
    params.set('tn', note.trim().slice(0, 80));
  }

  return `upi://pay?${params.toString()}`;
}

export async function generateUpiQrDataUrl(
  upiId: string,
  payeeName: string,
  amount?: number,
  note?: string
): Promise<string> {
  if (!isValidUpiId(upiId)) {
    throw new Error('Please enter a valid UPI ID (e.g. yourname@okicici).');
  }

  const uri = buildUpiPaymentUri(upiId, payeeName, amount, note);
  return QRCode.toDataURL(uri, {
    width: 512,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });
}
