import * as XLSX from 'xlsx';
import { auth } from '../firebase';
import {
  getStateByCode,
  INDIAN_STATES,
  validateGstin,
} from '../data/indianStates';
import {
  AiExtractorModelOption,
  GstRate,
  InvoiceTaxSlab,
  ShopClient,
  SmartImportDocType,
  SmartImportMode,
  SmartImportRow,
} from '../types/gst';
import { round2 } from './gstCalculations';

const STANDARD_GST_RATES: GstRate[] = [0, 5, 12, 18, 28, 40];

const UNREGISTERED_MARKERS = new Set([
  '',
  'NA',
  'N/A',
  'NONE',
  'NIL',
  'NULL',
  '-',
  '--',
  'UNREGISTERED',
  'UNREG',
  'URD',
  'B2C',
  'RETAIL',
  'CASH',
  'WALKIN',
  'WALK-IN',
  'CONSUMER',
]);

export function inferClosestGstRate(
  taxableValue: number,
  totalTax: number,
  allowedRates: number[] = STANDARD_GST_RATES
): GstRate {
  if (taxableValue <= 0 || totalTax <= 0) return 0;
  const pct = (totalTax / taxableValue) * 100;
  const pool = allowedRates.length > 0 ? allowedRates : STANDARD_GST_RATES;
  let closest: GstRate = pool.includes(18) ? 18 : (pool[0] ?? 18);
  let minDiff = Number.POSITIVE_INFINITY;
  for (const r of pool) {
    const diff = Math.abs(pct - r);
    if (diff < minDiff) {
      minDiff = diff;
      closest = r;
    }
  }
  return closest;
}

function parseNumericCell(val: unknown): number {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? round2(val) : 0;
  }
  const str = String(val ?? '')
    .replace(/[₹%,\s]/g, '')
    .replace(/rs\.?/gi, '')
    .trim();
  const num = parseFloat(str);
  return Number.isFinite(num) ? round2(num) : 0;
}

const MONTH_ABBR: Record<string, string> = {
  jan: '01',
  feb: '02',
  mar: '03',
  apr: '04',
  may: '05',
  jun: '06',
  jul: '07',
  aug: '08',
  sep: '09',
  oct: '10',
  nov: '11',
  dec: '12',
};

export function normalizeDateString(raw: unknown, fallbackDate: string): string {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return raw.toISOString().slice(0, 10);
  }
  if (typeof raw === 'number' && raw > 25000 && raw < 80000) {
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
    }
  }

  const s = String(raw ?? '').trim();
  if (!s) return fallbackDate;

  // YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
  }

  // DD-MM-YYYY or DD/MM/YYYY
  const dmyMatch = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (dmyMatch) {
    return `${dmyMatch[3]}-${dmyMatch[2].padStart(2, '0')}-${dmyMatch[1].padStart(2, '0')}`;
  }

  // DD-MMM-YYYY or DD MMM YYYY
  const dMonYMatch = s.match(/^(\d{1,2})[-\s/]([A-Za-z]{3,9})[-\s/](\d{2,4})/);
  if (dMonYMatch) {
    const mKey = dMonYMatch[2].slice(0, 3).toLowerCase();
    const mNum = MONTH_ABBR[mKey];
    if (mNum) {
      const yr =
        dMonYMatch[3].length === 2 ? `20${dMonYMatch[3]}` : dMonYMatch[3];
      return `${yr}-${mNum}-${dMonYMatch[1].padStart(2, '0')}`;
    }
  }

  return fallbackDate;
}

export function normalizePartyGstin(
  raw: unknown,
  ownShopGstin?: string
): string {
  const trimmed = String(raw ?? '').trim().toUpperCase();
  if (!trimmed || UNREGISTERED_MARKERS.has(trimmed)) {
    return '';
  }
  const clean = trimmed.replace(/[^A-Z0-9]/g, '');
  if (!clean || UNREGISTERED_MARKERS.has(clean)) {
    return '';
  }
  if (ownShopGstin && clean === ownShopGstin.trim().toUpperCase()) {
    return '';
  }
  return clean.slice(0, 15);
}

