import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Clock,
  CloudOff,
  Download,
  Edit3,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  Lock,
  Package,
  Plus,
  Printer,
  ReceiptText,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  getArmsDefaultGstRateForHsn,
  getDefaultGstRateForHsn,
  getItemSuggestions,
  HsnMatchResult,
  matchHsnAndRateForItem,
} from '../data/hsnCatalog';
import {
  formatExactINR,
  formatGrandTotalINR,
  formatINR,
  getFigureRoundRuleLabel,
  getGrandTotalRoundOff,
  getStateByCode,
  INDIAN_STATES,
  validateGstin,
} from '../data/indianStates';
import {
  resolveSupplierDetails,
  SupplierDetailsConfig,
  writeLocalSupplierOverride,
} from '../data/supplierConfig';
import { useFigureRounding } from '../hooks/useFigureRounding';
import { useBackOverlay } from '../hooks/useMobileBackNavigation';
import {
  ArmsBuyerDetails,
  DEFAULT_GST_TAX_CONFIG,
  GstInvoice,
  GstRate,
  GstTaxConfig,
  InvoiceDocumentType,
  InvoiceLineItem,
  PharmacyStockItem,
  ShopClient,
} from '../types/gst';
import { exportTaxInvoicePdf } from '../utils/exports';
import {
  calculateLineItemFromMrp,
  calculateTaxSplit,
  getClientEditWindowStatus,
  getInvoiceDocumentType,
  getInvoiceSign,
  round2,
} from '../utils/gstCalculations';
import {
  downloadClientOfflineExcel,
  downloadClientOfflineJson,
} from '../utils/offlineExport';
import {
  findBatchMatch,
  findMatchingStockItemForLine,
  formatExpiryDisplay,
  getExpiryStatus,
  normalizeBatchNo,
  normalizeExpiryValue,
  normalizeItemNameKey,
} from '../utils/pharmacyUtils';
import { CashMemoTabView } from './CashMemoTabView';
import { FigureRoundOffControl } from './FigureRoundOffControl';
import { PurchaseStockImportPanel } from './PurchaseStockImportPanel';
import { TaxInvoiceSheet } from './TaxInvoiceSheet';
import { VoucherTabView } from './VoucherTabView';

interface InvoiceGeneratorViewProps {
  shop: ShopClient | null;
  invoices: GstInvoice[];
  pharmacyStock?: PharmacyStockItem[];
  gstTaxConfig?: GstTaxConfig;
  onUpdateShop?: (
    id: string,
    patch: Partial<Omit<ShopClient, 'id' | 'createdAt'>>
  ) => void;
  onSaveToSalesLedger: (
    invoice: Omit<GstInvoice, 'id' | 'createdAt'>
  ) => Promise<GstInvoice> | GstInvoice;
  onUpdateInvoice?: (
    id: string,
    patch: Partial<Omit<GstInvoice, 'id' | 'createdAt'>>
  ) => Promise<void> | void;
  onDeleteInvoice?: (id: string) => Promise<void> | void;
  currentUserUid?: string | null;
  onUpsertPharmacyStock?: (input: {
    id?: string;
    shopId: string;
    itemName: string;
    batchNo: string;
    expiryDate: string;
    hsnSac: string;
    gstRate: GstRate;
    unit: string;
    rateInclGst: number;
    stockQty: number;
    reorderLevel?: number;
  }) => Promise<PharmacyStockItem>;
  onDeletePharmacyStock?: (stockId: string) => Promise<void>;
  onBulkImportPharmacyStock?: (
    shopId: string,
    items: Array<{
      itemName: string;
      batchNo: string;
      expiryDate: string;
      hsnSac: string;
      gstRate: GstRate;
      unit: string;
      rateInclGst: number;
      addQty: number;
      reorderLevel?: number;
    }>
  ) => Promise<{ createdCount: number; restockedCount: number }>;
  onGoToClients: () => void;
  activeSubTab?: 'BILL' | 'STOCK' | 'CASH_MEMO' | 'VOUCHER';
  onSubTabChange?: (subTab: 'BILL' | 'STOCK' | 'CASH_MEMO' | 'VOUCHER') => void;
  clientMode?: boolean;
  clientEmail?: string;
  isOnline?: boolean;
  pendingOfflineCount?: number;
  syncingOffline?: boolean;
  onSyncOfflineNow?: () => Promise<{ synced: number; remaining: number }>;
}

const EXPIRY_MONTHS = [
  { value: '01', short: '01 (Jan)', compact: '01 Jan' },
  { value: '02', short: '02 (Feb)', compact: '02 Feb' },
  { value: '03', short: '03 (Mar)', compact: '03 Mar' },
  { value: '04', short: '04 (Apr)', compact: '04 Apr' },
  { value: '05', short: '05 (May)', compact: '05 May' },
  { value: '06', short: '06 (Jun)', compact: '06 Jun' },
  { value: '07', short: '07 (Jul)', compact: '07 Jul' },
  { value: '08', short: '08 (Aug)', compact: '08 Aug' },
  { value: '09', short: '09 (Sep)', compact: '09 Sep' },
  { value: '10', short: '10 (Oct)', compact: '10 Oct' },
  { value: '11', short: '11 (Nov)', compact: '11 Nov' },
  { value: '12', short: '12 (Dec)', compact: '12 Dec' },
];

function parseExpiryParts(raw?: string): { month: string; year: string } {
  const norm = normalizeExpiryValue(raw);
  const m = norm.match(/^(\d{4})-(\d{2})$/);
  if (!m) return { month: '', year: '' };
  return { year: m[1], month: m[2] };
}

