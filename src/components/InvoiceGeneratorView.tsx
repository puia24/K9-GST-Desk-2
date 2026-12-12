import {
  CloudOff,
  Download,
  FilePlus2,
  FileSpreadsheet,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  getArmsDefaultGstRateForHsn,
  getDefaultGstRateForHsn,
  getItemSuggestions,
  HsnMatchResult,
  matchHsnAndRateForItem,
} from '../data/hsnCatalog';
import {
  formatINR,
  getStateByCode,
  INDIAN_STATES,
  validateGstin,
} from '../data/indianStates';
import {
  ArmsBuyerDetails,
  GstInvoice,
  GstRate,
  InvoiceLineItem,
  ShopClient,
} from '../types/gst';
import { exportTaxInvoicePdf } from '../utils/exports';
import { calculateTaxSplit, round2 } from '../utils/gstCalculations';
import {
  downloadClientOfflineExcel,
  downloadClientOfflineJson,
} from '../utils/offlineExport';
import { FigureRoundOffControl } from './FigureRoundOffControl';
import { TaxInvoiceSheet } from './TaxInvoiceSheet';

interface InvoiceGeneratorViewProps {
  shop: ShopClient | null;
  invoices: GstInvoice[];
  onSaveToSalesLedger: (
    invoice: Omit<GstInvoice, 'id' | 'createdAt'>
  ) => Promise<GstInvoice> | GstInvoice;
  onGoToClients: () => void;
  clientMode?: boolean;
  clientEmail?: string;
  isOnline?: boolean;
  pendingOfflineCount?: number;
  syncingOffline?: boolean;
  onSyncOfflineNow?: () => Promise<{ synced: number; remaining: number }>;
}

const RATES: GstRate[] = [0, 5, 12, 18, 28, 40];

function calcBaseRateFromMrp(
  mrp: number,
  gstRate: number,
  isComposition: boolean
): number {
  if (!Number.isFinite(mrp) || mrp <= 0) return 0;
  if (isComposition || gstRate <= 0) return round2(mrp);
  return round2(mrp / (1 + gstRate / 100));
}

function calcMrpFromBaseRate(
  ratePerUnit: number,
  gstRate: number,
  isComposition: boolean
): number {
  if (!Number.isFinite(ratePerUnit) || ratePerUnit <= 0) return 0;
  if (isComposition || gstRate <= 0) return round2(ratePerUnit);
  return round2(ratePerUnit * (1 + gstRate / 100));
}

