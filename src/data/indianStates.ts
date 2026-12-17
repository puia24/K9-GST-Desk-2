import { IndianState } from '../types/gst';

export const DEFAULT_STATE_CODE = '15';
export const DEFAULT_STATE_NAME = 'Mizoram';

export const INDIAN_STATES: IndianState[] = [
  { code: '15', name: 'Mizoram' },
  { code: '01', name: 'Jammu and Kashmir' },
  { code: '02', name: 'Himachal Pradesh' },
  { code: '03', name: 'Punjab' },
  { code: '04', name: 'Chandigarh' },
  { code: '05', name: 'Uttarakhand' },
  { code: '06', name: 'Haryana' },
  { code: '07', name: 'Delhi' },
  { code: '08', name: 'Rajasthan' },
  { code: '09', name: 'Uttar Pradesh' },
  { code: '10', name: 'Bihar' },
  { code: '11', name: 'Sikkim' },
  { code: '12', name: 'Arunachal Pradesh' },
  { code: '13', name: 'Nagaland' },
  { code: '14', name: 'Manipur' },
  { code: '16', name: 'Tripura' },
  { code: '17', name: 'Meghalaya' },
  { code: '18', name: 'Assam' },
  { code: '19', name: 'West Bengal' },
  { code: '20', name: 'Jharkhand' },
  { code: '21', name: 'Odisha' },
  { code: '22', name: 'Chhattisgarh' },
  { code: '23', name: 'Madhya Pradesh' },
  { code: '24', name: 'Gujarat' },
  { code: '26', name: 'Dadra & Nagar Haveli and Daman & Diu' },
  { code: '27', name: 'Maharashtra' },
  { code: '29', name: 'Karnataka' },
  { code: '30', name: 'Goa' },
  { code: '31', name: 'Lakshadweep' },
  { code: '32', name: 'Kerala' },
  { code: '33', name: 'Tamil Nadu' },
  { code: '34', name: 'Puducherry' },
  { code: '35', name: 'Andaman and Nicobar Islands' },
  { code: '36', name: 'Telangana' },
  { code: '37', name: 'Andhra Pradesh' },
  { code: '38', name: 'Ladakh' },
];

export function getStateByCode(code: string): IndianState | undefined {
  return INDIAN_STATES.find((s) => s.code === code);
}

const PAN_GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const TAN_TDS_GSTIN_REGEX = /^[0-9]{2}[A-Z]{4}[0-9]{5}[A-Z]{1}[1-9A-Z]{1}[DCZ][0-9A-Z]{1}$/;

export function validateGstin(raw: string): {
  valid: boolean;
  normalized: string;
  stateCode?: string;
  stateName?: string;
  gstinType?: 'PAN' | 'GOVT_TAN';
  error?: string;
} {
  const normalized = raw.trim().toUpperCase();
  if (!normalized) {
    return { valid: false, normalized, error: 'GSTIN is required' };
  }
  if (normalized.length !== 15) {
    return {
      valid: false,
      normalized,
      error: `GSTIN must be 15 characters (${normalized.length}/15)`,
    };
  }
  const isPanGstin = PAN_GSTIN_REGEX.test(normalized);
  const isTanGstin = !isPanGstin && TAN_TDS_GSTIN_REGEX.test(normalized);
  if (!isPanGstin && !isTanGstin) {
    return {
      valid: false,
      normalized,
      error:
        'Invalid GSTIN structure (expected e.g. 15AAACP4821M1Z7 or Govt DDO TAN GSTIN 15SHLD01234A1D1)',
    };
  }
  const stateCode = normalized.slice(0, 2);
  const state = getStateByCode(stateCode);
  if (!state) {
    return {
      valid: false,
      normalized,
      error: `Unknown GST state code "${stateCode}"`,
    };
  }
  return {
    valid: true,
    normalized,
    stateCode: state.code,
    stateName: state.name,
    gstinType: isTanGstin ? 'GOVT_TAN' : 'PAN',
  };
}