function ExpiryDropdown({
  value,
  onChange,
  compact = false,
  toneClass = 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800/90',
}: {
  value: string;
  onChange: (nextVal: string) => void;
  compact?: boolean;
  toneClass?: string;
}) {
  const parsed = parseExpiryParts(value);
  const [draftMonth, setDraftMonth] = useState(parsed.month);
  const [draftYear, setDraftYear] = useState(parsed.year);
  const lastEmittedRef = useRef(value);

  useEffect(() => {
    if (value !== lastEmittedRef.current) {
      lastEmittedRef.current = value;
      const next = parseExpiryParts(value);
      setDraftMonth(next.month);
      setDraftYear(next.year);
    }
  }, [value]);

  const yearOptions = useMemo(() => {
    const baseYear = new Date().getFullYear();
    const set = new Set<string>();
    for (let y = baseYear - 1; y <= baseYear + 10; y += 1) {
      set.add(String(y));
    }
    if (draftYear) set.add(draftYear);
    if (parsed.year) set.add(parsed.year);
    return Array.from(set).sort();
  }, [draftYear, parsed.year]);

  const handleMonthSelect = (nextMonth: string) => {
    setDraftMonth(nextMonth);
    if (nextMonth && draftYear) {
      const nextVal = `${draftYear}-${nextMonth}`;
      lastEmittedRef.current = nextVal;
      onChange(nextVal);
    } else if (!nextMonth && value) {
      lastEmittedRef.current = '';
      onChange('');
    }
  };

  const handleYearSelect = (nextYear: string) => {
    setDraftYear(nextYear);
    if (draftMonth && nextYear) {
      const nextVal = `${nextYear}-${draftMonth}`;
      lastEmittedRef.current = nextVal;
      onChange(nextVal);
    } else if (!nextYear && value) {
      lastEmittedRef.current = '';
      onChange('');
    }
  };

  const selectPad = compact ? 'px-1.5 py-1 text-xs' : 'px-2 py-1.5 text-xs';

  return (
    <div className="flex items-center gap-1">
      <select
        aria-label="Expiry Month"
        value={draftMonth}
        onChange={(e) => handleMonthSelect(e.target.value)}
        className={`flex-1 min-w-0 font-mono border rounded-md cursor-pointer ${selectPad} ${toneClass}`}
      >
        <option value="">{compact ? 'MM' : 'Month'}</option>
        {EXPIRY_MONTHS.map((m) => (
          <option key={m.value} value={m.value}>
            {compact ? m.compact : m.short}
          </option>
        ))}
      </select>
      <select
        aria-label="Expiry Year"
        value={draftYear}
        onChange={(e) => handleYearSelect(e.target.value)}
        className={`flex-1 min-w-0 font-mono border rounded-md cursor-pointer ${selectPad} ${toneClass}`}
      >
        <option value="">{compact ? 'YYYY' : 'Year'}</option>
        {yearOptions.map((y) => (
          <option key={y} value={y}>
            {y}
          </option>
        ))}
      </select>
    </div>
  );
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

function createEmptyItem(
  isComposition = false,
  defaultUnit = 'Nos'
): InvoiceLineItem {
  return {
    id: `li-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    description: '',
    boreCaliber: '',
    weaponSerialNo: '',
    batchNo: '',
    expiryDate: '',
    stockId: '',
    hsnSac: '',
    quantity: 1,
    unit: defaultUnit,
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
  pharmacyStock = [],
  gstTaxConfig = DEFAULT_GST_TAX_CONFIG,
  onUpdateShop,
  onSaveToSalesLedger,
  onUpdateInvoice,
  onDeleteInvoice,
  currentUserUid = null,
  onUpsertPharmacyStock,
  onDeletePharmacyStock,
  onBulkImportPharmacyStock,
  onGoToClients,
  activeSubTab: controlledSubTab,
  onSubTabChange,
  clientMode = false,
  clientEmail = '',
  isOnline = true,
  pendingOfflineCount = 0,
  syncingOffline = false,
  onSyncOfflineNow,
}: InvoiceGeneratorViewProps) {
  const { roundMode } = useFigureRounding();
  const [supplierDetails, setSupplierDetails] = useState<SupplierDetailsConfig>(() =>
    resolveSupplierDetails(shop)
  );
  const [editingSupplier, setEditingSupplier] = useState(false);
  const [supplierNotice, setSupplierNotice] = useState('');

  useEffect(() => {
    setSupplierDetails(resolveSupplierDetails(shop));
    setEditingSupplier(false);
    setSupplierNotice('');
  }, [
    shop?.id,
    shop?.shopName,
    shop?.address,
    shop?.gstin,
    shop?.stateCode,
    shop?.stateName,
    shop?.phone,
  ]);

  const effectiveShop = useMemo<ShopClient | null>(() => {
    if (!shop) return null;
    return {
      ...shop,
      shopName: supplierDetails.shopName,
      address: supplierDetails.address,
      gstin: supplierDetails.gstin,
      stateCode: supplierDetails.stateCode,
      stateName: supplierDetails.stateName,
      phone: supplierDetails.phone,
    };
  }, [shop, supplierDetails]);

  const activeRates = useMemo(
    () =>
      gstTaxConfig.activeRates.length > 0
        ? gstTaxConfig.activeRates
        : DEFAULT_GST_TAX_CONFIG.activeRates,
    [gstTaxConfig.activeRates]
  );
  const hsnOverrides = gstTaxConfig.hsnOverrides;
  const isArmsDealer = shop?.businessMode === 'ARMS_DEALER';
  const isPharmacy = shop?.businessMode === 'PHARMACY';
  const defaultUnit = isPharmacy ? 'Strip' : 'Nos';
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

  const shopStockItems = useMemo(
    () =>
      shop
        ? [...pharmacyStock]
            .filter((s) => s.shopId === shop.id)
            .sort((a, b) => a.itemName.localeCompare(b.itemName))
        : [],
    [pharmacyStock, shop]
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

  const [editingInvoiceId, setEditingInvoiceId] = useState<string | null>(null);
  const [documentType, setDocumentType] = useState<InvoiceDocumentType>('INVOICE');
  const [originalInvoiceNo, setOriginalInvoiceNo] = useState('');
  const [originalInvoiceDate, setOriginalInvoiceDate] = useState('');
  const [noteReason, setNoteReason] = useState('');
  const [isReverseCharge, setIsReverseCharge] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingInvoiceId, setDeletingInvoiceId] = useState<string | null>(null);
  const [historySearch, setHistorySearch] = useState('');
  const [showSavedHistory, setShowSavedHistory] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!clientMode) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, [clientMode]);

  const filteredSavedHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return shopInvoices;
    return shopInvoices.filter(
      (i) =>
        i.invoiceNo.toLowerCase().includes(q) ||
        i.partyName.toLowerCase().includes(q) ||
        (i.partyGstin ?? '').toLowerCase().includes(q) ||
        (i.originalInvoiceNo ?? '').toLowerCase().includes(q)
    );
  }, [shopInvoices, historySearch]);

  const editingInvoiceRecord = useMemo(
    () =>
      editingInvoiceId
        ? shopInvoices.find((i) => i.id === editingInvoiceId) ?? null
        : null,
    [shopInvoices, editingInvoiceId]
  );

  const activeDocPrefix =
    documentType === 'CREDIT_NOTE'
      ? `${activeShopPrefix}-CN`
      : documentType === 'DEBIT_NOTE'
        ? `${activeShopPrefix}-DN`
        : activeShopPrefix;

  const sameDocTypeInvoices = useMemo(
    () =>
      shopInvoices.filter((i) => getInvoiceDocumentType(i) === documentType),
    [shopInvoices, documentType]
  );

  const [date, setDate] = useState(today);
  const currentFyShort = useMemo(() => getIndianFyShort(date), [date]);
  const manualInvoiceNoRef = useRef(false);
  const savedSessionNosRef = useRef<Set<string>>(new Set());
  const [justSavedInvoiceNo, setJustSavedInvoiceNo] = useState<string | null>(null);

  const [invoiceNo, setInvoiceNo] = useState(() =>
    buildSuggestedInvoiceNo(activeDocPrefix, getIndianFyShort(today), sameDocTypeInvoices)
  );

  useEffect(() => {
    if (!manualInvoiceNoRef.current && !justSavedInvoiceNo && !editingInvoiceId) {
      setInvoiceNo(
        buildSuggestedInvoiceNo(activeDocPrefix, currentFyShort, sameDocTypeInvoices)
      );
    }
  }, [
    shop?.id,
    activeDocPrefix,
    currentFyShort,
    sameDocTypeInvoices,
    justSavedInvoiceNo,
    editingInvoiceId,
  ]);

  const normalizedInvoiceNo = invoiceNo.trim().toUpperCase();
  const existingDuplicateInvoice = useMemo(
    () =>
      normalizedInvoiceNo
        ? shopInvoices.find(
            (i) =>
              i.id !== editingInvoiceId &&
              getInvoiceDocumentType(i) === documentType &&
              i.invoiceNo.trim().toUpperCase() === normalizedInvoiceNo
          ) ?? null
        : null,
    [shopInvoices, normalizedInvoiceNo, editingInvoiceId, documentType]
  );
  const isDuplicateInvoiceNo = Boolean(
    normalizedInvoiceNo &&
      (existingDuplicateInvoice ||
        (!editingInvoiceId &&
          savedSessionNosRef.current.has(`${documentType}__${normalizedInvoiceNo}`)))
  );
  const isJustSavedCurrent = Boolean(
    !editingInvoiceId &&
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
      : isPharmacy
        ? 'Medicines once sold cannot be returned without valid bill & intact batch. Check Expiry Date before use.'
        : 'Goods once sold will not be taken back. Payment due within 15 days.'
  );
  const [items, setItems] = useState<InvoiceLineItem[]>(() => [
    createEmptyItem(shop?.registrationType === 'COMPOSITION', defaultUnit),
  ]);
  const [focusedItemId, setFocusedItemId] = useState<string | null>(null);
  const [autoMatchedRowId, setAutoMatchedRowId] = useState<string | null>(null);
  const [batchAutoRowId, setBatchAutoRowId] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState('');
  const [savedStatus, setSavedStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [saving, setSaving] = useState(false);
  const [paperSize, setPaperSize] = useState<'A4' | 'A5'>('A4');
  const manualOverridesRef = useRef<
    Record<string, { hsn?: boolean; rate?: boolean; unit?: boolean }>
  >({});
  const priceSourceRef = useRef<Record<string, 'mrp' | 'rate'>>({});

  // Invoice Generator Sub-Tab ('BILL' | 'STOCK' | 'CASH_MEMO' | 'VOUCHER') & Inventory Stock Manager state
  const [internalSubTab, setInternalSubTab] = useState<'BILL' | 'STOCK' | 'CASH_MEMO' | 'VOUCHER'>('BILL');
  const activeSubTab = controlledSubTab ?? internalSubTab;
  const setActiveSubTab = (next: 'BILL' | 'STOCK' | 'CASH_MEMO' | 'VOUCHER') => {
    if (onSubTabChange) {
      onSubTabChange(next);
    } else {
      setInternalSubTab(next);
    }
  };
  const [showPurchaseStockUpload, setShowPurchaseStockUpload] = useState(false);

  useBackOverlay(
    'purchase-stock-upload',
    activeSubTab === 'STOCK' && showPurchaseStockUpload,
    () => setShowPurchaseStockUpload(false)
  );

  useEffect(() => {
    if (activeSubTab !== 'STOCK' && showPurchaseStockUpload) {
      setShowPurchaseStockUpload(false);
    }
  }, [activeSubTab, showPurchaseStockUpload]);
  const [stockSearch, setStockSearch] = useState('');
  const [editingStockId, setEditingStockId] = useState<string | null>(null);
  const [stockItemName, setStockItemName] = useState('');
  const [stockBatchNo, setStockBatchNo] = useState('');
  const [stockExpiryDate, setStockExpiryDate] = useState('');
  const [stockHsnSac, setStockHsnSac] = useState(() => (isPharmacy ? '3004' : ''));
  const [stockGstRate, setStockGstRate] = useState<GstRate>(() =>
    isPharmacy ? (getDefaultGstRateForHsn('3004', hsnOverrides) ?? 5) : 18
  );
  const [stockUnit, setStockUnit] = useState(() => defaultUnit);
  const [stockRateStr, setStockRateStr] = useState('');
  const [stockQtyStr, setStockQtyStr] = useState('');
  const [stockReorderStr, setStockReorderStr] = useState('10');
  const [stockFormBusy, setStockFormBusy] = useState(false);
  const [stockNotice, setStockNotice] = useState('');
  const [stockError, setStockError] = useState('');
  const stockManualRateHsnRef = useRef<{ hsn?: boolean; rate?: boolean; unit?: boolean }>({});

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
    const basePrefix = cleaned || detectStoredShopPrefix(shopInvoices) || autoShopPrefix;
    const effective =
      documentType === 'CREDIT_NOTE'
        ? `${basePrefix}-CN`
        : documentType === 'DEBIT_NOTE'
          ? `${basePrefix}-DN`
          : basePrefix;
    manualInvoiceNoRef.current = false;
    setInvoiceNo(buildSuggestedInvoiceNo(effective, currentFyShort, sameDocTypeInvoices));
    setEditingPrefix(false);
  };

  const loadExistingInvoice = (invId: string, mode: 'auto' | 'edit' | 'view' = 'auto') => {
    const found = shopInvoices.find((i) => i.id === invId);
    if (!found) return;

    const editStatus = clientMode
      ? getClientEditWindowStatus(found, currentUserUid, Date.now())
      : { canModify: true, reason: 'WITHIN_WINDOW' as const, remainingLabel: 'Consultant Access' };
    const shouldEdit =
      Boolean(onUpdateInvoice) &&
      (mode === 'edit' || (mode === 'auto' && (!clientMode || editStatus.canModify)));

    setActiveSubTab('BILL');
    setEditingInvoiceId(shouldEdit ? found.id : null);
    setConfirmDeleteId(null);
    manualInvoiceNoRef.current = true;
    setJustSavedInvoiceNo(null);
    const loadedDocType = getInvoiceDocumentType(found);
    setDocumentType(loadedDocType);
    setOriginalInvoiceNo(found.originalInvoiceNo ?? '');
    setOriginalInvoiceDate(found.originalInvoiceDate ?? '');
    setNoteReason(found.noteReason ?? '');
    setIsReverseCharge(Boolean(found.isReverseCharge));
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
    setSavedStatus('idle');
    if (shouldEdit) {
      setSavedMessage(
        clientMode
          ? `Editing saved bill ${found.invoiceNo} (${editStatus.remainingLabel}). Make changes and click Update Saved Bill.`
          : `Editing saved bill ${found.invoiceNo}. Make changes and click Update Saved Bill.`
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      setSavedMessage(
        clientMode && !editStatus.canModify
          ? `Loaded ${found.invoiceNo} for viewing/printing only (${editStatus.remainingLabel}).`
          : `Loaded invoice ${found.invoiceNo} into editor.`
      );
    }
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
          const armsDefaultRate = getArmsDefaultGstRateForHsn(
            effectivePatch.hsnSac,
            hsnOverrides
          );
          if (armsDefaultRate !== null) {
            effectivePatch.gstRate = armsDefaultRate;
            current.rate = false;
          } else if (!current.rate) {
            const catalogRate = getDefaultGstRateForHsn(
              effectivePatch.hsnSac,
              hsnOverrides
            );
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
        const effectiveRate = isComposition ? 0 : next.gstRate;
        const source =
          priceSourceRef.current[id] ??
          (next.mrp !== undefined && next.mrp > 0 ? 'mrp' : 'rate');

        if (
          effectivePatch.gstRate !== undefined &&
          effectivePatch.ratePerUnit === undefined &&
          effectivePatch.mrp === undefined
        ) {
          if (source === 'mrp' && next.mrp !== undefined && next.mrp > 0) {
            const mrpCalc = calculateLineItemFromMrp(
              Number(next.quantity) || 0,
              next.mrp,
              effectiveRate,
              false,
              isComposition
            );
            next.ratePerUnit = mrpCalc.unitExGst;
            next.taxableValue = mrpCalc.taxable;
            return next;
          }
          if (source === 'rate' && next.ratePerUnit > 0) {
            next.mrp = calcMrpFromBaseRate(
              next.ratePerUnit,
              effectiveRate,
              isComposition
            );
          }
        } else if (
          source === 'mrp' &&
          next.mrp !== undefined &&
          next.mrp > 0 &&
          effectivePatch.ratePerUnit === undefined
        ) {
          const mrpCalc = calculateLineItemFromMrp(
            Number(next.quantity) || 0,
            next.mrp,
            effectiveRate,
            false,
            isComposition
          );
          next.ratePerUnit = mrpCalc.unitExGst;
          next.taxableValue = mrpCalc.taxable;
          return next;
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
        const mrpCalc = calculateLineItemFromMrp(
          Number(item.quantity) || 0,
          parsed,
          effectiveRate,
          false,
          isComposition
        );
        return {
          ...item,
          mrp: parsed,
          ratePerUnit: mrpCalc.unitExGst,
          taxableValue: mrpCalc.taxable,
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
    const match = matchHsnAndRateForItem(
      value,
      shopInvoices,
      shop?.businessMode ?? false,
      hsnOverrides
    );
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

    if (isPharmacy) {
      const currentRow = items.find((i) => i.id === id);
      if (currentRow?.batchNo?.trim()) {
        const batchMatch = findBatchMatch(
          currentRow.batchNo,
          value,
          shopStockItems,
          shopInvoices
        );
        if (batchMatch) {
          patch.expiryDate = batchMatch.expiryDate;
          if (batchMatch.stockId) {
            patch.stockId = batchMatch.stockId;
          }
          setBatchAutoRowId(id);
        }
      }
    } else if (shopStockItems.length > 0) {
      const normVal = normalizeItemNameKey(value);
      const exactStockMatch = normVal
        ? shopStockItems.find(
            (s) =>
              normalizeItemNameKey(s.itemName) === normVal &&
              s.stockQty > 0 &&
              normalizeBatchNo(s.batchNo) === 'STD'
          ) ??
          shopStockItems.find(
            (s) => normalizeItemNameKey(s.itemName) === normVal && s.stockQty > 0
          ) ??
          shopStockItems.find((s) => normalizeItemNameKey(s.itemName) === normVal)
        : undefined;

      if (exactStockMatch) {
        const currentRow = items.find((i) => i.id === id);
        patch.stockId = exactStockMatch.id;
        if (!overrides.hsn && exactStockMatch.hsnSac) {
          patch.hsnSac = exactStockMatch.hsnSac;
        }
        if (!overrides.rate && !isComposition) {
          patch.gstRate = exactStockMatch.gstRate;
        }
        if (!overrides.unit && exactStockMatch.unit) {
          patch.unit = exactStockMatch.unit;
        }
        if (
          exactStockMatch.rateInclGst > 0 &&
          (currentRow?.mrp === undefined || currentRow.mrp <= 0) &&
          (currentRow?.ratePerUnit ?? 0) <= 0
        ) {
          priceSourceRef.current[id] = 'mrp';
          patch.mrp = exactStockMatch.rateInclGst;
        }
        setAutoMatchedRowId(id);
      } else {
        patch.stockId = '';
      }
    }

    updateItem(id, patch, false);
  };

  const handleBatchNoChange = (id: string, rawBatch: string) => {
    const normalizedInput = rawBatch.toUpperCase().replace(/\s+/g, '').slice(0, 48);
    const currentRow = items.find((i) => i.id === id);
    const overrides = manualOverridesRef.current[id] ?? {};
    const patch: Partial<InvoiceLineItem> = {
      batchNo: normalizedInput,
      stockId: '',
    };

    if (isPharmacy && normalizedInput) {
      const matched = findBatchMatch(
        normalizedInput,
        currentRow?.description ?? '',
        shopStockItems,
        shopInvoices
      );
      if (matched) {
        patch.expiryDate = matched.expiryDate;
        if (matched.stockId) {
          patch.stockId = matched.stockId;
        }
        if (matched.itemName && !(currentRow?.description ?? '').trim()) {
          patch.description = matched.itemName;
        }
        if (matched.hsnSac && !overrides.hsn) {
          patch.hsnSac = matched.hsnSac;
          setAutoMatchedRowId(id);
        }
        if (
          matched.gstRate !== undefined &&
          !overrides.rate &&
          !isComposition &&
          Number.isFinite(matched.gstRate) &&
          matched.gstRate >= 0 &&
          matched.gstRate <= 100
        ) {
          patch.gstRate = matched.gstRate;
        }
        if (matched.unit && !overrides.unit) {
          patch.unit = matched.unit;
        }
        if (
          matched.rateInclGst !== undefined &&
          matched.rateInclGst > 0 &&
          (currentRow?.mrp === undefined || currentRow.mrp <= 0) &&
          (currentRow?.ratePerUnit ?? 0) <= 0
        ) {
          priceSourceRef.current[id] = 'mrp';
          patch.mrp = matched.rateInclGst;
        }
        setBatchAutoRowId(id);
      } else if (batchAutoRowId === id) {
        setBatchAutoRowId(null);
      }
    } else if (batchAutoRowId === id) {
      setBatchAutoRowId(null);
    }

    updateItem(id, patch, false);
  };

  const applyStockItemToRow = (id: string, stockItem: PharmacyStockItem) => {
    manualOverridesRef.current[id] = {};
    priceSourceRef.current[id] = 'mrp';
    const effectiveRate = isComposition ? 0 : stockItem.gstRate;
    updateItem(
      id,
      {
        description: stockItem.itemName,
        ...(isPharmacy
          ? {
              batchNo: stockItem.batchNo,
              expiryDate: stockItem.expiryDate,
            }
          : {
              batchNo: undefined,
              expiryDate: undefined,
            }),
        stockId: stockItem.id,
        hsnSac: stockItem.hsnSac,
        gstRate: effectiveRate,
        unit: stockItem.unit,
        mrp: stockItem.rateInclGst > 0 ? stockItem.rateInclGst : undefined,
        ...(stockItem.rateInclGst <= 0 ? { ratePerUnit: 0 } : {}),
      },
      false
    );
    setAutoMatchedRowId(id);
    if (isPharmacy) {
      setBatchAutoRowId(id);
    }
  };

  const handleBillFromStock = (stockItem: PharmacyStockItem) => {
    const batchLabel =
      isPharmacy || normalizeBatchNo(stockItem.batchNo) !== 'STD'
        ? ` (${isPharmacy ? 'Batch' : 'SKU'} ${stockItem.batchNo})`
        : '';
    const emptyRow = items.find(
      (i) => !i.description.trim() && !i.batchNo?.trim() && i.taxableValue === 0
    );
    if (emptyRow) {
      applyStockItemToRow(emptyRow.id, stockItem);
      setActiveSubTab('BILL');
      setSavedStatus('idle');
      setSavedMessage(
        `Added ${stockItem.itemName}${batchLabel} to current invoice.`
      );
      return;
    }
    const existingRow = items.find(
      (i) =>
        (i.stockId && i.stockId === stockItem.id) ||
        (isPharmacy
          ? normalizeBatchNo(i.batchNo) === normalizeBatchNo(stockItem.batchNo) &&
            normalizeItemNameKey(i.description) ===
              normalizeItemNameKey(stockItem.itemName)
          : normalizeItemNameKey(i.description) ===
            normalizeItemNameKey(stockItem.itemName))
    );
    if (existingRow) {
      updateItem(
        existingRow.id,
        { quantity: round2((Number(existingRow.quantity) || 0) + 1) },
        false
      );
      setActiveSubTab('BILL');
      setSavedStatus('idle');
      setSavedMessage(
        `Increased ${stockItem.itemName}${batchLabel} quantity by 1.`
      );
      return;
    }

    const effectiveRate = isComposition ? 0 : stockItem.gstRate;
    const mrpCalc = calculateLineItemFromMrp(
      1,
      stockItem.rateInclGst,
      effectiveRate,
      false,
      isComposition
    );
    const newId = `li-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    priceSourceRef.current[newId] = 'mrp';
    setItems((prev) => [
      ...prev,
      {
        id: newId,
        description: stockItem.itemName,
        ...(isPharmacy
          ? {
              batchNo: stockItem.batchNo,
              expiryDate: stockItem.expiryDate,
            }
          : {}),
        stockId: stockItem.id,
        hsnSac: stockItem.hsnSac,
        quantity: 1,
        unit: stockItem.unit,
        mrp: stockItem.rateInclGst > 0 ? stockItem.rateInclGst : undefined,
        ratePerUnit: mrpCalc.unitExGst,
        taxableValue: mrpCalc.taxable,
        gstRate: effectiveRate,
      },
    ]);
    setActiveSubTab('BILL');
    setSavedStatus('idle');
    setSavedMessage(
      `Added ${stockItem.itemName}${batchLabel} as new line item.`
    );
  };

  const resetStockForm = () => {
    setEditingStockId(null);
    setStockItemName('');
    setStockBatchNo('');
    setStockExpiryDate('');
    setStockHsnSac(isPharmacy ? '3004' : '');
    setStockGstRate(
      isPharmacy ? (getDefaultGstRateForHsn('3004', hsnOverrides) ?? 5) : 18
    );
    setStockUnit(defaultUnit);
    setStockRateStr('');
    setStockQtyStr('');
    setStockReorderStr('10');
    stockManualRateHsnRef.current = {};
    setStockError('');
  };

  const handleStockItemNameChange = (value: string) => {
    setStockItemName(value);
    const match = matchHsnAndRateForItem(
      value,
      shopInvoices,
      shop?.businessMode ?? 'GENERAL',
      hsnOverrides
    );
    if (match) {
      if (!stockManualRateHsnRef.current.hsn) setStockHsnSac(match.hsnSac);
      if (!stockManualRateHsnRef.current.rate) setStockGstRate(match.gstRate);
      if (!stockManualRateHsnRef.current.unit && match.unit) {
        setStockUnit(match.unit);
      }
    }
  };

  const handleEditStockItem = (stk: PharmacyStockItem) => {
    setEditingStockId(stk.id);
    setStockItemName(stk.itemName);
    setStockBatchNo(
      !isPharmacy && normalizeBatchNo(stk.batchNo) === 'STD' ? '' : stk.batchNo
    );
    setStockExpiryDate(stk.expiryDate);
    setStockHsnSac(stk.hsnSac);
    setStockGstRate(stk.gstRate);
    setStockUnit(stk.unit);
    setStockRateStr(stk.rateInclGst > 0 ? String(stk.rateInclGst) : '');
    setStockQtyStr(String(stk.stockQty));
    setStockReorderStr(String(stk.reorderLevel ?? 10));
    stockManualRateHsnRef.current = { hsn: true, rate: true, unit: true };
    setStockError('');
    setStockNotice('');
    setActiveSubTab('STOCK');
  };

  const handleStockFormSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!shop || !onUpsertPharmacyStock) return;
    setStockError('');
    setStockNotice('');

    const cleanName = stockItemName.trim();
    const rawBatch = normalizeBatchNo(stockBatchNo);
    const cleanBatch = rawBatch || (isPharmacy ? '' : 'STD');
    if (!cleanName) {
      setStockError(
        isPharmacy ? 'Medicine / Item Name is required.' : 'Product / Item Name is required.'
      );
      return;
    }
    if (!cleanBatch) {
      setStockError('Batch No. is required for Pharmacy items.');
      return;
    }

    const parsedQty = Number(stockQtyStr);
    if (!Number.isFinite(parsedQty) || parsedQty < 0) {
      setStockError('Enter a valid Stock Quantity (0 or more).');
      return;
    }
    const parsedRate = stockRateStr.trim() ? Number(stockRateStr) : 0;
    if (!Number.isFinite(parsedRate) || parsedRate < 0) {
      setStockError('Enter a valid Rate (Rs.).');
      return;
    }
    const parsedReorder = stockReorderStr.trim() ? Number(stockReorderStr) : 10;

    setStockFormBusy(true);
    try {
      const saved = await onUpsertPharmacyStock({
        ...(editingStockId ? { id: editingStockId } : {}),
        shopId: shop.id,
        itemName: cleanName,
        batchNo: cleanBatch,
        expiryDate: normalizeExpiryValue(stockExpiryDate),
        hsnSac: stockHsnSac.trim() || (isPharmacy ? '3004' : '9997'),
        gstRate: stockGstRate,
        unit: stockUnit.trim() || defaultUnit,
        rateInclGst: round2(parsedRate),
        stockQty: round2(parsedQty),
        reorderLevel:
          Number.isFinite(parsedReorder) && parsedReorder >= 0
            ? round2(parsedReorder)
            : 10,
      });
      const batchNote =
        isPharmacy || normalizeBatchNo(saved.batchNo) !== 'STD'
          ? ` (${isPharmacy ? 'Batch' : 'SKU'} ${saved.batchNo})`
          : '';
      setStockNotice(
        editingStockId
          ? `Updated stock for ${saved.itemName}${batchNote}: ${saved.stockQty} ${saved.unit}.`
          : `Saved ${saved.itemName}${batchNote} — ${saved.stockQty} ${saved.unit} in stock.`
      );
      resetStockForm();
    } catch (err) {
      setStockError(
        err instanceof Error ? err.message : 'Could not save stock item.'
      );
    } finally {
      setStockFormBusy(false);
    }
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
      shop?.businessMode ?? false,
      hsnOverrides
    );
  }, [activeFocusedItem, shopInvoices, shop?.businessMode, hsnOverrides]);

  const activeStockSuggestions = useMemo(() => {
    if (!activeFocusedItem || shopStockItems.length === 0) {
      return [];
    }
    const q = activeFocusedItem.description.trim().toLowerCase();
    const b = activeFocusedItem.batchNo?.trim().toLowerCase() ?? '';
    const filtered = shopStockItems.filter((s) => {
      if (!q && !b) return s.stockQty > 0;
      return (
        (q && s.itemName.toLowerCase().includes(q)) ||
        (b && s.batchNo.toLowerCase().includes(b)) ||
        (q && s.batchNo !== 'STD' && s.batchNo.toLowerCase().includes(q))
      );
    });
    return filtered.slice(0, 6);
  }, [activeFocusedItem, shopStockItems]);

  const filteredStockRows = useMemo(() => {
    const q = stockSearch.trim().toLowerCase();
    if (!q) return shopStockItems;
    return shopStockItems.filter(
      (s) =>
        s.itemName.toLowerCase().includes(q) ||
        s.batchNo.toLowerCase().includes(q) ||
        s.hsnSac.toLowerCase().includes(q)
    );
  }, [shopStockItems, stockSearch]);

  const pharmacyStockMetrics = useMemo(() => {
    let lowStockCount = 0;
    let expiringOrExpiredCount = 0;
    for (const s of shopStockItems) {
      const reorder = s.reorderLevel ?? 10;
      if (s.stockQty <= reorder) lowStockCount += 1;
      const expStatus = getExpiryStatus(s.expiryDate);
      if (expStatus === 'expired' || expStatus === 'expiring_soon') {
        expiringOrExpiredCount += 1;
      }
    }
    return {
      totalBatches: shopStockItems.length,
      lowStockCount,
      expiringOrExpiredCount,
    };
  }, [shopStockItems]);

  const handleBuyerGstinChange = (val: string) => {
    const upper = val.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 15);
    setBuyerGstin(upper);
    if (upper.length >= 2) {
      const matched = getStateByCode(upper.slice(0, 2));
      if (matched) setBuyerStateCode(matched.code);
    }
  };

  const shopStateCode = supplierDetails.stateCode || shop?.stateCode || '15';
  const buyerState = getStateByCode(buyerStateCode) ?? {
    code: shopStateCode,
    name: supplierDetails.stateName || shop?.stateName || 'Mizoram',
  };

  const aggregated = useMemo(() => {
    let totalTaxable = 0;
    let totalCgst = 0;
    let totalSgst = 0;
    let totalIgst = 0;
    const isInterState = buyerStateCode !== shopStateCode;

    for (const item of items) {
      totalTaxable = round2(totalTaxable + item.taxableValue);
      if (!isComposition) {
        const hasMrp = item.mrp !== undefined && item.mrp > 0;
        const mrpCalc = hasMrp
          ? calculateLineItemFromMrp(
              item.quantity,
              item.mrp!,
              item.gstRate,
              isInterState,
              false
            )
          : null;

        if (
          mrpCalc &&
          Math.abs(mrpCalc.taxable - round2(item.taxableValue)) <= 0.01
        ) {
          totalCgst = round2(totalCgst + mrpCalc.cgst);
          totalSgst = round2(totalSgst + mrpCalc.sgst);
          totalIgst = round2(totalIgst + mrpCalc.igst);
        } else {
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
    }
    const totalTax = isComposition ? 0 : round2(totalCgst + totalSgst + totalIgst);
    const totalAmount = round2(totalTaxable + totalTax);
    const primaryRate = isComposition ? 0 : (items[0]?.gstRate ?? 18);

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
      <div className="space-y-6">
        <div className="no-print flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Invoice Generator Views"
            className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/80 dark:bg-slate-800/90 border border-slate-300/70 dark:border-slate-700"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeSubTab !== 'CASH_MEMO' && activeSubTab !== 'VOUCHER'}
              onClick={() => setActiveSubTab('BILL')}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeSubTab !== 'CASH_MEMO' && activeSubTab !== 'VOUCHER'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <ReceiptText className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
              <span>Bill / Invoice</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeSubTab === 'CASH_MEMO'}
              onClick={() => setActiveSubTab('CASH_MEMO')}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeSubTab === 'CASH_MEMO'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <FileText className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400 shrink-0" />
              <span>Cash Memo</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeSubTab === 'VOUCHER'}
              onClick={() => setActiveSubTab('VOUCHER')}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeSubTab === 'VOUCHER'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
              <span>Voucher</span>
            </button>
          </div>
        </div>

        {activeSubTab === 'CASH_MEMO' ? (
          <CashMemoTabView />
        ) : activeSubTab === 'VOUCHER' ? (
          <VoucherTabView />
        ) : (
          <div className="k9-surface p-10 text-center max-w-xl mx-auto mt-6">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              No Client Shop Selected
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-2">
              Select or create a client shop to generate printable GST Tax Invoices, or open Cash Memo / Voucher directly.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => setActiveSubTab('CASH_MEMO')}
                className="px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 cursor-pointer"
              >
                Open Cash Memo
              </button>
              <button
                type="button"
                onClick={() => setActiveSubTab('VOUCHER')}
                className="px-4 py-2 text-sm font-medium text-white bg-slate-900 dark:bg-slate-700 rounded-lg hover:bg-slate-800 dark:hover:bg-slate-600 cursor-pointer"
              >
                Open Voucher
              </button>
              <button
                type="button"
                onClick={onGoToClients}
                className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
              >
                Manage Client Shops
              </button>
            </div>
          </div>
        )}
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
    id: editingInvoiceId ?? 'preview-draft',
    shopId: shop.id,
    category: effectiveCategory,
    documentType,
    ...(documentType !== 'INVOICE' && originalInvoiceNo.trim()
      ? { originalInvoiceNo: originalInvoiceNo.trim() }
      : {}),
    ...(documentType !== 'INVOICE' &&
    /^\d{4}-\d{2}-\d{2}$/.test(originalInvoiceDate.trim())
      ? { originalInvoiceDate: originalInvoiceDate.trim() }
      : {}),
    ...(documentType !== 'INVOICE' && noteReason.trim()
      ? { noteReason: noteReason.trim() }
      : {}),
    isReverseCharge: !isComposition && isReverseCharge,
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
    createdAt: editingInvoiceRecord?.createdAt ?? new Date().toISOString(),
  };

  const resetForNewInvoice = (
    justSavedNo?: string,
    customNotice?: string,
    nextDocType: InvoiceDocumentType = 'INVOICE'
  ) => {
    const basePrefix =
      nextDocType === 'CREDIT_NOTE'
        ? `${activeShopPrefix}-CN`
        : nextDocType === 'DEBIT_NOTE'
          ? `${activeShopPrefix}-DN`
          : activeShopPrefix;
    const scopedExisting = shopInvoices.filter(
      (i) => getInvoiceDocumentType(i) === nextDocType
    );
    const nextNo = generateNextInvoiceNo(
      nextDocType === documentType ? (justSavedNo ?? invoiceNo) : '',
      scopedExisting,
      basePrefix,
      currentFyShort,
      nextDocType === documentType ? justSavedNo : undefined
    );
    setEditingInvoiceId(null);
    setConfirmDeleteId(null);
    setDocumentType(nextDocType);
    setOriginalInvoiceNo('');
    setOriginalInvoiceDate('');
    setNoteReason('');
    setIsReverseCharge(false);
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
    setItems([createEmptyItem(isComposition, defaultUnit)]);
    setFocusedItemId(null);
    setAutoMatchedRowId(null);
    setBatchAutoRowId(null);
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
      setSavedMessage(
        documentType === 'CREDIT_NOTE'
          ? 'Please enter a Credit Note Number before saving.'
          : documentType === 'DEBIT_NOTE'
            ? 'Please enter a Debit Note Number before saving.'
            : 'Please enter an Invoice Number before saving.'
      );
      return;
    }
    if (
      documentType !== 'INVOICE' &&
      originalInvoiceDate.trim() &&
      !/^\d{4}-\d{2}-\d{2}$/.test(originalInvoiceDate.trim())
    ) {
      setSavedStatus('error');
      setSavedMessage('Original Invoice Date must be a valid YYYY-MM-DD date.');
      return;
    }
    if (isDuplicateInvoiceNo) {
      setSavedStatus('error');
      setSavedMessage(
        `Number "${cleanInvNo}" is already saved for ${shop.shopName}. Click "New Invoice" to create the next document instead of saving a duplicate.`
      );
      return;
    }
    if (!isComposition && supplyMode === 'SALES_B2B') {
      const check = validateGstin(buyerGstin);
      if (!check.valid) {
        setSavedStatus('error');
        setSavedMessage(`Cannot save B2B document: ${check.error}`);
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
      if (editingInvoiceId && onUpdateInvoice) {
        await onUpdateInvoice(editingInvoiceId, payload);
        const updatedNo = previewInvoice.invoiceNo.trim();
        setEditingInvoiceId(null);
        savedSessionNosRef.current.add(`${documentType}__${updatedNo.toUpperCase()}`);
        const successMsg = `Updated ${updatedNo} successfully.`;
        if (options?.startNewAfterSave) {
          resetForNewInvoice(updatedNo, `${successMsg} Ready for new invoice.`);
        } else {
          manualInvoiceNoRef.current = true;
          setJustSavedInvoiceNo(updatedNo);
          setSavedStatus('success');
          setSavedMessage(
            `${successMsg} You can Download PDF / Print or click "New Invoice" for the next bill.`
          );
        }
        return;
      }

      const saved = await onSaveToSalesLedger(payload);
      const savedNo = previewInvoice.invoiceNo.trim();
      savedSessionNosRef.current.add(`${documentType}__${savedNo.toUpperCase()}`);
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
          sameDocTypeInvoices,
          activeDocPrefix,
          currentFyShort,
          savedNo
        );
        resetForNewInvoice(
          savedNo,
          `${successMsg} Ready for new document (${nextNo}).`,
          documentType
        );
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

  const handleDeleteSavedInvoice = async (inv: GstInvoice) => {
    if (!onDeleteInvoice) return;
    setDeletingInvoiceId(inv.id);
    setSavedMessage('');
    setSavedStatus('idle');
    try {
      await onDeleteInvoice(inv.id);
      savedSessionNosRef.current.delete(
        `${getInvoiceDocumentType(inv)}__${inv.invoiceNo.trim().toUpperCase()}`
      );
      setConfirmDeleteId(null);
      if (editingInvoiceId === inv.id) {
        resetForNewInvoice(undefined, `Deleted ${inv.invoiceNo}. Ready for new invoice.`);
      } else {
        setSavedStatus('success');
        setSavedMessage(`Deleted saved bill ${inv.invoiceNo}.`);
      }
    } catch (err) {
      setSavedStatus('error');
      setSavedMessage(
        err instanceof Error
          ? err.message
          : 'Could not delete invoice. The 24-hour edit window may have expired.'
      );
    } finally {
      setDeletingInvoiceId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Toolbar */}
      <div
        className={
          activeSubTab === 'CASH_MEMO' || activeSubTab === 'VOUCHER'
            ? 'hidden'
            : 'no-print flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800'
        }
      >
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {isComposition
              ? 'Printable Bill of Supply Generator'
              : isArmsDealer
                ? 'Arms & Ammunition GST Invoice Generator'
                : isPharmacy
                  ? 'Pharmacy GST Invoice & Stock Generator'
                  : 'Printable GST Invoice Generator'}
          </h1>
          <div className="mt-1 text-[13px] text-slate-600 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>
              {supplierDetails.shopName} ·{' '}
              <span className="font-mono">{supplierDetails.gstin}</span> ·{' '}
              {supplierDetails.stateName} ({supplierDetails.stateCode}) ·{' '}
              {isComposition
                ? 'Composition Scheme (1%)'
                : shop.registrationType === 'GOVT_TDS'
                  ? 'Govt Dept (GSTR-7)'
                  : 'Regular GST'}
            </span>
            {isArmsDealer && (
              <span className="px-2 py-0.5 text-[11px] font-semibold bg-slate-900 dark:bg-teal-600 text-white rounded">
                Arms Dealer Mode
                {shop.armsLicenseNumber ? ` · Lic: ${shop.armsLicenseNumber}` : ''}
              </span>
            )}
            {isPharmacy && (
              <span className="px-2 py-0.5 text-[11px] font-semibold bg-emerald-700 text-white rounded">
                Pharmacy Mode
                {shop.drugLicenseNumber ? ` · DL: ${shop.drugLicenseNumber}` : ''}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 xl:justify-end">
          {activeSubTab === 'STOCK' ? (
            <>
              {onBulkImportPharmacyStock && (
                <button
                  type="button"
                  onClick={() => setShowPurchaseStockUpload((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {showPurchaseStockUpload ? 'Hide Bill Upload' : 'Upload Purchase Bill'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setActiveSubTab('BILL')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-teal-600 rounded-md hover:bg-slate-800 dark:hover:bg-teal-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ReceiptText className="w-3.5 h-3.5" />
                {isComposition ? 'Back to Bill of Supply' : 'Back to Bill / Invoice'}
              </button>
            </>
          ) : (
            <>
              {shopInvoices.length > 0 && (
                <select
                  value=""
                  onChange={(e) => e.target.value && loadExistingInvoice(e.target.value)}
                  className="w-full sm:w-auto max-w-[230px] px-3 py-2 text-xs font-medium bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  <option value="" disabled>
                    Load Existing Sales Invoice...
                  </option>
                  {shopInvoices.map((inv) => {
                    const dt = getInvoiceDocumentType(inv);
                    const prefix =
                      dt === 'CREDIT_NOTE' ? '[CN] ' : dt === 'DEBIT_NOTE' ? '[DN] ' : '';
                    return (
                      <option key={inv.id} value={inv.id}>
                        {prefix}
                        {inv.invoiceNo} · {inv.partyName} ({formatINR(inv.totalAmount)})
                        {inv.pendingOfflineSync ? ' [Offline]' : ''}
                      </option>
                    );
                  })}
                </select>
              )}

              {editingInvoiceId && (
                <button
                  type="button"
                  onClick={() => resetForNewInvoice()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-md hover:bg-rose-100 dark:hover:bg-rose-950/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  Cancel Edit
                </button>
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
                    ? 'This Document No is already saved. Click New Invoice to create another bill.'
                    : undefined
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-55 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                {saving
                  ? 'Saving...'
                  : editingInvoiceId
                    ? 'Update Saved Bill'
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
                onClick={() =>
                  exportTaxInvoicePdf(effectiveShop ?? shop, previewInvoice, paperSize)
                }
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
            </>
          )}
        </div>
      </div>

      {/* Sub-Tabs: Bill / Invoice vs Stock Manager (Available for All Shop Modes) */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Invoice Generator Views"
          className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/80 dark:bg-slate-800/90 border border-slate-300/70 dark:border-slate-700"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeSubTab === 'BILL'}
            onClick={() => setActiveSubTab('BILL')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeSubTab === 'BILL'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <ReceiptText className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
            <span>{isComposition ? 'Bill of Supply' : 'Bill / Invoice'}</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeSubTab === 'STOCK'}
            onClick={() => setActiveSubTab('STOCK')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeSubTab === 'STOCK'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Package className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <span>Stock Manager</span>
            <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
              {pharmacyStockMetrics.totalBatches}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeSubTab === 'CASH_MEMO'}
            onClick={() => setActiveSubTab('CASH_MEMO')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeSubTab === 'CASH_MEMO'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <FileText className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400 shrink-0" />
            <span>Cash Memo</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeSubTab === 'VOUCHER'}
            onClick={() => setActiveSubTab('VOUCHER')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeSubTab === 'VOUCHER'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <ClipboardList className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
            <span>Voucher</span>
          </button>
        </div>

        {activeSubTab !== 'CASH_MEMO' &&
          activeSubTab !== 'VOUCHER' &&
          (pharmacyStockMetrics.totalBatches > 0 ||
            pharmacyStockMetrics.lowStockCount > 0 ||
            pharmacyStockMetrics.expiringOrExpiredCount > 0) && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
            <span className="font-mono tabular-nums">
              {pharmacyStockMetrics.totalBatches}{' '}
              {isPharmacy
                ? pharmacyStockMetrics.totalBatches === 1
                  ? 'Batch'
                  : 'Batches'
                : pharmacyStockMetrics.totalBatches === 1
                  ? 'Product'
                  : 'Products'}
            </span>
            {pharmacyStockMetrics.lowStockCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => setActiveSubTab('STOCK')}
                  className="font-semibold text-amber-700 dark:text-amber-300 hover:underline whitespace-nowrap cursor-pointer"
                >
                  {pharmacyStockMetrics.lowStockCount} Low Stock
                </button>
              </>
            )}
            {pharmacyStockMetrics.expiringOrExpiredCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => setActiveSubTab('STOCK')}
                  className="font-semibold text-red-700 dark:text-rose-300 hover:underline whitespace-nowrap cursor-pointer"
                >
                  {pharmacyStockMetrics.expiringOrExpiredCount} Expiring / Expired
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* Dedicated Plain Cash Memo Tab (No Client Shop / GSTIN required) */}
      {activeSubTab === 'CASH_MEMO' && <CashMemoTabView />}

      {/* Dedicated Plain Voucher Tab (Date only, Treasurer signatory) */}
      {activeSubTab === 'VOUCHER' && <VoucherTabView />}

      {clientMode && activeSubTab !== 'CASH_MEMO' && activeSubTab !== 'VOUCHER' && (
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

      {isComposition && activeSubTab === 'BILL' && (
        <div className="no-print text-xs font-medium px-4 py-2.5 rounded-md border bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/80 text-amber-900 dark:text-amber-200">
          Composition Taxable Person, not eligible to collect tax on supplies — GST % fields are hidden and bill format is set to Bill of Supply.
        </div>
      )}

      {shop.registrationType === 'GOVT_TDS' && activeSubTab === 'BILL' && (
        <div className="no-print text-xs font-medium px-4 py-2.5 rounded-md border bg-sky-50 dark:bg-sky-950/40 border-sky-200 dark:border-sky-800/80 text-sky-950 dark:text-sky-100">
          Govt Dept / DDO (GSTR-7 TDS Mode) — Departments that only deduct 2% GST TDS on Contractor/Purchase bills do not issue outward sales invoices. Use Purchase &amp; Sales Entry to record supplier bills for GSTR-7.
        </div>
      )}

      {savedMessage && activeSubTab === 'BILL' && (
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

      {/* Dedicated Stock Manager Tab (Pharmacy & General / Retail) */}
      {activeSubTab === 'STOCK' && (
        <section className="no-print k9-surface overflow-hidden">
          <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 bg-emerald-50/40 dark:bg-emerald-950/25 border-b border-slate-200 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <Package className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {isPharmacy
                    ? 'Medicine Stock & Batch Register'
                    : 'Product & Inventory Stock Manager'}
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                <span className="font-mono tabular-nums font-medium text-slate-800 dark:text-slate-200">
                  {pharmacyStockMetrics.totalBatches}{' '}
                  {isPharmacy
                    ? pharmacyStockMetrics.totalBatches === 1
                      ? 'Batch'
                      : 'Batches'
                    : pharmacyStockMetrics.totalBatches === 1
                      ? 'Item'
                      : 'Items'}
                </span>
                {pharmacyStockMetrics.lowStockCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-amber-800 dark:text-amber-300">
                      {pharmacyStockMetrics.lowStockCount} Low Stock
                    </span>
                  </>
                )}
                {pharmacyStockMetrics.expiringOrExpiredCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-red-800 dark:text-rose-300">
                      {pharmacyStockMetrics.expiringOrExpiredCount} Expiring / Expired
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {onBulkImportPharmacyStock && (
                <button
                  type="button"
                  onClick={() => setShowPurchaseStockUpload((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800 whitespace-nowrap cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {showPurchaseStockUpload ? 'Hide Bill Upload' : 'Upload Purchase Bill'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setActiveSubTab('BILL')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap cursor-pointer"
              >
                <ReceiptText className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                {isComposition ? 'Open Bill of Supply' : 'Open Bill / Invoice'}
              </button>
            </div>
          </div>

          <div className="p-5 space-y-4">
            <div className="text-xs text-slate-600 dark:text-slate-400">
              {isPharmacy ? (
                <>
                  Add medicine batches manually or upload a wholesaler purchase invoice (<strong className="text-slate-800 dark:text-slate-200">PDF, Photo, or Excel</strong>) to update stock automatically. Saving a sales invoice deducts sold quantities from the matching batch.
                </>
              ) : (
                <>
                  Add retail or wholesale products manually or upload a supplier purchase invoice (<strong className="text-slate-800 dark:text-slate-200">PDF, Photo, or Excel</strong>) to keep inventory updated. Saving a sales bill deducts sold quantities automatically, and Credit Notes restore returned stock.
                </>
              )}
            </div>

            {showPurchaseStockUpload && onBulkImportPharmacyStock && shop && (
              <PurchaseStockImportPanel
                shop={shop}
                shopStockItems={shopStockItems}
                gstTaxConfig={gstTaxConfig}
                onBulkImportStock={onBulkImportPharmacyStock}
                onImportedSuccess={(summary) => {
                  setStockError('');
                  setStockNotice(
                    `Purchase bill imported: ${summary.createdCount} new item(s) added and ${summary.restockedCount} existing item(s) restocked.`
                  );
                }}
              />
            )}

            {onUpsertPharmacyStock && (
              <form
                onSubmit={(e) => void handleStockFormSubmit(e)}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-800/40 p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {editingStockId
                      ? isPharmacy
                        ? 'Update Medicine Batch Stock'
                        : 'Update Product Stock'
                      : isPharmacy
                        ? 'Add / Restock Medicine Batch'
                        : 'Add / Restock Product Item'}
                  </h3>
                  {editingStockId && (
                    <button
                      type="button"
                      onClick={resetStockForm}
                      className="text-xs text-slate-600 dark:text-slate-400 hover:underline cursor-pointer"
                    >
                      Cancel Edit
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {isPharmacy ? 'Medicine / Product Name *' : 'Product / Item Name *'}
                    </label>
                    <input
                      type="text"
                      maxLength={200}
                      value={stockItemName}
                      onChange={(e) => handleStockItemNameChange(e.target.value)}
                      placeholder={
                        isPharmacy
                          ? 'e.g. Paracetamol 650mg, IVF Normal Saline 500ml'
                          : 'e.g. Tata Salt 1kg, PVC Pipe 1 inch, LED Bulb 9W'
                      }
                      className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {isPharmacy ? 'Batch No. *' : 'SKU / Batch Code (Optional)'}
                    </label>
                    <input
                      type="text"
                      maxLength={48}
                      value={stockBatchNo}
                      onChange={(e) =>
                        setStockBatchNo(e.target.value.toUpperCase().replace(/\s+/g, ''))
                      }
                      placeholder={isPharmacy ? 'e.g. NS2604A' : 'Auto (STD) if blank'}
                      className="w-full px-2.5 py-1.5 text-xs font-mono uppercase bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {isPharmacy
                        ? 'Expiry Date (Month / Year)'
                        : 'Expiry Date (Optional — FMCG)'}
                    </label>
                    <ExpiryDropdown
                      value={stockExpiryDate}
                      onChange={setStockExpiryDate}
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                      HSN Code
                    </label>
                    <input
                      type="text"
                      maxLength={32}
                      value={stockHsnSac}
                      onChange={(e) => {
                        stockManualRateHsnRef.current.hsn = true;
                        setStockHsnSac(e.target.value);
                      }}
                      placeholder={isPharmacy ? '3004' : 'Auto from name'}
                      className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                      GST %
                    </label>
                    <select
                      value={stockGstRate}
                      onChange={(e) => {
                        stockManualRateHsnRef.current.rate = true;
                        setStockGstRate(Number(e.target.value));
                      }}
                      className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md cursor-pointer"
                    >
                      {(activeRates.includes(stockGstRate)
                        ? activeRates
                        : [...activeRates, stockGstRate].sort((a, b) => a - b)
                      ).map((r) => (
                        <option key={r} value={r}>
                          {r}%
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Unit
                    </label>
                    <input
                      type="text"
                      maxLength={24}
                      value={stockUnit}
                      onChange={(e) => {
                        stockManualRateHsnRef.current.unit = true;
                        setStockUnit(e.target.value);
                      }}
                      placeholder={isPharmacy ? 'Strip / Bottle / Vial' : 'Nos / Pack / Kg'}
                      className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Rate (₹)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={stockRateStr}
                        onChange={(e) => setStockRateStr(e.target.value)}
                        placeholder="0.00"
                        className="w-full px-2 py-1.5 text-xs font-mono text-right bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Stock Qty *
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={stockQtyStr}
                        onChange={(e) => setStockQtyStr(e.target.value)}
                        placeholder="50"
                        className="w-full px-2 py-1.5 text-xs font-mono text-right bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Alert &lt;=
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={stockReorderStr}
                        onChange={(e) => setStockReorderStr(e.target.value)}
                        placeholder="10"
                        className="w-full px-2 py-1.5 text-xs font-mono text-right bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md"
                      />
                    </div>
                  </div>
                </div>

                {stockError && (
                  <div className="text-xs font-medium text-red-700 dark:text-rose-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded px-3 py-1.5">
                    {stockError}
                  </div>
                )}
                {stockNotice && (
                  <div className="text-xs font-medium text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded px-3 py-1.5">
                    {stockNotice}
                  </div>
                )}

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={stockFormBusy}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-emerald-700 rounded-md hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {stockFormBusy
                      ? 'Saving...'
                      : editingStockId
                        ? 'Update Stock Item'
                        : 'Save to Stock'}
                  </button>
                </div>
              </form>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <input
                type="text"
                value={stockSearch}
                onChange={(e) => setStockSearch(e.target.value)}
                placeholder={
                  isPharmacy
                    ? 'Search stock by medicine name, Batch No., or HSN...'
                    : 'Search stock by product name, SKU/Batch, or HSN...'
                }
                className="w-full sm:max-w-sm px-3 py-1.5 text-xs bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md"
              />
              <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                Showing {filteredStockRows.length} of {shopStockItems.length}{' '}
                {isPharmacy ? 'batches' : 'items'}
              </span>
            </div>

            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-md">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="px-3 py-2 text-left font-semibold">
                      {isPharmacy ? 'Medicine Name' : 'Product Name'}
                    </th>
                    <th className="px-3 py-2 text-left font-semibold">
                      {isPharmacy ? 'Batch No.' : 'SKU / Batch'}
                    </th>
                    <th className="px-3 py-2 text-center font-semibold">Expiry</th>
                    <th className="px-3 py-2 text-center font-semibold">HSN / GST</th>
                    <th className="px-3 py-2 text-right font-semibold">Rate (₹)</th>
                    <th className="px-3 py-2 text-right font-semibold">Available Stock</th>
                    <th className="px-3 py-2 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredStockRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={7}
                        className="px-4 py-6 text-center text-slate-500 dark:text-slate-400"
                      >
                        {shopStockItems.length === 0
                          ? isPharmacy
                            ? 'No medicine stock added yet. Add your first medicine batch above.'
                            : 'No stock items added yet. Add your first product above or upload a purchase bill.'
                          : 'No matching item or batch found.'}
                      </td>
                    </tr>
                  ) : (
                    filteredStockRows.map((stk) => {
                      const expStatus = getExpiryStatus(stk.expiryDate);
                      const isLow = stk.stockQty <= (stk.reorderLevel ?? 10);
                      const displayBatch =
                        !isPharmacy && normalizeBatchNo(stk.batchNo) === 'STD'
                          ? '—'
                          : stk.batchNo;
                      return (
                        <tr
                          key={stk.id}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                        >
                          <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">
                            {stk.itemName}
                          </td>
                          <td className="px-3 py-2 font-mono font-semibold text-slate-800 dark:text-slate-200">
                            {displayBatch}
                          </td>
                          <td className="px-3 py-2 text-center font-mono whitespace-nowrap">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[11px] font-medium ${
                                expStatus === 'expired'
                                  ? 'bg-red-100 dark:bg-red-950/60 text-red-800 dark:text-rose-300'
                                  : expStatus === 'expiring_soon'
                                    ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                                    : 'text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              {formatExpiryDisplay(stk.expiryDate)}
                              {expStatus === 'expired' ? ' (Exp)' : ''}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-center font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                            {stk.hsnSac} · {stk.gstRate}%
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                            {stk.rateInclGst > 0 ? formatINR(stk.rateInclGst) : '—'}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded font-semibold ${
                                stk.stockQty <= 0
                                  ? 'bg-red-100 dark:bg-red-950/60 text-red-800 dark:text-rose-300'
                                  : isLow
                                    ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                                    : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                              }`}
                            >
                              {stk.stockQty} {stk.unit}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleBillFromStock(stk)}
                                className="px-2 py-1 text-[11px] font-semibold text-white bg-teal-700 rounded hover:bg-teal-800 cursor-pointer"
                                title="Add this item to current invoice and open Bill tab"
                              >
                                + Bill
                              </button>
                              <button
                                type="button"
                                onClick={() => handleEditStockItem(stk)}
                                title="Edit / Restock Item"
                                className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-white rounded cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              {onDeletePharmacyStock && (
                                <button
                                  type="button"
                                  onClick={() => void onDeletePharmacyStock(stk.id)}
                                  title="Delete Stock Item"
                                  className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-rose-400 rounded cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* Bill / Invoice Builder + Preview + Saved History (kept mounted to preserve unsaved bill draft across tabs) */}
      <div className={activeSubTab === 'BILL' ? 'space-y-6' : 'hidden'}>

      {/* Builder Controls */}
      <div className="no-print k9-surface p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {isComposition
                ? 'Bill of Supply Details & Line Items'
                : 'Invoice Details & Line Items'}
            </h2>
            {editingInvoiceId && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11px] font-semibold rounded bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700">
                <Edit3 className="w-3 h-3" />
                Editing Saved Bill
              </span>
            )}
          </div>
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

        {/* Document Type (Tax Invoice / Credit Note / Debit Note) & Reverse Charge (RCM) */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-md bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Document Type:
            </span>
            <div className="inline-flex items-center gap-1 p-0.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md">
              {(
                [
                  { id: 'INVOICE', label: isComposition ? 'Bill of Supply' : 'Tax Invoice' },
                  { id: 'CREDIT_NOTE', label: 'Credit Note (9B)' },
                  { id: 'DEBIT_NOTE', label: 'Debit Note (9B)' },
                ] as const
              ).map((docOpt) => (
                <button
                  key={docOpt.id}
                  type="button"
                  onClick={() => {
                    setDocumentType(docOpt.id);
                    if (!editingInvoiceId) {
                      manualInvoiceNoRef.current = false;
                      setJustSavedInvoiceNo(null);
                    }
                    setSavedStatus('idle');
                    setSavedMessage('');
                  }}
                  className={`px-2.5 py-1 text-xs font-semibold rounded transition-colors cursor-pointer ${
                    documentType === docOpt.id
                      ? docOpt.id === 'CREDIT_NOTE'
                        ? 'bg-rose-700 text-white'
                        : docOpt.id === 'DEBIT_NOTE'
                          ? 'bg-sky-700 text-white'
                          : 'bg-slate-900 dark:bg-teal-600 text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {docOpt.label}
                </button>
              ))}
            </div>
          </div>

          {!isComposition && (
            <label className="inline-flex items-center gap-2 text-xs text-slate-800 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={isReverseCharge}
                onChange={(e) => setIsReverseCharge(e.target.checked)}
                className="rounded border-slate-400 text-amber-700 focus:ring-amber-600"
              />
              <span className="font-semibold">Reverse Charge (RCM)</span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                (Recipient pays tax — GSTR-1 Y)
              </span>
            </label>
          )}
        </div>

        {/* Supplier Details Verification & Quick Edit (Single Central Config) */}
        <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-800/50 px-3.5 py-2.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="text-slate-700 dark:text-slate-300 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Supplier:
              </span>
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {supplierDetails.shopName}
              </span>
              <span className="text-slate-400">·</span>
              <span>{supplierDetails.address}</span>
              <span className="text-slate-400">·</span>
              <span className="font-mono">
                GSTIN: {supplierDetails.gstin || '—'}
              </span>
              <span className="text-slate-400">·</span>
              <span>
                {supplierDetails.stateName} ({supplierDetails.stateCode})
              </span>
              {supplierDetails.phone && (
                <>
                  <span className="text-slate-400">·</span>
                  <span className="font-mono">Ph: {supplierDetails.phone}</span>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setSupplierNotice('');
                setEditingSupplier((prev) => !prev);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-teal-800 dark:text-teal-300 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded hover:border-teal-600 cursor-pointer shrink-0"
            >
              <Edit3 className="w-3 h-3" />
              {editingSupplier ? 'Close Supplier Edit' : 'Edit Supplier'}
            </button>
          </div>

          {supplierNotice && (
            <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
              {supplierNotice}
            </div>
          )}

          {editingSupplier && (
            <div className="pt-2 border-t border-slate-200 dark:border-slate-700 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Supplier Name
                </label>
                <input
                  type="text"
                  value={supplierDetails.shopName}
                  onChange={(e) =>
                    setSupplierDetails((prev) => ({
                      ...prev,
                      shopName: e.target.value,
                    }))
                  }
                  className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md"
                />
              </div>
              <div className="lg:col-span-2">
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Supplier Address
                </label>
                <input
                  type="text"
                  value={supplierDetails.address}
                  onChange={(e) =>
                    setSupplierDetails((prev) => ({
                      ...prev,
                      address: e.target.value,
                    }))
                  }
                  placeholder="Republic Venghlun"
                  className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Supplier GSTIN
                </label>
                <input
                  type="text"
                  maxLength={15}
                  value={supplierDetails.gstin}
                  onChange={(e) => {
                    const upper = e.target.value
                      .toUpperCase()
                      .replace(/[^A-Z0-9]/g, '')
                      .slice(0, 15);
                    const matchedState =
                      upper.length >= 2 ? getStateByCode(upper.slice(0, 2)) : undefined;
                    setSupplierDetails((prev) => ({
                      ...prev,
                      gstin: upper,
                      ...(matchedState
                        ? {
                            stateCode: matchedState.code,
                            stateName: matchedState.name,
                          }
                        : {}),
                    }));
                  }}
                  className="w-full px-2.5 py-1.5 text-xs font-mono uppercase bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Supplier Phone
                </label>
                <input
                  type="text"
                  maxLength={32}
                  value={supplierDetails.phone}
                  onChange={(e) =>
                    setSupplierDetails((prev) => ({
                      ...prev,
                      phone: e.target.value,
                    }))
                  }
                  placeholder="+91 ..."
                  className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Supplier State
                </label>
                <select
                  value={supplierDetails.stateCode}
                  onChange={(e) => {
                    const st = getStateByCode(e.target.value);
                    setSupplierDetails((prev) => ({
                      ...prev,
                      stateCode: e.target.value,
                      stateName: st?.name ?? prev.stateName,
                    }));
                  }}
                  className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md cursor-pointer"
                >
                  {INDIAN_STATES.map((st) => (
                    <option key={st.code} value={st.code}>
                      {st.code} — {st.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2 lg:col-span-4 flex flex-wrap items-end justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    writeLocalSupplierOverride(shop.id, null);
                    const reset = resolveSupplierDetails(shop, {});
                    setSupplierDetails(reset);
                    setSupplierNotice('Reset supplier details to shop profile.');
                  }}
                  className="px-2.5 py-1.5 text-xs text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 cursor-pointer"
                >
                  Reset
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const cleaned: SupplierDetailsConfig = {
                      shopName: supplierDetails.shopName.trim() || shop.shopName,
                      address: supplierDetails.address.trim() || shop.address,
                      gstin: supplierDetails.gstin.trim().toUpperCase(),
                      stateCode: supplierDetails.stateCode || shop.stateCode,
                      stateName: supplierDetails.stateName || shop.stateName,
                      phone: supplierDetails.phone.trim(),
                    };
                    setSupplierDetails(cleaned);
                    writeLocalSupplierOverride(shop.id, cleaned);
                    onUpdateShop?.(shop.id, cleaned);
                    setEditingSupplier(false);
                    setSupplierNotice('Supplier details updated and applied to invoice preview & PDF.');
                  }}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800 cursor-pointer"
                >
                  Save Supplier
                </button>
              </div>
            </div>
          )}
        </div>

        <div
          className={`grid grid-cols-1 sm:grid-cols-2 ${
            isComposition ? 'lg:grid-cols-4' : 'lg:grid-cols-5'
          } gap-3.5`}
        >
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label className="block text-[13px] font-medium text-slate-700 dark:text-slate-300">
                {isComposition ? 'Bill No' : 'Invoice No'}
              </label>
              <button
                type="button"
                onClick={() => {
                  setPrefixDraft(activeShopPrefix);
                  setEditingPrefix((prev) => !prev);
                }}
                className="text-xs font-mono text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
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
              className={`w-full px-3 py-2 text-[13px] font-mono border rounded-md ${
                isDuplicateInvoiceNo && !isJustSavedCurrent
                  ? 'border-amber-400 dark:border-amber-600'
                  : 'border-slate-300 dark:border-slate-700'
              }`}
            />
            {isJustSavedCurrent ? (
              <div className="mt-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                Saved — click New Invoice for next bill
              </div>
            ) : isDuplicateInvoiceNo ? (
              <div className="mt-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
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
                  className="w-24 px-2 py-1 text-xs font-mono uppercase border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800"
                />
                <button
                  type="button"
                  onClick={() => applyCustomPrefix(prefixDraft)}
                  className="px-2 py-1 text-xs font-semibold text-white bg-teal-600 rounded hover:bg-teal-700 cursor-pointer"
                >
                  Apply
                </button>
                {customPrefix && (
                  <button
                    type="button"
                    onClick={() => applyCustomPrefix('')}
                    className="px-1.5 py-1 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                  >
                    Auto
                  </button>
                )}
              </div>
            )}
          </div>
          <div>
            <label className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              {isComposition ? 'Bill Date' : 'Invoice Date'}
            </label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-3 py-2 text-[13px] font-mono border border-slate-300 dark:border-slate-700 rounded-md"
            />
          </div>
          <div>
            <label className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Buyer / Customer Name
            </label>
            <input
              type="text"
              value={buyerName}
              onChange={(e) => setBuyerName(e.target.value)}
              placeholder={isArmsDealer ? 'License Holder / Buyer Name' : 'Buyer Name'}
              className="w-full px-3 py-2 text-[13px] border border-slate-300 dark:border-slate-700 rounded-md placeholder:text-slate-400"
            />
          </div>
          {!isComposition && (
            <div>
              <label className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Buyer GSTIN
              </label>
              <input
                type="text"
                disabled={supplyMode === 'SALES_B2C'}
                value={buyerGstin}
                onChange={(e) => handleBuyerGstinChange(e.target.value)}
                placeholder={supplyMode === 'SALES_B2C' ? 'Unregistered' : '15-char GSTIN'}
                className="w-full px-3 py-2 text-[13px] font-mono uppercase border border-slate-300 dark:border-slate-700 rounded-md disabled:bg-slate-100 dark:disabled:bg-slate-800/60 placeholder:text-slate-400"
              />
            </div>
          )}
          <div>
            <label className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Place of Supply
            </label>
            <select
              value={buyerStateCode}
              onChange={(e) => setBuyerStateCode(e.target.value)}
              className="w-full px-3 py-2 text-[13px] border border-slate-300 dark:border-slate-700 rounded-md cursor-pointer"
            >
              {INDIAN_STATES.map((st) => (
                <option key={st.code} value={st.code}>
                  {st.code} — {st.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Buyer Address & Contact Phone (All Shops) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div className="sm:col-span-2">
            <label className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Buyer / Customer Address
            </label>
            <input
              type="text"
              maxLength={300}
              value={buyerAddress}
              onChange={(e) => setBuyerAddress(e.target.value)}
              placeholder="House No, Locality / Veng, Town / District, State"
              className="w-full px-3 py-2 text-[13px] bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md placeholder:text-slate-400"
            />
          </div>
          <div>
            <label className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Buyer Contact Phone
            </label>
            <input
              type="text"
              maxLength={32}
              value={buyerPhone}
              onChange={(e) => setBuyerPhone(e.target.value)}
              placeholder="+91 94361 ..."
              className="w-full px-3 py-2 text-[13px] font-mono bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md placeholder:text-slate-400"
            />
          </div>
        </div>

        {/* Original Invoice Reference & Reason for Credit / Debit Notes */}
        {documentType !== 'INVOICE' && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 p-3.5 rounded-lg border border-rose-200/80 dark:border-rose-800/60 bg-rose-50/40 dark:bg-rose-950/20">
            <div>
              <label className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                Original Invoice No. (GSTR-1 9B)
              </label>
              <input
                type="text"
                maxLength={80}
                value={originalInvoiceNo}
                onChange={(e) => setOriginalInvoiceNo(e.target.value)}
                placeholder={`e.g. ${activeShopPrefix}/${currentFyShort}/001`}
                className="w-full px-3 py-2 text-[13px] font-mono bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md"
              />
            </div>
            <div>
              <label className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                Original Invoice Date
              </label>
              <input
                type="date"
                value={originalInvoiceDate}
                onChange={(e) => setOriginalInvoiceDate(e.target.value)}
                className="w-full px-3 py-2 text-[13px] font-mono bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md"
              />
            </div>
            <div>
              <label className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                Reason for {documentType === 'CREDIT_NOTE' ? 'Credit Note' : 'Debit Note'}
              </label>
              <input
                type="text"
                maxLength={160}
                value={noteReason}
                onChange={(e) => setNoteReason(e.target.value)}
                placeholder="e.g. Sales Return / Rate Difference / Discount"
                className="w-full px-3 py-2 text-[13px] bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md"
              />
            </div>
          </div>
        )}

        {/* Original Invoice Reference & Reason for Credit / Debit Notes */}
        {documentType !== 'INVOICE' && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 p-3.5 rounded-lg border border-rose-200/80 dark:border-rose-800/60 bg-rose-50/40 dark:bg-rose-950/20">
            <div>
              <label className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                Original Invoice No. (GSTR-1 9B)
              </label>
              <input
                type="text"
                maxLength={80}
                value={originalInvoiceNo}
                onChange={(e) => setOriginalInvoiceNo(e.target.value)}
                placeholder={`e.g. ${activeShopPrefix}/${currentFyShort}/001`}
                className="w-full px-3 py-2 text-[13px] font-mono bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md"
              />
            </div>
            <div>
              <label className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                Original Invoice Date
              </label>
              <input
                type="date"
                value={originalInvoiceDate}
                onChange={(e) => setOriginalInvoiceDate(e.target.value)}
                className="w-full px-3 py-2 text-[13px] font-mono bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md"
              />
            </div>
            <div>
              <label className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                Reason for {documentType === 'CREDIT_NOTE' ? 'Credit Note' : 'Debit Note'}
              </label>
              <input
                type="text"
                maxLength={160}
                value={noteReason}
                onChange={(e) => setNoteReason(e.target.value)}
                placeholder="e.g. Sales Return / Rate Difference / Discount"
                className="w-full px-3 py-2 text-[13px] bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md"
              />
            </div>
          </div>
        )}

        {/* Arms Compliance Section */}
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
          <table
            className={`w-full ${
              isArmsDealer || isPharmacy ? 'min-w-[1000px]' : 'min-w-[780px]'
            } text-[13px]`}
          >
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-3 py-2 text-left font-semibold">
                  {isArmsDealer
                    ? 'Category / Make & Model'
                    : isPharmacy
                      ? 'Medicine / Item Name'
                      : 'Item Description'}{' '}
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
                {isPharmacy && (
                  <>
                    <th className="px-2.5 py-2 text-left font-semibold w-32">
                      Batch No.
                      <span className="block text-[10px] font-normal text-emerald-700 dark:text-emerald-400">
                        Auto-fills Exp
                      </span>
                    </th>
                    <th className="px-2.5 py-2 text-left font-semibold w-40">
                      Expiry
                      <span className="block text-[10px] font-normal text-slate-500 dark:text-slate-400">
                        Month / Year
                      </span>
                    </th>
                  </>
                )}
                <th className="px-3 py-2 text-left font-semibold w-28">HSN/SAC</th>
                <th className="px-3 py-2 text-right font-semibold w-20">Qty</th>
                <th className="px-3 py-2 text-left font-semibold w-20">Unit</th>
                <th className="px-3 py-2 text-right font-semibold w-28">
                  Rate (₹)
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
                  Price (₹)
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
              {items.map((item) => {
                const matchedStock =
                  shopStockItems.length > 0
                    ? findMatchingStockItemForLine(shopStockItems, item)
                    : undefined;
                const expStatus = isPharmacy
                  ? getExpiryStatus(item.expiryDate)
                  : 'unknown';
                const exceedsStock = Boolean(
                  matchedStock && item.quantity > matchedStock.stockQty
                );

                return (
                  <tr key={item.id}>
                    <td className="px-2 py-1.5">
                      <input
                        type="text"
                        value={item.description}
                        onFocus={() => setFocusedItemId(item.id)}
                        onBlur={() =>
                          window.setTimeout(() => {
                            setFocusedItemId((curr) =>
                              curr === item.id ? null : curr
                            );
                          }, 160)
                        }
                        onChange={(e) =>
                          handleDescriptionChange(item.id, e.target.value)
                        }
                        placeholder={
                          isArmsDealer
                            ? 'e.g. IOF .32 Revolver, 12 Bore DBBL, .177 Air Rifle...'
                            : isPharmacy
                              ? 'e.g. IVF Normal Saline 500ml, Paracetamol 650...'
                              : 'Type item name (auto-fills Stock, HSN & GST %)...'
                        }
                        className="w-full px-2.5 py-1.5 border border-slate-200 dark:border-slate-800 rounded text-[13px] focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700 placeholder:text-slate-400"
                      />
                      {!isPharmacy && matchedStock && (
                        <div
                          className={`mt-0.5 text-[10px] font-mono flex items-center gap-1 ${
                            exceedsStock
                              ? 'text-red-600 dark:text-rose-400 font-semibold'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {exceedsStock && (
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                          )}
                          <span>
                            Stock: {matchedStock.stockQty} {matchedStock.unit}
                          </span>
                        </div>
                      )}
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
                            className="w-full px-2 py-1.5 border border-slate-200 dark:border-slate-800 rounded text-[13px] font-mono"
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
                            className="w-full px-2 py-1.5 border border-slate-200 dark:border-slate-800 rounded text-[13px] font-mono"
                          />
                        </td>
                      </>
                    )}
                    {isPharmacy && (
                      <>
                        <td className="px-2 py-1.5">
                          <input
                            type="text"
                            maxLength={48}
                            value={item.batchNo ?? ''}
                            onFocus={() => setFocusedItemId(item.id)}
                            onBlur={() =>
                              window.setTimeout(() => {
                                setFocusedItemId((curr) =>
                                  curr === item.id ? null : curr
                                );
                              }, 160)
                            }
                            onChange={(e) =>
                              handleBatchNoChange(item.id, e.target.value)
                            }
                            placeholder="Batch No."
                            className="w-full px-2 py-1.5 border border-slate-200 dark:border-slate-800 rounded text-[13px] font-mono uppercase"
                          />
                          {matchedStock && (
                            <div
                              className={`mt-0.5 text-[10px] font-mono flex items-center gap-1 ${
                                exceedsStock
                                  ? 'text-red-600 dark:text-rose-400 font-semibold'
                                  : 'text-emerald-700 dark:text-emerald-400'
                              }`}
                            >
                              {exceedsStock && (
                                <AlertTriangle className="w-3 h-3 shrink-0" />
                              )}
                              <span>
                                Stock: {matchedStock.stockQty} {matchedStock.unit}
                              </span>
                            </div>
                          )}
                        </td>
                        <td className="px-2 py-1.5 min-w-[164px]">
                          <ExpiryDropdown
                            compact
                            value={item.expiryDate ?? ''}
                            onChange={(nextExpiry) =>
                              updateItem(
                                item.id,
                                { expiryDate: nextExpiry },
                                false
                              )
                            }
                            toneClass={
                              expStatus === 'expired'
                                ? 'border-red-400 dark:border-rose-700 bg-red-50/40 dark:bg-red-950/30'
                                : expStatus === 'expiring_soon'
                                  ? 'border-amber-400 dark:border-amber-700 bg-white dark:bg-slate-800/90'
                                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800/90'
                            }
                          />
                          {batchAutoRowId === item.id && item.expiryDate ? (
                            <div className="mt-0.5 text-[10px] text-emerald-700 dark:text-emerald-400 font-medium">
                              Auto Exp: {formatExpiryDisplay(item.expiryDate)}
                            </div>
                          ) : expStatus === 'expired' ? (
                            <div className="mt-0.5 text-[10px] text-red-600 dark:text-rose-400 font-semibold">
                              Expired!
                            </div>
                          ) : expStatus === 'expiring_soon' ? (
                            <div className="mt-0.5 text-[10px] text-amber-700 dark:text-amber-400 font-medium">
                              Expiring soon
                            </div>
                          ) : null}
                        </td>
                      </>
                    )}
                    <td className="px-2 py-1.5">
                      <div className="relative flex items-center">
                        <input
                          type="text"
                          value={item.hsnSac}
                          onChange={(e) => updateItem(item.id, { hsnSac: e.target.value })}
                          placeholder={
                            isArmsDealer
                              ? '9302/9303'
                              : isPharmacy
                                ? '3004'
                                : 'Auto'
                          }
                          className="w-full px-2 py-1.5 border border-slate-200 dark:border-slate-800 rounded text-[13px] font-mono"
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
                        onWheel={(e) => e.currentTarget.blur()}
                        onKeyDown={(e) => {
                          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                            e.preventDefault();
                          }
                        }}
                        onChange={(e) =>
                          updateItem(item.id, { quantity: Number(e.target.value) || 0 })
                        }
                        className="no-spinner appearance-none w-full px-2 py-1.5 border border-slate-200 dark:border-slate-800 rounded text-[13px] font-mono text-right"
                      />
                    </td>
                    <td className="px-2 py-1.5">
                      <input
                        type="text"
                        value={item.unit}
                        onChange={(e) => updateItem(item.id, { unit: e.target.value })}
                        className="w-full px-2 py-1.5 border border-slate-200 dark:border-slate-800 rounded text-[13px]"
                      />
                    </td>
                    <td className="px-2 py-1.5">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={item.mrp ?? ''}
                        onWheel={(e) => e.currentTarget.blur()}
                        onKeyDown={(e) => {
                          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                            e.preventDefault();
                          }
                        }}
                        onChange={(e) => handleMrpChange(item.id, e.target.value)}
                        placeholder="Rate"
                        title="Enter Rate (inclusive of GST) to auto-fill ex-GST Price"
                        className="no-spinner appearance-none w-full px-2 py-1.5 border border-teal-200 dark:border-teal-800/80 bg-teal-50/30 dark:bg-teal-950/30 rounded text-[13px] font-mono text-right focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                      />
                    </td>
                    {!isComposition && (
                      <td className="px-2 py-1.5">
                        <select
                          value={item.gstRate}
                          onChange={(e) =>
                            updateItem(item.id, {
                              gstRate: Number(e.target.value),
                            })
                          }
                          className="w-full px-1.5 py-1.5 border border-slate-200 dark:border-slate-800 rounded text-[13px] font-mono cursor-pointer"
                        >
                          {(activeRates.includes(item.gstRate)
                            ? activeRates
                            : [...activeRates, item.gstRate].sort((a, b) => a - b)
                          ).map((r) => (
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
                        onWheel={(e) => e.currentTarget.blur()}
                        onKeyDown={(e) => {
                          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                            e.preventDefault();
                          }
                        }}
                        onChange={(e) => handleRateChange(item.id, e.target.value)}
                        title="Ex-GST Price (auto-filled from Rate, or edit manually)"
                        className="no-spinner appearance-none w-full px-2 py-1.5 border border-slate-200 dark:border-slate-800 rounded text-[13px] font-mono text-right"
                      />
                    </td>
                    <td className="px-3 py-1.5 text-right font-mono tabular-nums font-medium text-[13px]">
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
                );
              })}
            </tbody>
          </table>
        </div>

        {/* In-Stock Inventory Quick-Pick (Pharmacy & General / Retail) */}
        {activeFocusedItem && activeStockSuggestions.length > 0 && (
          <div className="bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/80 rounded-md px-3 py-2.5 space-y-1.5">
            <div className="text-[11px] font-semibold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
              <Package className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
              <span>
                {isPharmacy
                  ? 'In-Stock Medicine Batches (click to auto-fill Batch, Expiry, Rate & Stock link):'
                  : 'In-Stock Products (click to auto-fill HSN, GST %, Rate & Stock link):'}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {activeStockSuggestions.map((stk) => {
                const showBatchBadge =
                  isPharmacy || normalizeBatchNo(stk.batchNo) !== 'STD';
                return (
                  <button
                    key={stk.id}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      applyStockItemToRow(activeFocusedItem.id, stk);
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs bg-white dark:bg-slate-800/90 border border-emerald-200 dark:border-emerald-800 rounded hover:border-emerald-600 text-slate-800 dark:text-slate-200 cursor-pointer"
                  >
                    <span className="font-semibold">{stk.itemName}</span>
                    {showBatchBadge && (
                      <span className="font-mono text-[11px] text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 px-1 rounded">
                        {stk.batchNo}
                      </span>
                    )}
                    {stk.expiryDate && (
                      <span className="font-mono text-[11px] text-slate-600 dark:text-slate-400">
                        Exp {formatExpiryDisplay(stk.expiryDate)}
                      </span>
                    )}
                    <span className="font-mono text-[11px] text-teal-700 dark:text-teal-400">
                      Qty: {stk.stockQty} {stk.unit}
                    </span>
                    {stk.rateInclGst > 0 && (
                      <span className="font-mono text-[11px] font-semibold text-slate-900 dark:text-slate-100">
                        ₹{stk.rateInclGst}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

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
            onClick={() =>
              setItems((prev) => [
                ...prev,
                createEmptyItem(isComposition, defaultUnit),
              ])
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Line Item
          </button>

          <div className="flex items-center gap-2 flex-1 max-w-lg">
            <label className="text-[13px] font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap">
              Terms:
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-[13px] border border-slate-300 dark:border-slate-700 rounded-md"
            />
          </div>
        </div>

        {/* Bottom Quick Save & New Invoice Bar */}
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="text-[13px] text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-x-4 gap-y-1">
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
            {(() => {
              const rawTotal = isComposition
                ? aggregated.totalTaxable
                : aggregated.totalAmount;
              const { roundOffDiff } = getGrandTotalRoundOff(rawTotal, roundMode);
              const isRoundedGrandTotal = roundMode !== 'exact';
              const roundRuleLabel = getFigureRoundRuleLabel(roundMode);
              return (
                <>
                  {(isRoundedGrandTotal || roundOffDiff !== 0) && (
                    <span>
                      Round Off{roundRuleLabel ? ` (${roundRuleLabel})` : ''}:{' '}
                      <strong className="font-mono text-slate-900 dark:text-slate-100">
                        {roundOffDiff > 0
                          ? `+${formatExactINR(roundOffDiff)}`
                          : roundOffDiff < 0
                            ? `-${formatExactINR(Math.abs(roundOffDiff))}`
                            : formatExactINR(0)}
                      </strong>
                    </span>
                  )}
                  <span>
                    {documentType === 'CREDIT_NOTE'
                      ? 'Credit Note Total'
                      : documentType === 'DEBIT_NOTE'
                        ? 'Debit Note Total'
                        : 'Grand Total'}
                    {isRoundedGrandTotal ? ' (Rounded)' : ''}:{' '}
                    <strong
                      className={`font-mono text-[15px] ${
                        documentType === 'CREDIT_NOTE'
                          ? 'text-rose-700 dark:text-rose-400'
                          : 'text-teal-800 dark:text-teal-300'
                      }`}
                    >
                      {documentType === 'CREDIT_NOTE' ? '-' : ''}
                      {formatGrandTotalINR(rawTotal)}
                    </strong>
                  </span>
                </>
              );
            })()}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {editingInvoiceId && (
              <button
                type="button"
                disabled={saving}
                onClick={() => resetForNewInvoice()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-md hover:bg-rose-100 dark:hover:bg-rose-950/60 transition-colors whitespace-nowrap cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Cancel Edit
              </button>
            )}

            <button
              type="button"
              disabled={saving || isDuplicateInvoiceNo}
              onClick={() => void handleSaveLedger()}
              title={
                isDuplicateInvoiceNo
                  ? 'This Document No is already saved. Click New Blank Invoice to create another bill.'
                  : undefined
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-55 disabled:cursor-not-allowed transition-colors whitespace-nowrap cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {saving
                ? 'Saving...'
                : editingInvoiceId
                  ? 'Update Saved Bill'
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
              {editingInvoiceId ? 'Update & New Invoice' : 'Save & New Invoice'}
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
      <div className="pb-4">
        <TaxInvoiceSheet
          shop={effectiveShop ?? shop}
          invoice={previewInvoice}
          paperSize={paperSize}
        />
      </div>

      {/* Saved Bills & 24-Hour Edit Window */}
      <section className="no-print k9-surface overflow-hidden mb-10">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Saved Bills &amp; {clientMode ? '24-Hour Edit Window' : 'Sales History'} ({shopInvoices.length})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {clientMode
                ? 'You can edit or delete bills you created within 24 hours of saving. Older bills or consultant entries are locked for GST filing safety.'
                : 'Load any saved sales invoice, Credit Note, or Debit Note to print, update, or delete.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {showSavedHistory && shopInvoices.length > 0 && (
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Search bill no, buyer..."
                  className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800/70 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                />
              </div>
            )}
            <button
              type="button"
              onClick={() => setShowSavedHistory((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
            >
              {showSavedHistory ? (
                <>
                  <ChevronUp className="w-3.5 h-3.5" />
                  Hide Saved Bills
                </>
              ) : (
                <>
                  <ChevronDown className="w-3.5 h-3.5" />
                  Show Saved Bills
                </>
              )}
            </button>
          </div>
        </div>

        {showSavedHistory && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-2.5 text-left font-semibold">Date</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Bill / Note No</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Buyer / Party</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Amount</th>
                  {clientMode && (
                    <th className="px-4 py-2.5 text-left font-semibold">Edit Window</th>
                  )}
                  <th className="px-4 py-2.5 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredSavedHistory.length === 0 ? (
                  <tr>
                    <td
                      colSpan={clientMode ? 6 : 5}
                      className="px-4 py-6 text-center text-slate-500 dark:text-slate-400"
                    >
                      {shopInvoices.length === 0
                        ? 'No saved sales bills yet. Save an invoice above to see it here.'
                        : 'No matching saved bills found.'}
                    </td>
                  </tr>
                ) : (
                  filteredSavedHistory.slice(0, 50).map((inv) => {
                    const dt = getInvoiceDocumentType(inv);
                    const sign = getInvoiceSign(inv);
                    const editWindow = clientMode
                      ? getClientEditWindowStatus(inv, currentUserUid, nowMs)
                      : {
                          canModify: true,
                          reason: 'WITHIN_WINDOW' as const,
                          remainingMs: 0,
                          remainingLabel: 'Consultant',
                        };
                    const canEdit = Boolean(onUpdateInvoice) && (!clientMode || editWindow.canModify);
                    const canDelete = Boolean(onDeleteInvoice) && (!clientMode || editWindow.canModify);
                    const isCurrentlyEditing = editingInvoiceId === inv.id;

                    return (
                      <tr
                        key={inv.id}
                        className={
                          isCurrentlyEditing
                            ? 'bg-teal-50/60 dark:bg-teal-950/30'
                            : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                        }
                      >
                        <td className="px-4 py-2.5 font-mono tabular-nums whitespace-nowrap">
                          {inv.date}
                        </td>
                        <td className="px-4 py-2.5 font-mono font-medium whitespace-nowrap">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-slate-900 dark:text-slate-100">
                              {inv.invoiceNo}
                            </span>
                            {dt === 'CREDIT_NOTE' && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                                CR NOTE
                              </span>
                            )}
                            {dt === 'DEBIT_NOTE' && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
                                DR NOTE
                              </span>
                            )}
                            {inv.isReverseCharge && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                                RCM
                              </span>
                            )}
                            {inv.pendingOfflineSync && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300">
                                Offline
                              </span>
                            )}
                          </div>
                          {inv.originalInvoiceNo && (
                            <div className="text-[10px] font-sans text-slate-500 dark:text-slate-400">
                              Orig: {inv.originalInvoiceNo}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {inv.partyName || 'Walk-in Retail Customer'}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            {inv.category === 'SALES_B2B' && inv.partyGstin
                              ? inv.partyGstin
                              : 'B2C Retail'}
                          </div>
                        </td>
                        <td
                          className={`px-4 py-2.5 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                            sign < 0
                              ? 'text-rose-700 dark:text-rose-400'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {sign < 0 ? '-' : ''}
                          {formatGrandTotalINR(inv.totalAmount)}
                        </td>
                        {clientMode && (
                          <td className="px-4 py-2.5 whitespace-nowrap">
                            {editWindow.canModify ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                                <Clock className="w-3 h-3" />
                                {editWindow.remainingLabel}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
                                <Lock className="w-3 h-3" />
                                {editWindow.remainingLabel}
                              </span>
                            )}
                          </td>
                        )}
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          {confirmDeleteId === inv.id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={deletingInvoiceId === inv.id}
                                onClick={() => void handleDeleteSavedInvoice(inv)}
                                className="px-2 py-1 text-[11px] font-semibold text-white bg-red-700 rounded hover:bg-red-800 disabled:opacity-50 cursor-pointer"
                              >
                                {deletingInvoiceId === inv.id ? 'Deleting...' : 'Confirm'}
                              </button>
                              <button
                                type="button"
                                disabled={deletingInvoiceId === inv.id}
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  loadExistingInvoice(inv.id, 'view');
                                  window.setTimeout(
                                    () => exportTaxInvoicePdf(effectiveShop ?? shop, inv, paperSize),
                                    50
                                  );
                                }}
                                title="View & Download PDF"
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                              >
                                <Printer className="w-3 h-3" />
                                PDF
                              </button>
                              {onUpdateInvoice && (
                                <button
                                  type="button"
                                  disabled={!canEdit}
                                  onClick={() => loadExistingInvoice(inv.id, 'edit')}
                                  title={
                                    canEdit
                                      ? 'Edit this saved bill'
                                      : editWindow.remainingLabel
                                  }
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-teal-800 dark:text-teal-300 bg-teal-50/70 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 rounded hover:bg-teal-100 dark:hover:bg-teal-900/50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                                >
                                  <Edit3 className="w-3 h-3" />
                                  Edit
                                </button>
                              )}
                              {onDeleteInvoice && (
                                <button
                                  type="button"
                                  disabled={!canDelete}
                                  onClick={() => setConfirmDeleteId(inv.id)}
                                  title={
                                    canDelete
                                      ? 'Delete this saved bill'
                                      : editWindow.remainingLabel
                                  }
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-rose-700 dark:text-rose-300 bg-rose-50/70 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded hover:bg-rose-100 dark:hover:bg-rose-900/50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  Delete
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
      </div>
    </div>
  );
}