function createEmptyItem(isComposition = false): InvoiceLineItem {
  return {
    id: `li-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    description: '',
    boreCaliber: '',
    weaponSerialNo: '',
    hsnSac: '',
    quantity: 1,
    unit: 'Nos',
    mrp: undefined,
    ratePerUnit: 0,
    taxableValue: 0,
    gstRate: isComposition ? 0 : 18,
  };
}

const PREFIX_STOP_WORDS = new Set([
  'and',
  'of',
  'the',
  'for',
  'in',
  'on',
  'at',
  'to',
  'by',
  'pvt',
  'ltd',
  'private',
  'limited',
  'llp',
  'inc',
  'co',
]);

function getShopInvoicePrefix(shop: ShopClient | null): string {
  const rawName = (shop?.shopName ?? '').trim();
  if (!rawName) return 'INV';

  const cleaned = rawName
    .replace(/^\s*m\s*[/\\.]?\s*s\.?\s+/i, '')
    .replace(/[&/.,\-_()]+/g, ' ')
    .trim();

  const allTokens = cleaned
    .split(/\s+/)
    .map((t) => t.replace(/[^a-zA-Z0-9]/g, ''))
    .filter(Boolean);

  if (allTokens.length === 0) return 'INV';

  const meaningful = allTokens.filter(
    (t) => !PREFIX_STOP_WORDS.has(t.toLowerCase())
  );
  const tokens = meaningful.length > 0 ? meaningful : allTokens;

  if (tokens.length >= 2) {
    const initials = tokens
      .slice(0, 4)
      .map((t) => t[0].toUpperCase())
      .join('');
    if (initials.length >= 2) return initials;
  }

  const single = tokens[0].toUpperCase();
  return single.slice(0, 3) || 'INV';
}

function normalizeCustomPrefix(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 12);
}

function getIndianFyShort(dateStr?: string): string {
  const parsed = dateStr ? new Date(`${dateStr}T00:00:00`) : new Date();
  const d = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const year = d.getFullYear();
  const month = d.getMonth() + 1;
  const startYear = month >= 4 ? year : year - 1;
  const endYear = startYear + 1;
  return `${String(startYear).slice(-2)}-${String(endYear).slice(-2)}`;
}

function detectStoredShopPrefix(shopInvoices: GstInvoice[]): string {
  for (const inv of shopInvoices) {
    const match = inv.invoiceNo.trim().match(/^([A-Za-z0-9-]{2,12})\//);
    if (match) {
      const candidate = match[1].toUpperCase();
      if (candidate !== 'INV' && candidate !== 'DRAFT') {
        return candidate;
      }
    }
  }
  return '';
}

function buildSuggestedInvoiceNo(
  prefix: string,
  fyShort: string,
  existingInvoices: GstInvoice[],
  extraUsedNo?: string
): string {
  const cleanPrefix = normalizeCustomPrefix(prefix) || 'INV';
  const existingSet = new Set(
    existingInvoices.map((i) => i.invoiceNo.trim().toUpperCase())
  );
  if (extraUsedNo) existingSet.add(extraUsedNo.trim().toUpperCase());

  const escapedPrefix = cleanPrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const escapedFy = fyShort.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const fyRegex = new RegExp(`^${escapedPrefix}/${escapedFy}/(\\d+)$`, 'i');

  let maxSeq = 0;
  let padWidth = 3;
  for (const inv of existingInvoices) {
    const m = inv.invoiceNo.trim().match(fyRegex);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > maxSeq) {
        maxSeq = n;
        padWidth = Math.max(3, m[1].length);
      }
    }
  }

  let seq = maxSeq + 1;
  let candidate = `${cleanPrefix}/${fyShort}/${String(seq).padStart(padWidth, '0')}`;
  let guard = 0;
  while (existingSet.has(candidate.toUpperCase()) && guard < 1000) {
    seq += 1;
    candidate = `${cleanPrefix}/${fyShort}/${String(seq).padStart(padWidth, '0')}`;
    guard += 1;
  }
  return candidate;
}

function generateNextInvoiceNo(
  currentNo: string,
  existingInvoices: GstInvoice[],
  fallbackPrefix: string,
  fyShort: string,
  extraUsedNo?: string
): string {
  const existingSet = new Set(
    existingInvoices.map((i) => i.invoiceNo.trim().toUpperCase())
  );
  if (extraUsedNo) existingSet.add(extraUsedNo.trim().toUpperCase());

  const trimmed = currentNo.trim();
  const match = trimmed.match(/^(.*?)(\d+)$/);
  if (match) {
    const prefix = match[1];
    const numStr = match[2];
    let nextNum = Number(numStr) + 1;
    let candidate = `${prefix}${String(nextNum).padStart(numStr.length, '0')}`;
    let guard = 0;
    while (existingSet.has(candidate.toUpperCase()) && guard < 1000) {
      nextNum += 1;
      candidate = `${prefix}${String(nextNum).padStart(numStr.length, '0')}`;
      guard += 1;
    }
    return candidate;
  }

  return buildSuggestedInvoiceNo(
    fallbackPrefix,
    fyShort,
    existingInvoices,
    extraUsedNo
  );
}

const SHOP_PREFIX_STORAGE_KEY = (shopId: string) =>
  `k9_shop_invoice_prefix_v1_${shopId}`;

export function InvoiceGeneratorView({
  shop,
  invoices,
  onSaveToSalesLedger,
  onGoToClients,
  clientMode = false,
  clientEmail = '',
  isOnline = true,
  pendingOfflineCount = 0,
  syncingOffline = false,
  onSyncOfflineNow,
}: InvoiceGeneratorViewProps) {
  const isArmsDealer = shop?.businessMode === 'ARMS_DEALER';
  const today = new Date().toISOString().slice(0, 10);
  const shopInvoices = useMemo(
    () =>
      shop
        ? invoices
            .filter((i) => i.shopId === shop.id && i.category !== 'PURCHASE_B2B')
            .sort((a, b) => b.date.localeCompare(a.date))
        : [],
    [invoices, shop]
  );

  const autoShopPrefix = useMemo(() => getShopInvoicePrefix(shop), [shop]);
  const [customPrefix, setCustomPrefix] = useState<string>(() => {
    if (!shop?.id) return '';
    try {
      return normalizeCustomPrefix(
        localStorage.getItem(SHOP_PREFIX_STORAGE_KEY(shop.id)) ?? ''
      );
    } catch {
      return '';
    }
  });
  const [editingPrefix, setEditingPrefix] = useState(false);
  const [prefixDraft, setPrefixDraft] = useState('');

  const activeShopPrefix = useMemo(() => {
    if (customPrefix) return customPrefix;
    const fromSaved = detectStoredShopPrefix(shopInvoices);
    return fromSaved || autoShopPrefix;
  }, [customPrefix, shopInvoices, autoShopPrefix]);

  const [date, setDate] = useState(today);
  const currentFyShort = useMemo(() => getIndianFyShort(date), [date]);
  const manualInvoiceNoRef = useRef(false);
  const savedSessionNosRef = useRef<Set<string>>(new Set());
  const [justSavedInvoiceNo, setJustSavedInvoiceNo] = useState<string | null>(null);

  const [invoiceNo, setInvoiceNo] = useState(() =>
    buildSuggestedInvoiceNo(activeShopPrefix, getIndianFyShort(today), shopInvoices)
  );

  useEffect(() => {
    if (!manualInvoiceNoRef.current && !justSavedInvoiceNo) {
      setInvoiceNo(
        buildSuggestedInvoiceNo(activeShopPrefix, currentFyShort, shopInvoices)
      );
    }
  }, [shop?.id, activeShopPrefix, currentFyShort, shopInvoices, justSavedInvoiceNo]);

  const normalizedInvoiceNo = invoiceNo.trim().toUpperCase();
  const existingDuplicateInvoice = useMemo(
    () =>
      normalizedInvoiceNo
        ? shopInvoices.find(
            (i) => i.invoiceNo.trim().toUpperCase() === normalizedInvoiceNo
          ) ?? null
        : null,
    [shopInvoices, normalizedInvoiceNo]
  );
  const isDuplicateInvoiceNo = Boolean(
    normalizedInvoiceNo &&
      (existingDuplicateInvoice || savedSessionNosRef.current.has(normalizedInvoiceNo))
  );
  const isJustSavedCurrent = Boolean(
    justSavedInvoiceNo &&
      normalizedInvoiceNo &&
      justSavedInvoiceNo.trim().toUpperCase() === normalizedInvoiceNo
  );

  const isComposition = shop?.registrationType === 'COMPOSITION';
  const [supplyMode, setSupplyMode] = useState<'SALES_B2B' | 'SALES_B2C'>(
    isArmsDealer ? 'SALES_B2C' : 'SALES_B2B'
  );
  const [buyerName, setBuyerName] = useState('');
  const [buyerGstin, setBuyerGstin] = useState('');
  const [buyerAddress, setBuyerAddress] = useState('');
  const [buyerPhone, setBuyerPhone] = useState('');
  const [buyerStateCode, setBuyerStateCode] = useState(shop?.stateCode ?? '15');

  // Buyer Arms License & Compliance Details (Arms Rules, 2016)
  const [buyerArmsLicenseNo, setBuyerArmsLicenseNo] = useState('');
  const [buyerUin, setBuyerUin] = useState('');
  const [licenseValidUpto, setLicenseValidUpto] = useState('');
  const [idProofType, setIdProofType] = useState('');
  const [idProofNumber, setIdProofNumber] = useState('');
  const [nocPermitNo, setNocPermitNo] = useState('');

  const [notes, setNotes] = useState(
    isArmsDealer
      ? 'Sold under valid Arms License / ID verification as per Arms Rules, 2016. Goods once sold will not be taken back.'
      : 'Goods once sold will not be taken back. Payment due within 15 days.'
  );
  const [items, setItems] = useState<InvoiceLineItem[]>(() => [
    createEmptyItem(shop?.registrationType === 'COMPOSITION'),
  ]);
  const [focusedItemId, setFocusedItemId] = useState<string | null>(null);
  const [autoMatchedRowId, setAutoMatchedRowId] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState('');
  const [savedStatus, setSavedStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [saving, setSaving] = useState(false);
  const [paperSize, setPaperSize] = useState<'A4' | 'A5'>('A4');
  const manualOverridesRef = useRef<
    Record<string, { hsn?: boolean; rate?: boolean; unit?: boolean }>
  >({});
  const priceSourceRef = useRef<Record<string, 'mrp' | 'rate'>>({});

  const applyCustomPrefix = (nextRaw: string) => {
    const cleaned = normalizeCustomPrefix(nextRaw);
    setCustomPrefix(cleaned);
    if (shop?.id) {
      try {
        if (cleaned) {
          localStorage.setItem(SHOP_PREFIX_STORAGE_KEY(shop.id), cleaned);
        } else {
          localStorage.removeItem(SHOP_PREFIX_STORAGE_KEY(shop.id));
        }
      } catch {
        // ignore
      }
    }
    const effective = cleaned || detectStoredShopPrefix(shopInvoices) || autoShopPrefix;
    manualInvoiceNoRef.current = false;
    setInvoiceNo(buildSuggestedInvoiceNo(effective, currentFyShort, shopInvoices));
    setEditingPrefix(false);
  };

  const loadExistingInvoice = (invId: string) => {
    const found = shopInvoices.find((i) => i.id === invId);
    if (!found) return;
    manualInvoiceNoRef.current = true;
    setJustSavedInvoiceNo(null);
    setInvoiceNo(found.invoiceNo);
    setDate(found.date);
    setSupplyMode(found.category === 'SALES_B2C' ? 'SALES_B2C' : 'SALES_B2B');
    setBuyerName(found.partyName);
    setBuyerGstin(found.partyGstin);
    setBuyerAddress(found.partyAddress ?? '');
    setBuyerPhone(found.partyPhone ?? '');
    setBuyerStateCode(found.partyStateCode);
    setBuyerArmsLicenseNo(found.armsBuyerDetails?.armsLicenseNo ?? '');
    setBuyerUin(found.armsBuyerDetails?.uin ?? '');
    setLicenseValidUpto(found.armsBuyerDetails?.licenseValidUpto ?? '');
    setIdProofType(found.armsBuyerDetails?.idProofType ?? '');
    setIdProofNumber(found.armsBuyerDetails?.idProofNumber ?? '');
    setNocPermitNo(found.armsBuyerDetails?.nocPermitNo ?? '');
    setNotes(found.notes || '');
    manualOverridesRef.current = {};
    priceSourceRef.current = {};
    if (found.lineItems && found.lineItems.length > 0) {
      const hydrated = found.lineItems.map((li) => {
        const hasStoredMrp = li.mrp !== undefined && li.mrp > 0;
        priceSourceRef.current[li.id] = hasStoredMrp ? 'mrp' : 'rate';
        return {
          ...li,
          mrp: hasStoredMrp
            ? li.mrp
            : li.ratePerUnit > 0
              ? calcMrpFromBaseRate(li.ratePerUnit, li.gstRate, isComposition)
              : undefined,
        };
      });
      setItems(hydrated);
    } else {
      priceSourceRef.current['loaded-1'] = 'rate';
      setItems([
        {
          id: 'loaded-1',
          description: found.description,
          hsnSac: found.hsnCode,
          quantity: 1,
          unit: 'Unit',
          mrp:
            found.taxableValue > 0
              ? calcMrpFromBaseRate(found.taxableValue, found.gstRate, isComposition)
              : undefined,
          ratePerUnit: found.taxableValue,
          taxableValue: found.taxableValue,
          gstRate: found.gstRate,
        },
      ]);
    }
    setSavedMessage(`Loaded invoice ${found.invoiceNo} into editor.`);
  };

  const updateItem = (
    id: string,
    patch: Partial<InvoiceLineItem>,
    isManualField = true
  ) => {
    const effectivePatch: Partial<InvoiceLineItem> = { ...patch };

    if (isManualField) {
      const current = manualOverridesRef.current[id] ?? {};
      if (effectivePatch.hsnSac !== undefined) {
        current.hsn = Boolean(effectivePatch.hsnSac.trim());
        // Auto-default Arms HSN codes (9302 -> 40%, 9303/9304/9306 -> 18%),
        // or general catalog HSN codes if GST % hasn't been manually locked.
        if (!isComposition && effectivePatch.gstRate === undefined) {
          const armsDefaultRate = getArmsDefaultGstRateForHsn(effectivePatch.hsnSac);
          if (armsDefaultRate !== null) {
            effectivePatch.gstRate = armsDefaultRate;
            current.rate = false;
          } else if (!current.rate) {
            const catalogRate = getDefaultGstRateForHsn(effectivePatch.hsnSac);
            if (catalogRate !== null) {
              effectivePatch.gstRate = catalogRate;
            }
          }
        }
      }
      if (effectivePatch.gstRate !== undefined) current.rate = true;
      if (effectivePatch.unit !== undefined) {
        current.unit = Boolean(effectivePatch.unit.trim());
      }
      manualOverridesRef.current[id] = current;
    }

    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const next = { ...item, ...effectivePatch };
        if (
          effectivePatch.gstRate !== undefined &&
          effectivePatch.ratePerUnit === undefined &&
          effectivePatch.mrp === undefined
        ) {
          const effectiveRate = isComposition ? 0 : next.gstRate;
          const source =
            priceSourceRef.current[id] ??
            (item.mrp !== undefined && item.mrp > 0 ? 'mrp' : 'rate');
          if (source === 'mrp' && next.mrp !== undefined && next.mrp > 0) {
            next.ratePerUnit = calcBaseRateFromMrp(
              next.mrp,
              effectiveRate,
              isComposition
            );
          } else if (source === 'rate' && next.ratePerUnit > 0) {
            next.mrp = calcMrpFromBaseRate(
              next.ratePerUnit,
              effectiveRate,
              isComposition
            );
          }
        }
        next.taxableValue = round2(
          (Number(next.quantity) || 0) * (Number(next.ratePerUnit) || 0)
        );
        return next;
      })
    );
  };

  const handleMrpChange = (id: string, rawValue: string) => {
    priceSourceRef.current[id] = 'mrp';
    if (rawValue.trim() === '') {
      updateItem(id, { mrp: undefined, ratePerUnit: 0 }, false);
      return;
    }
    const parsed = Number(rawValue);
    if (!Number.isFinite(parsed) || parsed < 0) return;

    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const effectiveRate = isComposition ? 0 : item.gstRate;
        const ratePerUnit = calcBaseRateFromMrp(
          parsed,
          effectiveRate,
          isComposition
        );
        return {
          ...item,
          mrp: parsed,
          ratePerUnit,
          taxableValue: round2((Number(item.quantity) || 0) * ratePerUnit),
        };
      })
    );
  };

  const handleRateChange = (id: string, rawValue: string) => {
    priceSourceRef.current[id] = 'rate';
    if (rawValue.trim() === '') {
      updateItem(id, { ratePerUnit: 0, mrp: undefined }, false);
      return;
    }
    const parsed = Number(rawValue);
    if (!Number.isFinite(parsed) || parsed < 0) return;

    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const effectiveRate = isComposition ? 0 : item.gstRate;
        const mrp =
          parsed > 0
            ? calcMrpFromBaseRate(parsed, effectiveRate, isComposition)
            : undefined;
        return {
          ...item,
          ratePerUnit: parsed,
          mrp,
          taxableValue: round2((Number(item.quantity) || 0) * parsed),
        };
      })
    );
  };

  const handleDescriptionChange = (id: string, value: string) => {
    const overrides = manualOverridesRef.current[id] ?? {};
    const match = matchHsnAndRateForItem(value, shopInvoices, isArmsDealer);
    const patch: Partial<InvoiceLineItem> = { description: value };

    if (match) {
      if (!overrides.hsn) {
        patch.hsnSac = match.hsnSac;
      }
      if (!overrides.rate && shop?.registrationType !== 'COMPOSITION') {
        patch.gstRate = match.gstRate;
      }
      if (!overrides.unit && match.unit) {
        patch.unit = match.unit;
      }
      setAutoMatchedRowId(id);
    } else if (autoMatchedRowId === id) {
      setAutoMatchedRowId(null);
    }

    updateItem(id, patch, false);
  };

  const applySuggestionToRow = (id: string, suggestion: HsnMatchResult) => {
    manualOverridesRef.current[id] = {};
    updateItem(
      id,
      {
        description: suggestion.matchedLabel,
        hsnSac: suggestion.hsnSac,
        gstRate:
          shop?.registrationType === 'COMPOSITION' ? 0 : suggestion.gstRate,
        ...(suggestion.unit ? { unit: suggestion.unit } : {}),
      },
      false
    );
    setAutoMatchedRowId(id);
  };

  const activeFocusedItem = useMemo(
    () => items.find((i) => i.id === focusedItemId) ?? null,
    [items, focusedItemId]
  );

  const activeSuggestions = useMemo(() => {
    if (!activeFocusedItem) return [];
    return getItemSuggestions(
      activeFocusedItem.description,
      shopInvoices,
      8,
      isArmsDealer
    );
  }, [activeFocusedItem, shopInvoices, isArmsDealer]);

  const handleBuyerGstinChange = (val: string) => {
    const upper = val.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 15);
    setBuyerGstin(upper);
    if (upper.length >= 2) {
      const matched = getStateByCode(upper.slice(0, 2));
      if (matched) setBuyerStateCode(matched.code);
    }
  };

  const shopStateCode = shop?.stateCode ?? '15';
  const buyerState = getStateByCode(buyerStateCode) ?? {
    code: shopStateCode,
    name: shop?.stateName ?? 'Mizoram',
  };

  const aggregated = useMemo(() => {
    let totalTaxable = 0;
    let totalCgst = 0;
    let totalSgst = 0;
    let totalIgst = 0;

    for (const item of items) {
      totalTaxable = round2(totalTaxable + item.taxableValue);
      if (!isComposition) {
        const split = calculateTaxSplit(
          item.taxableValue,
          item.gstRate,
          shopStateCode,
          buyerStateCode
        );
        totalCgst = round2(totalCgst + split.cgst);
        totalSgst = round2(totalSgst + split.sgst);
        totalIgst = round2(totalIgst + split.igst);
      }
    }
    const totalTax = isComposition ? 0 : round2(totalCgst + totalSgst + totalIgst);
    const totalAmount = round2(totalTaxable + totalTax);
    const primaryRate = isComposition ? 0 : (items[0]?.gstRate ?? 18);
    const isInterState = buyerStateCode !== shopStateCode;

    return {
      totalTaxable,
      totalCgst,
      totalSgst,
      totalIgst,
      totalTax,
      totalAmount,
      primaryRate,
      isInterState,
    };
  }, [items, shopStateCode, buyerStateCode, isComposition]);

  if (!shop) {
    return (
      <div className="k9-surface p-10 text-center max-w-xl mx-auto mt-10">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          No Client Shop Selected
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-2">
          Select or create a client shop to generate printable GST Tax Invoices.
        </p>
        <button
          type="button"
          onClick={onGoToClients}
          className="mt-5 px-4 py-2 text-sm font-medium text-white bg-slate-900 dark:bg-teal-600 rounded-lg hover:bg-slate-800 dark:hover:bg-teal-500 cursor-pointer"
        >
          Manage Client Shops
        </button>
      </div>
    );
  }

  const effectiveCategory = isComposition ? 'SALES_B2C' : supplyMode;

  const armsBuyerDetailsPayload: ArmsBuyerDetails | undefined = useMemo(() => {
    if (!isArmsDealer) return undefined;
    const obj: ArmsBuyerDetails = {};
    if (buyerArmsLicenseNo.trim()) obj.armsLicenseNo = buyerArmsLicenseNo.trim();
    if (buyerUin.trim()) obj.uin = buyerUin.trim().toUpperCase();
    if (licenseValidUpto.trim()) obj.licenseValidUpto = licenseValidUpto.trim();
    if (idProofType.trim()) obj.idProofType = idProofType.trim();
    if (idProofNumber.trim()) obj.idProofNumber = idProofNumber.trim();
    if (nocPermitNo.trim()) obj.nocPermitNo = nocPermitNo.trim();
    return Object.keys(obj).length > 0 ? obj : undefined;
  }, [
    isArmsDealer,
    buyerArmsLicenseNo,
    buyerUin,
    licenseValidUpto,
    idProofType,
    idProofNumber,
    nocPermitNo,
  ]);

  const previewInvoice: GstInvoice = {
    id: 'preview-draft',
    shopId: shop.id,
    category: effectiveCategory,
    invoiceNo: invoiceNo || 'DRAFT',
    date,
    partyName: buyerName.trim(),
    partyGstin: effectiveCategory === 'SALES_B2C' ? '' : buyerGstin,
    ...(buyerAddress.trim() ? { partyAddress: buyerAddress.trim() } : {}),
    ...(buyerPhone.trim() ? { partyPhone: buyerPhone.trim() } : {}),
    partyStateCode: buyerState.code,
    partyStateName: buyerState.name,
    hsnCode: items[0]?.hsnSac || '9997',
    description: items
      .map((i) =>
        [
          i.description,
          i.boreCaliber ? `(${i.boreCaliber})` : '',
          i.weaponSerialNo ? `[S/N: ${i.weaponSerialNo}]` : '',
        ]
          .filter(Boolean)
          .join(' ')
      )
      .join(', '),
    taxableValue: aggregated.totalTaxable,
    gstRate: aggregated.primaryRate,
    isInterState: aggregated.isInterState,
    cgst: aggregated.totalCgst,
    sgst: aggregated.totalSgst,
    igst: aggregated.totalIgst,
    totalTax: aggregated.totalTax,
    totalAmount: aggregated.totalAmount,
    lineItems: isComposition
      ? items.map((item) => ({ ...item, gstRate: 0 }))
      : items,
    ...(armsBuyerDetailsPayload ? { armsBuyerDetails: armsBuyerDetailsPayload } : {}),
    notes,
    createdAt: new Date().toISOString(),
  };

  const resetForNewInvoice = (justSavedNo?: string, customNotice?: string) => {
    const nextNo = generateNextInvoiceNo(
      justSavedNo ?? invoiceNo,
      shopInvoices,
      activeShopPrefix,
      currentFyShort,
      justSavedNo
    );
    manualInvoiceNoRef.current = false;
    setJustSavedInvoiceNo(null);
    setInvoiceNo(nextNo);
    setDate(new Date().toISOString().slice(0, 10));
    setBuyerName('');
    setBuyerGstin('');
    setBuyerAddress('');
    setBuyerPhone('');
    setBuyerStateCode(shop?.stateCode ?? '15');
    setBuyerArmsLicenseNo('');
    setBuyerUin('');
    setLicenseValidUpto('');
    setIdProofType('');
    setIdProofNumber('');
    setNocPermitNo('');
    setItems([createEmptyItem(isComposition)]);
    setFocusedItemId(null);
    setAutoMatchedRowId(null);
    manualOverridesRef.current = {};
    priceSourceRef.current = {};
    setSavedStatus(customNotice ? 'success' : 'idle');
    setSavedMessage(customNotice ?? `New blank invoice (${nextNo}) is ready.`);
  };

  const handleSaveLedger = async (options?: { startNewAfterSave?: boolean }) => {
    setSavedMessage('');
    setSavedStatus('idle');
    const cleanInvNo = invoiceNo.trim();
    if (!cleanInvNo) {
      setSavedStatus('error');
      setSavedMessage('Please enter an Invoice Number before saving.');
      return;
    }
    if (isDuplicateInvoiceNo) {
      setSavedStatus('error');
      setSavedMessage(
        `Invoice No "${cleanInvNo}" is already saved for ${shop.shopName}. Click "New Invoice" to create the next bill instead of saving a duplicate.`
      );
      return;
    }
    if (!isComposition && supplyMode === 'SALES_B2B') {
      const check = validateGstin(buyerGstin);
      if (!check.valid) {
        setSavedStatus('error');
        setSavedMessage(`Cannot save B2B invoice: ${check.error}`);
        return;
      }
    }
    if (aggregated.totalTaxable <= 0) {
      setSavedStatus('error');
      setSavedMessage('Total Taxable Value must be greater than ₹0.');
      return;
    }
    const { id: _id, createdAt: _createdAt, ...payload } = previewInvoice;
    setSaving(true);
    try {
      const saved = await onSaveToSalesLedger(payload);
      const savedNo = previewInvoice.invoiceNo.trim();
      savedSessionNosRef.current.add(savedNo.toUpperCase());
      let successMsg: string;
      if (saved?.pendingOfflineSync) {
        successMsg = `Saved ${savedNo} offline on this device. It will sync to the Consultant Portal automatically when back online.`;
      } else if (clientMode) {
        successMsg = `Saved ${savedNo} and synced live to Consultant Portal & GST Return Dashboard.`;
      } else {
        successMsg = `Saved ${savedNo} to ${shop.shopName} Sales Ledger.`;
      }

      if (options?.startNewAfterSave) {
        const nextNo = generateNextInvoiceNo(
          savedNo,
          shopInvoices,
          activeShopPrefix,
          currentFyShort,
          savedNo
        );
        resetForNewInvoice(savedNo, `${successMsg} Ready for new invoice (${nextNo}).`);
      } else {
        manualInvoiceNoRef.current = true;
        setJustSavedInvoiceNo(savedNo);
        setSavedStatus('success');
        setSavedMessage(
          `${successMsg} You can Download PDF / Print or click "New Invoice" for the next bill.`
        );
      }
    } catch (err) {
      setSavedStatus('error');
      setSavedMessage(
        err instanceof Error
          ? err.message
          : 'Could not save invoice. Please try again.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Toolbar */}
      <div className="no-print flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {isComposition
              ? 'Printable Bill of Supply Generator'
              : isArmsDealer
                ? 'Arms & Ammunition GST Invoice Generator'
                : 'Printable GST Invoice Generator'}
          </h1>
          <div className="mt-1 text-xs text-slate-600 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>
              {shop.shopName} · <span className="font-mono">{shop.gstin}</span> ·{' '}
              {shop.stateName} ({shop.stateCode}) ·{' '}
              {isComposition ? 'Composition Scheme (1%)' : 'Regular GST'}
            </span>
            {isArmsDealer && (
              <span className="px-2 py-0.5 text-[11px] font-semibold bg-slate-900 dark:bg-teal-600 text-white rounded">
                Arms Dealer Mode
                {shop.armsLicenseNumber ? ` · Lic: ${shop.armsLicenseNumber}` : ''}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {shopInvoices.length > 0 && (
            <select
              defaultValue=""
              onChange={(e) => e.target.value && loadExistingInvoice(e.target.value)}
              className="w-full sm:w-auto max-w-full px-3 py-2 text-xs font-medium bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              <option value="" disabled>
                Load Existing Sales Invoice...
              </option>
              {shopInvoices.map((inv) => (
                <option key={inv.id} value={inv.id}>
                  {inv.invoiceNo} · {inv.partyName} ({formatINR(inv.totalAmount)})
                  {inv.pendingOfflineSync ? ' [Offline]' : ''}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => resetForNewInvoice()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FilePlus2 className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
            New Invoice
          </button>

          <button
            type="button"
            disabled={saving || isDuplicateInvoiceNo}
            onClick={() => void handleSaveLedger()}
            title={
              isDuplicateInvoiceNo
                ? 'This Invoice No is already saved. Click New Invoice to create another bill.'
                : undefined
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-55 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            {saving
              ? 'Saving...'
              : isJustSavedCurrent
                ? clientMode
                  ? 'Saved to Portal ✓'
                  : 'Saved ✓'
                : isDuplicateInvoiceNo
                  ? 'Already Saved'
                  : clientMode
                    ? isOnline
                      ? 'Save & Sync to Portal'
                      : 'Save Offline (Sync Later)'
                    : 'Save to Sales Ledger'}
          </button>

          <FigureRoundOffControl id="invoice-round-off-select" />

          <div className="inline-flex items-center rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800/90 p-0.5 text-xs shrink-0">
            <button
              type="button"
              onClick={() => setPaperSize('A4')}
              className={`px-2 py-1 rounded font-semibold cursor-pointer ${
                paperSize === 'A4'
                  ? 'bg-slate-900 dark:bg-teal-600 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              A4
            </button>
            <button
              type="button"
              onClick={() => setPaperSize('A5')}
              className={`px-2 py-1 rounded font-semibold cursor-pointer ${
                paperSize === 'A5'
                  ? 'bg-slate-900 dark:bg-teal-600 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              A5
            </button>
          </div>

          <button
            type="button"
            onClick={() => exportTaxInvoicePdf(shop, previewInvoice, paperSize)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Download PDF ({paperSize})
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 dark:bg-teal-600 rounded-md hover:bg-slate-800 dark:hover:bg-teal-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            {isComposition ? `Print Bill (${paperSize})` : `Print Invoice (${paperSize})`}
          </button>
        </div>
      </div>

      {clientMode && (
        <div className="no-print k9-surface px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start sm:items-center gap-2.5 text-xs">
            {!isOnline ? (
              <CloudOff className="w-4 h-4 text-amber-600 shrink-0 mt-0.5 sm:mt-0" />
            ) : (
              <RefreshCw
                className={`w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5 sm:mt-0 ${
                  syncingOffline ? 'animate-spin' : ''
                }`}
              />
            )}
            <div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                {!isOnline
                  ? 'Working Offline — Invoices Saved Locally on This Device'
                  : pendingOfflineCount > 0
                    ? `${pendingOfflineCount} Offline ${
                        pendingOfflineCount === 1 ? 'Invoice' : 'Invoices'
                      } Ready to Sync`
                    : `Connected Live to Consultant Portal (${shopInvoices.length} ${
                        shopInvoices.length === 1 ? 'Invoice' : 'Invoices'
                      })`}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Export your invoice data anytime (even offline) to share with your GST consultant.
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isOnline && pendingOfflineCount > 0 && onSyncOfflineNow && (
              <button
                type="button"
                disabled={syncingOffline}
                onClick={async () => {
                  const res = await onSyncOfflineNow();
                  setSavedMessage(
                    res.synced > 0
                      ? `Synced ${res.synced} offline ${
                          res.synced === 1 ? 'invoice' : 'invoices'
                        } to Consultant Portal.`
                      : 'No pending offline invoices left.'
                  );
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${syncingOffline ? 'animate-spin' : ''}`}
                />
                {syncingOffline ? 'Syncing...' : `Sync Now (${pendingOfflineCount})`}
              </button>
            )}

            <button
              type="button"
              disabled={shopInvoices.length === 0}
              onClick={() => downloadClientOfflineJson(clientEmail, shop, shopInvoices)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800/50 disabled:opacity-45 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export Offline JSON ({shopInvoices.length})
            </button>

            <button
              type="button"
              disabled={shopInvoices.length === 0}
              onClick={() => downloadClientOfflineExcel(shop, shopInvoices)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800/50 disabled:opacity-45 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Export Excel
            </button>
          </div>
        </div>
      )}

      {isComposition && (
        <div className="no-print text-xs font-medium px-4 py-2.5 rounded-md border bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/80 text-amber-900 dark:text-amber-200">
          Composition Taxable Person, not eligible to collect tax on supplies — GST % fields are hidden and bill format is set to Bill of Supply.
        </div>
      )}

      {savedMessage && (
        <div
          className={`no-print text-xs font-medium px-4 py-2.5 rounded-md border ${
            savedStatus === 'error'
              ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800/80 text-red-800 dark:text-rose-200'
              : savedStatus === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/80 text-emerald-900 dark:text-emerald-200'
                : 'bg-slate-50 dark:bg-slate-800/60 border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200'
          }`}
        >
          {savedMessage}
        </div>
      )}

      {/* Builder Controls */}
      <div className="no-print k9-surface p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {isComposition
              ? 'Bill of Supply Details & Line Items'
              : 'Invoice Details & Line Items'}
          </h2>
          {!isComposition && (
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
              <button
                type="button"
                onClick={() => setSupplyMode('SALES_B2B')}
                className={`px-3 py-1 text-xs font-semibold rounded cursor-pointer ${
                  supplyMode === 'SALES_B2B'
                    ? 'bg-slate-900 dark:bg-teal-600 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                B2B Tax Invoice
              </button>
              <button
                type="button"
                onClick={() => {
                  setSupplyMode('SALES_B2C');
                  setBuyerGstin('');
                }}
                className={`px-3 py-1 text-xs font-semibold rounded cursor-pointer ${
                  supplyMode === 'SALES_B2C'
                    ? 'bg-slate-900 dark:bg-teal-600 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                B2C Retail Invoice
              </button>
            </div>
          )}
        </div>

        <div
          className={`grid grid-cols-1 sm:grid-cols-2 ${
            isComposition ? 'lg:grid-cols-4' : 'lg:grid-cols-5'
          } gap-3`}
        >
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                {isComposition ? 'Bill No' : 'Invoice No'}
              </label>
              <button
                type="button"
                onClick={() => {
                  setPrefixDraft(activeShopPrefix);
                  setEditingPrefix((prev) => !prev);
                }}
                className="text-[11px] font-mono text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                title="Customize shop initials / invoice prefix"
              >
                Prefix: {activeShopPrefix}
              </button>
            </div>
            <input
              type="text"
              value={invoiceNo}
              onChange={(e) => {
                manualInvoiceNoRef.current = true;
                setJustSavedInvoiceNo(null);
                setInvoiceNo(e.target.value);
              }}
              className={`w-full px-2.5 py-1.5 text-xs font-mono border rounded-md ${
                isDuplicateInvoiceNo && !isJustSavedCurrent
                  ? 'border-amber-400 dark:border-amber-600'
                  : 'border-slate-300 dark:border-slate-700'
              }`}
            />
            {isJustSavedCurrent ? (
              <div className="mt-1 text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                Saved — click New Invoice for next bill
              </div>
            ) : isDuplicateInvoiceNo ? (
              <div className="mt-1 text-[10px] font-medium text-amber-700 dark:text-amber-400">
                Invoice No already saved (change number or click New Invoice)
              </div>
            ) : null}
            {editingPrefix && (
              <div className="mt-1.5 flex items-center gap-1.5">
                <input
                  type="text"
                  maxLength={12}
                  value={prefixDraft}
                  onChange={(e) => setPrefixDraft(normalizeCustomPrefix(e.target.value))}
                  placeholder={autoShopPrefix}
                  className="w-24 px-2 py-1 text-[11px] font-mono uppercase border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800"
                />
                <button
                  type="button"
                  onClick={() => applyCustomPrefix(prefixDraft)}
                  className="px-2 py-1 text-[11px] font-semibold text-white bg-teal-600 rounded hover:bg-teal-700 cursor-pointer"
                >
                  Apply
                </button>
                {customPrefix && (
                  <button
                    type="button"
                    onClick={() => applyCustomPrefix('')}
                    className="px-1.5 py-1 text-[11px] text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                  >
                    Auto
                  </button>
                )}
              </div>
            )}
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              {isComposition ? 'Bill Date' : 'Invoice Date'}
            </label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 dark:border-slate-700 rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Buyer / Customer Name
            </label>
            <input
              type="text"
              value={buyerName}
              onChange={(e) => setBuyerName(e.target.value)}
              placeholder={isArmsDealer ? 'License Holder / Buyer Name' : 'Buyer Name'}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-md"
            />
          </div>
          {!isComposition && (
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Buyer GSTIN
              </label>
              <input
                type="text"
                disabled={supplyMode === 'SALES_B2C'}
                value={buyerGstin}
                onChange={(e) => handleBuyerGstinChange(e.target.value)}
                placeholder={supplyMode === 'SALES_B2C' ? 'Unregistered' : '15-char GSTIN'}
                className="w-full px-2.5 py-1.5 text-xs font-mono uppercase border border-slate-300 dark:border-slate-700 rounded-md disabled:bg-slate-100 dark:disabled:bg-slate-800/60"
              />
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Place of Supply
            </label>
            <select
              value={buyerStateCode}
              onChange={(e) => setBuyerStateCode(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-md cursor-pointer"
            >
              {INDIAN_STATES.map((st) => (
                <option key={st.code} value={st.code}>
                  {st.code} — {st.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Buyer Address, Phone & Arms Compliance Section */}
        {isArmsDealer && (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-800/60 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Buyer License &amp; Compliance Details (Arms Rules, 2016)
              </h3>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Printed on Tax Invoice for Police / NDAL-ALIS record
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Buyer Address
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={buyerAddress}
                  onChange={(e) => setBuyerAddress(e.target.value)}
                  placeholder="House No, Locality / Veng, District, State"
                  className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Buyer Phone
                </label>
                <input
                  type="text"
                  maxLength={32}
                  value={buyerPhone}
                  onChange={(e) => setBuyerPhone(e.target.value)}
                  placeholder="+91 94361 ..."
                  className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Buyer Arms License No.
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={buyerArmsLicenseNo}
                  onChange={(e) => setBuyerArmsLicenseNo(e.target.value)}
                  placeholder="e.g. DM/AZL/2023/114"
                  className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  UIN (18 Digits){' '}
                  <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                    ({buyerUin.length}/18)
                  </span>
                </label>
                <input
                  type="text"
                  maxLength={18}
                  value={buyerUin}
                  onChange={(e) =>
                    setBuyerUin(
                      e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 18)
                    )
                  }
                  placeholder="18-digit NDAL UIN"
                  className="w-full px-2.5 py-1.5 text-xs font-mono uppercase bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  License Valid Upto
                </label>
                <input
                  type="date"
                  value={licenseValidUpto}
                  onChange={(e) => setLicenseValidUpto(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  ID Proof (0.177 Air Guns / Secondary)
                </label>
                <div className="flex gap-1.5">
                  <select
                    value={idProofType}
                    onChange={(e) => setIdProofType(e.target.value)}
                    className="w-28 shrink-0 px-2 py-1.5 text-xs bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md cursor-pointer"
                  >
                    <option value="">ID Type</option>
                    <option value="Aadhaar">Aadhaar</option>
                    <option value="Voter ID">Voter ID</option>
                    <option value="Passport">Passport</option>
                    <option value="Driving Lic">Driving Lic</option>
                    <option value="PAN">PAN</option>
                  </select>
                  <input
                    type="text"
                    maxLength={64}
                    value={idProofNumber}
                    onChange={(e) => setIdProofNumber(e.target.value)}
                    placeholder="ID Number"
                    className="w-full min-w-0 px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  NOC / Transport Permit No. (Optional)
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={nocPermitNo}
                  onChange={(e) => setNocPermitNo(e.target.value)}
                  placeholder="Out-of-district/state NOC"
                  className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md"
                />
              </div>
            </div>
          </div>
        )}

        {/* Quick Arms Category / HSN Presets */}
        {isArmsDealer && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-slate-600 dark:text-slate-400">Quick Arms HSN:</span>
            {[
              { label: 'Revolver / Pistol', hsn: '9302', bore: '.32', rate: 40 as GstRate },
              { label: '12 Bore / Rifle / Shotgun', hsn: '9303', bore: '12 Bore', rate: 18 as GstRate },
              { label: '.177 Air Gun / Rifle', hsn: '9304', bore: '.177', rate: 18 as GstRate },
              { label: 'Ammunition / Cartridges', hsn: '9306', bore: '', rate: 18 as GstRate },
            ].map((preset) => (
              <button
                key={preset.hsn}
                type="button"
                onClick={() => {
                  const targetId = focusedItemId || items[items.length - 1]?.id;
                  if (!targetId) return;
                  manualOverridesRef.current[targetId] = {};
                  updateItem(
                    targetId,
                    {
                      description: preset.label,
                      hsnSac: preset.hsn,
                      boreCaliber: preset.bore,
                      unit: preset.hsn === '9306' ? 'Box' : 'Nos',
                      gstRate: isComposition ? 0 : preset.rate,
                    },
                    false
                  );
                }}
                className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800/90 hover:border-teal-700 hover:bg-teal-50/40 dark:hover:bg-teal-950/40 text-slate-800 dark:text-slate-200 cursor-pointer"
              >
                <span className="font-mono font-semibold text-teal-800 dark:text-teal-300">{preset.hsn}</span>{' '}
                · {preset.label}{' '}
                {!isComposition && (
                  <span className="font-mono text-slate-500 dark:text-slate-400">({preset.rate}%)</span>
                )}
              </button>
            ))}
          </div>
        )}

        {/* Editable Line Items */}
        <div className="overflow-x-auto max-w-full border border-slate-200 dark:border-slate-800 rounded-md">
          <table className={`w-full ${isArmsDealer ? 'min-w-[980px]' : 'min-w-[780px]'} text-xs`}>
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-3 py-2 text-left font-semibold">
                  {isArmsDealer ? 'Category / Make & Model' : 'Item Description'}{' '}
                  <span className="font-normal text-teal-700 dark:text-teal-400">
                    (Auto-fills HSN &amp; GST %)
                  </span>
                </th>
                {isArmsDealer && (
                  <>
                    <th className="px-2.5 py-2 text-left font-semibold w-28">
                      Bore / Caliber
                    </th>
                    <th className="px-2.5 py-2 text-left font-semibold w-36">
                      Weapon Serial No.
                    </th>
                  </>
                )}
                <th className="px-3 py-2 text-left font-semibold w-28">HSN/SAC</th>
                <th className="px-3 py-2 text-right font-semibold w-20">Qty</th>
                <th className="px-3 py-2 text-left font-semibold w-20">Unit</th>
                <th className="px-3 py-2 text-right font-semibold w-28">
                  MRP (₹)
                  {!isComposition && (
                    <span className="block text-[10px] font-normal text-teal-700 dark:text-teal-400">
                      Incl. GST
                    </span>
                  )}
                </th>
                {!isComposition && (
                  <th className="px-3 py-2 text-center font-semibold w-24">GST %</th>
                )}
                <th className="px-3 py-2 text-right font-semibold w-28">
                  Rate (₹)
                  {!isComposition && (
                    <span className="block text-[10px] font-normal text-slate-500 dark:text-slate-400">
                      Auto ex-GST
                    </span>
                  )}
                </th>
                <th className="px-3 py-2 text-right font-semibold w-28">
                  {isComposition ? 'Amount (₹)' : 'Taxable (₹)'}
                </th>
                <th className="px-3 py-2 w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {items.map((item) => (
                <tr key={item.id}>
                  <td className="px-2 py-1.5">
                    <input
                      type="text"
                      value={item.description}
                      onFocus={() => setFocusedItemId(item.id)}
                      onBlur={() =>
                        window.setTimeout(() => {
                          setFocusedItemId((curr) => (curr === item.id ? null : curr));
                        }, 160)
                      }
                      onChange={(e) =>
                        handleDescriptionChange(item.id, e.target.value)
                      }
                      placeholder={
                        isArmsDealer
                          ? 'e.g. IOF .32 Revolver, 12 Bore DBBL, .177 Air Rifle...'
                          : 'Type item name (auto-fills HSN & GST %)...'
                      }
                      className="w-full px-2 py-1 border border-slate-200 dark:border-slate-800 rounded text-xs focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                    />
                  </td>
                  {isArmsDealer && (
                    <>
                      <td className="px-2 py-1.5">
                        <input
                          type="text"
                          maxLength={40}
                          value={item.boreCaliber ?? ''}
                          onChange={(e) =>
                            updateItem(
                              item.id,
                              { boreCaliber: e.target.value },
                              false
                            )
                          }
                          placeholder=".32 / 12 Bore"
                          className="w-full px-2 py-1 border border-slate-200 dark:border-slate-800 rounded text-xs font-mono"
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          type="text"
                          maxLength={80}
                          value={item.weaponSerialNo ?? ''}
                          onChange={(e) =>
                            updateItem(
                              item.id,
                              { weaponSerialNo: e.target.value },
                              false
                            )
                          }
                          placeholder="e.g. FG-48219"
                          className="w-full px-2 py-1 border border-slate-200 dark:border-slate-800 rounded text-xs font-mono"
                        />
                      </td>
                    </>
                  )}
                  <td className="px-2 py-1.5">
                    <div className="relative flex items-center">
                      <input
                        type="text"
                        value={item.hsnSac}
                        onChange={(e) => updateItem(item.id, { hsnSac: e.target.value })}
                        placeholder={isArmsDealer ? '9302/9303' : 'Auto'}
                        className="w-full px-2 py-1 border border-slate-200 dark:border-slate-800 rounded text-xs font-mono"
                      />
                      {autoMatchedRowId === item.id && item.hsnSac && (
                        <span
                          title="Auto-filled from item description"
                          className="ml-1 text-[10px] font-semibold text-teal-700 dark:text-teal-400 bg-teal-50 dark:bg-teal-950/40 px-1 rounded shrink-0"
                        >
                          Auto
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      type="number"
                      min="1"
                      value={item.quantity}
                      onChange={(e) =>
                        updateItem(item.id, { quantity: Number(e.target.value) || 0 })
                      }
                      className="w-full px-2 py-1 border border-slate-200 dark:border-slate-800 rounded text-xs font-mono text-right"
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      type="text"
                      value={item.unit}
                      onChange={(e) => updateItem(item.id, { unit: e.target.value })}
                      className="w-full px-2 py-1 border border-slate-200 dark:border-slate-800 rounded text-xs"
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={item.mrp ?? ''}
                      onChange={(e) => handleMrpChange(item.id, e.target.value)}
                      placeholder="MRP"
                      title="Enter MRP (inclusive of GST) to auto-fill base Rate"
                      className="w-full px-2 py-1 border border-teal-200 dark:border-teal-800/80 bg-teal-50/30 dark:bg-teal-950/30 rounded text-xs font-mono text-right focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                    />
                  </td>
                  {!isComposition && (
                    <td className="px-2 py-1.5">
                      <select
                        value={item.gstRate}
                        onChange={(e) =>
                          updateItem(item.id, {
                            gstRate: Number(e.target.value) as GstRate,
                          })
                        }
                        className="w-full px-1.5 py-1 border border-slate-200 dark:border-slate-800 rounded text-xs font-mono cursor-pointer"
                      >
                        {RATES.map((r) => (
                          <option key={r} value={r}>
                            {r}%
                          </option>
                        ))}
                      </select>
                    </td>
                  )}
                  <td className="px-2 py-1.5">
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={item.ratePerUnit}
                      onChange={(e) => handleRateChange(item.id, e.target.value)}
                      title="Base Rate (auto-filled from MRP, or edit manually)"
                      className="w-full px-2 py-1 border border-slate-200 dark:border-slate-800 rounded text-xs font-mono text-right"
                    />
                  </td>
                  <td className="px-3 py-1.5 text-right font-mono tabular-nums font-medium">
                    {formatINR(item.taxableValue)}
                  </td>
                  <td className="px-2 py-1.5 text-center">
                    <button
                      type="button"
                      disabled={items.length <= 1}
                      onClick={() => {
                        delete manualOverridesRef.current[item.id];
                        delete priceSourceRef.current[item.id];
                        setItems((prev) => prev.filter((i) => i.id !== item.id));
                      }}
                      className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-rose-400 disabled:opacity-30 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Smart HSN/SAC & Rate Quick-Pick Suggestions */}
        {activeFocusedItem && activeSuggestions.length > 0 && (
          <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-md px-3 py-2.5 space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
              <span>
                HSN/SAC &amp; GST Suggestions (click to fill row):
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {activeSuggestions.map((sug) => (
                <button
                  key={`${sug.matchedLabel}-${sug.hsnSac}-${sug.gstRate}`}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    applySuggestionToRow(activeFocusedItem.id, sug);
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-800 rounded hover:border-teal-600 hover:bg-teal-50/50 dark:hover:bg-teal-950/45 text-slate-800 dark:text-slate-200 transition-colors cursor-pointer"
                >
                  <span className="font-medium">{sug.matchedLabel}</span>
                  <span className="font-mono text-[11px] text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/40 px-1 rounded">
                    {sug.hsnSac}
                  </span>
                  {!isComposition && (
                    <span className="font-mono text-[11px] text-slate-600 dark:text-slate-400">
                      {sug.gstRate}%
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setItems((prev) => [...prev, createEmptyItem(isComposition)])}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Line Item
          </button>

          <div className="flex items-center gap-2 flex-1 max-w-md">
            <label className="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
              Terms:
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-md"
            />
          </div>
        </div>

        {/* Bottom Quick Save & New Invoice Bar */}
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="text-xs text-slate-600 dark:text-slate-400 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>
              Taxable:{' '}
              <strong className="font-mono text-slate-900 dark:text-slate-100">
                {formatINR(aggregated.totalTaxable)}
              </strong>
            </span>
            {!isComposition && (
              <span>
                GST:{' '}
                <strong className="font-mono text-slate-900 dark:text-slate-100">
                  {formatINR(aggregated.totalTax)}
                </strong>
              </span>
            )}
            <span>
              Grand Total:{' '}
              <strong className="font-mono text-sm text-teal-800 dark:text-teal-300">
                {formatINR(isComposition ? aggregated.totalTaxable : aggregated.totalAmount)}
              </strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={saving || isDuplicateInvoiceNo}
              onClick={() => void handleSaveLedger()}
              title={
                isDuplicateInvoiceNo
                  ? 'This Invoice No is already saved. Click New Blank Invoice to create another bill.'
                  : undefined
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-55 disabled:cursor-not-allowed transition-colors whitespace-nowrap cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {saving
                ? 'Saving...'
                : isJustSavedCurrent
                  ? clientMode
                    ? 'Saved to Portal ✓'
                    : 'Saved ✓'
                  : isDuplicateInvoiceNo
                    ? 'Already Saved'
                    : clientMode
                      ? isOnline
                        ? 'Save & Sync to Portal'
                        : 'Save Offline (Sync Later)'
                      : 'Save to Sales Ledger'}
            </button>

            <button
              type="button"
              disabled={saving || isDuplicateInvoiceNo}
              onClick={() => void handleSaveLedger({ startNewAfterSave: true })}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-teal-600 rounded-md hover:bg-slate-800 dark:hover:bg-teal-500 disabled:opacity-55 disabled:cursor-not-allowed transition-colors whitespace-nowrap cursor-pointer"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              Save &amp; New Invoice
            </button>

            <button
              type="button"
              disabled={saving}
              onClick={() => resetForNewInvoice()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              New Blank Invoice
            </button>
          </div>
        </div>

        {savedMessage && (
          <div
            className={`text-xs font-medium px-3 py-2 rounded-md border ${
              savedStatus === 'error'
                ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800/80 text-red-800 dark:text-rose-200'
                : savedStatus === 'success'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/80 text-emerald-900 dark:text-emerald-200'
                  : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            {savedMessage}
          </div>
        )}
      </div>

      {/* Live Printable A4/A5 Preview */}
      <div className="pb-10">
        <TaxInvoiceSheet shop={shop} invoice={previewInvoice} paperSize={paperSize} />
      </div>
    </div>
  );
}
