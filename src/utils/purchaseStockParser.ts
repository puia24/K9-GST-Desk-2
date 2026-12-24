import * as XLSX from 'xlsx';
import { auth } from '../firebase';
import { getDefaultGstRateForHsn, matchHsnAndRateForItem } from '../data/hsnCatalog';
import {
  BusinessMode,
  DEFAULT_GST_RATES,
  DEFAULT_GST_TAX_CONFIG,
  GstRate,
  GstTaxConfig,
  HsnRateOverride,
  PharmacyStockItem,
  ShopClient,
} from '../types/gst';
import { round2 } from './gstCalculations';
import {
  getExpiryStatus,
  normalizeBatchNo,
  normalizeExpiryValue,
  normalizeItemNameKey,
} from './pharmacyUtils';

export interface PurchaseStockPreviewRow {
  id: string;
  selected: boolean;
  sourceFile: string;
  sourceKind: 'AI_PDF_IMAGE' | 'EXCEL_CSV';
  supplierName?: string;
  invoiceNo?: string;
  invoiceDate?: string;
  itemName: string;
  batchNo: string;
  expiryDate: string;
  hsnSac: string;
  gstRate: GstRate;
  unit: string;
  qty: number;
  freeQty: number;
  packMultiplier: number;
  totalStockToAdd: number;
  mrp: number;
  ptrRate: number;
  matchStatus: 'NEW' | 'RESTOCK';
  matchedStockId?: string;
  existingQty?: number;
  warning?: string;
}