export function resolveIndianState(
  rawStateOrPos: unknown,
  partyGstin: string,
  fallbackCode: string,
  fallbackName: string
): { code: string; name: string } {
  const cleanGstin = partyGstin.trim().toUpperCase();
  if (cleanGstin.length >= 2) {
    const matchedFromGstin = getStateByCode(cleanGstin.slice(0, 2));
    if (matchedFromGstin) return matchedFromGstin;
  }

  const posText = String(rawStateOrPos ?? '').trim();
  if (posText) {
    const codeMatch = posText.match(/\b(\d{2})\b/);
    if (codeMatch) {
      const matched = getStateByCode(codeMatch[1]);
      if (matched) return matched;
    }

    const normalizedPos = posText
      .toLowerCase()
      .replace(/&/g, 'and')
      .replace(/[^a-z\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (normalizedPos) {
      const exact = INDIAN_STATES.find(
        (s) =>
          s.name.toLowerCase().replace(/&/g, 'and') === normalizedPos
      );
      if (exact) return exact;

      if (normalizedPos.includes('orissa')) {
        return getStateByCode('21') ?? { code: fallbackCode, name: fallbackName };
      }
      if (normalizedPos.includes('pondicherry')) {
        return getStateByCode('34') ?? { code: fallbackCode, name: fallbackName };
      }

      const partial = INDIAN_STATES.find((s) => {
        const stateNorm = s.name.toLowerCase().replace(/&/g, 'and');
        return (
          normalizedPos.includes(stateNorm) ||
          (normalizedPos.length >= 4 && stateNorm.includes(normalizedPos))
        );
      });
      if (partial) return partial;
    }
  }

  return { code: fallbackCode, name: fallbackName };
}

export function computeIntraInterTaxSplit(params: {
  taxableValue: number;
  gstRateHint: number;
  igst: number;
  cgst: number;
  sgst: number;
  explicitTotalTax?: number;
  totalAmountHint?: number;
  shopStateCode: string;
  partyStateCode: string;
  allowedRates?: number[];
}): {
  taxableValue: number;
  gstRate: GstRate;
  igst: number;
  cgst: number;
  sgst: number;
  totalAmount: number;
} {
  let taxableValue = Math.max(0, round2(params.taxableValue));
  const totalHint = Math.max(0, round2(params.totalAmountHint ?? 0));
  const rateHint = params.gstRateHint;
  const ratePool =
    params.allowedRates && params.allowedRates.length > 0
      ? params.allowedRates
      : STANDARD_GST_RATES;
  const knownRate = ratePool.includes(rateHint) ? rateHint : null;

  let taxSum = round2(
    Math.max(0, params.igst) + Math.max(0, params.cgst) + Math.max(0, params.sgst)
  );
  if (taxSum <= 0 && (params.explicitTotalTax ?? 0) > 0) {
    taxSum = round2(params.explicitTotalTax ?? 0);
  }

  // If only Total Invoice Value + GST Rate were provided, derive Taxable Value
  if (taxableValue <= 0 && totalHint > 0 && knownRate !== null) {
    taxableValue = round2(totalHint / (1 + knownRate / 100));
    if (taxSum <= 0) {
      taxSum = round2(totalHint - taxableValue);
    }
  }

  if (taxSum <= 0 && taxableValue > 0 && knownRate !== null && knownRate > 0) {
    taxSum = round2((taxableValue * knownRate) / 100);
  } else if (
    taxSum <= 0 &&
    taxableValue > 0 &&
    totalHint > taxableValue
  ) {
    taxSum = round2(totalHint - taxableValue);
  }

  const isInterState = params.partyStateCode !== params.shopStateCode;
  let finalIgst = 0;
  let finalCgst = 0;
  let finalSgst = 0;

  if (taxSum > 0) {
    if (isInterState) {
      finalIgst = round2(taxSum);
    } else {
      finalCgst = round2(taxSum / 2);
      finalSgst = round2(taxSum - finalCgst);
    }
  }

  const gstRate: GstRate =
    knownRate !== null
      ? knownRate
      : inferClosestGstRate(
          taxableValue,
          round2(finalIgst + finalCgst + finalSgst),
          ratePool
        );

  const finalTaxSum = round2(finalIgst + finalCgst + finalSgst);
  const totalAmount =
    totalHint > 0 && Math.abs(totalHint - (taxableValue + finalTaxSum)) <= 1
      ? totalHint
      : round2(taxableValue + finalTaxSum);

  return {
    taxableValue,
    gstRate,
    igst: finalIgst,
    cgst: finalCgst,
    sgst: finalSgst,
    totalAmount,
  };
}

function normalizeHeader(cell: unknown): string {
  return String(cell ?? '')
    .toLowerCase()
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function findBestHeaderRow(rows: unknown[][]): {
  headerIndex: number;
  headers: string[];
} {
  let bestIdx = 0;
  let bestScore = -1;

  const maxScan = Math.min(rows.length, 15);
  for (let i = 0; i < maxScan; i++) {
    const row = rows[i] || [];
    const normalized = row.map(normalizeHeader);
    let score = 0;
    for (const cell of normalized) {
      if (!cell) continue;
      if (cell.includes('gstin')) score += 3;
      if (cell.includes('invoice') || cell.includes('bill no') || cell.includes('voucher'))
        score += 3;
      if (cell.includes('taxable')) score += 3;
      if (cell.includes('place of supply') || cell === 'pos') score += 3;
      if (cell.includes('integrated') || cell.includes('igst')) score += 2;
      if (cell.includes('central') || cell.includes('cgst')) score += 2;
      if (cell.includes('state') || cell.includes('sgst') || cell.includes('utgst'))
        score += 2;
      if (
        cell.includes('trade') ||
        cell.includes('supplier') ||
        cell.includes('party') ||
        cell.includes('customer') ||
        cell.includes('receiver') ||
        cell.includes('buyer')
      )
        score += 2;
      if (cell.includes('date')) score += 1;
      if (cell.includes('challan') || cell.includes('cpin')) score += 3;
    }
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  const primaryRow = rows[bestIdx] || [];
  const prevRow = bestIdx > 0 ? rows[bestIdx - 1] || [] : [];
  const colCount = Math.max(primaryRow.length, prevRow.length);
  const headers: string[] = [];

  for (let c = 0; c < colCount; c++) {
    const primary = normalizeHeader(primaryRow[c]);
    const above = normalizeHeader(prevRow[c]);
    headers.push(primary || above);
  }

  return { headerIndex: bestIdx, headers };
}

function findColIndex(
  headers: string[],
  candidates: string[],
  excludeSubstrings: string[] = []
): number {
  const isAllowed = (h: string) =>
    excludeSubstrings.every((ex) => !h.includes(ex));

  for (const cand of candidates) {
    const exact = headers.findIndex((h) => h === cand && isAllowed(h));
    if (exact >= 0) return exact;
  }
  for (const cand of candidates) {
    const partial = headers.findIndex((h) => h.includes(cand) && isAllowed(h));
    if (partial >= 0) return partial;
  }
  return -1;
}

function detectSheetTransactionKind(
  sheetName: string,
  headers: string[],
  importMode: SmartImportMode
): 'SALES' | 'PURCHASE' {
  if (importMode === 'SALES') return 'SALES';
  if (importMode === 'PURCHASE') return 'PURCHASE';

  const sLower = sheetName.toLowerCase();
  const headerJoined = headers.join(' | ');

  if (
    sLower.includes('gstr-1') ||
    sLower.includes('gstr1') ||
    sLower.includes('sales') ||
    sLower.includes('outward') ||
    sLower.includes('b2c')
  ) {
    return 'SALES';
  }
  if (
    sLower.includes('gstr-2') ||
    sLower.includes('gstr2') ||
    sLower.includes('purchase') ||
    sLower.includes('itc') ||
    sLower.includes('inward')
  ) {
    return 'PURCHASE';
  }

  if (
    headerJoined.includes('receiver') ||
    headerJoined.includes('customer') ||
    headerJoined.includes('buyer') ||
    headerJoined.includes('recipient')
  ) {
    return 'SALES';
  }

  return 'PURCHASE';
}

function selectTargetSheetNames(
  sheetNames: string[],
  importMode: SmartImportMode
): string[] {
  const nonMeta = sheetNames.filter((name) => {
    const lower = name.trim().toLowerCase();
    return (
      !lower.includes('read') &&
      !lower.includes('help') &&
      !lower.includes('gstr-3b') &&
      !lower.includes('hsn')
    );
  });

  const pool = nonMeta.length > 0 ? nonMeta : sheetNames;

  if (importMode === 'SALES') {
    const salesSheets = pool.filter((name) => {
      const lower = name.toLowerCase();
      return (
        lower.includes('sales') ||
        lower.includes('outward') ||
        lower.includes('gstr-1') ||
        lower.includes('gstr1') ||
        lower === 'b2b' ||
        lower === 'b2c' ||
        lower === 'b2cs' ||
        lower === 'b2cl'
      );
    });
    if (salesSheets.length > 0) return salesSheets;
    return [pool[0]];
  }

  if (importMode === 'PURCHASE') {
    const purSheet =
      pool.find((name) => name.toLowerCase().includes('purchase')) ||
      pool.find((name) => name.trim().toLowerCase() === 'b2b') ||
      pool.find((name) => name.toLowerCase().includes('b2b')) ||
      pool[0];
    return [purSheet];
  }

  // AUTO mode
  const multiSales = pool.filter((name) => {
    const lower = name.toLowerCase();
    return lower.includes('gstr-1') || lower.includes('sales');
  });
  if (multiSales.length > 0) return multiSales;

  const preferred =
    pool.find((name) => name.trim().toLowerCase() === 'b2b') ||
    pool.find((name) => name.toLowerCase().includes('b2b')) ||
    pool[0];
  return [preferred];
}

export async function parseSpreadsheetImportFile(
  file: File,
  shop: ShopClient,
  defaultDate: string,
  importMode: SmartImportMode = 'AUTO',
  allowedRates: number[] = STANDARD_GST_RATES
): Promise<SmartImportRow[]> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array', cellDates: true });

  if (!wb.SheetNames || wb.SheetNames.length === 0) {
    throw new Error(`No readable sheets found in "${file.name}".`);
  }

  const targetSheets = selectTargetSheetNames(wb.SheetNames, importMode);
  const parsed: SmartImportRow[] = [];

  for (const sheetName of targetSheets) {
    const ws = wb.Sheets[sheetName];
    if (!ws) continue;

    const rawRows = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      defval: '',
      raw: true,
    });

    if (rawRows.length < 2) continue;

    const { headerIndex, headers } = findBestHeaderRow(rawRows);
    const sheetKind = detectSheetTransactionKind(sheetName, headers, importMode);

    const gstinCol = findColIndex(headers, [
      'customer gstin',
      'receiver gstin',
      'buyer gstin',
      'gstin/uin of recipient',
      'gstin of recipient',
      'recipient gstin',
      'gstin of supplier',
      'supplier gstin',
      'party gstin',
      'gstin/uin',
      'gstin',
    ]);
    const nameCol = findColIndex(headers, [
      'customer name',
      'receiver name',
      'buyer name',
      'name of recipient',
      'recipient name',
      'party name',
      'billed to',
      'trade/legal name',
      'trade name',
      'legal name',
      'supplier name',
      'name of supplier',
      'vendor name',
      'particulars',
    ]);
    const posCol = findColIndex(
      headers,
      [
        'place of supply',
        'pos',
        'party state',
        'customer state',
        'recipient state',
        'origin state',
        'state code',
        'state name',
        'state',
      ],
      ['tax', 'sgst', 'utgst']
    );
    const invNoCol = findColIndex(headers, [
      'invoice number',
      'invoice no',
      'inv no',
      'bill no',
      'voucher no',
      'document number',
      'doc no',
      'cpin',
      'challan no',
      'reference',
    ]);
    const dateCol = findColIndex(headers, [
      'invoice date',
      'bill date',
      'voucher date',
      'document date',
      'payment date',
      'date',
    ]);
    const taxableCol = findColIndex(headers, [
      'taxable value',
      'taxable amt',
      'taxable amount',
      'assessable value',
      'net amount',
      'taxable',
    ]);
    const rateCol = findColIndex(headers, [
      'gst rate %',
      'gst rate',
      'rate %',
      'rate (%)',
      'tax rate',
      'gst %',
      'rate',
    ]);
    const igstCol = findColIndex(headers, [
      'integrated tax',
      'igst amount',
      'igst amt',
      'igst',
    ]);
    const cgstCol = findColIndex(headers, [
      'central tax',
      'cgst amount',
      'cgst amt',
      'cgst',
    ]);
    const sgstCol = findColIndex(headers, [
      'state/ut tax',
      'state tax',
      'sgst/utgst',
      'sgst amount',
      'sgst amt',
      'sgst',
      'utgst',
    ]);
    const totalTaxCol = findColIndex(headers, [
      'total tax',
      'gst amount',
      'gst amt',
      'tax amount',
      'total gst',
    ]);
    const totalCol = findColIndex(headers, [
      'invoice value',
      'total invoice value',
      'total value',
      'grand total',
      'total amount',
      'gross total',
      'bill amount',
      'total',
    ]);
    const hsnCol = findColIndex(headers, ['hsn/sac', 'hsn code', 'hsn', 'sac']);
    const rcmCol = findColIndex(headers, [
      'reverse charge',
      'supply attract reverse charge',
      'rcm',
    ]);
    const eligibilityCol = findColIndex(headers, [
      'itc availability',
      'eligibility',
      'eligible',
    ]);
    const docTypeCol = findColIndex(headers, [
      'transaction type',
      'supply category',
      'document type',
      'doc type',
      'entry type',
      'category',
    ]);

    if (invNoCol < 0 && gstinCol < 0 && taxableCol < 0 && posCol < 0) {
      continue;
    }

    for (let r = headerIndex + 1; r < rawRows.length; r++) {
      const row = rawRows[r] || [];
      const rawGstinCell = gstinCol >= 0 ? row[gstinCol] : '';
      const rawGstinStr = String(rawGstinCell ?? '').trim();
      const gstinClean = normalizePartyGstin(rawGstinCell, shop.gstin);
      const partyRaw = nameCol >= 0 ? String(row[nameCol] ?? '').trim() : '';
      const invNoRaw = invNoCol >= 0 ? String(row[invNoCol] ?? '').trim() : '';
      const posRaw = posCol >= 0 ? String(row[posCol] ?? '').trim() : '';

      // Skip empty or summary footer rows
      if (!invNoRaw && !gstinClean && !partyRaw && !posRaw) continue;
      if (
        partyRaw.toLowerCase().startsWith('total') ||
        invNoRaw.toLowerCase().startsWith('total') ||
        posRaw.toLowerCase().startsWith('total')
      ) {
        continue;
      }

      const rawTaxable = taxableCol >= 0 ? parseNumericCell(row[taxableCol]) : 0;
      const rawIgst = igstCol >= 0 ? parseNumericCell(row[igstCol]) : 0;
      const rawCgst = cgstCol >= 0 ? parseNumericCell(row[cgstCol]) : 0;
      const rawSgst = sgstCol >= 0 ? parseNumericCell(row[sgstCol]) : 0;
      const rawExplicitTax =
        totalTaxCol >= 0 ? parseNumericCell(row[totalTaxCol]) : 0;
      const rawTotal = totalCol >= 0 ? parseNumericCell(row[totalCol]) : 0;
      const rawRateVal = rateCol >= 0 ? parseNumericCell(row[rateCol]) : -1;

      if (
        rawTaxable <= 0 &&
        rawIgst <= 0 &&
        rawCgst <= 0 &&
        rawSgst <= 0 &&
        rawExplicitTax <= 0 &&
        rawTotal <= 0
      ) {
        continue;
      }

      const rawDocType =
        docTypeCol >= 0 ? String(row[docTypeCol] ?? '').toLowerCase() : '';
      const isChallan =
        rawDocType.includes('challan') || rawDocType.includes('pmt-06');

      let rowIsSales = sheetKind === 'SALES';
      if (importMode === 'AUTO') {
        if (rawDocType.includes('sale') || rawDocType.includes('outward') || rawDocType.includes('b2c')) {
          rowIsSales = true;
        } else if (rawDocType.includes('purchase') || rawDocType.includes('inward')) {
          rowIsSales = false;
        }
      }

      const gstinCheck = gstinClean ? validateGstin(gstinClean) : { valid: false };

      let documentType: SmartImportDocType;
      let finalGstin = gstinClean;
      const flagReasons: string[] = [];

      if (isChallan) {
        documentType = 'CHALLAN_CREDIT';
        finalGstin = '';
      } else if (rowIsSales) {
        if (gstinCheck.valid) {
          documentType = 'SALES_B2B';
          finalGstin = gstinClean;
        } else {
          documentType = 'SALES_B2C';
          if (
            rawGstinStr &&
            !UNREGISTERED_MARKERS.has(rawGstinStr.toUpperCase()) &&
            rawGstinStr.toUpperCase() !== shop.gstin.toUpperCase()
          ) {
            flagReasons.push(
              `Invalid Customer GSTIN "${rawGstinStr}" (tagged as B2C)`
            );
          }
          finalGstin = '';
        }
      } else {
        documentType = 'PURCHASE_INVOICE';
      }

      const stateInfo = resolveIndianState(
        posRaw,
        finalGstin,
        shop.stateCode,
        shop.stateName
      );

      const dateVal =
        dateCol >= 0 ? normalizeDateString(row[dateCol], defaultDate) : defaultDate;

      if (documentType === 'CHALLAN_CREDIT') {
        const taxSum = round2(rawIgst + rawCgst + rawSgst);
        parsed.push({
          id: `imp-${Date.now()}-${r}-${Math.random().toString(36).slice(2, 6)}`,
          sourceFile: file.name,
          sourceKind: 'EXCEL_CSV',
          selected: true,
          documentType: 'CHALLAN_CREDIT',
          referenceNumber: invNoRaw || `PMT06-${r}`,
          date: dateVal,
          partyName: partyRaw || 'PMT-06 Challan Deposit',
          partyGstin: '',
          stateCode: shop.stateCode,
          stateName: shop.stateName,
          hsnCode: '9997',
          description: 'GST Electronic Cash Ledger Deposit (PMT-06)',
          taxableValue: 0,
          gstRate: 0,
          igst: rawIgst,
          cgst: rawCgst,
          sgst: rawSgst,
          totalAmount: taxSum,
        });
        continue;
      }

      const split = computeIntraInterTaxSplit({
        taxableValue: rawTaxable,
        gstRateHint: rawRateVal,
        igst: rawIgst,
        cgst: rawCgst,
        sgst: rawSgst,
        explicitTotalTax: rawExplicitTax,
        totalAmountHint: rawTotal,
        shopStateCode: shop.stateCode,
        partyStateCode: stateInfo.code,
        allowedRates,
      });

      if (!rowIsSales) {
        const rcmVal =
          rcmCol >= 0 ? String(row[rcmCol] ?? '').trim().toLowerCase() : '';
        const eligVal =
          eligibilityCol >= 0
            ? String(row[eligibilityCol] ?? '').trim().toLowerCase()
            : '';
        if (rcmVal === 'y' || rcmVal === 'yes' || rcmVal === 'true') {
          flagReasons.push('RCM Applicable');
        }
        if (
          eligVal === 'n' ||
          eligVal === 'no' ||
          eligVal.includes('ineligible') ||
          eligVal.includes('blocked')
        ) {
          flagReasons.push('Blocked / Ineligible ITC');
        }
      }

      const defaultPartyLabel =
        documentType === 'SALES_B2B'
          ? 'Registered Buyer'
          : documentType === 'SALES_B2C'
            ? 'Walk-in / Retail Customer'
            : 'Registered Supplier';

      const defaultInvPrefix =
        documentType === 'SALES_B2B' || documentType === 'SALES_B2C'
          ? 'SAL'
          : 'PUR';

      const hasBlockingPurchaseFlag =
        !rowIsSales && flagReasons.length > 0;

      parsed.push({
        id: `imp-${Date.now()}-${sheetName}-${r}-${Math.random().toString(36).slice(2, 6)}`,
        sourceFile: file.name,
        sourceKind: 'EXCEL_CSV',
        selected: !hasBlockingPurchaseFlag,
        documentType,
        referenceNumber: invNoRaw || `${defaultInvPrefix}-${r}`,
        date: dateVal,
        partyName: partyRaw || defaultPartyLabel,
        partyGstin: finalGstin,
        stateCode: stateInfo.code,
        stateName: stateInfo.name,
        hsnCode: hsnCol >= 0 ? String(row[hsnCol] ?? '').trim() || '9997' : '9997',
        description: `Imported from ${sheetName}`,
        taxableValue: split.taxableValue,
        gstRate: split.gstRate,
        igst: split.igst,
        cgst: split.cgst,
        sgst: split.sgst,
        totalAmount: split.totalAmount,
        flagReason: flagReasons.length > 0 ? flagReasons.join(' · ') : undefined,
      });
    }
  }

  if (parsed.length === 0) {
    throw new Error(
      `Could not find valid GST invoice rows in "${file.name}". Expected columns like Invoice No, Customer/Supplier GSTIN, Place of Supply, Taxable Value, IGST, CGST, SGST.`
    );
  }

  return parsed;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error(`Failed to read file "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

interface GeminiExtractedTaxSlab {
  gstRate?: number;
  hsnCode?: string;
  taxableValue?: number;
  igst?: number;
  cgst?: number;
  sgst?: number;
}

interface GeminiExtractedPayload {
  documentType?: string;
  referenceNumber?: string;
  date?: string;
  partyName?: string;
  partyGstin?: string;
  placeOfSupply?: string;
  hsnCode?: string;
  description?: string;
  taxableValue?: number;
  gstRate?: number;
  igst?: number;
  cgst?: number;
  sgst?: number;
  totalAmount?: number;
  taxSlabs?: GeminiExtractedTaxSlab[];
  isRcmOrIneligible?: boolean;
  ineligibleReason?: string;
}

function compressImageIfLarge(
  file: File,
  fallbackMime: string
): Promise<{ base64: string; mimeType: string }> {
  if (!fallbackMime.startsWith('image/') || file.size <= 900 * 1024) {
    return readFileAsBase64(file).then((base64) => ({
      base64,
      mimeType: fallbackMime,
    }));
  }

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = 1800;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          void readFileAsBase64(file).then(
            (base64) => resolve({ base64, mimeType: fallbackMime }),
            reject
          );
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        URL.revokeObjectURL(objectUrl);
        const commaIdx = dataUrl.indexOf(',');
        resolve({
          base64: commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl,
          mimeType: 'image/jpeg',
        });
      } catch {
        URL.revokeObjectURL(objectUrl);
        void readFileAsBase64(file).then(
          (base64) => resolve({ base64, mimeType: fallbackMime }),
          reject
        );
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      void readFileAsBase64(file).then(
        (base64) => resolve({ base64, mimeType: fallbackMime }),
        reject
      );
    };
    img.src = objectUrl;
  });
}

function inferUploadMimeType(file: File): string {
  const type = (file.type || '').trim().toLowerCase();
  if (type && type !== 'application/octet-stream') {
    return type === 'image/jpg' ? 'image/jpeg' : type;
  }
  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith('.pdf')) return 'application/pdf';
  if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) return 'image/jpeg';
  if (lowerName.endsWith('.webp')) return 'image/webp';
  return 'image/png';
}

function extractReadableApiError(
  rawError: string | undefined,
  status: number,
  fileName: string
): string {
  if (!rawError) {
    if (status === 503) {
      return 'AI document reader is temporarily busy due to high server demand. Please tap Retry in a few seconds.';
    }
    if (status === 429) {
      return 'Free-tier AI scan limit reached. You can upload Excel/CSV files (unlimited) or try again shortly.';
    }
    return `Gemini API could not extract data from "${fileName}" (HTTP ${status}).`;
  }

  let message = rawError.trim();
  const jsonStart = message.indexOf('{');
  const jsonEnd = message.lastIndexOf('}');
  if (jsonStart >= 0 && jsonEnd > jsonStart) {
    try {
      const parsed = JSON.parse(message.slice(jsonStart, jsonEnd + 1)) as {
        error?: { code?: number; message?: string; status?: string };
        message?: string;
      };
      const msg = parsed.error?.message || parsed.message;
      if (typeof msg === 'string' && msg.trim()) {
        message = msg.trim();
      }
    } catch {
      // Keep original message
    }
  }

  const lower = message.toLowerCase();
  if (
    lower.includes('exceeded your current quota') ||
    lower.includes('free_tier_requests') ||
    lower.includes('per day limit exceeded')
  ) {
    return 'Free-tier daily AI scan quota is exhausted for today. You can still upload Excel/CSV files (no limit), enter bills manually, or switch to a billing-enabled Gemini API key in Settings > Secrets.';
  }

  return message;
}

export async function extractDocumentWithGemini(
  file: File,
  shop: ShopClient,
  defaultDate: string,
  importMode: SmartImportMode = 'AUTO',
  preferredModel: AiExtractorModelOption = 'auto',
  allowedRates: number[] = STANDARD_GST_RATES
): Promise<SmartImportRow[]> {
  const initialMime = inferUploadMimeType(file);

  const { base64: fileBase64, mimeType } = await compressImageIfLarge(
    file,
    initialMime
  );

  const requestBody = JSON.stringify({
    fileBase64,
    mimeType,
    fileName: file.name,
    shopName: shop.shopName,
    shopGstin: shop.gstin,
    shopStateCode: shop.stateCode,
    importMode,
    preferredModel,
  });

  let response: Response | null = null;
  let payload: {
    extracted?: GeminiExtractedPayload;
    entries?: GeminiExtractedPayload[];
    error?: string;
  } = {};

  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error(
      'Please sign in with your Google account before scanning documents with AI.'
    );
  }
  const idToken = await currentUser.getIdToken();

  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt > 0) {
      await new Promise((resolve) => setTimeout(resolve, 1400));
    }

    response = await fetch('/api/extract-gst-document', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: requestBody,
    });

    const rawBody = await response.text().catch(() => '');
    try {
      payload = rawBody
        ? (JSON.parse(rawBody) as {
            extracted?: GeminiExtractedPayload;
            entries?: GeminiExtractedPayload[];
            error?: string;
          })
        : {};
    } catch {
      const cleaned = rawBody
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 220);
      payload = cleaned ? { error: cleaned } : {};
    }

    const isTransientStatus =
      response.status === 502 || response.status === 503 || response.status === 504;
    if (response.ok || !isTransientStatus) {
      break;
    }
  }

  const rawEntries: GeminiExtractedPayload[] = Array.isArray(payload.entries)
    ? payload.entries
    : payload.extracted
      ? [payload.extracted]
      : [];

  const status = response?.status ?? 500;
  if (!response?.ok) {
    if (status === 413) {
      throw new Error(
        `"${file.name}" is too large (HTTP 413). Please upload a PDF under 3 MB or a smaller image.`
      );
    }
    if (status === 404 && !payload.error) {
      throw new Error(
        `Document extractor endpoint not found (HTTP 404). Make sure /api/extract-gst-document is deployed and GEMINI_API_KEY is configured.`
      );
    }
    throw new Error(extractReadableApiError(payload.error, status, file.name));
  }

  if (rawEntries.length === 0) {
    throw new Error(
      `No GST invoice or PMT-06 challan was found in "${file.name}". Please upload a Sales bill, Purchase bill, or PMT-06 challan (not a GST Registration Certificate).`
    );
  }

  return rawEntries.map((ext, idx) => {
    const cleanGstin = normalizePartyGstin(ext.partyGstin, shop.gstin);
    const gstinValid = cleanGstin ? validateGstin(cleanGstin).valid : false;

    let docType: SmartImportDocType;
    if (importMode === 'SALES') {
      docType = gstinValid ? 'SALES_B2B' : 'SALES_B2C';
    } else if (importMode === 'PURCHASE') {
      docType =
        ext.documentType === 'CHALLAN_CREDIT'
          ? 'CHALLAN_CREDIT'
          : 'PURCHASE_INVOICE';
    } else {
      if (ext.documentType === 'CHALLAN_CREDIT') {
        docType = 'CHALLAN_CREDIT';
      } else if (
        ext.documentType === 'SALES_B2B' ||
        ext.documentType === 'SALES_B2C'
      ) {
        docType = gstinValid ? 'SALES_B2B' : 'SALES_B2C';
      } else {
        docType = 'PURCHASE_INVOICE';
      }
    }

    const finalGstin =
      docType === 'CHALLAN_CREDIT' || docType === 'SALES_B2C' ? '' : cleanGstin;

    const stateInfo = resolveIndianState(
      ext.placeOfSupply,
      finalGstin,
      shop.stateCode,
      shop.stateName
    );

    const rawIgst = Math.max(0, round2(Number(ext.igst) || 0));
    const rawCgst = Math.max(0, round2(Number(ext.cgst) || 0));
    const rawSgst = Math.max(0, round2(Number(ext.sgst) || 0));

    if (docType === 'CHALLAN_CREDIT') {
      const taxSum = round2(rawIgst + rawCgst + rawSgst);
      return {
        id: `ai-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        sourceFile: file.name,
        sourceKind: 'AI_PDF_IMAGE',
        selected: true,
        documentType: 'CHALLAN_CREDIT',
        referenceNumber:
          String(ext.referenceNumber ?? '').trim() ||
          file.name.replace(/\.[^.]+$/, '').slice(0, 24),
        date: normalizeDateString(ext.date, defaultDate),
        partyName: String(ext.partyName ?? '').trim() || 'PMT-06 Challan Deposit',
        partyGstin: '',
        stateCode: shop.stateCode,
        stateName: shop.stateName,
        hsnCode: String(ext.hsnCode ?? '').trim() || '9997',
        description:
          String(ext.description ?? '').trim() ||
          'GST Electronic Cash Ledger Credit (PMT-06)',
        taxableValue: 0,
        gstRate: 0,
        igst: rawIgst,
        cgst: rawCgst,
        sgst: rawSgst,
        totalAmount: taxSum,
      };
    }

    const split = computeIntraInterTaxSplit({
      taxableValue: Math.max(0, round2(Number(ext.taxableValue) || 0)),
      gstRateHint: Number(ext.gstRate) || -1,
      igst: rawIgst,
      cgst: rawCgst,
      sgst: rawSgst,
      totalAmountHint: Math.max(0, round2(Number(ext.totalAmount) || 0)),
      shopStateCode: shop.stateCode,
      partyStateCode: stateInfo.code,
      allowedRates,
    });

    const baseRowId = `ai-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
    const defaultPartyName =
      docType === 'SALES_B2B'
        ? 'Registered Customer'
        : docType === 'SALES_B2C'
          ? 'Walk-in Retail Customer'
          : 'Extracted Supplier';

    const defaultDesc =
      String(ext.description ?? '').trim() ||
      (docType === 'SALES_B2B'
        ? 'AI Extracted Sales B2B Invoice'
        : docType === 'SALES_B2C'
          ? 'AI Extracted Sales B2C Bill'
          : 'AI Extracted Purchase Bill');

    const fallbackHsn = String(ext.hsnCode ?? '').trim() || '9997';

    // Normalize and aggregate multi-slab breakdown when provided by Gemini
    let normalizedSlabs: InvoiceTaxSlab[] | undefined;
    if (Array.isArray(ext.taxSlabs) && ext.taxSlabs.length > 0) {
      const rateBucketMap = new Map<GstRate, InvoiceTaxSlab>();
      for (let sIdx = 0; sIdx < ext.taxSlabs.length; sIdx++) {
        const rawSlab = ext.taxSlabs[sIdx];
        const slabTaxable = Math.max(0, round2(Number(rawSlab?.taxableValue) || 0));
        const slabIgst = Math.max(0, round2(Number(rawSlab?.igst) || 0));
        const slabCgst = Math.max(0, round2(Number(rawSlab?.cgst) || 0));
        const slabSgst = Math.max(0, round2(Number(rawSlab?.sgst) || 0));
        if (slabTaxable <= 0 && slabIgst <= 0 && slabCgst <= 0 && slabSgst <= 0) {
          continue;
        }
        const slabSplit = computeIntraInterTaxSplit({
          taxableValue: slabTaxable,
          gstRateHint: Number(rawSlab?.gstRate ?? -1),
          igst: slabIgst,
          cgst: slabCgst,
          sgst: slabSgst,
          shopStateCode: shop.stateCode,
          partyStateCode: stateInfo.code,
          allowedRates,
        });
        const rate = slabSplit.gstRate;
        const slabTaxSum = round2(slabSplit.igst + slabSplit.cgst + slabSplit.sgst);
        const existingBucket = rateBucketMap.get(rate);
        if (existingBucket) {
          existingBucket.taxableValue = round2(existingBucket.taxableValue + slabSplit.taxableValue);
          existingBucket.igst = round2(existingBucket.igst + slabSplit.igst);
          existingBucket.cgst = round2(existingBucket.cgst + slabSplit.cgst);
          existingBucket.sgst = round2(existingBucket.sgst + slabSplit.sgst);
          existingBucket.totalTax = round2(existingBucket.totalTax + slabTaxSum);
          existingBucket.totalAmount = round2(existingBucket.totalAmount + slabSplit.totalAmount);
        } else {
          rateBucketMap.set(rate, {
            id: `slab-${baseRowId}-${rate}`,
            gstRate: rate,
            hsnCode: String(rawSlab?.hsnCode ?? '').trim() || fallbackHsn,
            description: defaultDesc,
            taxableValue: slabSplit.taxableValue,
            cgst: slabSplit.cgst,
            sgst: slabSplit.sgst,
            igst: slabSplit.igst,
            totalTax: slabTaxSum,
            totalAmount: slabSplit.totalAmount,
          });
        }
      }

      const collectedSlabs = Array.from(rateBucketMap.values()).sort(
        (a, b) => a.gstRate - b.gstRate
      );
      if (collectedSlabs.length > 0) {
        normalizedSlabs = collectedSlabs;
      }
    }

    const slabSumTaxable = normalizedSlabs
      ? round2(normalizedSlabs.reduce((s, b) => s + b.taxableValue, 0))
      : split.taxableValue;
    const slabSumIgst = normalizedSlabs
      ? round2(normalizedSlabs.reduce((s, b) => s + b.igst, 0))
      : split.igst;
    const slabSumCgst = normalizedSlabs
      ? round2(normalizedSlabs.reduce((s, b) => s + b.cgst, 0))
      : split.cgst;
    const slabSumSgst = normalizedSlabs
      ? round2(normalizedSlabs.reduce((s, b) => s + b.sgst, 0))
      : split.sgst;
    const slabSumTotal = normalizedSlabs
      ? round2(normalizedSlabs.reduce((s, b) => s + b.totalAmount, 0))
      : split.totalAmount;

    const useSlabTotals = Boolean(normalizedSlabs && normalizedSlabs.length > 0 && slabSumTotal > 0);
    const dominantRate: GstRate = useSlabTotals && normalizedSlabs
      ? normalizedSlabs.reduce((best, cur) =>
          cur.taxableValue > best.taxableValue ? cur : best
        ).gstRate
      : split.gstRate;

    const isPurchase = docType === 'PURCHASE_INVOICE';
    const isFlagged = isPurchase && Boolean(ext.isRcmOrIneligible);

    return {
      id: baseRowId,
      sourceFile: file.name,
      sourceKind: 'AI_PDF_IMAGE',
      selected: !isFlagged,
      documentType: docType,
      referenceNumber:
        String(ext.referenceNumber ?? '').trim() ||
        file.name.replace(/\.[^.]+$/, '').slice(0, 24),
      date: normalizeDateString(ext.date, defaultDate),
      partyName: String(ext.partyName ?? '').trim() || defaultPartyName,
      partyGstin: finalGstin,
      stateCode: stateInfo.code,
      stateName: stateInfo.name,
      hsnCode: fallbackHsn,
      description: defaultDesc,
      taxableValue: useSlabTotals ? slabSumTaxable : split.taxableValue,
      gstRate: dominantRate,
      igst: useSlabTotals ? slabSumIgst : split.igst,
      cgst: useSlabTotals ? slabSumCgst : split.cgst,
      sgst: useSlabTotals ? slabSumSgst : split.sgst,
      totalAmount: useSlabTotals ? slabSumTotal : split.totalAmount,
      ...(normalizedSlabs ? { taxSlabs: normalizedSlabs } : {}),
      flagReason: isFlagged
        ? ext.ineligibleReason || 'RCM / Blocked Credit Detected'
        : undefined,
    };
  });
}