export type FigureRoundMode =
  | 'exact'
  | 'grand_nearest'
  | 'grand_ceil'
  | 'grand_floor'
  | 'nearest'
  | 'ceil'
  | 'floor';

const FIGURE_ROUND_STORAGE_KEY = 'k9_figure_round_mode_v1';

export function isAllFiguresRoundMode(mode: FigureRoundMode): boolean {
  return mode === 'nearest' || mode === 'ceil' || mode === 'floor';
}

export function isGrandTotalRoundMode(mode: FigureRoundMode): boolean {
  return (
    mode === 'grand_nearest' ||
    mode === 'grand_ceil' ||
    mode === 'grand_floor'
  );
}

export function getFigureRoundRuleLabel(
  mode: FigureRoundMode = activeFigureRoundMode
): string {
  if (mode === 'grand_nearest' || mode === 'nearest') return 'Nearest ₹1';
  if (mode === 'grand_ceil' || mode === 'ceil') return 'Up ₹1';
  if (mode === 'grand_floor' || mode === 'floor') return 'Down ₹1';
  return '';
}

function readInitialFigureRoundMode(): FigureRoundMode {
  try {
    if (typeof window === 'undefined') return 'exact';
    const stored = window.localStorage.getItem(FIGURE_ROUND_STORAGE_KEY);
    if (
      stored === 'exact' ||
      stored === 'grand_nearest' ||
      stored === 'grand_ceil' ||
      stored === 'grand_floor' ||
      stored === 'nearest' ||
      stored === 'ceil' ||
      stored === 'floor'
    ) {
      return stored;
    }
  } catch {
    // ignore storage errors
  }
  return 'exact';
}

let activeFigureRoundMode: FigureRoundMode = readInitialFigureRoundMode();

export function getActiveFigureRoundMode(): FigureRoundMode {
  return activeFigureRoundMode;
}

export function setActiveFigureRoundMode(mode: FigureRoundMode): void {
  activeFigureRoundMode = mode;
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(FIGURE_ROUND_STORAGE_KEY, mode);
    }
  } catch {
    // ignore storage errors
  }
}

export function roundFigureValue(
  value: number,
  mode: FigureRoundMode = activeFigureRoundMode
): number {
  const safe = Number.isFinite(value) ? value : 0;
  const clean2 = Math.round(safe * 100) / 100;
  if (!isAllFiguresRoundMode(mode)) return clean2 === 0 ? 0 : clean2;
  if (mode === 'nearest') {
    const rounded = Math.round(clean2);
    return rounded === 0 ? 0 : rounded;
  }
  if (mode === 'ceil') {
    const rounded =
      clean2 >= 0 ? Math.ceil(clean2) : -Math.ceil(Math.abs(clean2));
    return rounded === 0 ? 0 : rounded;
  }
  const rounded =
    clean2 >= 0 ? Math.floor(clean2) : -Math.floor(Math.abs(clean2));
  return rounded === 0 ? 0 : rounded;
}

export function roundGrandTotalValue(
  value: number,
  mode: FigureRoundMode = activeFigureRoundMode
): number {
  const safe = Number.isFinite(value) ? value : 0;
  const clean2 = Math.round(safe * 100) / 100;
  if (mode === 'exact') return clean2 === 0 ? 0 : clean2;
  if (mode === 'grand_nearest' || mode === 'nearest') {
    const rounded = Math.round(clean2);
    return rounded === 0 ? 0 : rounded;
  }
  if (mode === 'grand_ceil' || mode === 'ceil') {
    const rounded =
      clean2 >= 0 ? Math.ceil(clean2) : -Math.ceil(Math.abs(clean2));
    return rounded === 0 ? 0 : rounded;
  }
  const rounded =
    clean2 >= 0 ? Math.floor(clean2) : -Math.floor(Math.abs(clean2));
  return rounded === 0 ? 0 : rounded;
}

