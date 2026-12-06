import * as XLSX from 'xlsx';
import { getStateByCode } from '../data/indianStates';
import {
  GstRate,
  ShopClient,
  SmartImportDocType,
  SmartImportRow,
} from '../types/gst';
import { round2 } from './gstCalculations';

const STANDARD_GST_RATES: GstRate[] = [0, 5, 12, 18, 28];

export function inferClosestGstRate(
  taxableValue: number,
  totalTax: number
): GstRate {
  if (taxableValue <= 0 || totalTax <= 0) return 0;
  const pct = (totalTax / taxableValue) * 100;
  let closest: GstRate = 18;
  let minDiff = Number.POSITIVE_INFINITY;
  for (const r of STANDARD_GST_RATES) {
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
    .replace(/[₹,\s]/g, '')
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

function detectStateFromGstin(
  gstin: string,
  fallbackCode: string,
  fallbackName: string
): { code: string; name: string } {
  const clean = gstin.trim().toUpperCase();
  if (clean.length >= 2) {
    const matched = getStateByCode(clean.slice(0, 2));
    if (matched) return matched;
  }
  return { code: fallbackCode, name: fallbackName };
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
      if (cell.includes('invoice')) score += 3;
      if (cell.includes('taxable')) score += 3;
      if (cell.includes('integrated') || cell.includes('igst')) score += 2;
      if (cell.includes('central') || cell.includes('cgst')) score += 2;
      if (cell.includes('state') || cell.includes('sgst') || cell.includes('utgst'))
        score += 2;
      if (cell.includes('trade') || cell.includes('supplier') || cell.includes('party'))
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

function findColIndex(headers: string[], candidates: string[]): number {
  for (const cand of candidates) {
    const exact = headers.findIndex((h) => h === cand);
    if (exact >= 0) return exact;
  }
  for (const cand of candidates) {
    const partial = headers.findIndex((h) => h.includes(cand));
    if (partial >= 0) return partial;
  }
  return -1;
}

export async function parseSpreadsheetImportFile(
  file: File,
  shop: ShopClient,
  defaultDate: string
): Promise<SmartImportRow[]> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array', cellDates: true });

  if (!wb.SheetNames || wb.SheetNames.length === 0) {
    throw new Error(`No readable sheets found in "${file.name}".`);
  }

  // Prefer B2B sheet in GSTR-2B workbooks; otherwise use first non-readme sheet
  const preferredSheetName =
    wb.SheetNames.find((name) => name.trim().toLowerCase() === 'b2b') ||
    wb.SheetNames.find((name) => name.toLowerCase().includes('b2b')) ||
    wb.SheetNames.find((name) => !name.toLowerCase().includes('read')) ||
    wb.SheetNames[0];

  const ws = wb.Sheets[preferredSheetName];
  const rawRows = XLSX.utils.sheet_to_json<unknown[]>(ws, {
    header: 1,
    defval: '',
    raw: true,
  });

  if (rawRows.length < 2) {
    throw new Error(`"${file.name}" does not contain enough rows to import.`);
  }

  const { headerIndex, headers } = findBestHeaderRow(rawRows);

  const gstinCol = findColIndex(headers, [
    'gstin of supplier',
    'supplier gstin',
    'party gstin',
    'gstin/uin',
    'gstin',
  ]);
  const nameCol = findColIndex(headers, [
    'trade/legal name',
    'trade name',
    'legal name',
    'supplier name',
    'name of supplier',
    'party name',
    'vendor name',
    'particulars',
  ]);
  const invNoCol = findColIndex(headers, [
    'invoice number',
    'invoice no',
    'inv no',
    'bill no',
    'document number',
    'doc no',
    'cpin',
    'challan no',
    'reference',
  ]);
  const dateCol = findColIndex(headers, [
    'invoice date',
    'document date',
    'bill date',
    'payment date',
    'date',
  ]);
  const taxableCol = findColIndex(headers, [
    'taxable value',
    'taxable amt',
    'taxable amount',
    'assessable value',
    'taxable',
  ]);
  const rateCol = findColIndex(headers, ['gst rate', 'tax rate', 'rate (%)', 'rate']);
  const igstCol = findColIndex(headers, ['integrated tax', 'igst']);
  const cgstCol = findColIndex(headers, ['central tax', 'cgst']);
  const sgstCol = findColIndex(headers, ['state/ut tax', 'state tax', 'sgst', 'utgst']);
  const totalCol = findColIndex(headers, [
    'invoice value',
    'total invoice value',
    'total value',
    'total amount',
    'gross total',
  ]);
  const hsnCol = findColIndex(headers, ['hsn/sac', 'hsn code', 'hsn', 'sac']);
  const rcmCol = findColIndex(headers, ['reverse charge', 'supply attract reverse charge', 'rcm']);
  const eligibilityCol = findColIndex(headers, ['itc availability', 'eligibility', 'eligible']);
  const docTypeCol = findColIndex(headers, ['document type', 'doc type', 'entry type', 'type']);

  if (invNoCol < 0 && gstinCol < 0 && taxableCol < 0) {
    throw new Error(
      `Could not detect GST columns in "${file.name}". Expected columns like Supplier GSTIN, Invoice No, Taxable Value, IGST, CGST, SGST.`
    );
  }

  const parsed: SmartImportRow[] = [];

  for (let r = headerIndex + 1; r < rawRows.length; r++) {
    const row = rawRows[r] || [];
    const gstinRaw =
      gstinCol >= 0
        ? String(row[gstinCol] ?? '')
            .toUpperCase()
            .replace(/[^A-Z0-9]/g, '')
        : '';
    const partyRaw = nameCol >= 0 ? String(row[nameCol] ?? '').trim() : '';
    const invNoRaw = invNoCol >= 0 ? String(row[invNoCol] ?? '').trim() : '';

    // Skip empty or summary footer rows
    if (!invNoRaw && !gstinRaw && !partyRaw) continue;
    if (
      partyRaw.toLowerCase().startsWith('total') ||
      invNoRaw.toLowerCase().startsWith('total')
    ) {
      continue;
    }

    const taxableValue = taxableCol >= 0 ? parseNumericCell(row[taxableCol]) : 0;
    const igst = igstCol >= 0 ? parseNumericCell(row[igstCol]) : 0;
    const cgst = cgstCol >= 0 ? parseNumericCell(row[cgstCol]) : 0;
    const sgst = sgstCol >= 0 ? parseNumericCell(row[sgstCol]) : 0;
    const taxSum = round2(igst + cgst + sgst);

    if (taxableValue <= 0 && taxSum <= 0) continue;

    const rawDocType =
      docTypeCol >= 0 ? String(row[docTypeCol] ?? '').toLowerCase() : '';
    const isChallan =
      rawDocType.includes('challan') || rawDocType.includes('pmt-06');
    const documentType: SmartImportDocType = isChallan
      ? 'CHALLAN_CREDIT'
      : 'PURCHASE_INVOICE';

    const rawTotal = totalCol >= 0 ? parseNumericCell(row[totalCol]) : 0;
    const totalAmount =
      rawTotal > 0 ? rawTotal : round2(taxableValue + taxSum);

    const rawRateVal = rateCol >= 0 ? parseNumericCell(row[rateCol]) : -1;
    const gstRate: GstRate = STANDARD_GST_RATES.includes(rawRateVal as GstRate)
      ? (rawRateVal as GstRate)
      : inferClosestGstRate(taxableValue, taxSum);

    const stateInfo = detectStateFromGstin(
      gstinRaw,
      shop.stateCode,
      shop.stateName
    );
    const dateVal =
      dateCol >= 0 ? normalizeDateString(row[dateCol], defaultDate) : defaultDate;

    const rcmVal =
      rcmCol >= 0 ? String(row[rcmCol] ?? '').trim().toLowerCase() : '';
    const eligVal =
      eligibilityCol >= 0
        ? String(row[eligibilityCol] ?? '').trim().toLowerCase()
        : '';

    const flagReasons: string[] = [];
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

    parsed.push({
      id: `imp-${Date.now()}-${r}-${Math.random().toString(36).slice(2, 6)}`,
      sourceFile: file.name,
      sourceKind: 'EXCEL_CSV',
      selected: flagReasons.length === 0,
      documentType,
      referenceNumber: invNoRaw || `IMP-${r}`,
      date: dateVal,
      partyName:
        partyRaw ||
        (isChallan ? 'PMT-06 Challan Deposit' : 'Registered Supplier'),
      partyGstin: isChallan ? '' : gstinRaw,
      stateCode: stateInfo.code,
      stateName: stateInfo.name,
      hsnCode: hsnCol >= 0 ? String(row[hsnCol] ?? '').trim() || '9997' : '9997',
      description: isChallan
        ? 'GST Electronic Cash Ledger Deposit (PMT-06)'
        : `Imported from ${preferredSheetName}`,
      taxableValue,
      gstRate,
      igst,
      cgst,
      sgst,
      totalAmount,
      flagReason: flagReasons.length > 0 ? flagReasons.join(' · ') : undefined,
    });
  }

  if (parsed.length === 0) {
    throw new Error(
      `No valid invoice or challan rows were found in "${file.name}".`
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

interface GeminiExtractedPayload {
  documentType?: string;
  referenceNumber?: string;
  date?: string;
  partyName?: string;
  partyGstin?: string;
  hsnCode?: string;
  description?: string;
  taxableValue?: number;
  igst?: number;
  cgst?: number;
  sgst?: number;
  totalAmount?: number;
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

export async function extractDocumentWithGemini(
  file: File,
  shop: ShopClient,
  defaultDate: string
): Promise<SmartImportRow> {
  const initialMime =
    file.type ||
    (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/png');

  const { base64: fileBase64, mimeType } = await compressImageIfLarge(
    file,
    initialMime
  );

  const response = await fetch('/api/extract-gst-document', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fileBase64,
      mimeType,
      fileName: file.name,
      shopName: shop.shopName,
      shopStateCode: shop.stateCode,
    }),
  });

  const payload = (await response.json().catch(() => ({}))) as {
    extracted?: GeminiExtractedPayload;
    error?: string;
  };

  if (!response.ok || !payload.extracted) {
    if (response.status === 413) {
      throw new Error(
        `"${file.name}" is too large (HTTP 413). Please upload a PDF under 3 MB or a smaller image.`
      );
    }
    if (response.status === 404 && !payload.error) {
      throw new Error(
        `Document extractor endpoint not found (HTTP 404). Make sure /api/extract-gst-document is deployed and GEMINI_API_KEY is configured.`
      );
    }
    throw new Error(
      payload.error ||
        `Gemini API could not extract data from "${file.name}" (HTTP ${response.status}).`
    );
  }

  const ext = payload.extracted;
  const docType: SmartImportDocType =
    ext.documentType === 'CHALLAN_CREDIT'
      ? 'CHALLAN_CREDIT'
      : 'PURCHASE_INVOICE';

  const cleanGstin =
    docType === 'CHALLAN_CREDIT'
      ? ''
      : String(ext.partyGstin ?? '')
          .toUpperCase()
          .replace(/[^A-Z0-9]/g, '')
          .slice(0, 15);

  const stateInfo = detectStateFromGstin(
    cleanGstin,
    shop.stateCode,
    shop.stateName
  );

  const igst = Math.max(0, round2(Number(ext.igst) || 0));
  const cgst = Math.max(0, round2(Number(ext.cgst) || 0));
  const sgst = Math.max(0, round2(Number(ext.sgst) || 0));
  const taxSum = round2(igst + cgst + sgst);

  const taxableValue =
    docType === 'CHALLAN_CREDIT'
      ? 0
      : Math.max(0, round2(Number(ext.taxableValue) || 0));

  const totalAmountRaw = Math.max(0, round2(Number(ext.totalAmount) || 0));
  const totalAmount =
    totalAmountRaw > 0 ? totalAmountRaw : round2(taxableValue + taxSum);

  const gstRate: GstRate =
    docType === 'CHALLAN_CREDIT'
      ? 0
      : inferClosestGstRate(taxableValue, taxSum);

  const isFlagged = Boolean(ext.isRcmOrIneligible);

  return {
    id: `ai-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    sourceFile: file.name,
    sourceKind: 'AI_PDF_IMAGE',
    selected: !isFlagged,
    documentType: docType,
    referenceNumber:
      String(ext.referenceNumber ?? '').trim() ||
      file.name.replace(/\.[^.]+$/, '').slice(0, 24),
    date: normalizeDateString(ext.date, defaultDate),
    partyName:
      String(ext.partyName ?? '').trim() ||
      (docType === 'CHALLAN_CREDIT'
        ? 'PMT-06 Challan Deposit'
        : 'Extracted Supplier'),
    partyGstin: cleanGstin,
    stateCode: stateInfo.code,
    stateName: stateInfo.name,
    hsnCode: String(ext.hsnCode ?? '').trim() || '9997',
    description:
      String(ext.description ?? '').trim() ||
      (docType === 'CHALLAN_CREDIT'
        ? 'GST Electronic Cash Ledger Credit (PMT-06)'
        : 'AI Extracted Purchase Bill'),
    taxableValue,
    gstRate,
    igst,
    cgst,
    sgst,
    totalAmount,
    flagReason: isFlagged
      ? ext.ineligibleReason || 'RCM / Blocked Credit Detected'
      : undefined,
  };
}