const MONTH_ABBR_TO_NUM: Record<string, string> = {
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

function parseNumericVal(val: unknown): number {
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

/**
 * Splits pharmacy quantity formats like "10+1", "20 + 2", or "15" into { qty, freeQty }.
 */
export function parseQtyAndFree(
  rawQty: unknown,
  rawFree?: unknown
): { qty: number; freeQty: number } {
  const explicitFree = rawFree !== undefined ? Math.max(0, parseNumericVal(rawFree)) : 0;
  if (typeof rawQty === 'number') {
    return {
      qty: Number.isFinite(rawQty) && rawQty >= 0 ? round2(rawQty) : 0,
      freeQty: explicitFree,
    };
  }
  const text = String(rawQty ?? '').trim();
  const plusMatch = text.match(/^(\d+(?:\.\d+)?)\s*\+\s*(\d+(?:\.\d+)?)$/);
  if (plusMatch) {
    const q = round2(Number(plusMatch[1]) || 0);
    const f = round2(Number(plusMatch[2]) || 0);
    return {
      qty: Math.max(0, q),
      freeQty: explicitFree > 0 ? explicitFree : Math.max(0, f),
    };
  }
  return {
    qty: Math.max(0, parseNumericVal(text)),
    freeQty: explicitFree,
  };
}

/**
 * Normalizes common Indian pharma expiry formats including Excel serial numbers,
 * "Aug-27", "Aug 2027", "08/27", "08/2027", "2027-08-31" -> "YYYY-MM".
 */
export function normalizePurchaseExpiry(raw: unknown): string {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const y = raw.getFullYear();
    const m = String(raw.getMonth() + 1).padStart(2, '0');
    return `${y}-${m}`;
  }
  if (typeof raw === 'number' && raw > 25000 && raw < 80000) {
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (parsed && parsed.y && parsed.m) {
      return `${parsed.y}-${String(parsed.m).padStart(2, '0')}`;
    }
  }

  const text = String(raw ?? '').trim();
  if (!text) return '';

  // "Aug-27", "Aug/2027", "August 2027"
  const monYear = text.match(/^([A-Za-z]{3,9})[-\s/]+(\d{2}|\d{4})$/);
  if (monYear) {
    const mNum = MONTH_ABBR_TO_NUM[monYear[1].slice(0, 3).toLowerCase()];
    if (mNum) {
      const yr = monYear[2].length === 2 ? `20${monYear[2]}` : monYear[2];
      return `${yr}-${mNum}`;
    }
  }

  // "27-Aug-2027" or "31-Aug-27"
  const dMonY = text.match(/^\d{1,2}[-\s/]([A-Za-z]{3,9})[-\s/](\d{2}|\d{4})$/);
  if (dMonY) {
    const mNum = MONTH_ABBR_TO_NUM[dMonY[1].slice(0, 3).toLowerCase()];
    if (mNum) {
      const yr = dMonY[2].length === 2 ? `20${dMonY[2]}` : dMonY[2];
      return `${yr}-${mNum}`;
    }
  }

  return normalizeExpiryValue(text);
}

function cleanRetailUnit(
  rawUnit: unknown,
  itemName: string,
  businessMode: BusinessMode = 'PHARMACY'
): string {
  const s = String(rawUnit ?? '').trim();
  if (s) {
    const lower = s.toLowerCase();
    if (lower.includes('strip') || lower === 'str') return 'Strip';
    if (lower.includes('bot') || lower === 'btl') return 'Bottle';
    if (lower.includes('vial')) return 'Vial';
    if (lower.includes('amp')) return 'Amp';
    if (lower.includes('tube')) return 'Tube';
    if (lower.includes('box')) return 'Box';
    if (lower.includes('sachet')) return 'Sachet';
    if (lower.includes('jar')) return 'Jar';
    if (lower.includes('pack') || lower.includes('pkt')) return 'Pack';
    if (lower === 'nos' || lower === 'no' || lower === 'pc' || lower === 'pcs' || lower === 'piece') {
      return 'Nos';
    }
    if (lower === 'kg' || lower === 'kgs') return 'Kg';
    if (lower === 'ltr' || lower === 'l') return 'Ltr';
    if (businessMode === 'PHARMACY' && (/^\d+\s*[x*]\s*\d+/i.test(s) || /^\d+\s*'?s$/i.test(s))) {
      const nameLower = itemName.toLowerCase();
      if (nameLower.includes('syr') || nameLower.includes('drop') || nameLower.includes('susp') || nameLower.includes('ml')) {
        return 'Bottle';
      }
      if (nameLower.includes('inj')) return 'Vial';
      if (nameLower.includes('oint') || nameLower.includes('gel') || nameLower.includes('cream')) return 'Tube';
      return 'Strip';
    }
    return s.slice(0, 24);
  }
  if (businessMode === 'PHARMACY') {
    const nameLower = itemName.toLowerCase();
    if (nameLower.includes('syrup') || nameLower.includes('syr ') || nameLower.includes('drop') || nameLower.includes('susp')) {
      return 'Bottle';
    }
    if (nameLower.includes('inj') || nameLower.includes('vial') || nameLower.includes('ivf') || nameLower.includes('saline')) {
      return 'Vial';
    }
    if (nameLower.includes('cream') || nameLower.includes('oint') || nameLower.includes('gel')) {
      return 'Tube';
    }
    return 'Strip';
  }
  const matched = matchHsnAndRateForItem(itemName, [], businessMode);
  return matched?.unit || 'Nos';
}

function normalizeHsnKey(raw: string): string {
  return raw.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 16);
}

function findExplicitOverrideRate(
  hsnSac: string,
  hsnOverrides: HsnRateOverride[]
): GstRate | null {
  const clean = normalizeHsnKey(hsnSac);
  if (!clean || hsnOverrides.length === 0) return null;
  const exact = hsnOverrides.find((o) => normalizeHsnKey(o.hsnSac) === clean);
  if (exact) return exact.gstRate;
  const prefix = hsnOverrides.find((o) => {
    const ok = normalizeHsnKey(o.hsnSac);
    return ok.length >= 4 && clean.startsWith(ok);
  });
  return prefix ? prefix.gstRate : null;
}

function resolvePurchaseItemHsnAndRate(
  itemName: string,
  rawHsn: unknown,
  rawGstRate: number | null,
  gstTaxConfig: GstTaxConfig,
  businessMode: BusinessMode = 'PHARMACY'
): { hsnSac: string; gstRate: GstRate; overrideApplied?: string } {
  const activeRates =
    gstTaxConfig.activeRates.length > 0
      ? gstTaxConfig.activeRates
      : DEFAULT_GST_RATES;
  const hsnOverrides = gstTaxConfig.hsnOverrides ?? [];

  let hsnSac = String(rawHsn ?? '')
    .trim()
    .replace(/[^0-9A-Za-z]/g, '')
    .slice(0, 32);

  let matchedRateFromCatalog: GstRate | null = null;
  if (!hsnSac) {
    const matched = matchHsnAndRateForItem(itemName, [], businessMode, hsnOverrides);
    hsnSac = matched?.hsnSac || (businessMode === 'PHARMACY' ? '3004' : '9997');
    if (matched) matchedRateFromCatalog = matched.gstRate;
  }

  const explicitOverride = findExplicitOverrideRate(hsnSac, hsnOverrides);
  if (explicitOverride !== null) {
    const differed =
      rawGstRate !== null &&
      Number.isFinite(rawGstRate) &&
      rawGstRate >= 0 &&
      round2(rawGstRate) !== explicitOverride;
    return {
      hsnSac,
      gstRate: explicitOverride,
      ...(differed
        ? { overrideApplied: `HSN ${hsnSac} override applied (${explicitOverride}% GST)` }
        : {}),
    };
  }

  if (rawGstRate !== null && Number.isFinite(rawGstRate) && rawGstRate >= 0 && rawGstRate <= 100) {
    const clean = round2(rawGstRate);
    // Snap to closest active rate if within 0.25% (rounding artifacts), else keep clean rate
    const nearActive = activeRates.find((r) => Math.abs(r - clean) <= 0.25);
    return {
      hsnSac,
      gstRate: nearActive !== undefined ? nearActive : clean,
    };
  }

  const catalogRate = matchedRateFromCatalog ?? getDefaultGstRateForHsn(hsnSac, hsnOverrides);
  if (catalogRate !== null) {
    return { hsnSac, gstRate: catalogRate };
  }

  return {
    hsnSac,
    gstRate:
      businessMode === 'PHARMACY'
        ? (activeRates.includes(5) ? 5 : activeRates.includes(12) ? 12 : (activeRates[0] ?? 5))
        : (activeRates.includes(18) ? 18 : activeRates.includes(5) ? 5 : (activeRates[0] ?? 18)),
  };
}

export function findMatchingExistingStock(
  itemName: string,
  batchNo: string,
  shopStockItems: PharmacyStockItem[]
): PharmacyStockItem | undefined {
  const normBatch = normalizeBatchNo(batchNo);
  const normName = normalizeItemNameKey(itemName);
  if (!normBatch) return undefined;

  const batchMatches = shopStockItems.filter(
    (s) => normalizeBatchNo(s.batchNo) === normBatch
  );
  if (batchMatches.length === 0) return undefined;

  if (normName) {
    const exact = batchMatches.find(
      (s) => normalizeItemNameKey(s.itemName) === normName
    );
    if (exact) return exact;

    const partial = batchMatches.find((s) => {
      const k = normalizeItemNameKey(s.itemName);
      return k && (k.includes(normName) || normName.includes(k));
    });
    if (partial) return partial;
  }

  // Only match by batch alone if batch is non-trivial (>= 4 chars) and unique in stock
  if (normBatch.length >= 4 && batchMatches.length === 1 && !normName) {
    return batchMatches[0];
  }
  return undefined;
}

export function buildRowWarning(params: {
  batchNo: string;
  expiryDate: string;
  mrp: number;
  totalStockToAdd: number;
  overrideApplied?: string;
  isPharmacy?: boolean;
}): string | undefined {
  const isPharmacy = params.isPharmacy ?? true;
  const notes: string[] = [];
  if (isPharmacy && !params.batchNo) notes.push('Missing Batch No.');
  if (!params.expiryDate) {
    if (isPharmacy) notes.push('Missing Expiry');
  } else if (getExpiryStatus(params.expiryDate) === 'expired') {
    notes.push('Batch already expired');
  }
  if (params.mrp <= 0) {
    notes.push(isPharmacy ? 'MRP missing — enter selling rate' : 'Selling rate missing');
  }
  if (params.totalStockToAdd <= 0) notes.push('Qty is 0');
  if (params.overrideApplied) notes.push(params.overrideApplied);
  return notes.length > 0 ? notes.join(' · ') : undefined;
}

export function recomputePurchaseStockPreviewRows(
  rows: PurchaseStockPreviewRow[],
  shopStockItems: PharmacyStockItem[],
  isPharmacy = true
): PurchaseStockPreviewRow[] {
  return rows.map((row) => {
    const effectiveBatch = row.batchNo.trim() || (isPharmacy ? '' : 'STD');
    const matched = findMatchingExistingStock(
      row.itemName,
      effectiveBatch,
      shopStockItems
    );
    const totalStockToAdd = round2(
      Math.max(0, (Number(row.qty) || 0) + (Number(row.freeQty) || 0)) *
        Math.max(1, Number(row.packMultiplier) || 1)
    );
    return {
      ...row,
      matchStatus: matched ? 'RESTOCK' : 'NEW',
      matchedStockId: matched?.id,
      existingQty: matched?.stockQty,
      warning: buildRowWarning({
        batchNo: row.batchNo,
        expiryDate: row.expiryDate,
        mrp: row.mrp,
        totalStockToAdd,
        isPharmacy,
      }),
    };
  });
}

function normalizeHeader(cell: unknown): string {
  return String(cell ?? '')
    .toLowerCase()
    .replace(/[_/\\]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function findColExactOrIncludes(
  headers: string[],
  candidates: string[],
  excludeSubstrings: string[] = []
): number {
  for (const cand of candidates) {
    const idx = headers.findIndex(
      (h) =>
        h === cand &&
        !excludeSubstrings.some((ex) => h.includes(ex))
    );
    if (idx >= 0) return idx;
  }
  for (const cand of candidates) {
    const idx = headers.findIndex(
      (h) =>
        h.includes(cand) &&
        !excludeSubstrings.some((ex) => h.includes(ex))
    );
    if (idx >= 0) return idx;
  }
  return -1;
}

export async function parsePurchaseSpreadsheetForStock(
  file: File,
  gstTaxConfig: GstTaxConfig = DEFAULT_GST_TAX_CONFIG,
  shopStockItems: PharmacyStockItem[] = [],
  businessMode: BusinessMode = 'PHARMACY'
): Promise<PurchaseStockPreviewRow[]> {
  const isPharmacy = businessMode === 'PHARMACY';
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const results: PurchaseStockPreviewRow[] = [];

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const rawRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: '',
    });
    if (rawRows.length < 2) continue;

    let headerIndex = -1;
    let headers: string[] = [];

    for (let i = 0; i < Math.min(rawRows.length, 25); i++) {
      const candidate = (rawRows[i] || []).map(normalizeHeader);
      const hasName = candidate.some(
        (h) =>
          h.includes('item') ||
          h.includes('product') ||
          h.includes('medicine') ||
          h.includes('particular') ||
          h.includes('description')
      );
      const hasBatchOrQty = candidate.some(
        (h) =>
          h.includes('batch') ||
          h.includes('qty') ||
          h.includes('quantity') ||
          h.includes('mrp')
      );
      if (hasName && hasBatchOrQty) {
        headerIndex = i;
        headers = candidate;
        break;
      }
    }

    if (headerIndex < 0) continue;

    const nameCol = findColExactOrIncludes(headers, [
      'medicine name',
      'product name',
      'item name',
      'drug name',
      'particulars',
      'description',
      'medicine',
      'product',
      'item',
    ]);
    const batchCol = findColExactOrIncludes(headers, [
      'batch no',
      'batch no.',
      'batch number',
      'b.no',
      'bno',
      'batch',
      'lot no',
      'lot',
    ]);
    const expCol = findColExactOrIncludes(headers, [
      'expiry date',
      'exp date',
      'expiry',
      'exp.',
      'exp',
    ]);
    const hsnCol = findColExactOrIncludes(headers, [
      'hsn/sac',
      'hsn code',
      'hsn sac',
      'hsn',
      'sac',
    ]);
    const unitCol = findColExactOrIncludes(headers, [
      'unit',
      'uom',
      'pack',
      'packing',
      'pkg',
    ]);
    const qtyCol = findColExactOrIncludes(
      headers,
      ['billed qty', 'bill qty', 'qty', 'quantity', 'qnty', 'pcs', 'strips'],
      ['free', 'sch']
    );
    const freeCol = findColExactOrIncludes(headers, [
      'free qty',
      'free',
      'sch',
      'scheme',
      'bonus',
    ]);
    const mrpCol = findColExactOrIncludes(headers, [
      'mrp',
      'm.r.p',
      'm.r.p.',
      'selling rate',
      'retail price',
      'rate incl gst',
    ]);
    const ptrCol = findColExactOrIncludes(
      headers,
      [
        'ptr',
        'p.t.r',
        'p.rate',
        'pts',
        'trade rate',
        'purchase rate',
        'pur rate',
        'rate',
      ],
      ['gst', 'tax', 'mrp', 'disc']
    );
    const gstCol = findColExactOrIncludes(
      headers,
      ['gst %', 'gst%', 'gst rate', 'tax %', 'tax rate', 'igst %', 'igst%', 'gst'],
      ['cgst', 'sgst', 'utgst', 'amt', 'amount', 'gstin']
    );
    const cgstCol = findColExactOrIncludes(
      headers,
      ['cgst %', 'cgst%', 'cgst rate'],
      ['amt', 'amount']
    );
    const sgstCol = findColExactOrIncludes(
      headers,
      ['sgst %', 'sgst%', 'sgst rate'],
      ['amt', 'amount']
    );

    if (nameCol < 0) continue;

    for (let r = headerIndex + 1; r < rawRows.length; r++) {
      const row = rawRows[r] || [];
      const itemName = String(row[nameCol] ?? '').trim().slice(0, 200);
      if (!itemName) continue;

      const lowerName = itemName.toLowerCase();
      if (
        lowerName === 'total' ||
        lowerName.startsWith('total ') ||
        lowerName.startsWith('grand total') ||
        lowerName.startsWith('sub total') ||
        lowerName.startsWith('subtotal') ||
        lowerName.startsWith('carried forward') ||
        lowerName.startsWith('brought forward')
      ) {
        continue;
      }

      const rawBatchNo = batchCol >= 0 ? normalizeBatchNo(String(row[batchCol] ?? '')) : '';
      const batchNo = rawBatchNo || (isPharmacy ? '' : 'STD');
      const expiryDate = expCol >= 0 ? normalizePurchaseExpiry(row[expCol]) : '';
      const { qty, freeQty } = parseQtyAndFree(
        qtyCol >= 0 ? row[qtyCol] : 0,
        freeCol >= 0 ? row[freeCol] : 0
      );
      const mrp = mrpCol >= 0 ? Math.max(0, parseNumericVal(row[mrpCol])) : 0;
      const ptrRate = ptrCol >= 0 ? Math.max(0, parseNumericVal(row[ptrCol])) : 0;

      if (qty <= 0 && freeQty <= 0 && !rawBatchNo && mrp <= 0) {
        continue;
      }

      let rawGst: number | null = null;
      if (gstCol >= 0 && String(row[gstCol] ?? '').trim() !== '') {
        rawGst = parseNumericVal(row[gstCol]);
      } else if (cgstCol >= 0 || sgstCol >= 0) {
        const c = cgstCol >= 0 ? parseNumericVal(row[cgstCol]) : 0;
        const s = sgstCol >= 0 ? parseNumericVal(row[sgstCol]) : 0;
        if (c > 0 || s > 0) {
          rawGst = round2(c + s);
        }
      }

      const { hsnSac, gstRate, overrideApplied } = resolvePurchaseItemHsnAndRate(
        itemName,
        hsnCol >= 0 ? row[hsnCol] : '',
        rawGst,
        gstTaxConfig,
        businessMode
      );

      const unit = cleanRetailUnit(unitCol >= 0 ? row[unitCol] : '', itemName, businessMode);
      const totalStockToAdd = round2(qty + freeQty);
      const matched = findMatchingExistingStock(itemName, batchNo, shopStockItems);

      results.push({
        id: `stk-imp-${Date.now()}-${r}-${Math.random().toString(36).slice(2, 6)}`,
        selected: Boolean(itemName && (isPharmacy ? batchNo : true) && totalStockToAdd > 0),
        sourceFile: file.name,
        sourceKind: 'EXCEL_CSV',
        itemName,
        batchNo,
        expiryDate,
        hsnSac,
        gstRate,
        unit,
        qty,
        freeQty,
        packMultiplier: 1,
        totalStockToAdd,
        mrp,
        ptrRate,
        matchStatus: matched ? 'RESTOCK' : 'NEW',
        matchedStockId: matched?.id,
        existingQty: matched?.stockQty,
        warning: buildRowWarning({
          batchNo,
          expiryDate,
          mrp,
          totalStockToAdd,
          overrideApplied,
          isPharmacy,
        }),
      });
    }
  }

  if (results.length === 0) {
    throw new Error(
      `No stock line items found in "${file.name}". Expected columns like Item/Product Name, Qty, Rate/MRP.`
    );
  }

  return results;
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

interface ExtractedPurchaseItemRaw {
  itemName?: string;
  batchNo?: string;
  expiryDate?: string;
  hsnSac?: string;
  gstRate?: number;
  unit?: string;
  qty?: number;
  freeQty?: number;
  mrp?: number;
  ptrRate?: number;
}

export async function extractPurchaseStockFromDocument(
  file: File,
  shop: ShopClient,
  gstTaxConfig: GstTaxConfig = DEFAULT_GST_TAX_CONFIG,
  shopStockItems: PharmacyStockItem[] = []
): Promise<{
  supplierName: string;
  invoiceNo: string;
  invoiceDate: string;
  rows: PurchaseStockPreviewRow[];
}> {
  const initialMime = inferUploadMimeType(file);
  const { base64: fileBase64, mimeType } = await compressImageIfLarge(
    file,
    initialMime
  );

  const businessMode: BusinessMode = shop.businessMode ?? 'GENERAL';
  const isPharmacy = businessMode === 'PHARMACY';
  const requestBody = JSON.stringify({
    fileBase64,
    mimeType,
    fileName: file.name,
    shopName: shop.shopName,
    shopGstin: shop.gstin,
    businessMode,
    preferredModel: 'auto',
  });

  let response: Response | null = null;
  let payload: {
    supplierName?: string;
    invoiceNo?: string;
    invoiceDate?: string;
    items?: ExtractedPurchaseItemRaw[];
    error?: string;
  } = {};

  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error(
      'Please sign in with your Google account before scanning purchase bills with AI.'
    );
  }
  const idToken = await currentUser.getIdToken();

  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt > 0) {
      await new Promise((resolve) => setTimeout(resolve, 1400));
    }

    response = await fetch('/api/extract-purchase-stock', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: requestBody,
    });

    const rawBody = await response.text().catch(() => '');
    try {
      payload = rawBody ? (JSON.parse(rawBody) as typeof payload) : {};
    } catch {
      const cleaned = rawBody
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 220);
      payload = cleaned ? { error: cleaned } : {};
    }
    const isTransient =
      response.status === 502 || response.status === 503 || response.status === 504;
    if (response.ok || !isTransient) {
      break;
    }
  }

  const status = response?.status ?? 500;
  if (!response?.ok) {
    if (status === 413) {
      throw new Error(
        `"${file.name}" is too large (HTTP 413). Please upload a PDF under 3 MB or a smaller image.`
      );
    }
    throw new Error(
      payload.error ||
        `Could not read stock items from "${file.name}" (HTTP ${status}).`
    );
  }

  const rawItems = Array.isArray(payload.items) ? payload.items : [];
  if (rawItems.length === 0) {
    throw new Error(
      `No stock items could be extracted from "${file.name}". Please ensure the invoice lines are legible or try uploading the Excel/CSV export.`
    );
  }

  const supplierName = String(payload.supplierName ?? '').trim();
  const invoiceNo = String(payload.invoiceNo ?? '').trim();
  const invoiceDate = String(payload.invoiceDate ?? '').trim();

  const rows: PurchaseStockPreviewRow[] = rawItems.map((raw, idx) => {
    const itemName = String(raw.itemName ?? '').trim().slice(0, 200) || `Item ${idx + 1}`;
    const rawBatchNo = normalizeBatchNo(raw.batchNo);
    const batchNo = rawBatchNo || (isPharmacy ? '' : 'STD');
    const expiryDate = normalizePurchaseExpiry(raw.expiryDate);
    const { qty, freeQty } = parseQtyAndFree(raw.qty ?? 0, raw.freeQty ?? 0);
    const mrp = Math.max(0, round2(Number(raw.mrp) || 0));
    const ptrRate = Math.max(0, round2(Number(raw.ptrRate) || 0));

    const rawGst =
      raw.gstRate !== undefined && raw.gstRate !== null && Number.isFinite(Number(raw.gstRate))
        ? Number(raw.gstRate)
        : null;

    const { hsnSac, gstRate, overrideApplied } = resolvePurchaseItemHsnAndRate(
      itemName,
      raw.hsnSac ?? '',
      rawGst,
      gstTaxConfig,
      businessMode
    );

    const unit = cleanRetailUnit(raw.unit, itemName, businessMode);
    const totalStockToAdd = round2(qty + freeQty);
    const matched = findMatchingExistingStock(itemName, batchNo, shopStockItems);

    return {
      id: `stk-ai-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      selected: Boolean(itemName && (isPharmacy ? batchNo : true) && totalStockToAdd > 0),
      sourceFile: file.name,
      sourceKind: 'AI_PDF_IMAGE',
      supplierName,
      invoiceNo,
      invoiceDate,
      itemName,
      batchNo,
      expiryDate,
      hsnSac,
      gstRate,
      unit,
      qty,
      freeQty,
      packMultiplier: 1,
      totalStockToAdd,
      mrp,
      ptrRate,
      matchStatus: matched ? 'RESTOCK' : 'NEW',
      matchedStockId: matched?.id,
      existingQty: matched?.stockQty,
      warning: buildRowWarning({
        batchNo,
        expiryDate,
        mrp,
        totalStockToAdd,
        overrideApplied,
        isPharmacy,
      }),
    };
  });

  return {
    supplierName,
    invoiceNo,
    invoiceDate,
    rows,
  };
}