export function getGrandTotalRoundOff(
  exactTotal: number,
  mode: FigureRoundMode = activeFigureRoundMode
): {
  exactTotal: number;
  roundedTotal: number;
  roundOffDiff: number;
} {
  const safe = Number.isFinite(exactTotal) ? exactTotal : 0;
  const cleanExact = Math.round(safe * 100) / 100;
  const roundedTotal = roundGrandTotalValue(cleanExact, mode);
  const roundOffDiff = Math.round((roundedTotal - cleanExact) * 100) / 100;
  return {
    exactTotal: cleanExact === 0 ? 0 : cleanExact,
    roundedTotal,
    roundOffDiff: roundOffDiff === 0 ? 0 : roundOffDiff,
  };
}

export function formatExactINR(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  const clean2 = Math.round(safe * 100) / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(clean2 === 0 ? 0 : clean2);
}

export function formatExactNumberIN(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  const clean2 = Math.round(safe * 100) / 100;
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(clean2 === 0 ? 0 : clean2);
}

export function formatINR(value: number): string {
  const rounded = roundFigureValue(value, activeFigureRoundMode);
  const decimals = isAllFiguresRoundMode(activeFigureRoundMode) ? 0 : 2;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(rounded);
}

export function formatNumberIN(value: number): string {
  const rounded = roundFigureValue(value, activeFigureRoundMode);
  const decimals = isAllFiguresRoundMode(activeFigureRoundMode) ? 0 : 2;
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(rounded);
}

export function formatGrandTotalINR(value: number): string {
  const rounded = roundGrandTotalValue(value, activeFigureRoundMode);
  const decimals = activeFigureRoundMode !== 'exact' ? 0 : 2;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(rounded);
}

export function formatGrandTotalNumberIN(value: number): string {
  const rounded = roundGrandTotalValue(value, activeFigureRoundMode);
  const decimals = activeFigureRoundMode !== 'exact' ? 0 : 2;
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(rounded);
}

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];

const TENS = [
  '',
  '',
  'Twenty',
  'Thirty',
  'Forty',
  'Fifty',
  'Sixty',
  'Seventy',
  'Eighty',
  'Ninety',
];

function twoDigitsToWords(n: number): string {
  if (n === 0) return '';
  if (n < 20) return ONES[n];
  const ten = Math.floor(n / 10);
  const one = n % 10;
  return `${TENS[ten]}${one ? ' ' + ONES[one] : ''}`.trim();
}

function integerToIndianWords(num: number): string {
  if (num === 0) return 'Zero';
  const crore = Math.floor(num / 10000000);
  const lakh = Math.floor((num % 10000000) / 100000);
  const thousand = Math.floor((num % 100000) / 1000);
  const hundred = Math.floor((num % 1000) / 100);
  const remainder = num % 100;

  const parts: string[] = [];
  if (crore > 0) parts.push(`${integerToIndianWords(crore)} Crore`);
  if (lakh > 0) parts.push(`${twoDigitsToWords(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${twoDigitsToWords(thousand)} Thousand`);
  if (hundred > 0) parts.push(`${ONES[hundred]} Hundred`);
  if (remainder > 0) parts.push(twoDigitsToWords(remainder));

  return parts.join(' ').trim();
}

export function amountToIndianWords(amount: number): string {
  const rounded = roundFigureValue(amount, activeFigureRoundMode);
  const safe = Math.max(0, Math.round(rounded * 100) / 100);
  const rupees = Math.floor(safe);
  const paise = Math.round((safe - rupees) * 100);

  const rupeeText = `Rupees ${integerToIndianWords(rupees)}`;
  if (paise > 0) {
    return `${rupeeText} and ${twoDigitsToWords(paise)} Paise Only`;
  }
  return `${rupeeText} Only`;
}

export function amountToGrandTotalWords(amount: number): string {
  const rounded = roundGrandTotalValue(amount, activeFigureRoundMode);
  const safe = Math.max(0, Math.round(rounded * 100) / 100);
  const rupees = Math.floor(safe);
  const paise = Math.round((safe - rupees) * 100);

  const rupeeText = `Rupees ${integerToIndianWords(rupees)}`;
  if (paise > 0) {
    return `${rupeeText} and ${twoDigitsToWords(paise)} Paise Only`;
  }
  return `${rupeeText} Only`;
}
