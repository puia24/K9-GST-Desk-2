import { GstInvoice, PharmacyStockItem } from '../types/gst';

export function normalizeBatchNo(raw?: string | null): string {
  return (raw ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '')
    .slice(0, 48);
}

export function normalizeItemNameKey(raw?: string | null): string {
  return (raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Normalizes common expiry formats (`2027-08`, `08/2027`, `08/27`, `08-2027`, `2027-08-31`)
 * into `YYYY-MM` when possible so month-based expiry checks and 1:1 matching stay consistent.
 */
export function normalizeExpiryValue(raw?: string | null): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';

  // YYYY-MM or YYYY/MM or YYYY-MM-DD
  const ymdMatch = trimmed.match(/^(\d{4})[-/](\d{1,2})(?:[-/]\d{1,2})?$/);
  if (ymdMatch) {
    const year = ymdMatch[1];
    const monthNum = Number(ymdMatch[2]);
    if (monthNum >= 1 && monthNum <= 12) {
      return `${year}-${String(monthNum).padStart(2, '0')}`;
    }
  }

  // MM/YYYY or MM-YYYY or MM/YY or MM-YY
  const mmyyMatch = trimmed.match(/^(\d{1,2})[-/](\d{2}|\d{4})$/);
  if (mmyyMatch) {
    const monthNum = Number(mmyyMatch[1]);
    const rawYear = mmyyMatch[2];
    if (monthNum >= 1 && monthNum <= 12) {
      const year = rawYear.length === 2 ? `20${rawYear}` : rawYear;
      return `${year}-${String(monthNum).padStart(2, '0')}`;
    }
  }

  return trimmed.slice(0, 20);
}

/**
 * Formats stored expiry (`2027-08`) as `08/2027` for crisp printed medicine invoices.
 */
export function formatExpiryDisplay(raw?: string | null): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '—';
  const ymMatch = trimmed.match(/^(\d{4})-(\d{2})$/);
  if (ymMatch) {
    return `${ymMatch[2]}/${ymMatch[1]}`;
  }
  const ymdMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (ymdMatch) {
    return `${ymdMatch[2]}/${ymdMatch[1]}`;
  }
  return trimmed;
}

export type ExpiryStatus = 'ok' | 'expiring_soon' | 'expired' | 'unknown';

export function getExpiryStatus(raw?: string | null): ExpiryStatus {
  const norm = normalizeExpiryValue(raw);
  const m = norm.match(/^(\d{4})-(\d{2})$/);
  if (!m) return 'unknown';

  const year = Number(m[1]);
  const month = Number(m[2]); // 1..12
  if (!Number.isFinite(year) || !Number.isFinite(month)) return 'unknown';

  const now = new Date();
  const curYm = now.getFullYear() * 12 + now.getMonth(); // 0-indexed month
  const expYm = year * 12 + (month - 1);

  if (expYm < curYm) return 'expired';
  if (expYm <= curYm + 3) return 'expiring_soon';
  return 'ok';
}

export function buildPharmacyStockId(
  shopId: string,
  itemName: string,
  batchNo: string
): string {
  const cleanShop = shopId.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 48);
  const itemSlug =
    itemName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 28) || 'med';
  const batchSlug =
    normalizeBatchNo(batchNo)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 28) || 'batch';
  return `stk-${cleanShop}-${itemSlug}-${batchSlug}`.slice(0, 120);
}

export interface BatchLookupMatch {
  batchNo: string;
  expiryDate: string;
  itemName?: string;
  hsnSac?: string;
  gstRate?: number;
  unit?: string;
  rateInclGst?: number;
  stockQty?: number;
  stockId?: string;
  source: 'stock' | 'history';
}

export function findBatchMatch(
  batchInput: string,
  itemDescription: string,
  stockItems: PharmacyStockItem[],
  pastInvoices: GstInvoice[]
): BatchLookupMatch | null {
  const normBatch = normalizeBatchNo(batchInput);
  if (!normBatch) return null;

  const normDesc = normalizeItemNameKey(itemDescription);

  // 1. Check live stock items first (exact itemName + batchNo preferred, then batchNo alone)
  const stockBatchMatches = stockItems.filter(
    (s) => normalizeBatchNo(s.batchNo) === normBatch
  );
  if (stockBatchMatches.length > 0) {
    const exactItemMatch = normDesc
      ? stockBatchMatches.find(
          (s) => normalizeItemNameKey(s.itemName) === normDesc
        ) ??
        stockBatchMatches.find((s) => {
          const k = normalizeItemNameKey(s.itemName);
          return k && (k.includes(normDesc) || normDesc.includes(k));
        })
      : undefined;

    const chosen = exactItemMatch ?? stockBatchMatches[0];
    return {
      batchNo: chosen.batchNo,
      expiryDate: chosen.expiryDate,
      itemName: chosen.itemName,
      hsnSac: chosen.hsnSac,
      gstRate: chosen.gstRate,
      unit: chosen.unit,
      rateInclGst: chosen.rateInclGst,
      stockQty: chosen.stockQty,
      stockId: chosen.id,
      source: 'stock',
    };
  }

  // 2. Fallback: look in past invoices for historical Batch No. -> Expiry Date pairs
  let fallbackMatch: BatchLookupMatch | null = null;
  for (const inv of pastInvoices) {
    if (!inv.lineItems) continue;
    for (const li of inv.lineItems) {
      if (normalizeBatchNo(li.batchNo) !== normBatch || !li.expiryDate) continue;
      const liDescNorm = normalizeItemNameKey(li.description);
      const isDescMatch =
        normDesc &&
        liDescNorm &&
        (liDescNorm === normDesc ||
          liDescNorm.includes(normDesc) ||
          normDesc.includes(liDescNorm));
      const candidate: BatchLookupMatch = {
        batchNo: (li.batchNo ?? '').trim().toUpperCase(),
        expiryDate: li.expiryDate,
        itemName: li.description,
        hsnSac: li.hsnSac,
        gstRate: li.gstRate,
        unit: li.unit,
        rateInclGst: li.mrp,
        source: 'history',
      };
      if (isDescMatch) return candidate;
      if (!fallbackMatch) fallbackMatch = candidate;
    }
  }

  return fallbackMatch;
}

export function findMatchingStockItemForLine(
  stockItems: PharmacyStockItem[],
  line: { stockId?: string; batchNo?: string; description: string }
): PharmacyStockItem | undefined {
  if (line.stockId) {
    const byId = stockItems.find((s) => s.id === line.stockId);
    if (byId) return byId;
  }
  const normBatch = normalizeBatchNo(line.batchNo);
  const normDesc = normalizeItemNameKey(line.description);

  if (!normBatch) {
    if (!normDesc) return undefined;
    const nameMatches = stockItems.filter(
      (s) => normalizeItemNameKey(s.itemName) === normDesc
    );
    if (nameMatches.length === 0) return undefined;
    return (
      nameMatches.find((s) => s.stockQty > 0 && normalizeBatchNo(s.batchNo) === 'STD') ??
      nameMatches.find((s) => s.stockQty > 0) ??
      nameMatches[0]
    );
  }

  const batchMatches = stockItems.filter(
    (s) => normalizeBatchNo(s.batchNo) === normBatch
  );
  if (batchMatches.length === 0) return undefined;
  if (batchMatches.length === 1) return batchMatches[0];

  if (!normDesc) return batchMatches[0];

  return (
    batchMatches.find((s) => normalizeItemNameKey(s.itemName) === normDesc) ??
    batchMatches.find((s) => {
      const k = normalizeItemNameKey(s.itemName);
      return k && (k.includes(normDesc) || normDesc.includes(k));
    }) ??
    batchMatches[0]
  );
}
