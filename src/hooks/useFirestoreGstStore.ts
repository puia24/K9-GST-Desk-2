import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  DocumentData,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  Query,
  query,
  QueryDocumentSnapshot,
  QuerySnapshot,
  runTransaction,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  UpdateData,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_FIRM_SETTINGS } from '../data/seedData';
import {
  buildGrantId,
  CONSULTANT_ADMIN_EMAIL,
  db,
  encodeEmailKey,
  getProviderEmail,
  getUserEmail,
} from '../firebase';
import {
  ClientAccessRequest,
  ClientMonthlyFeeRecord,
  DEFAULT_GST_RATES,
  DEFAULT_GST_TAX_CONFIG,
  FirmSettings,
  GstChallanCredit,
  GstInvoice,
  GstRate,
  GstRegistrationType,
  GstTaxConfig,
  HsnRateOverride,
  InvoiceLineItem,
  InvoiceTaxSlab,
  PharmacyStockItem,
  ShopClient,
  ShopClientGrant,
  TaxDeskBackupPayload,
} from '../types/gst';
import { handleFirestoreError, OperationType } from '../utils/firestoreErrors';
import { round2 } from '../utils/gstCalculations';
import {
  buildPharmacyStockId,
  findMatchingStockItemForLine,
  normalizeBatchNo,
  normalizeExpiryValue,
  normalizeItemNameKey,
} from '../utils/pharmacyUtils';

const LOCAL_STORAGE_KEYS = {
  SHOPS: 'taxdesk_gst_shops_v1',
  INVOICES: 'taxdesk_gst_invoices_v1',
  CHALLANS: 'taxdesk_gst_challans_v1',
  ACTIVE_SHOP: 'taxdesk_gst_active_shop_v1',
  SELECTED_MONTH: 'taxdesk_gst_selected_month_v1',
  FIRM_SETTINGS: 'taxdesk_gst_firm_settings_v1',
  FEE_RECORDS: 'taxdesk_gst_fee_records_v1',
};

const OFFLINE_CLIENT_KEYS = {
  PROFILE: 'k9_client_offline_profile_v1',
  PENDING_QUEUE: 'k9_client_offline_invoices_v1',
  CACHED_INVOICES: 'k9_client_cached_invoices_v1',
  CACHED_STOCK: 'k9_client_cached_pharmacy_stock_v1',
  GST_TAX_CONFIG: 'k9_gst_tax_config_v1',
};

interface CachedClientProfile {
  uid: string;
  email: string;
  shops: ShopClient[];
  updatedAt: string;
}

interface QueuedOfflineInvoice {
  uid: string;
  email: string;
  invoice: GstInvoice;
}

export interface ClearBillDataOptions {
  shopId?: string;
  includeInvoices?: boolean;
  includeChallans?: boolean;
  includeFeeRecords?: boolean;
  includePharmacyStock?: boolean;
}

export interface ClearBillDataResult {
  invoicesDeleted: number;
  challansDeleted: number;
  feeRecordsDeleted: number;
  stockDeleted: number;
}

function getCurrentYearMonth(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function cleanStr(val: unknown, maxLen: number, fallback = ''): string {
  const s = typeof val === 'string' ? val.trim() : fallback;
  return s.slice(0, maxLen);
}

function cleanId(val: unknown, maxLen = 64): string {
  const raw = typeof val === 'string' ? val.trim() : '';
  const safe = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, maxLen);
  return safe || `id-${Date.now()}`;
}

function cleanNum(val: unknown): number {
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function cleanGstRate(val: unknown): GstRate {
  const n = Number(val);
  if (Number.isFinite(n) && n >= 0 && n <= 100) {
    return round2(n);
  }
  return 18;
}

function normalizeHsnCodeKey(raw: unknown): string {
  return typeof raw === 'string'
    ? raw.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 16)
    : '';
}

function sanitizeGstTaxConfig(raw: unknown): GstTaxConfig {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawRates = Array.isArray(obj.activeRates) ? obj.activeRates : DEFAULT_GST_RATES;
  const rateSet = new Set<number>([0]);
  for (const r of rawRates) {
    const num = Number(r);
    if (Number.isFinite(num) && num >= 0 && num <= 100) {
      rateSet.add(round2(num));
    }
    if (rateSet.size >= 20) break;
  }
  const activeRates = Array.from(rateSet).sort((a, b) => a - b);
  if (activeRates.length === 0) activeRates.push(...DEFAULT_GST_RATES);

  const rawOverrides = Array.isArray(obj.hsnOverrides) ? obj.hsnOverrides : [];
  const seenHsn = new Set<string>();
  const hsnOverrides: HsnRateOverride[] = [];
  for (const item of rawOverrides) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const hsnSac = normalizeHsnCodeKey(rec.hsnSac);
    if (hsnSac.length < 2 || seenHsn.has(hsnSac)) continue;
    seenHsn.add(hsnSac);
    const gstRate = cleanGstRate(rec.gstRate);
    const note = cleanStr(rec.note, 160);
    const updatedAt =
      typeof rec.updatedAt === 'string' && rec.updatedAt
        ? rec.updatedAt.slice(0, 40)
        : new Date().toISOString();
    hsnOverrides.push({
      hsnSac,
      gstRate,
      ...(note ? { note } : {}),
      updatedAt,
    });
    if (hsnOverrides.length >= 200) break;
  }

  return {
    activeRates,
    hsnOverrides,
    updatedAt:
      obj.updatedAt instanceof Timestamp
        ? obj.updatedAt.toDate().toISOString()
        : typeof obj.updatedAt === 'string'
          ? obj.updatedAt
          : undefined,
  };
}

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string' && val) return val;
  return new Date().toISOString();
}

function sanitizeLineItems(items?: InvoiceLineItem[]): InvoiceLineItem[] {
  if (!Array.isArray(items)) return [];
  return items.slice(0, 50).map((li, idx) => {
    const cleanItem: InvoiceLineItem = {
      id: cleanId(li.id || `li-${idx + 1}`, 48),
      description: cleanStr(li.description, 200) || 'Item',
      hsnSac: cleanStr(li.hsnSac, 32) || '9997',
      quantity: cleanNum(li.quantity),
      unit: cleanStr(li.unit, 24) || 'Nos',
      ratePerUnit: cleanNum(li.ratePerUnit),
      taxableValue: cleanNum(li.taxableValue),
      gstRate: cleanGstRate(li.gstRate),
    };
    if (typeof li.mrp === 'number' && Number.isFinite(li.mrp) && li.mrp >= 0) {
      cleanItem.mrp = li.mrp;
    }
    const bore = cleanStr(li.boreCaliber, 40);
    if (bore) cleanItem.boreCaliber = bore;
    const serial = cleanStr(li.weaponSerialNo, 80);
    if (serial) cleanItem.weaponSerialNo = serial;
    const batchNo = cleanStr(li.batchNo, 48).toUpperCase();
    if (batchNo) cleanItem.batchNo = batchNo;
    const expiryDate = cleanStr(normalizeExpiryValue(li.expiryDate), 20);
    if (expiryDate) cleanItem.expiryDate = expiryDate;
    if (typeof li.stockId === 'string' && li.stockId.trim()) {
      cleanItem.stockId = cleanId(li.stockId, 128);
    }
    return cleanItem;
  });
}

function sanitizeTaxSlabs(slabs?: InvoiceTaxSlab[]): InvoiceTaxSlab[] {
  if (!Array.isArray(slabs)) return [];
  return slabs.slice(0, 20).map((s, idx) => {
    const cleanSlab: InvoiceTaxSlab = {
      id: cleanId(s.id || `slab-${idx + 1}`, 48),
      gstRate: cleanGstRate(s.gstRate),
      hsnCode: cleanStr(s.hsnCode, 32) || '9997',
      taxableValue: cleanNum(s.taxableValue),
      cgst: cleanNum(s.cgst),
      sgst: cleanNum(s.sgst),
      igst: cleanNum(s.igst),
      totalTax: cleanNum(s.totalTax),
      totalAmount: cleanNum(s.totalAmount),
    };
    const desc = cleanStr(s.description, 200);
    if (desc) cleanSlab.description = desc;
    return cleanSlab;
  });
}

function normalizeRegistrationType(val: unknown): GstRegistrationType {
  if (val === 'COMPOSITION') return 'COMPOSITION';
  if (val === 'GOVT_TDS') return 'GOVT_TDS';
  return 'REGULAR';
}

function normalizeStateCode(code: unknown): string {
  const digits = String(code ?? '15').replace(/\D/g, '').slice(0, 2);
  return digits.length === 2 ? digits : '15';
}

function normalizeDateStr(dateStr: unknown): string {
  const raw = typeof dateStr === 'string' ? dateStr.trim() : '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  return new Date().toISOString().slice(0, 10);
}

function buildShopPublicDoc(shop: ShopClient, isCreate: boolean) {
  const gstinClean = cleanStr(shop.gstin, 15).toUpperCase().replace(/[^0-9A-Z]/g, '');
  return {
    id: cleanId(shop.id, 64),
    shopName: cleanStr(shop.shopName, 160) || 'Unnamed Shop',
    gstin: gstinClean.length === 15 ? gstinClean : '15AAAAA0000A1Z5',
    ownerName: cleanStr(shop.ownerName, 120) || 'Proprietor',
    stateCode: normalizeStateCode(shop.stateCode),
    stateName: cleanStr(shop.stateName, 80) || 'Mizoram',
    address: cleanStr(shop.address, 300),
    phone: cleanStr(shop.phone, 32),
    registrationType: normalizeRegistrationType(shop.registrationType),
    businessMode:
      shop.businessMode === 'ARMS_DEALER'
        ? 'ARMS_DEALER'
        : shop.businessMode === 'PHARMACY'
          ? 'PHARMACY'
          : 'GENERAL',
    armsLicenseNumber: cleanStr(shop.armsLicenseNumber, 120),
    ndalAlisDealerId: cleanStr(shop.ndalAlisDealerId, 80),
    drugLicenseNumber: cleanStr(shop.drugLicenseNumber, 120),
    ...(isCreate ? { createdAt: serverTimestamp() } : {}),
    updatedAt: serverTimestamp(),
  };
}

function buildShopSecretDoc(shop: ShopClient) {
  return {
    shopId: cleanId(shop.id, 64),
    monthlyFee: Math.min(10000000, cleanNum(shop.monthlyFee)),
    gstPortalUsername: cleanStr(shop.gstPortalUsername, 120),
    gstPortalPassword: cleanStr(shop.gstPortalPassword, 120),
    updatedAt: serverTimestamp(),
  };
}

function sanitizeArmsBuyerDetails(
  details?: GstInvoice['armsBuyerDetails']
): Record<string, string> | null {
  if (!details || typeof details !== 'object') return null;
  const cleaned: Record<string, string> = {};
  const armsLicenseNo = cleanStr(details.armsLicenseNo, 120);
  if (armsLicenseNo) cleaned.armsLicenseNo = armsLicenseNo;
  const uin = cleanStr(details.uin, 32).toUpperCase();
  if (uin) cleaned.uin = uin;
  const licenseValidUpto = cleanStr(details.licenseValidUpto, 20);
  if (licenseValidUpto) cleaned.licenseValidUpto = licenseValidUpto;
  const idProofType = cleanStr(details.idProofType, 40);
  if (idProofType) cleaned.idProofType = idProofType;
  const idProofNumber = cleanStr(details.idProofNumber, 64);
  if (idProofNumber) cleaned.idProofNumber = idProofNumber;
  const nocPermitNo = cleanStr(details.nocPermitNo, 80);
  if (nocPermitNo) cleaned.nocPermitNo = nocPermitNo;
  return Object.keys(cleaned).length > 0 ? cleaned : null;
}

function buildInvoiceFirestoreDoc(
  inv: Omit<GstInvoice, 'id' | 'createdAt'> & { id: string },
  uid: string,
  emailLower: string,
  source: 'CONSULTANT' | 'CLIENT',
  isCreate: boolean,
  existingInv?: GstInvoice
) {
  const docType =
    inv.documentType === 'CREDIT_NOTE' || inv.documentType === 'DEBIT_NOTE'
      ? inv.documentType
      : 'INVOICE';

  const base: Record<string, unknown> = {
    id: cleanId(inv.id, 64),
    shopId: cleanId(inv.shopId, 64),
    category:
      inv.category === 'PURCHASE_B2B' || inv.category === 'SALES_B2C'
        ? inv.category
        : 'SALES_B2B',
    invoiceNo: cleanStr(inv.invoiceNo, 80) || 'INV-1',
    date: normalizeDateStr(inv.date),
    partyName: cleanStr(inv.partyName, 160) || 'Customer',
    partyGstin: cleanStr(inv.partyGstin, 15).toUpperCase(),
    partyStateCode: normalizeStateCode(inv.partyStateCode),
    partyStateName: cleanStr(inv.partyStateName, 80) || 'Mizoram',
    hsnCode: cleanStr(inv.hsnCode, 100) || '9997',
    description: cleanStr(inv.description, 500),
    taxableValue: cleanNum(inv.taxableValue),
    gstRate: cleanGstRate(inv.gstRate),
    isInterState: Boolean(inv.isInterState),
    cgst: cleanNum(inv.cgst),
    sgst: cleanNum(inv.sgst),
    igst: cleanNum(inv.igst),
    totalTax: cleanNum(inv.totalTax),
    totalAmount: cleanNum(inv.totalAmount),
    ...(isCreate
      ? {
          source,
          createdByUid: cleanStr(uid, 128),
          createdByEmail: cleanStr(emailLower, 100),
          createdAt: serverTimestamp(),
        }
      : {}),
    updatedAt: serverTimestamp(),
  };

  if (docType !== 'INVOICE') {
    base.documentType = docType;
  } else if (!isCreate && existingInv?.documentType && existingInv.documentType !== 'INVOICE') {
    base.documentType = 'INVOICE';
  }

  const cleanOrigNo = cleanStr(inv.originalInvoiceNo, 80);
  if (docType !== 'INVOICE' && cleanOrigNo) {
    base.originalInvoiceNo = cleanOrigNo;
  } else if (!isCreate && existingInv?.originalInvoiceNo) {
    base.originalInvoiceNo = deleteField();
  }

  const rawOrigDate =
    typeof inv.originalInvoiceDate === 'string' ? inv.originalInvoiceDate.trim() : '';
  if (docType !== 'INVOICE' && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(rawOrigDate)) {
    base.originalInvoiceDate = rawOrigDate;
  } else if (!isCreate && existingInv?.originalInvoiceDate) {
    base.originalInvoiceDate = deleteField();
  }

  const cleanNoteReason = cleanStr(inv.noteReason, 160);
  if (docType !== 'INVOICE' && cleanNoteReason) {
    base.noteReason = cleanNoteReason;
  } else if (!isCreate && existingInv?.noteReason) {
    base.noteReason = deleteField();
  }

  if (inv.isReverseCharge === true) {
    base.isReverseCharge = true;
  } else if (!isCreate && existingInv?.isReverseCharge !== undefined) {
    base.isReverseCharge = deleteField();
  }

  const cleanAddress = cleanStr(inv.partyAddress, 300);
  if (cleanAddress) {
    base.partyAddress = cleanAddress;
  } else if (!isCreate && existingInv?.partyAddress) {
    base.partyAddress = deleteField();
  }

  const cleanPhone = cleanStr(inv.partyPhone, 32);
  if (cleanPhone) {
    base.partyPhone = cleanPhone;
  } else if (!isCreate && existingInv?.partyPhone) {
    base.partyPhone = deleteField();
  }

  if (Array.isArray(inv.taxSlabs)) {
    base.taxSlabs = sanitizeTaxSlabs(inv.taxSlabs);
  }
  if (Array.isArray(inv.lineItems)) {
    base.lineItems = sanitizeLineItems(inv.lineItems);
  }
  const cleanArms = sanitizeArmsBuyerDetails(inv.armsBuyerDetails);
  if (cleanArms) {
    base.armsBuyerDetails = cleanArms;
  } else if (!isCreate && existingInv?.armsBuyerDetails) {
    base.armsBuyerDetails = deleteField();
  }

  const cleanNotes = cleanStr(inv.notes, 500);
  if (cleanNotes) {
    base.notes = cleanNotes;
  } else if (!isCreate && existingInv?.notes) {
    base.notes = deleteField();
  }

  if (typeof inv.tdsApplicable === 'boolean') {
    base.tdsApplicable = inv.tdsApplicable;
  }

  return base;
}

function mapDocToInvoice(d: QueryDocumentSnapshot<DocumentData>): GstInvoice {
  const data = d.data();
  const docType =
    data.documentType === 'CREDIT_NOTE' || data.documentType === 'DEBIT_NOTE'
      ? data.documentType
      : 'INVOICE';
  return {
    id: d.id,
    shopId: String(data.shopId ?? ''),
    category: data.category,
    documentType: docType,
    originalInvoiceNo:
      typeof data.originalInvoiceNo === 'string' ? data.originalInvoiceNo : undefined,
    originalInvoiceDate:
      typeof data.originalInvoiceDate === 'string' ? data.originalInvoiceDate : undefined,
    noteReason:
      typeof data.noteReason === 'string' ? data.noteReason : undefined,
    isReverseCharge:
      typeof data.isReverseCharge === 'boolean' ? data.isReverseCharge : undefined,
    invoiceNo: String(data.invoiceNo ?? ''),
    date: String(data.date ?? ''),
    partyName: String(data.partyName ?? ''),
    partyGstin: String(data.partyGstin ?? ''),
    partyAddress:
      typeof data.partyAddress === 'string' ? data.partyAddress : undefined,
    partyPhone:
      typeof data.partyPhone === 'string' ? data.partyPhone : undefined,
    partyStateCode: String(data.partyStateCode ?? '15'),
    partyStateName: String(data.partyStateName ?? 'Mizoram'),
    hsnCode: String(data.hsnCode ?? ''),
    description: String(data.description ?? ''),
    taxableValue: Number(data.taxableValue ?? 0),
    gstRate: cleanGstRate(data.gstRate),
    isInterState: Boolean(data.isInterState),
    cgst: Number(data.cgst ?? 0),
    sgst: Number(data.sgst ?? 0),
    igst: Number(data.igst ?? 0),
    totalTax: Number(data.totalTax ?? 0),
    totalAmount: Number(data.totalAmount ?? 0),
    taxSlabs: Array.isArray(data.taxSlabs) ? data.taxSlabs : undefined,
    lineItems: Array.isArray(data.lineItems) ? data.lineItems : undefined,
    armsBuyerDetails:
      data.armsBuyerDetails && typeof data.armsBuyerDetails === 'object'
        ? data.armsBuyerDetails
        : undefined,
    notes: typeof data.notes === 'string' ? data.notes : undefined,
    tdsApplicable:
      typeof data.tdsApplicable === 'boolean' ? data.tdsApplicable : undefined,
    source: data.source === 'CLIENT' ? 'CLIENT' : 'CONSULTANT',
    createdByUid:
      typeof data.createdByUid === 'string' ? data.createdByUid : undefined,
    createdByEmail:
      typeof data.createdByEmail === 'string' ? data.createdByEmail : undefined,
    createdAt: toIsoString(data.createdAt),
  };
}

function isNetworkOrOfflineError(error: unknown): boolean {
  if (!navigator.onLine) return true;
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return (
    msg.includes('offline') ||
    msg.includes('unavailable') ||
    msg.includes('network') ||
    msg.includes('failed to fetch')
  );
}

export function hasLocalStorageLegacyData(): boolean {
  try {
    const rawShops = localStorage.getItem(LOCAL_STORAGE_KEYS.SHOPS);
    if (!rawShops) return false;
    const parsed = JSON.parse(rawShops);
    return Array.isArray(parsed) && parsed.length > 0;
  } catch {
    return false;
  }
}

export interface StoreAuthDetails {
  resolvedEmail?: string;
  providerEmail?: string;
  tokenEmail?: string;
  tokenEmailVerified?: boolean;
}

export function useFirestoreGstStore(
  user: User | null,
  authReady: boolean,
  isAdmin: boolean,
  authDetails?: StoreAuthDetails
) {
  const defaultMonth = getCurrentYearMonth();
  const uid = user?.uid ?? null;
  const rawPrimaryEmail = (user?.email ?? '').trim().toLowerCase();
  const tokenEmailLower = (authDetails?.tokenEmail ?? '').trim().toLowerCase();
  const providerEmailLower = (
    authDetails?.providerEmail ?? getProviderEmail(user)
  )
    .trim()
    .toLowerCase();
  const ruleVisibleEmailLower = tokenEmailLower || rawPrimaryEmail;
  const userEmailLower =
    ruleVisibleEmailLower ||
    (authDetails?.resolvedEmail ?? getUserEmail(user)).trim().toLowerCase();
  const emailVerified = Boolean(
    user?.emailVerified || authDetails?.tokenEmailVerified
  );

  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [cloudLoading, setCloudLoading] = useState<boolean>(true);
  const [syncingOffline, setSyncingOffline] = useState<boolean>(false);

  // Admin collections state
  const [publicShops, setPublicShops] = useState<ShopClient[]>([]);
  const [shopSecretsMap, setShopSecretsMap] = useState<
    Record<
      string,
      { monthlyFee: number; gstPortalUsername: string; gstPortalPassword: string }
    >
  >({});
  const [shopGrants, setShopGrants] = useState<ShopClientGrant[]>([]);
  const [accessRequests, setAccessRequests] = useState<ClientAccessRequest[]>([]);
  const [myAccessRequest, setMyAccessRequest] = useState<ClientAccessRequest | null>(null);
  const [accessRequestSynced, setAccessRequestSynced] = useState<boolean>(false);
  const autoLoggedRequestUidRef = useRef<string | null>(null);
  const [cloudInvoices, setCloudInvoices] = useState<GstInvoice[]>([]);
  const [olderCloudInvoices, setOlderCloudInvoices] = useState<GstInvoice[]>([]);
  const [hasMoreInvoices, setHasMoreInvoices] = useState<boolean>(false);
  const [loadingMoreInvoices, setLoadingMoreInvoices] = useState<boolean>(false);
  const invoiceCursorRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
  const paginatedBeyondLiveRef = useRef<boolean>(false);
  const [cloudPharmacyStock, setCloudPharmacyStock] = useState<PharmacyStockItem[]>([]);
  const [challans, setChallans] = useState<GstChallanCredit[]>([]);
  const [firmSettings, setFirmSettings] = useState<FirmSettings>(
    DEFAULT_FIRM_SETTINGS
  );
  const [gstTaxConfig, setGstTaxConfig] = useState<GstTaxConfig>(() => {
    try {
      const raw = localStorage.getItem(OFFLINE_CLIENT_KEYS.GST_TAX_CONFIG);
      if (raw) {
        return sanitizeGstTaxConfig(JSON.parse(raw));
      }
    } catch {
      // ignore
    }
    return DEFAULT_GST_TAX_CONFIG;
  });
  const [feeRecords, setFeeRecords] = useState<ClientMonthlyFeeRecord[]>([]);

  // Client-only state (granted shops + offline queue + cached invoices)
  const [clientGrantedShops, setClientGrantedShops] = useState<ShopClient[]>(() => {
    try {
      const raw = localStorage.getItem(OFFLINE_CLIENT_KEYS.PROFILE);
      if (raw) {
        const parsed = JSON.parse(raw) as CachedClientProfile;
        if (Array.isArray(parsed?.shops)) return parsed.shops;
      }
    } catch {
      // ignore
    }
    return [];
  });
  const [clientGrantsLoaded, setClientGrantsLoaded] = useState<boolean>(false);
  const [clientAuthError, setClientAuthError] = useState<string>('');
  const [clientCheckNonce, setClientCheckNonce] = useState<number>(0);

  const retryClientAuthCheck = useCallback(() => {
    setClientAuthError('');
    setClientGrantsLoaded(false);
    setClientCheckNonce((n) => n + 1);
  }, []);

  const [pendingOfflineQueue, setPendingOfflineQueue] = useState<QueuedOfflineInvoice[]>(
    () => {
      try {
        const raw = localStorage.getItem(OFFLINE_CLIENT_KEYS.PENDING_QUEUE);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) return parsed;
        }
      } catch {
        // ignore
      }
      return [];
    }
  );

  const [cachedClientInvoices, setCachedClientInvoices] = useState<GstInvoice[]>(() => {
    try {
      const raw = localStorage.getItem(OFFLINE_CLIENT_KEYS.CACHED_INVOICES);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  });

  const [cachedClientStock, setCachedClientStock] = useState<PharmacyStockItem[]>(() => {
    try {
      const raw = localStorage.getItem(OFFLINE_CLIENT_KEYS.CACHED_STOCK);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  });

  const [activeShopId, setActiveShopId] = useState<string>(() => {
    try {
      const raw = localStorage.getItem(LOCAL_STORAGE_KEYS.ACTIVE_SHOP);
      if (raw) return raw;
    } catch {
      // ignore
    }
    return '';
  });

  const [selectedMonth, setSelectedMonth] = useState<string>(() => {
    try {
      const raw = localStorage.getItem(LOCAL_STORAGE_KEYS.SELECTED_MONTH);
      if (raw && /^\d{4}-\d{2}$/.test(raw)) return raw;
    } catch {
      // ignore
    }
    return defaultMonth;
  });

  // Track online/offline browser events
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEYS.ACTIVE_SHOP, activeShopId);
    } catch {
      // ignore
    }
  }, [activeShopId]);

  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEYS.SELECTED_MONTH, selectedMonth);
    } catch {
      // ignore
    }
  }, [selectedMonth]);

  useEffect(() => {
    try {
      localStorage.setItem(
        OFFLINE_CLIENT_KEYS.PENDING_QUEUE,
        JSON.stringify(pendingOfflineQueue)
      );
    } catch {
      // ignore
    }
  }, [pendingOfflineQueue]);

  useEffect(() => {
    try {
      localStorage.setItem(
        OFFLINE_CLIENT_KEYS.CACHED_INVOICES,
        JSON.stringify(cachedClientInvoices)
      );
    } catch {
      // ignore
    }
  }, [cachedClientInvoices]);

  useEffect(() => {
    try {
      localStorage.setItem(
        OFFLINE_CLIENT_KEYS.CACHED_STOCK,
        JSON.stringify(cachedClientStock)
      );
    } catch {
      // ignore
    }
  }, [cachedClientStock]);

  useEffect(() => {
    try {
      localStorage.setItem(
        OFFLINE_CLIENT_KEYS.GST_TAX_CONFIG,
        JSON.stringify(gstTaxConfig)
      );
    } catch {
      // ignore
    }
  }, [gstTaxConfig]);

  // Live GST Tax Config subscription (shared read for both Consultant Admin & Verified Clients)
  useEffect(() => {
    if (!authReady || !uid || !emailVerified) return;
    const unsubGstConfig = onSnapshot(
      doc(db, 'settings', 'gstConfig'),
      (snap) => {
        if (snap.exists()) {
          setGstTaxConfig(sanitizeGstTaxConfig(snap.data()));
        } else {
          setGstTaxConfig(DEFAULT_GST_TAX_CONFIG);
        }
      },
      (err) => {
        if (!isNetworkOrOfflineError(err)) {
          try {
            handleFirestoreError(err, OperationType.GET, 'settings/gstConfig');
          } catch {
            // logged
          }
        }
      }
    );
    return () => unsubGstConfig();
  }, [authReady, uid, emailVerified]);

  // ===========================================================================
  // 1. CONSULTANT ADMIN REAL-TIME SUBSCRIPTIONS
  // ===========================================================================
  useEffect(() => {
    if (!authReady || !uid || !isAdmin || !emailVerified) {
      if (authReady && !uid) {
        setCloudLoading(false);
        setAccessRequests([]);
        setMyAccessRequest(null);
        setAccessRequestSynced(false);
        autoLoggedRequestUidRef.current = null;
      } else if (authReady && uid && isAdmin && !emailVerified) {
        setCloudLoading(false);
      }
      return;
    }

    setCloudLoading(true);
    let shopsLoaded = false;
    let invoicesLoaded = false;
    const maybeFinishLoading = () => {
      if (shopsLoaded && invoicesLoaded) setCloudLoading(false);
    };

    const unsubShops = onSnapshot(
      query(collection(db, 'shops'), limit(200)),
      (snap) => {
        const list: ShopClient[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            shopName: String(data.shopName ?? ''),
            gstin: String(data.gstin ?? ''),
            ownerName: String(data.ownerName ?? ''),
            stateCode: String(data.stateCode ?? '15'),
            stateName: String(data.stateName ?? 'Mizoram'),
            address: String(data.address ?? ''),
            phone: String(data.phone ?? ''),
            monthlyFee: 1500,
            registrationType: normalizeRegistrationType(data.registrationType),
            businessMode:
              data.businessMode === 'ARMS_DEALER'
                ? 'ARMS_DEALER'
                : data.businessMode === 'PHARMACY'
                  ? 'PHARMACY'
                  : 'GENERAL',
            armsLicenseNumber:
              typeof data.armsLicenseNumber === 'string'
                ? data.armsLicenseNumber
                : '',
            ndalAlisDealerId:
              typeof data.ndalAlisDealerId === 'string'
                ? data.ndalAlisDealerId
                : '',
            drugLicenseNumber:
              typeof data.drugLicenseNumber === 'string'
                ? data.drugLicenseNumber
                : '',
            createdAt: toIsoString(data.createdAt),
          };
        });
        setPublicShops(list);
        shopsLoaded = true;
        maybeFinishLoading();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'shops')
    );

    const unsubSecrets = onSnapshot(
      query(collection(db, 'shopSecrets'), limit(200)),
      (snap) => {
        const map: Record<
          string,
          { monthlyFee: number; gstPortalUsername: string; gstPortalPassword: string }
        > = {};
        for (const d of snap.docs) {
          const data = d.data();
          map[d.id] = {
            monthlyFee: typeof data.monthlyFee === 'number' ? data.monthlyFee : 1500,
            gstPortalUsername: String(data.gstPortalUsername ?? ''),
            gstPortalPassword: String(data.gstPortalPassword ?? ''),
          };
        }
        setShopSecretsMap(map);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'shopSecrets')
    );

    const unsubGrants = onSnapshot(
      query(collection(db, 'shopGrants'), limit(500)),
      (snap) => {
        const list: ShopClientGrant[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            shopId: String(data.shopId ?? ''),
            shopName: String(data.shopName ?? ''),
            email: String(data.email ?? ''),
            active: Boolean(data.active),
            grantedBy: String(data.grantedBy ?? ''),
            createdAt: toIsoString(data.createdAt),
            updatedAt: toIsoString(data.updatedAt),
          };
        });
        setShopGrants(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'shopGrants')
    );

    setOlderCloudInvoices([]);
    setHasMoreInvoices(false);
    invoiceCursorRef.current = null;
    paginatedBeyondLiveRef.current = false;

    const unsubInvoices = onSnapshot(
      query(collection(db, 'invoices'), orderBy('createdAt', 'desc'), limit(500)),
      (snap) => {
        const list: GstInvoice[] = snap.docs.map(mapDocToInvoice);
        setCloudInvoices(list);
        if (snap.docs.length < 500) {
          setHasMoreInvoices(false);
          setOlderCloudInvoices([]);
          invoiceCursorRef.current = null;
          paginatedBeyondLiveRef.current = false;
        } else if (!paginatedBeyondLiveRef.current) {
          invoiceCursorRef.current = snap.docs[snap.docs.length - 1];
          setHasMoreInvoices(true);
        }
        invoicesLoaded = true;
        maybeFinishLoading();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'invoices')
    );

    const unsubChallans = onSnapshot(
      query(collection(db, 'challans'), limit(1000)),
      (snap) => {
        const list: GstChallanCredit[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            shopId: String(data.shopId ?? ''),
            challanNo: String(data.challanNo ?? ''),
            date: String(data.date ?? ''),
            partyOrBank: String(data.partyOrBank ?? ''),
            igst: Number(data.igst ?? 0),
            cgst: Number(data.cgst ?? 0),
            sgst: Number(data.sgst ?? 0),
            totalAmount: Number(data.totalAmount ?? 0),
            notes: typeof data.notes === 'string' ? data.notes : undefined,
            createdAt: toIsoString(data.createdAt),
          };
        });
        setChallans(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'challans')
    );

    const unsubFeeRecords = onSnapshot(
      query(collection(db, 'feeRecords'), limit(500)),
      (snap) => {
        const list: ClientMonthlyFeeRecord[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            shopId: String(data.shopId ?? ''),
            month: String(data.month ?? ''),
            gstr1Status: data.gstr1Status === 'Filed' ? 'Filed' : 'Pending',
            gstr3bStatus: data.gstr3bStatus === 'Filed' ? 'Filed' : 'Pending',
            portalStage: data.portalStage,
            arn: typeof data.arn === 'string' ? data.arn : undefined,
            feeAmount: typeof data.feeAmount === 'number' ? data.feeAmount : undefined,
            paymentStatus: data.paymentStatus === 'Paid' ? 'Paid' : 'Unpaid',
            paidDate: typeof data.paidDate === 'string' ? data.paidDate : undefined,
            tdsCgst: typeof data.tdsCgst === 'number' ? data.tdsCgst : undefined,
            tdsSgst: typeof data.tdsSgst === 'number' ? data.tdsSgst : undefined,
          };
        });
        setFeeRecords(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'feeRecords')
    );

    const unsubFirm = onSnapshot(
      doc(db, 'settings', 'firm'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setFirmSettings({
            firmName: String(data.firmName ?? DEFAULT_FIRM_SETTINGS.firmName),
            address: String(data.address ?? ''),
            phone: String(data.phone ?? ''),
            upiId: String(data.upiId ?? ''),
            qrCodeDataUrl: String(data.qrCodeDataUrl ?? ''),
          });
        } else {
          setFirmSettings(DEFAULT_FIRM_SETTINGS);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, 'settings/firm')
    );

    const unsubAccessRequests = onSnapshot(
      query(
        collection(db, 'accessRequests'),
        orderBy('updatedAt', 'desc'),
        limit(100)
      ),
      (snap) => {
        const list: ClientAccessRequest[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            uid: String(data.uid ?? ''),
            email: String(data.email ?? ''),
            displayName: String(data.displayName ?? ''),
            shopNote: String(data.shopNote ?? ''),
            status:
              data.status === 'APPROVED' || data.status === 'DISMISSED'
                ? data.status
                : 'PENDING',
            assignedShopId:
              typeof data.assignedShopId === 'string'
                ? data.assignedShopId
                : undefined,
            assignedShopName:
              typeof data.assignedShopName === 'string'
                ? data.assignedShopName
                : undefined,
            createdAt: toIsoString(data.createdAt),
            updatedAt: toIsoString(data.updatedAt),
          };
        });
        setAccessRequests(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'accessRequests')
    );

    const unsubPharmacyStock = onSnapshot(
      query(collection(db, 'pharmacyStock'), limit(1000)),
      (snap) => {
        const list: PharmacyStockItem[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            shopId: String(data.shopId ?? ''),
            itemName: String(data.itemName ?? ''),
            batchNo: String(data.batchNo ?? ''),
            expiryDate: String(data.expiryDate ?? ''),
            hsnSac: String(data.hsnSac ?? '3004'),
            gstRate: cleanGstRate(data.gstRate),
            unit: String(data.unit ?? 'Nos'),
            rateInclGst: Number(data.rateInclGst ?? 0),
            stockQty: Number(data.stockQty ?? 0),
            reorderLevel:
              typeof data.reorderLevel === 'number' ? data.reorderLevel : undefined,
            updatedByUid: String(data.updatedByUid ?? ''),
            createdAt: toIsoString(data.createdAt),
            updatedAt: toIsoString(data.updatedAt),
          };
        });
        setCloudPharmacyStock(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'pharmacyStock')
    );

    return () => {
      unsubShops();
      unsubSecrets();
      unsubGrants();
      unsubInvoices();
      unsubChallans();
      unsubFeeRecords();
      unsubFirm();
      unsubAccessRequests();
      unsubPharmacyStock();
    };
  }, [authReady, uid, isAdmin, emailVerified]);

  // ===========================================================================
  // 2. CLIENT USER SUBSCRIPTIONS (ONLY GRANTS + GRANTED SHOPS + SHOP SALES)
  // ===========================================================================
  useEffect(() => {
    if (!authReady || !uid || isAdmin) {
      if (authReady && !uid) {
        setClientAuthError('');
        setClientGrantsLoaded(false);
      }
      return;
    }

    if (!ruleVisibleEmailLower || !emailVerified) {
      if (!ruleVisibleEmailLower && providerEmailLower) {
        setClientAuthError(
          `Your Google account (${providerEmailLower}) signed in without a primary Firebase Auth email. Tap "Sign Out / Switch Account" and sign in again with a standard @gmail.com account, or ask your GST Consultant to set Firebase Authentication → User account linking to "Link accounts that use the same email".`
        );
      } else if (!userEmailLower) {
        setClientAuthError(
          'No email address was returned by your Google account. Please tap "Sign Out / Switch Account" and sign in with a standard @gmail.com account.'
        );
      } else {
        setClientAuthError(
          `Your Google account (${userEmailLower}) is not marked as verified yet. Please tap "Sign Out / Switch Account" and sign in with a verified @gmail.com account.`
        );
      }
      setClientGrantsLoaded(true);
      setCloudLoading(false);
      return;
    }

    let cancelled = false;
    let resolvedOnce = false;
    setCloudLoading(true);
    setClientGrantsLoaded(false);
    setClientAuthError('');

    const restoreCachedOfflineProfile = (): boolean => {
      try {
        const raw = localStorage.getItem(OFFLINE_CLIENT_KEYS.PROFILE);
        if (raw) {
          const parsed = JSON.parse(raw) as CachedClientProfile;
          if (
            parsed.uid === uid &&
            Array.isArray(parsed.shops) &&
            parsed.shops.length > 0
          ) {
            setClientGrantedShops(parsed.shops);
            return true;
          }
        }
      } catch {
        // ignore
      }
      return false;
    };

    const recordFirestoreClientError = (
      err: unknown,
      operationType: OperationType,
      path: string
    ) => {
      try {
        handleFirestoreError(err, operationType, path);
      } catch {
        // Structured error already logged to console by handleFirestoreError
      }
      const rawMsg = err instanceof Error ? err.message : String(err);
      if (rawMsg.toLowerCase().includes('permission')) {
        setClientAuthError(
          'Unable to verify your shop authorization due to database permissions. Please contact your GST Consultant or tap Retry.'
        );
      } else {
        setClientAuthError(
          'Could not connect to server to check authorization. Please check your internet connection and tap Retry.'
        );
      }
    };

    const finishTimeoutId = window.setTimeout(() => {
      if (cancelled || resolvedOnce) return;
      const hadCache = restoreCachedOfflineProfile();
      if (!hadCache) {
        setClientAuthError(
          'Authorization check is taking longer than expected. Please check your internet connection and tap Retry.'
        );
      }
      setClientGrantsLoaded(true);
      setCloudLoading(false);
    }, 10000);

    const grantsQuery = query(
      collection(db, 'shopGrants'),
      where('email', '==', userEmailLower),
      limit(10)
    );

    const processGrantsSnapshot = async (snap: QuerySnapshot) => {
      if (cancelled) return;
      resolvedOnce = true;
      window.clearTimeout(finishTimeoutId);

      const activeGrants: ShopClientGrant[] = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            shopId: String(data.shopId ?? ''),
            shopName: String(data.shopName ?? ''),
            email: String(data.email ?? ''),
            active: Boolean(data.active),
            grantedBy: String(data.grantedBy ?? ''),
            createdAt: toIsoString(data.createdAt),
            updatedAt: toIsoString(data.updatedAt),
          };
        })
        .filter((g) => g.active);

      setShopGrants(activeGrants);

      if (activeGrants.length === 0) {
        if (!snap.metadata.fromCache || navigator.onLine) {
          setClientGrantedShops([]);
          try {
            localStorage.removeItem(OFFLINE_CLIENT_KEYS.PROFILE);
          } catch {
            // ignore
          }
        }
        setClientAuthError('');
        setClientGrantsLoaded(true);
        setCloudLoading(false);
        return;
      }

      const loadedShops: ShopClient[] = [];
      let shopFetchError: unknown = null;

      for (const grant of activeGrants) {
        try {
          const shopSnap = await getDoc(doc(db, 'shops', grant.shopId));
          if (cancelled) return;
          if (shopSnap.exists()) {
            const data = shopSnap.data();
            loadedShops.push({
              id: shopSnap.id,
              shopName: String(data.shopName ?? ''),
              gstin: String(data.gstin ?? ''),
              ownerName: String(data.ownerName ?? ''),
              stateCode: String(data.stateCode ?? '15'),
              stateName: String(data.stateName ?? 'Mizoram'),
              address: String(data.address ?? ''),
              phone: String(data.phone ?? ''),
              monthlyFee: 0,
              registrationType: normalizeRegistrationType(data.registrationType),
              businessMode:
                data.businessMode === 'ARMS_DEALER'
                  ? 'ARMS_DEALER'
                  : data.businessMode === 'PHARMACY'
                    ? 'PHARMACY'
                    : 'GENERAL',
              armsLicenseNumber:
                typeof data.armsLicenseNumber === 'string'
                  ? data.armsLicenseNumber
                  : '',
              ndalAlisDealerId:
                typeof data.ndalAlisDealerId === 'string'
                  ? data.ndalAlisDealerId
                  : '',
              drugLicenseNumber:
                typeof data.drugLicenseNumber === 'string'
                  ? data.drugLicenseNumber
                  : '',
              createdAt: toIsoString(data.createdAt),
            });
          }
        } catch (err) {
          if (!isNetworkOrOfflineError(err)) {
            shopFetchError = err;
            try {
              handleFirestoreError(err, OperationType.GET, `shops/${grant.shopId}`);
            } catch {
              // logged
            }
          }
        }
      }

      if (cancelled) return;

      if (loadedShops.length > 0) {
        setClientGrantedShops(loadedShops);
        setClientAuthError('');
        try {
          const cachedProfile: CachedClientProfile = {
            uid,
            email: userEmailLower,
            shops: loadedShops,
            updatedAt: new Date().toISOString(),
          };
          localStorage.setItem(
            OFFLINE_CLIENT_KEYS.PROFILE,
            JSON.stringify(cachedProfile)
          );
        } catch {
          // ignore
        }
      } else if (shopFetchError) {
        recordFirestoreClientError(
          shopFetchError,
          OperationType.GET,
          `shops/${activeGrants[0]?.shopId ?? ''}`
        );
      }

      setClientGrantsLoaded(true);
      setCloudLoading(false);
    };

    const handleGrantsFailure = (err: unknown) => {
      if (cancelled) return;
      resolvedOnce = true;
      window.clearTimeout(finishTimeoutId);

      if (isNetworkOrOfflineError(err)) {
        restoreCachedOfflineProfile();
        setClientGrantsLoaded(true);
        setCloudLoading(false);
        return;
      }

      recordFirestoreClientError(err, OperationType.LIST, 'shopGrants');
      setClientGrantsLoaded(true);
      setCloudLoading(false);
    };

    // Fast one-shot check so slow WebChannel handshakes never block initial load
    void getDocs(grantsQuery)
      .then((snap) => {
        if (!cancelled && !resolvedOnce) {
          return processGrantsSnapshot(snap);
        }
      })
      .catch((err) => {
        if (!cancelled && !resolvedOnce) {
          handleGrantsFailure(err);
        }
      });

    const unsubGrants = onSnapshot(
      grantsQuery,
      (snap) => {
        void processGrantsSnapshot(snap);
      },
      (err) => {
        handleGrantsFailure(err);
      }
    );

    return () => {
      cancelled = true;
      window.clearTimeout(finishTimeoutId);
      unsubGrants();
    };
  }, [
    authReady,
    uid,
    isAdmin,
    ruleVisibleEmailLower,
    providerEmailLower,
    userEmailLower,
    emailVerified,
    clientCheckNonce,
  ]);

  // Automatically record incoming login request when a verified non-admin user has 0 active shop grants
  useEffect(() => {
    if (
      !authReady ||
      !uid ||
      isAdmin ||
      !ruleVisibleEmailLower ||
      !emailVerified ||
      !clientGrantsLoaded ||
      clientGrantedShops.length > 0 ||
      !isOnline
    ) {
      return;
    }

    const requestId = encodeEmailKey(userEmailLower);
    if (!requestId || userEmailLower.length < 5 || userEmailLower.length > 80) {
      return;
    }

    let cancelled = false;
    const ensureRequestLogged = async () => {
      try {
        const ref = doc(db, 'accessRequests', requestId);
        const snap = await getDoc(ref);
        if (cancelled) return;

        if (!snap.exists()) {
          if (autoLoggedRequestUidRef.current === uid) return;
          autoLoggedRequestUidRef.current = uid;
          const displayName = cleanStr(user?.displayName, 120);
          await setDoc(ref, {
            id: requestId,
            uid,
            email: userEmailLower,
            displayName,
            shopNote: '',
            status: 'PENDING',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          if (!cancelled) {
            const nowIso = new Date().toISOString();
            setMyAccessRequest({
              id: requestId,
              uid,
              email: userEmailLower,
              displayName,
              shopNote: '',
              status: 'PENDING',
              createdAt: nowIso,
              updatedAt: nowIso,
            });
            setAccessRequestSynced(true);
          }
        } else {
          autoLoggedRequestUidRef.current = uid;
          const data = snap.data();
          if (!cancelled) {
            setMyAccessRequest({
              id: snap.id,
              uid: String(data.uid ?? uid),
              email: String(data.email ?? userEmailLower),
              displayName: String(data.displayName ?? ''),
              shopNote: String(data.shopNote ?? ''),
              status:
                data.status === 'APPROVED' || data.status === 'DISMISSED'
                  ? data.status
                  : 'PENDING',
              assignedShopId:
                typeof data.assignedShopId === 'string'
                  ? data.assignedShopId
                  : undefined,
              assignedShopName:
                typeof data.assignedShopName === 'string'
                  ? data.assignedShopName
                  : undefined,
              createdAt: toIsoString(data.createdAt),
              updatedAt: toIsoString(data.updatedAt),
            });
            setAccessRequestSynced(true);
          }
        }
      } catch (err) {
        if (!isNetworkOrOfflineError(err)) {
          try {
            handleFirestoreError(
              err,
              OperationType.WRITE,
              `accessRequests/${requestId}`
            );
          } catch {
            // already logged
          }
        }
      }
    };

    void ensureRequestLogged();
    return () => {
      cancelled = true;
    };
  }, [
    authReady,
    uid,
    isAdmin,
    userEmailLower,
    emailVerified,
    clientGrantsLoaded,
    clientGrantedShops.length,
    isOnline,
    user?.displayName,
  ]);

  const shops = useMemo<ShopClient[]>(() => {
    if (isAdmin) {
      return publicShops.map((s) => ({
        ...s,
        monthlyFee: shopSecretsMap[s.id]?.monthlyFee ?? 1500,
        gstPortalUsername: shopSecretsMap[s.id]?.gstPortalUsername ?? '',
        gstPortalPassword: shopSecretsMap[s.id]?.gstPortalPassword ?? '',
      }));
    }
    return clientGrantedShops;
  }, [isAdmin, publicShops, shopSecretsMap, clientGrantedShops]);

  const activeShop = useMemo(
    () => shops.find((s) => s.id === activeShopId) ?? shops[0] ?? null,
    [shops, activeShopId]
  );

  // Client active shop sales invoices listener
  const activeClientShopId = !isAdmin ? activeShop?.id ?? '' : '';
  useEffect(() => {
    if (!authReady || !uid || isAdmin || !activeClientShopId || !emailVerified) {
      return;
    }

    setOlderCloudInvoices([]);
    setHasMoreInvoices(false);
    invoiceCursorRef.current = null;
    paginatedBeyondLiveRef.current = false;

    const clientInvQuery = query(
      collection(db, 'invoices'),
      where('shopId', '==', activeClientShopId),
      limit(500)
    );

    const unsub = onSnapshot(
      clientInvQuery,
      (snap) => {
        const list: GstInvoice[] = snap.docs.map(mapDocToInvoice);
        setCloudInvoices(list);
        if (snap.docs.length < 500) {
          setHasMoreInvoices(false);
          setOlderCloudInvoices([]);
          invoiceCursorRef.current = null;
          paginatedBeyondLiveRef.current = false;
        } else if (!paginatedBeyondLiveRef.current) {
          invoiceCursorRef.current = snap.docs[snap.docs.length - 1];
          setHasMoreInvoices(true);
        }
        setCachedClientInvoices((prev) => {
          const otherShops = prev.filter((i) => i.shopId !== activeClientShopId);
          return [...list, ...otherShops].slice(0, 500);
        });
      },
      (err) => {
        if (isNetworkOrOfflineError(err)) {
          return;
        }
        handleFirestoreError(err, OperationType.LIST, 'invoices');
      }
    );

    return () => unsub();
  }, [authReady, uid, isAdmin, activeClientShopId, emailVerified]);

  // Client active shop pharmacy stock listener
  useEffect(() => {
    if (!authReady || !uid || isAdmin || !activeClientShopId || !emailVerified) {
      return;
    }

    const clientStockQuery = query(
      collection(db, 'pharmacyStock'),
      where('shopId', '==', activeClientShopId),
      limit(1000)
    );

    const unsub = onSnapshot(
      clientStockQuery,
      (snap) => {
        const list: PharmacyStockItem[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            shopId: String(data.shopId ?? ''),
            itemName: String(data.itemName ?? ''),
            batchNo: String(data.batchNo ?? ''),
            expiryDate: String(data.expiryDate ?? ''),
            hsnSac: String(data.hsnSac ?? '3004'),
            gstRate: cleanGstRate(data.gstRate),
            unit: String(data.unit ?? 'Nos'),
            rateInclGst: Number(data.rateInclGst ?? 0),
            stockQty: Number(data.stockQty ?? 0),
            reorderLevel:
              typeof data.reorderLevel === 'number' ? data.reorderLevel : undefined,
            updatedByUid: String(data.updatedByUid ?? ''),
            createdAt: toIsoString(data.createdAt),
            updatedAt: toIsoString(data.updatedAt),
          };
        });
        setCloudPharmacyStock(list);
        setCachedClientStock((prev) => {
          const otherShops = prev.filter((s) => s.shopId !== activeClientShopId);
          return [...list, ...otherShops].slice(0, 500);
        });
      },
      (err) => {
        if (isNetworkOrOfflineError(err)) {
          return;
        }
        handleFirestoreError(err, OperationType.LIST, 'pharmacyStock');
      }
    );

    return () => unsub();
  }, [authReady, uid, isAdmin, activeClientShopId, emailVerified]);

  const pharmacyStock = useMemo<PharmacyStockItem[]>(() => {
    if (isAdmin) return cloudPharmacyStock;
    return cloudPharmacyStock.length > 0 ? cloudPharmacyStock : cachedClientStock;
  }, [isAdmin, cloudPharmacyStock, cachedClientStock]);

  const loadingMoreInvoicesRef = useRef(false);
  const loadMoreInvoices = useCallback(
    async (maxPages = 1): Promise<number> => {
      if (
        loadingMoreInvoicesRef.current ||
        !authReady ||
        !uid ||
        !emailVerified ||
        !invoiceCursorRef.current
      ) {
        return 0;
      }
      if (!isAdmin && !activeClientShopId) return 0;

      loadingMoreInvoicesRef.current = true;
      setLoadingMoreInvoices(true);
      let loadedCount = 0;
      let cursor: QueryDocumentSnapshot<DocumentData> | null =
        invoiceCursorRef.current;
      let moreAvailable = true;

      try {
        for (let page = 0; page < maxPages && cursor; page++) {
          const nextQuery: Query<DocumentData> = isAdmin
            ? query(
                collection(db, 'invoices'),
                orderBy('createdAt', 'desc'),
                startAfter(cursor),
                limit(500)
              )
            : query(
                collection(db, 'invoices'),
                where('shopId', '==', activeClientShopId),
                startAfter(cursor),
                limit(500)
              );

          const snap: QuerySnapshot<DocumentData> = await getDocs(nextQuery);
          if (snap.empty) {
            cursor = null;
            moreAvailable = false;
            break;
          }

          const mapped = snap.docs.map(mapDocToInvoice);
          loadedCount += mapped.length;
          setOlderCloudInvoices((prev) => {
            const seen = new Set(prev.map((i) => i.id));
            const next = [...prev];
            for (const inv of mapped) {
              if (!seen.has(inv.id)) {
                seen.add(inv.id);
                next.push(inv);
              }
            }
            return next;
          });

          paginatedBeyondLiveRef.current = true;
          if (snap.docs.length < 500) {
            cursor = null;
            moreAvailable = false;
            break;
          }
          cursor = snap.docs[snap.docs.length - 1];
        }

        invoiceCursorRef.current = cursor;
        setHasMoreInvoices(moreAvailable && cursor !== null);
      } catch (err) {
        if (!isNetworkOrOfflineError(err)) {
          handleFirestoreError(err, OperationType.LIST, 'invoices');
        }
      } finally {
        loadingMoreInvoicesRef.current = false;
        setLoadingMoreInvoices(false);
      }

      return loadedCount;
    },
    [authReady, uid, emailVerified, isAdmin, activeClientShopId]
  );

  const loadAllInvoices = useCallback(
    () => loadMoreInvoices(25),
    [loadMoreInvoices]
  );

  // Combined invoices view (Consultant: live + paginated older; Client: cloud + older + cached + pending offline queue)
  const invoices = useMemo<GstInvoice[]>(() => {
    if (isAdmin) {
      if (olderCloudInvoices.length === 0) return cloudInvoices;
      const seen = new Set<string>();
      const merged: GstInvoice[] = [];
      for (const inv of [...cloudInvoices, ...olderCloudInvoices]) {
        if (!seen.has(inv.id)) {
          seen.add(inv.id);
          merged.push(inv);
        }
      }
      return merged;
    }

    const myPending = pendingOfflineQueue
      .filter((q) => q.uid === uid)
      .map((q) => ({ ...q.invoice, pendingOfflineSync: true }));
    const seenIds = new Set<string>(myPending.map((i) => i.id));
    const merged: GstInvoice[] = [...myPending];

    const livePlusOlder =
      cloudInvoices.length > 0
        ? [...cloudInvoices, ...olderCloudInvoices]
        : cachedClientInvoices;
    for (const inv of livePlusOlder) {
      if (!seenIds.has(inv.id)) {
        seenIds.add(inv.id);
        merged.push(inv);
      }
    }
    return merged.sort((a, b) => b.date.localeCompare(a.date));
  }, [
    isAdmin,
    cloudInvoices,
    olderCloudInvoices,
    cachedClientInvoices,
    pendingOfflineQueue,
    uid,
  ]);

  // Auto-sync queued offline invoices whenever online + authenticated + granted shops ready
  const syncingRef = useRef(false);
  const syncOfflineInvoicesNow = useCallback(async () => {
    if (
      syncingRef.current ||
      !isOnline ||
      !authReady ||
      !uid ||
      !userEmailLower ||
      !emailVerified ||
      isAdmin
    ) {
      return { synced: 0, remaining: pendingOfflineQueue.length };
    }

    const mine = pendingOfflineQueue.filter((q) => q.uid === uid);
    if (mine.length === 0) return { synced: 0, remaining: 0 };

    syncingRef.current = true;
    setSyncingOffline(true);
    let syncedCount = 0;
    const failedItems: QueuedOfflineInvoice[] = [];

    for (const item of mine) {
      try {
        const docPayload = buildInvoiceFirestoreDoc(
          item.invoice,
          uid,
          userEmailLower,
          'CLIENT',
          true
        );
        const hasLineItems =
          item.invoice.category !== 'PURCHASE_B2B' &&
          Array.isArray(item.invoice.lineItems) &&
          item.invoice.lineItems.length > 0;
        const isCreditNote = item.invoice.documentType === 'CREDIT_NOTE';
        const deductions = new Map<string, { item: PharmacyStockItem; qty: number }>();

        if (hasLineItems) {
          const shopItems = pharmacyStock.filter(
            (s) => s.shopId === item.invoice.shopId
          );
          for (const li of item.invoice.lineItems!) {
            const qty = cleanNum(li.quantity);
            if (qty <= 0) continue;
            const matched = findMatchingStockItemForLine(shopItems, li);
            if (matched) {
              const prev = deductions.get(matched.id);
              deductions.set(matched.id, {
                item: matched,
                qty: (prev?.qty ?? 0) + qty,
              });
            }
          }
        }

        if (deductions.size > 0) {
          const deductionEntries = Array.from(deductions.values());
          await runTransaction(db, async (tx) => {
            const stockRefs = deductionEntries.map(({ item: stk }) =>
              doc(db, 'pharmacyStock', stk.id)
            );
            const stockSnaps = await Promise.all(
              stockRefs.map((ref) => tx.get(ref))
            );

            tx.set(doc(db, 'invoices', item.invoice.id), docPayload);

            stockSnaps.forEach((snap, idx) => {
              if (!snap.exists()) return;
              const { qty } = deductionEntries[idx];
              const delta = isCreditNote ? qty : -qty;
              const liveQty = cleanNum(snap.data()?.stockQty);
              const nextQty = Math.min(
                100000000,
                Math.max(0, round2(liveQty + delta))
              );
              tx.update(stockRefs[idx], {
                stockQty: nextQty,
                updatedByUid: cleanStr(uid, 128),
                updatedAt: serverTimestamp(),
              });
            });
          });
        } else {
          await setDoc(doc(db, 'invoices', item.invoice.id), docPayload);
        }
        syncedCount += 1;
      } catch (err) {
        if (isNetworkOrOfflineError(err)) {
          failedItems.push(item);
        } else {
          failedItems.push(item);
          handleFirestoreError(err, OperationType.CREATE, `invoices/${item.invoice.id}`);
        }
      }
    }

    setPendingOfflineQueue((prev) => {
      const others = prev.filter((q) => q.uid !== uid);
      return [...others, ...failedItems];
    });
    setSyncingOffline(false);
    syncingRef.current = false;

    return { synced: syncedCount, remaining: failedItems.length };
  }, [
    isOnline,
    authReady,
    uid,
    userEmailLower,
    emailVerified,
    isAdmin,
    pendingOfflineQueue,
    pharmacyStock,
  ]);

  useEffect(() => {
    if (
      isOnline &&
      authReady &&
      uid &&
      !isAdmin &&
      clientGrantsLoaded &&
      pendingOfflineQueue.some((q) => q.uid === uid)
    ) {
      void syncOfflineInvoicesNow();
    }
  }, [
    isOnline,
    authReady,
    uid,
    isAdmin,
    clientGrantsLoaded,
    pendingOfflineQueue,
    syncOfflineInvoicesNow,
  ]);

  // ===========================================================================
  // 3. MUTATION HANDLERS (ALL GUARDED + handleFirestoreError)
  // ===========================================================================

  const addShop = async (shop: Omit<ShopClient, 'id' | 'createdAt'>) => {
    const id = `shop-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const fullShop: ShopClient = {
      ...shop,
      id,
      createdAt: new Date().toISOString(),
    };
    const batch = writeBatch(db);
    batch.set(doc(db, 'shops', id), buildShopPublicDoc(fullShop, true));
    batch.set(doc(db, 'shopSecrets', id), buildShopSecretDoc(fullShop));
    try {
      await batch.commit();
      setActiveShopId(id);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `shops/${id}`);
    }
    return fullShop;
  };

  const updateShop = async (
    id: string,
    patch: Partial<Omit<ShopClient, 'id' | 'createdAt'>>
  ) => {
    const existingShop = shops.find((s) => s.id === id);
    if (!existingShop) return;
    const merged: ShopClient = { ...existingShop, ...patch };
    const batch = writeBatch(db);
    batch.update(doc(db, 'shops', id), buildShopPublicDoc(merged, false));
    batch.set(doc(db, 'shopSecrets', id), buildShopSecretDoc(merged));
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `shops/${id}`);
    }
  };

  const deleteShop = async (id: string) => {
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'shops', id));
      batch.delete(doc(db, 'shopSecrets', id));
      for (const grant of shopGrants.filter((g) => g.shopId === id)) {
        batch.delete(doc(db, 'shopGrants', grant.id));
      }
      for (const inv of cloudInvoices.filter((i) => i.shopId === id)) {
        batch.delete(doc(db, 'invoices', inv.id));
      }
      for (const ch of challans.filter((c) => c.shopId === id)) {
        batch.delete(doc(db, 'challans', ch.id));
      }
      for (const rec of feeRecords.filter((r) => r.shopId === id)) {
        batch.delete(doc(db, 'feeRecords', rec.id));
      }
      for (const stk of cloudPharmacyStock.filter((s) => s.shopId === id)) {
        batch.delete(doc(db, 'pharmacyStock', stk.id));
      }
      await batch.commit();
      if (activeShopId === id) {
        setActiveShopId(shops.find((s) => s.id !== id)?.id ?? '');
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `shops/${id}`);
    }
  };

  const upsertPharmacyStockItem = async (input: {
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
  }): Promise<PharmacyStockItem> => {
    if (!uid || !userEmailLower) {
      throw new Error('Must be signed in to manage pharmacy stock.');
    }
    const cleanShopId = cleanId(input.shopId, 64);
    const cleanItemName = cleanStr(input.itemName, 200);
    const cleanBatch = normalizeBatchNo(input.batchNo);
    const cleanExpiry = cleanStr(normalizeExpiryValue(input.expiryDate), 20);
    if (!cleanItemName) throw new Error('Medicine / item name is required.');
    if (!cleanBatch) throw new Error('Batch No. is required.');

    const shopItems = pharmacyStock.filter((s) => s.shopId === cleanShopId);
    const existingById = input.id ? shopItems.find((s) => s.id === input.id) : undefined;
    const existingByMatch =
      existingById ??
      shopItems.find(
        (s) =>
          normalizeBatchNo(s.batchNo) === cleanBatch &&
          normalizeItemNameKey(s.itemName) === normalizeItemNameKey(cleanItemName)
      );

    let stockId = existingByMatch?.id;
    if (!stockId) {
      const candidate = cleanId(
        buildPharmacyStockId(cleanShopId, cleanItemName, cleanBatch),
        120
      );
      const idCollision = pharmacyStock.some((s) => s.id === candidate);
      stockId = idCollision
        ? cleanId(`${candidate.slice(0, 108)}-${Date.now().toString(36)}`, 120)
        : candidate;
    }

    const cleanHsn = cleanStr(input.hsnSac, 32) || '3004';
    const cleanUnit = cleanStr(input.unit, 24) || 'Strip';
    const cleanRate = Math.min(100000000, round2(cleanNum(input.rateInclGst)));
    const cleanQty = Math.min(100000000, round2(cleanNum(input.stockQty)));
    const cleanGst = cleanGstRate(input.gstRate);
    const cleanReorder =
      typeof input.reorderLevel === 'number' &&
      Number.isFinite(input.reorderLevel) &&
      input.reorderLevel >= 0
        ? Math.min(1000000, round2(input.reorderLevel))
        : undefined;

    const nowIso = new Date().toISOString();
    const resultItem: PharmacyStockItem = {
      id: stockId,
      shopId: cleanShopId,
      itemName: cleanItemName,
      batchNo: cleanBatch,
      expiryDate: cleanExpiry,
      hsnSac: cleanHsn,
      gstRate: cleanGst,
      unit: cleanUnit,
      rateInclGst: cleanRate,
      stockQty: cleanQty,
      ...(cleanReorder !== undefined ? { reorderLevel: cleanReorder } : {}),
      updatedByUid: cleanStr(uid, 128),
      createdAt: existingByMatch?.createdAt ?? nowIso,
      updatedAt: nowIso,
    };

    try {
      if (existingByMatch) {
        const updatePayload: Record<string, unknown> = {
          itemName: resultItem.itemName,
          batchNo: resultItem.batchNo,
          expiryDate: resultItem.expiryDate,
          hsnSac: resultItem.hsnSac,
          gstRate: resultItem.gstRate,
          unit: resultItem.unit,
          rateInclGst: resultItem.rateInclGst,
          stockQty: resultItem.stockQty,
          updatedByUid: resultItem.updatedByUid,
          updatedAt: serverTimestamp(),
        };
        if (cleanReorder !== undefined) {
          updatePayload.reorderLevel = cleanReorder;
        }
        await updateDoc(doc(db, 'pharmacyStock', stockId), updatePayload);
      } else {
        const createPayload: Record<string, unknown> = {
          id: resultItem.id,
          shopId: resultItem.shopId,
          itemName: resultItem.itemName,
          batchNo: resultItem.batchNo,
          expiryDate: resultItem.expiryDate,
          hsnSac: resultItem.hsnSac,
          gstRate: resultItem.gstRate,
          unit: resultItem.unit,
          rateInclGst: resultItem.rateInclGst,
          stockQty: resultItem.stockQty,
          updatedByUid: resultItem.updatedByUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (cleanReorder !== undefined) {
          createPayload.reorderLevel = cleanReorder;
        }
        await setDoc(doc(db, 'pharmacyStock', stockId), createPayload);
      }
      return resultItem;
    } catch (err) {
      handleFirestoreError(
        err,
        existingByMatch ? OperationType.UPDATE : OperationType.CREATE,
        `pharmacyStock/${stockId}`
      );
    }
  };

  const deletePharmacyStockItem = async (stockId: string) => {
    try {
      await deleteDoc(doc(db, 'pharmacyStock', stockId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `pharmacyStock/${stockId}`);
    }
  };

  const bulkImportPharmacyStock = async (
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
  ): Promise<{ createdCount: number; restockedCount: number }> => {
    if (!uid || !userEmailLower) {
      throw new Error('Must be signed in to import pharmacy stock.');
    }
    const cleanShopId = cleanId(shopId, 64);
    const shopItems = pharmacyStock.filter((s) => s.shopId === cleanShopId);
    const usedIds = new Set(pharmacyStock.map((s) => s.id));

    type PendingStockWrite =
      | {
          kind: 'update';
          stockId: string;
          payload: Record<string, unknown>;
          stockQty: number;
          addQty: number;
          rateInclGst: number;
          expiryDate: string;
          hsnSac: string;
          gstRate: GstRate;
          unit: string;
        }
      | {
          kind: 'create';
          stockId: string;
          payload: Record<string, unknown>;
          stockQty: number;
        };

    const pendingByKey = new Map<string, PendingStockWrite>();
    let createdCount = 0;
    let restockedCount = 0;

    for (const rawItem of items) {
      const cleanItemName = cleanStr(rawItem.itemName, 200);
      const cleanBatch = normalizeBatchNo(rawItem.batchNo);
      const addQty = Math.min(100000000, Math.max(0, round2(cleanNum(rawItem.addQty))));
      if (!cleanItemName || !cleanBatch || addQty <= 0) {
        continue;
      }

      const cleanExpiry = cleanStr(normalizeExpiryValue(rawItem.expiryDate), 20);
      const cleanHsn = cleanStr(rawItem.hsnSac, 32) || '3004';
      const cleanUnit = cleanStr(rawItem.unit, 24) || 'Strip';
      const cleanRate = Math.min(100000000, Math.max(0, round2(cleanNum(rawItem.rateInclGst))));
      const cleanGst = cleanGstRate(rawItem.gstRate);
      const cleanReorder =
        typeof rawItem.reorderLevel === 'number' &&
        Number.isFinite(rawItem.reorderLevel) &&
        rawItem.reorderLevel >= 0
          ? Math.min(1000000, round2(rawItem.reorderLevel))
          : undefined;

      const normName = normalizeItemNameKey(cleanItemName);
      const matchKey = `${normName}::${cleanBatch}`;

      const alreadyQueued = pendingByKey.get(matchKey);
      if (alreadyQueued) {
        const nextQty = Math.min(100000000, round2(alreadyQueued.stockQty + addQty));
        alreadyQueued.stockQty = nextQty;
        alreadyQueued.payload.stockQty = nextQty;
        if (alreadyQueued.kind === 'update') {
          alreadyQueued.addQty = round2(alreadyQueued.addQty + addQty);
        }
        if (cleanRate > 0) {
          alreadyQueued.payload.rateInclGst = cleanRate;
        }
        if (cleanExpiry) {
          alreadyQueued.payload.expiryDate = cleanExpiry;
        }
        if (cleanHsn) {
          alreadyQueued.payload.hsnSac = cleanHsn;
        }
        alreadyQueued.payload.gstRate = cleanGst;
        if (cleanUnit) {
          alreadyQueued.payload.unit = cleanUnit;
        }
        continue;
      }

      const existingMatch =
        shopItems.find(
          (s) =>
            normalizeBatchNo(s.batchNo) === cleanBatch &&
            normalizeItemNameKey(s.itemName) === normName
        ) ??
        shopItems.find((s) => {
          if (normalizeBatchNo(s.batchNo) !== cleanBatch) return false;
          const k = normalizeItemNameKey(s.itemName);
          return k && (k.includes(normName) || normName.includes(k));
        });

      if (existingMatch) {
        const nextQty = Math.min(100000000, round2(existingMatch.stockQty + addQty));
        const nextRate = cleanRate > 0 ? cleanRate : existingMatch.rateInclGst;
        const nextExpiry = cleanExpiry || existingMatch.expiryDate;
        const nextHsn = cleanHsn || existingMatch.hsnSac;
        const nextUnit = cleanUnit || existingMatch.unit;

        const updatePayload: Record<string, unknown> = {
          itemName: existingMatch.itemName,
          batchNo: cleanBatch,
          expiryDate: nextExpiry,
          hsnSac: nextHsn,
          gstRate: cleanGst,
          unit: nextUnit,
          rateInclGst: nextRate,
          stockQty: nextQty,
          updatedByUid: cleanStr(uid, 128),
          updatedAt: serverTimestamp(),
        };
        if (cleanReorder !== undefined) {
          updatePayload.reorderLevel = cleanReorder;
        }

        pendingByKey.set(matchKey, {
          kind: 'update',
          stockId: existingMatch.id,
          payload: updatePayload,
          stockQty: nextQty,
          addQty,
          rateInclGst: nextRate,
          expiryDate: nextExpiry,
          hsnSac: nextHsn,
          gstRate: cleanGst,
          unit: nextUnit,
        });
        restockedCount += 1;
      } else {
        const candidate = cleanId(
          buildPharmacyStockId(cleanShopId, cleanItemName, cleanBatch),
          120
        );
        let stockId = candidate;
        let suffix = 1;
        while (usedIds.has(stockId)) {
          stockId = cleanId(
            `${candidate.slice(0, 106)}-${Date.now().toString(36)}-${suffix}`,
            120
          );
          suffix += 1;
        }
        usedIds.add(stockId);

        const createPayload: Record<string, unknown> = {
          id: stockId,
          shopId: cleanShopId,
          itemName: cleanItemName,
          batchNo: cleanBatch,
          expiryDate: cleanExpiry,
          hsnSac: cleanHsn,
          gstRate: cleanGst,
          unit: cleanUnit,
          rateInclGst: cleanRate,
          stockQty: addQty,
          updatedByUid: cleanStr(uid, 128),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (cleanReorder !== undefined) {
          createPayload.reorderLevel = cleanReorder;
        }

        pendingByKey.set(matchKey, {
          kind: 'create',
          stockId,
          payload: createPayload,
          stockQty: addQty,
        });
        createdCount += 1;
      }
    }

    const operations = Array.from(pendingByKey.values());
    if (operations.length === 0) {
      return { createdCount: 0, restockedCount: 0 };
    }

    try {
      for (let i = 0; i < operations.length; i += 150) {
        const chunk = operations.slice(i, i + 150);
        const hasUpdates = chunk.some((op) => op.kind === 'update');
        if (hasUpdates) {
          await runTransaction(db, async (tx) => {
            const updateOps = chunk.filter(
              (op): op is Extract<PendingStockWrite, { kind: 'update' }> =>
                op.kind === 'update'
            );
            const updateSnaps = await Promise.all(
              updateOps.map((op) => tx.get(doc(db, 'pharmacyStock', op.stockId)))
            );
            const liveQtyById = new Map<string, number>();
            updateOps.forEach((op, idx) => {
              const snap = updateSnaps[idx];
              if (snap.exists()) {
                liveQtyById.set(op.stockId, cleanNum(snap.data()?.stockQty));
              }
            });

            for (const op of chunk) {
              const ref = doc(db, 'pharmacyStock', op.stockId);
              if (op.kind === 'update') {
                const liveQty = liveQtyById.get(op.stockId);
                if (liveQty === undefined) continue;
                const nextQty = Math.min(
                  100000000,
                  Math.max(0, round2(liveQty + op.addQty))
                );
                tx.update(ref, {
                  ...op.payload,
                  stockQty: nextQty,
                  updatedAt: serverTimestamp(),
                });
              } else {
                tx.set(ref, op.payload);
              }
            }
          });
        } else {
          const batch = writeBatch(db);
          for (const op of chunk) {
            batch.set(doc(db, 'pharmacyStock', op.stockId), op.payload);
          }
          await batch.commit();
        }
      }
      return { createdCount, restockedCount };
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'pharmacyStock/bulkImport');
      return { createdCount: 0, restockedCount: 0 };
    }
  };

  const addInvoice = async (
    invoice: Omit<GstInvoice, 'id' | 'createdAt'>
  ): Promise<GstInvoice> => {
    if (!uid || !userEmailLower) {
      throw new Error('Must be signed in to save invoice.');
    }
    const id = `inv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const source: 'CONSULTANT' | 'CLIENT' = isAdmin ? 'CONSULTANT' : 'CLIENT';
    const created: GstInvoice = {
      ...invoice,
      id,
      source,
      createdByUid: uid,
      createdByEmail: userEmailLower,
      createdAt: new Date().toISOString(),
    };

    const isCreditNote = created.documentType === 'CREDIT_NOTE';
    const computeStockDeductions = () => {
      const map = new Map<string, { item: PharmacyStockItem; soldQty: number }>();
      if (
        created.category === 'PURCHASE_B2B' ||
        !Array.isArray(created.lineItems) ||
        created.lineItems.length === 0
      ) {
        return map;
      }
      const shopItems = pharmacyStock.filter((s) => s.shopId === created.shopId);
      if (shopItems.length === 0) return map;
      for (const li of created.lineItems) {
        const qty = cleanNum(li.quantity);
        if (qty <= 0) continue;
        const matched = findMatchingStockItemForLine(shopItems, li);
        if (matched) {
          const prev = map.get(matched.id);
          map.set(matched.id, {
            item: matched,
            soldQty: (prev?.soldQty ?? 0) + qty,
          });
        }
      }
      return map;
    };

    // Offline path for clients (or network failure fallback)
    if (!isAdmin && !navigator.onLine) {
      const offlineInvoice: GstInvoice = { ...created, pendingOfflineSync: true };
      setPendingOfflineQueue((prev) => [
        ...prev,
        { uid, email: userEmailLower, invoice: offlineInvoice },
      ]);
      const deductions = computeStockDeductions();
      if (deductions.size > 0) {
        setCachedClientStock((prev) =>
          prev.map((s) => {
            const ded = deductions.get(s.id);
            if (!ded) return s;
            const delta = isCreditNote ? ded.soldQty : -ded.soldQty;
            return { ...s, stockQty: Math.max(0, round2(s.stockQty + delta)) };
          })
        );
      }
      return offlineInvoice;
    }

    const docPayload = buildInvoiceFirestoreDoc(
      created,
      uid,
      userEmailLower,
      source,
      true
    );
    const deductions = computeStockDeductions();

    try {
      if (deductions.size > 0) {
        const deductionEntries = Array.from(deductions.values());
        await runTransaction(db, async (tx) => {
          const stockRefs = deductionEntries.map(({ item: stk }) =>
            doc(db, 'pharmacyStock', stk.id)
          );
          const stockSnaps = await Promise.all(
            stockRefs.map((ref) => tx.get(ref))
          );

          tx.set(doc(db, 'invoices', id), docPayload);

          stockSnaps.forEach((snap, idx) => {
            if (!snap.exists()) return;
            const { soldQty } = deductionEntries[idx];
            const delta = isCreditNote ? soldQty : -soldQty;
            const liveQty = cleanNum(snap.data()?.stockQty);
            const nextQty = Math.min(
              100000000,
              Math.max(0, round2(liveQty + delta))
            );
            tx.update(stockRefs[idx], {
              stockQty: nextQty,
              updatedByUid: cleanStr(uid, 128),
              updatedAt: serverTimestamp(),
            });
          });
        });
      } else {
        await setDoc(doc(db, 'invoices', id), docPayload);
      }
      return created;
    } catch (err) {
      if (!isAdmin && isNetworkOrOfflineError(err)) {
        const offlineInvoice: GstInvoice = { ...created, pendingOfflineSync: true };
        setPendingOfflineQueue((prev) => [
          ...prev,
          { uid, email: userEmailLower, invoice: offlineInvoice },
        ]);
        if (deductions.size > 0) {
          setCachedClientStock((prev) =>
            prev.map((s) => {
              const ded = deductions.get(s.id);
              if (!ded) return s;
              const delta = isCreditNote ? ded.soldQty : -ded.soldQty;
              return { ...s, stockQty: Math.max(0, round2(s.stockQty + delta)) };
            })
          );
        }
        return offlineInvoice;
      }
      handleFirestoreError(err, OperationType.CREATE, `invoices/${id}`);
    }
  };

  const addInvoicesBulk = async (
    items: Omit<GstInvoice, 'id' | 'createdAt'>[]
  ): Promise<GstInvoice[]> => {
    if (!uid || !userEmailLower || items.length === 0) return [];
    const nowIso = new Date().toISOString();
    const baseTs = Date.now();

    const createdList: GstInvoice[] = items.map((item, idx) => {
      const source: 'CONSULTANT' | 'CLIENT' =
        isAdmin && item.source !== 'CLIENT' ? 'CONSULTANT' : 'CLIENT';
      return {
        ...item,
        id: `inv-${baseTs}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        source,
        createdByUid: uid,
        createdByEmail: userEmailLower,
        createdAt: nowIso,
      };
    });

    try {
      for (let i = 0; i < createdList.length; i += 400) {
        const chunk = createdList.slice(i, i + 400);
        const batch = writeBatch(db);
        for (const inv of chunk) {
          const itemSource: 'CONSULTANT' | 'CLIENT' =
            inv.source === 'CLIENT' ? 'CLIENT' : 'CONSULTANT';
          batch.set(
            doc(db, 'invoices', inv.id),
            buildInvoiceFirestoreDoc(inv, uid, userEmailLower, itemSource, true)
          );
        }
        await batch.commit();
      }
      return createdList;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'invoices');
    }
  };

  const updateInvoice = async (
    id: string,
    patch: Partial<Omit<GstInvoice, 'id' | 'createdAt'>>
  ) => {
    if (!uid || !userEmailLower) return;

    // Update pending offline queue draft locally if present
    if (!isAdmin && pendingOfflineQueue.some((q) => q.uid === uid && q.invoice.id === id)) {
      setPendingOfflineQueue((prev) =>
        prev.map((q) =>
          q.uid === uid && q.invoice.id === id
            ? {
                ...q,
                invoice: { ...q.invoice, ...patch, pendingOfflineSync: true },
              }
            : q
        )
      );
      return;
    }

    const existingInv =
      cloudInvoices.find((i) => i.id === id) ??
      olderCloudInvoices.find((i) => i.id === id);
    if (!existingInv) return;

    const merged: GstInvoice = { ...existingInv, ...patch };
    const docPayload = buildInvoiceFirestoreDoc(
      merged,
      existingInv.createdByUid ?? uid,
      existingInv.createdByEmail ?? userEmailLower,
      existingInv.source ?? 'CONSULTANT',
      false,
      existingInv
    );
    try {
      await setDoc(doc(db, 'invoices', id), docPayload, { merge: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
      if (!isAdmin && msg.includes('permission')) {
        throw new Error(
          '24-hour edit window has expired or you do not have permission to modify this invoice.'
        );
      }
      handleFirestoreError(err, OperationType.UPDATE, `invoices/${id}`);
    }
  };

  const deleteInvoice = async (id: string) => {
    if (!isAdmin && uid && pendingOfflineQueue.some((q) => q.uid === uid && q.invoice.id === id)) {
      setPendingOfflineQueue((prev) =>
        prev.filter((q) => !(q.uid === uid && q.invoice.id === id))
      );
      return;
    }
    try {
      await deleteDoc(doc(db, 'invoices', id));
    } catch (err) {
      const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
      if (!isAdmin && msg.includes('permission')) {
        throw new Error(
          '24-hour delete window has expired or you do not have permission to delete this invoice.'
        );
      }
      handleFirestoreError(err, OperationType.DELETE, `invoices/${id}`);
    }
  };

  const addChallansBulk = async (
    items: Omit<GstChallanCredit, 'id' | 'createdAt'>[]
  ) => {
    if (items.length === 0) return [];
    const nowIso = new Date().toISOString();
    const baseTs = Date.now();
    const createdList: GstChallanCredit[] = items.map((item, idx) => ({
      ...item,
      id: `ch-${baseTs}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: nowIso,
    }));

    try {
      for (let i = 0; i < createdList.length; i += 400) {
        const chunk = createdList.slice(i, i + 400);
        const batch = writeBatch(db);
        for (const ch of chunk) {
          const payload: Record<string, unknown> = {
            id: cleanId(ch.id, 64),
            shopId: cleanId(ch.shopId, 64),
            challanNo: cleanStr(ch.challanNo, 80) || 'CHALLAN',
            date: normalizeDateStr(ch.date),
            partyOrBank: cleanStr(ch.partyOrBank, 160),
            igst: cleanNum(ch.igst),
            cgst: cleanNum(ch.cgst),
            sgst: cleanNum(ch.sgst),
            totalAmount: cleanNum(ch.totalAmount),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          const cleanNotes = cleanStr(ch.notes, 400);
          if (cleanNotes) payload.notes = cleanNotes;
          batch.set(doc(db, 'challans', ch.id), payload);
        }
        await batch.commit();
      }
      return createdList;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'challans');
    }
  };

  const deleteChallan = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'challans', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `challans/${id}`);
    }
  };

  const updateFirmSettings = async (patch: Partial<FirmSettings>) => {
    const next: FirmSettings = { ...firmSettings, ...patch };
    const payload = {
      firmName: cleanStr(next.firmName, 160) || 'K9 GST Desk',
      address: cleanStr(next.address, 300),
      phone: cleanStr(next.phone, 32),
      upiId: cleanStr(next.upiId, 120),
      qrCodeDataUrl: cleanStr(next.qrCodeDataUrl, 50000),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'settings', 'firm'), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/firm');
    }
  };

  const updateGstTaxConfig = async (
    patch: Partial<Pick<GstTaxConfig, 'activeRates' | 'hsnOverrides'>>
  ): Promise<GstTaxConfig> => {
    if (!uid || !userEmailLower || !isAdmin) {
      throw new Error('Only Consultant Admin can update GST rate settings.');
    }
    const sanitized = sanitizeGstTaxConfig({
      activeRates: patch.activeRates ?? gstTaxConfig.activeRates,
      hsnOverrides: patch.hsnOverrides ?? gstTaxConfig.hsnOverrides,
    });
    const firestoreOverrides = sanitized.hsnOverrides.map((ov) => ({
      hsnSac: ov.hsnSac,
      gstRate: ov.gstRate,
      updatedAt: ov.updatedAt,
      ...(ov.note ? { note: ov.note } : {}),
    }));
    try {
      await setDoc(doc(db, 'settings', 'gstConfig'), {
        activeRates: sanitized.activeRates,
        hsnOverrides: firestoreOverrides,
        updatedAt: serverTimestamp(),
      });
      setGstTaxConfig(sanitized);
      return sanitized;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/gstConfig');
      return sanitized;
    }
  };

  const applyHsnRateToExistingStock = async (params: {
    hsnSac: string;
    newRate: number;
    adjustSellingRate: boolean;
    shopId?: string;
  }): Promise<{ updatedCount: number; skippedCount: number }> => {
    if (!uid || !userEmailLower || !isAdmin) {
      throw new Error('Only Consultant Admin can bulk-update pharmacy stock GST rates.');
    }
    const targetHsn = normalizeHsnCodeKey(params.hsnSac);
    if (targetHsn.length < 2) {
      throw new Error('Enter a valid HSN code (at least 2 characters).');
    }
    const nextRate = cleanGstRate(params.newRate);
    const targetShopId = params.shopId?.trim() || '';

    let updatedCount = 0;
    let skippedCount = 0;

    try {
      const q = targetShopId
        ? query(
            collection(db, 'pharmacyStock'),
            where('shopId', '==', targetShopId),
            limit(500)
          )
        : query(collection(db, 'pharmacyStock'), limit(500));
      const snap = await getDocs(q);

      const updates: Array<{
        ref: ReturnType<typeof doc>;
        gstRate: number;
        rateInclGst: number;
      }> = [];

      for (const d of snap.docs) {
        const data = d.data();
        const stkHsn = normalizeHsnCodeKey(data.hsnSac);
        const matches =
          stkHsn === targetHsn ||
          (targetHsn.length === 4 && stkHsn.startsWith(targetHsn));
        if (!matches) continue;

        const oldRate = cleanGstRate(data.gstRate);
        if (oldRate === nextRate) {
          skippedCount += 1;
          continue;
        }

        const oldSelling = cleanNum(data.rateInclGst);
        let nextSelling = oldSelling;
        if (params.adjustSellingRate && oldSelling > 0) {
          const basePrice = oldSelling / (1 + oldRate / 100);
          nextSelling = round2(basePrice * (1 + nextRate / 100));
        }

        updates.push({
          ref: d.ref,
          gstRate: nextRate,
          rateInclGst: nextSelling,
        });
      }

      for (let i = 0; i < updates.length; i += 400) {
        const batch = writeBatch(db);
        for (const u of updates.slice(i, i + 400)) {
          batch.update(u.ref, {
            gstRate: u.gstRate,
            rateInclGst: u.rateInclGst,
            updatedByUid: uid,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        updatedCount += updates.slice(i, i + 400).length;
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, 'pharmacyStock');
    }

    return { updatedCount, skippedCount };
  };

  const upsertFeeRecord = async (
    shopId: string,
    month: string,
    patch: Partial<Omit<ClientMonthlyFeeRecord, 'id' | 'shopId' | 'month'>>
  ) => {
    const id = cleanId(`${shopId}_${month}`, 96);
    const existingRec = feeRecords.find((r) => r.id === id);
    const merged: ClientMonthlyFeeRecord = {
      id,
      shopId: cleanId(shopId, 64),
      month: cleanStr(month, 12),
      gstr1Status: existingRec?.gstr1Status ?? 'Pending',
      gstr3bStatus: existingRec?.gstr3bStatus ?? 'Pending',
      paymentStatus: existingRec?.paymentStatus ?? 'Unpaid',
      ...existingRec,
      ...patch,
    };

    const payload: Record<string, unknown> = {
      id: merged.id,
      shopId: merged.shopId,
      month: merged.month,
      gstr1Status: merged.gstr1Status === 'Filed' ? 'Filed' : 'Pending',
      gstr3bStatus: merged.gstr3bStatus === 'Filed' ? 'Filed' : 'Pending',
      paymentStatus: merged.paymentStatus === 'Paid' ? 'Paid' : 'Unpaid',
      updatedAt: serverTimestamp(),
    };
    if (
      merged.portalStage === 'PENDING' ||
      merged.portalStage === 'GSTR1_FILED' ||
      merged.portalStage === 'GSTR3B_PAID_FILED'
    ) {
      payload.portalStage = merged.portalStage;
    }
    const cleanArn = cleanStr(merged.arn, 80);
    if (cleanArn) payload.arn = cleanArn;
    if (
      typeof merged.feeAmount === 'number' &&
      Number.isFinite(merged.feeAmount) &&
      merged.feeAmount >= 0
    ) {
      payload.feeAmount = merged.feeAmount;
    }
    const cleanPaidDate = cleanStr(merged.paidDate, 20);
    if (cleanPaidDate) payload.paidDate = cleanPaidDate;
    if (
      typeof merged.tdsCgst === 'number' &&
      Number.isFinite(merged.tdsCgst) &&
      merged.tdsCgst > 0
    ) {
      payload.tdsCgst = Math.min(1000000000, Math.round(merged.tdsCgst * 100) / 100);
    }
    if (
      typeof merged.tdsSgst === 'number' &&
      Number.isFinite(merged.tdsSgst) &&
      merged.tdsSgst > 0
    ) {
      payload.tdsSgst = Math.min(1000000000, Math.round(merged.tdsSgst * 100) / 100);
    }

    try {
      await setDoc(doc(db, 'feeRecords', id), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `feeRecords/${id}`);
    }
  };

  // Client Access Grants Management (Consultant Admin Only)
  const grantClientAccess = async (shopId: string, rawEmail: string) => {
    const email = rawEmail.trim().toLowerCase();
    if (!email || !email.includes('@') || email.length > 80) {
      throw new Error('Please enter a valid Google email address (max 80 chars).');
    }
    if (email === CONSULTANT_ADMIN_EMAIL) {
      throw new Error('Consultant admin already has full access to all shops.');
    }
    const shop = shops.find((s) => s.id === shopId);
    if (!shop) throw new Error('Selected shop not found.');

    const grantId = buildGrantId(shop.id, email);
    const emailKey = encodeEmailKey(email);
    if (!emailKey || grantId.length > 128) {
      throw new Error('Invalid email or shop ID format.');
    }

    const matchingReq = accessRequests.find((r) => r.id === emailKey);
    const batch = writeBatch(db);
    batch.set(doc(db, 'shopGrants', grantId), {
      id: grantId,
      shopId: shop.id,
      shopName: cleanStr(shop.shopName, 160),
      email,
      active: true,
      grantedBy: userEmailLower || CONSULTANT_ADMIN_EMAIL,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (matchingReq) {
      batch.update(doc(db, 'accessRequests', matchingReq.id), {
        status: 'APPROVED',
        assignedShopId: shop.id,
        assignedShopName: cleanStr(shop.shopName, 160),
        updatedAt: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `shopGrants/${grantId}`);
    }
  };

  const toggleClientAccess = async (grantId: string, active: boolean) => {
    const existingGrant = shopGrants.find((g) => g.id === grantId);
    if (!existingGrant) return;
    try {
      await setDoc(
        doc(db, 'shopGrants', grantId),
        {
          id: existingGrant.id,
          shopId: existingGrant.shopId,
          shopName: cleanStr(existingGrant.shopName, 160),
          email: existingGrant.email.toLowerCase(),
          active,
          grantedBy: userEmailLower || CONSULTANT_ADMIN_EMAIL,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `shopGrants/${grantId}`);
    }
  };

  const revokeClientAccess = async (grantId: string) => {
    try {
      await deleteDoc(doc(db, 'shopGrants', grantId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `shopGrants/${grantId}`);
    }
  };

  const submitMyAccessRequest = async (rawNote: string) => {
    if (!uid || !userEmailLower || !emailVerified || isAdmin) return;
    const requestId = encodeEmailKey(userEmailLower);
    if (!requestId || userEmailLower.length < 5 || userEmailLower.length > 80) {
      throw new Error('Invalid Google email address.');
    }
    const displayName = cleanStr(user?.displayName, 120);
    const shopNote = cleanStr(rawNote, 200);
    const ref = doc(db, 'accessRequests', requestId);

    try {
      const existingSnap = await getDoc(ref);
      if (!existingSnap.exists()) {
        await setDoc(ref, {
          id: requestId,
          uid,
          email: userEmailLower,
          displayName,
          shopNote,
          status: 'PENDING',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(ref, {
          displayName,
          shopNote,
          status: 'PENDING',
          updatedAt: serverTimestamp(),
        });
      }
      const nowIso = new Date().toISOString();
      setMyAccessRequest((prev) => ({
        id: requestId,
        uid,
        email: userEmailLower,
        displayName,
        shopNote,
        status: 'PENDING',
        createdAt: prev?.createdAt ?? nowIso,
        updatedAt: nowIso,
      }));
      setAccessRequestSynced(true);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `accessRequests/${requestId}`);
    }
  };

  const approveAccessRequest = async (requestId: string, shopId: string) => {
    const req = accessRequests.find((r) => r.id === requestId);
    if (!req) throw new Error('Access request not found.');
    await grantClientAccess(shopId, req.email);
  };

  const dismissAccessRequest = async (requestId: string) => {
    try {
      await updateDoc(doc(db, 'accessRequests', requestId), {
        status: 'DISMISSED',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `accessRequests/${requestId}`);
    }
  };

  const deleteAccessRequest = async (requestId: string) => {
    try {
      await deleteDoc(doc(db, 'accessRequests', requestId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `accessRequests/${requestId}`);
    }
  };

  const restoreBackupPayload = async (backup: TaxDeskBackupPayload) => {
    if (!uid || !userEmailLower || !isAdmin) return;
    const normalizedShops: ShopClient[] = backup.shops.map((s) => ({
      ...s,
      id: cleanId(s.id, 64),
      monthlyFee: typeof s.monthlyFee === 'number' ? s.monthlyFee : 1500,
      registrationType: normalizeRegistrationType(s.registrationType),
    }));

    type BatchWriteOp =
      | {
          kind: 'set';
          ref: ReturnType<typeof doc>;
          data: Record<string, unknown>;
        }
      | {
          kind: 'update';
          ref: ReturnType<typeof doc>;
          data: Record<string, unknown>;
        };

    // Helper to check existing documents in chunks so updates preserve immutable createdAt/source fields
    const fetchExistingDataMap = async (
      refs: ReturnType<typeof doc>[]
    ): Promise<Map<string, Record<string, unknown> | null>> => {
      const result = new Map<string, Record<string, unknown> | null>();
      for (let i = 0; i < refs.length; i += 40) {
        const slice = refs.slice(i, i + 40);
        const snaps = await Promise.all(slice.map((r) => getDoc(r)));
        snaps.forEach((snap, idx) => {
          const r = slice[idx];
          result.set(r.path, snap.exists() ? (snap.data() as Record<string, unknown>) : null);
        });
      }
      return result;
    };

    const commitOps = async (ops: BatchWriteOp[]) => {
      for (let i = 0; i < ops.length; i += 400) {
        const batch = writeBatch(db);
        for (const op of ops.slice(i, i + 400)) {
          if (op.kind === 'update') {
            batch.update(op.ref, op.data as UpdateData<DocumentData>);
          } else {
            batch.set(op.ref, op.data);
          }
        }
        await batch.commit();
      }
    };

    try {
      // Phase 1: Restore Shops first so existsAfter(/shops/{shopId}) rules pass for all dependents
      const shopRefs = normalizedShops.map((s) => doc(db, 'shops', s.id));
      const shopSecretRefs = normalizedShops.map((s) => doc(db, 'shopSecrets', s.id));
      const existingShopMap = await fetchExistingDataMap([
        ...shopRefs,
        ...shopSecretRefs,
      ]);

      const phase1Ops: BatchWriteOp[] = [];
      for (const shop of normalizedShops) {
        const shopRef = doc(db, 'shops', shop.id);
        const existingShop = existingShopMap.get(shopRef.path);
        if (existingShop) {
          const fullPublic = buildShopPublicDoc(shop, false);
          const { id: _ignoredId, ...updatePatch } = fullPublic;
          phase1Ops.push({ kind: 'update', ref: shopRef, data: updatePatch });
        } else {
          phase1Ops.push({
            kind: 'set',
            ref: shopRef,
            data: buildShopPublicDoc(shop, true),
          });
        }

        const secretRef = doc(db, 'shopSecrets', shop.id);
        const existingSecret = existingShopMap.get(secretRef.path);
        const secretDoc = buildShopSecretDoc(shop);
        if (existingSecret) {
          const { shopId: _ignoredShopId, ...secretPatch } = secretDoc;
          phase1Ops.push({ kind: 'update', ref: secretRef, data: secretPatch });
        } else {
          phase1Ops.push({ kind: 'set', ref: secretRef, data: secretDoc });
        }
      }
      await commitOps(phase1Ops);

      // Phase 2: Restore Invoices, Challans, Fee Records, Pharmacy Stock, Grants & Settings
      const invEntries = (backup.invoices ?? []).map((inv) => ({
        inv,
        id: cleanId(inv.id, 64),
        shopId: cleanId(inv.shopId, 64),
      }));
      const challanEntries = (backup.challans ?? []).map((ch) => ({
        ch,
        id: cleanId(ch.id, 64),
        shopId: cleanId(ch.shopId, 64),
      }));
      const feeEntries = (backup.feeRecords ?? []).map((rec) => ({
        rec,
        id: cleanId(rec.id, 96),
        shopId: cleanId(rec.shopId, 64),
        month: cleanStr(rec.month, 12),
      }));
      const stockEntries = (backup.pharmacyStock ?? []).map((stk) => ({
        stk,
        id: cleanId(stk.id, 128),
        shopId: cleanId(stk.shopId, 64),
      }));
      const grantEntries = (backup.shopGrants ?? [])
        .map((g) => {
          const email = cleanStr(g.email, 80).toLowerCase();
          const shopId = cleanId(g.shopId, 64);
          if (!email || !email.includes('@') || email === CONSULTANT_ADMIN_EMAIL || !shopId) {
            return null;
          }
          const id = buildGrantId(shopId, email);
          if (!id || id.length > 128) return null;
          return { g, id, shopId, email };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      const dependentRefs = [
        ...invEntries.map((e) => doc(db, 'invoices', e.id)),
        ...challanEntries.map((e) => doc(db, 'challans', e.id)),
        ...feeEntries.map((e) => doc(db, 'feeRecords', e.id)),
        ...stockEntries.map((e) => doc(db, 'pharmacyStock', e.id)),
        ...grantEntries.map((e) => doc(db, 'shopGrants', e.id)),
      ];
      const existingDepMap = await fetchExistingDataMap(dependentRefs);

      const phase2Ops: BatchWriteOp[] = [];

      for (const { inv, id, shopId } of invEntries) {
        const ref = doc(db, 'invoices', id);
        const existing = existingDepMap.get(ref.path);
        const docPayload = buildInvoiceFirestoreDoc(
          { ...inv, id, shopId },
          uid,
          userEmailLower,
          inv.source === 'CLIENT' ? 'CLIENT' : 'CONSULTANT',
          !existing
        );
        if (existing) {
          if (existing.shopId !== shopId) continue;
          const {
            id: _id,
            shopId: _shopId,
            source: _source,
            createdByUid: _uid,
            createdByEmail: _email,
            createdAt: _createdAt,
            ...updatePatch
          } = docPayload;
          if (!('partyAddress' in updatePatch) && 'partyAddress' in existing) {
            updatePatch.partyAddress = deleteField();
          }
          if (!('partyPhone' in updatePatch) && 'partyPhone' in existing) {
            updatePatch.partyPhone = deleteField();
          }
          if (!('taxSlabs' in updatePatch) && 'taxSlabs' in existing) {
            updatePatch.taxSlabs = deleteField();
          }
          if (!('lineItems' in updatePatch) && 'lineItems' in existing) {
            updatePatch.lineItems = deleteField();
          }
          if (!('armsBuyerDetails' in updatePatch) && 'armsBuyerDetails' in existing) {
            updatePatch.armsBuyerDetails = deleteField();
          }
          if (!('notes' in updatePatch) && 'notes' in existing) {
            updatePatch.notes = deleteField();
          }
          if (!('tdsApplicable' in updatePatch) && 'tdsApplicable' in existing) {
            updatePatch.tdsApplicable = deleteField();
          }
          phase2Ops.push({ kind: 'update', ref, data: updatePatch });
        } else {
          phase2Ops.push({ kind: 'set', ref, data: docPayload });
        }
      }

      for (const { ch, id, shopId } of challanEntries) {
        const ref = doc(db, 'challans', id);
        const existing = existingDepMap.get(ref.path);
        const cleanNotes = cleanStr(ch.notes, 400);
        if (existing) {
          if (existing.shopId !== shopId) continue;
          const updatePatch: Record<string, unknown> = {
            challanNo: cleanStr(ch.challanNo, 80) || 'CHALLAN',
            date: normalizeDateStr(ch.date),
            partyOrBank: cleanStr(ch.partyOrBank, 160),
            igst: cleanNum(ch.igst),
            cgst: cleanNum(ch.cgst),
            sgst: cleanNum(ch.sgst),
            totalAmount: cleanNum(ch.totalAmount),
            updatedAt: serverTimestamp(),
          };
          if (cleanNotes) {
            updatePatch.notes = cleanNotes;
          } else if ('notes' in existing) {
            updatePatch.notes = deleteField();
          }
          phase2Ops.push({ kind: 'update', ref, data: updatePatch });
        } else {
          const payload: Record<string, unknown> = {
            id,
            shopId,
            challanNo: cleanStr(ch.challanNo, 80) || 'CHALLAN',
            date: normalizeDateStr(ch.date),
            partyOrBank: cleanStr(ch.partyOrBank, 160),
            igst: cleanNum(ch.igst),
            cgst: cleanNum(ch.cgst),
            sgst: cleanNum(ch.sgst),
            totalAmount: cleanNum(ch.totalAmount),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (cleanNotes) payload.notes = cleanNotes;
          phase2Ops.push({ kind: 'set', ref, data: payload });
        }
      }

      for (const { rec, id, shopId, month } of feeEntries) {
        const ref = doc(db, 'feeRecords', id);
        const existing = existingDepMap.get(ref.path);
        const coreFields: Record<string, unknown> = {
          gstr1Status: rec.gstr1Status === 'Filed' ? 'Filed' : 'Pending',
          gstr3bStatus: rec.gstr3bStatus === 'Filed' ? 'Filed' : 'Pending',
          paymentStatus: rec.paymentStatus === 'Paid' ? 'Paid' : 'Unpaid',
          updatedAt: serverTimestamp(),
        };
        if (
          rec.portalStage === 'PENDING' ||
          rec.portalStage === 'GSTR1_FILED' ||
          rec.portalStage === 'GSTR3B_PAID_FILED'
        ) {
          coreFields.portalStage = rec.portalStage;
        }
        const cleanArn = cleanStr(rec.arn, 80);
        if (cleanArn) coreFields.arn = cleanArn;
        if (typeof rec.feeAmount === 'number' && Number.isFinite(rec.feeAmount) && rec.feeAmount >= 0) {
          coreFields.feeAmount = rec.feeAmount;
        }
        const cleanPaidDate = cleanStr(rec.paidDate, 20);
        if (cleanPaidDate) coreFields.paidDate = cleanPaidDate;
        if (typeof rec.tdsCgst === 'number' && rec.tdsCgst > 0) {
          coreFields.tdsCgst = Math.min(1000000000, Math.round(rec.tdsCgst * 100) / 100);
        }
        if (typeof rec.tdsSgst === 'number' && rec.tdsSgst > 0) {
          coreFields.tdsSgst = Math.min(1000000000, Math.round(rec.tdsSgst * 100) / 100);
        }

        if (existing) {
          if (existing.shopId !== shopId || existing.month !== month) continue;
          const optionalKeys = ['portalStage', 'arn', 'feeAmount', 'paidDate', 'tdsCgst', 'tdsSgst'];
          for (const key of optionalKeys) {
            if (!(key in coreFields) && key in existing) {
              coreFields[key] = deleteField();
            }
          }
          phase2Ops.push({ kind: 'update', ref, data: coreFields });
        } else {
          phase2Ops.push({
            kind: 'set',
            ref,
            data: { id, shopId, month, ...coreFields },
          });
        }
      }

      for (const { stk, id, shopId } of stockEntries) {
        const ref = doc(db, 'pharmacyStock', id);
        const existing = existingDepMap.get(ref.path);
        const fields: Record<string, unknown> = {
          itemName: cleanStr(stk.itemName, 200) || 'Medicine',
          batchNo: cleanStr(normalizeBatchNo(stk.batchNo), 48) || 'BATCH',
          expiryDate: cleanStr(normalizeExpiryValue(stk.expiryDate), 20),
          hsnSac: cleanStr(stk.hsnSac, 32) || '3004',
          gstRate: cleanGstRate(stk.gstRate),
          unit: cleanStr(stk.unit, 24) || 'Strip',
          rateInclGst: cleanNum(stk.rateInclGst),
          stockQty: cleanNum(stk.stockQty),
          updatedByUid: uid,
          updatedAt: serverTimestamp(),
        };
        if (
          typeof stk.reorderLevel === 'number' &&
          Number.isFinite(stk.reorderLevel) &&
          stk.reorderLevel >= 0
        ) {
          fields.reorderLevel = Math.min(1000000, Math.round(stk.reorderLevel));
        }

        if (existing) {
          if (existing.shopId !== shopId) continue;
          if (!('reorderLevel' in fields) && 'reorderLevel' in existing) {
            fields.reorderLevel = deleteField();
          }
          phase2Ops.push({ kind: 'update', ref, data: fields });
        } else {
          phase2Ops.push({
            kind: 'set',
            ref,
            data: { id, shopId, ...fields, createdAt: serverTimestamp() },
          });
        }
      }

      for (const { g, id, shopId, email } of grantEntries) {
        const ref = doc(db, 'shopGrants', id);
        const existing = existingDepMap.get(ref.path);
        const matchedShop = normalizedShops.find((s) => s.id === shopId);
        const cleanShopName =
          cleanStr(g.shopName || matchedShop?.shopName, 160) || 'Client Shop';
        if (existing) {
          if (existing.shopId !== shopId || existing.email !== email) continue;
          phase2Ops.push({
            kind: 'update',
            ref,
            data: {
              shopName: cleanShopName,
              active: Boolean(g.active),
              grantedBy: userEmailLower,
              updatedAt: serverTimestamp(),
            },
          });
        } else {
          phase2Ops.push({
            kind: 'set',
            ref,
            data: {
              id,
              shopId,
              shopName: cleanShopName,
              email,
              active: Boolean(g.active),
              grantedBy: userEmailLower,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            },
          });
        }
      }

      if (backup.firmSettings) {
        phase2Ops.push({
          kind: 'set',
          ref: doc(db, 'settings', 'firm'),
          data: {
            firmName: cleanStr(backup.firmSettings.firmName, 160) || 'K9 GST Desk',
            address: cleanStr(backup.firmSettings.address, 300),
            phone: cleanStr(backup.firmSettings.phone, 32),
            upiId: cleanStr(backup.firmSettings.upiId, 120),
            qrCodeDataUrl: cleanStr(backup.firmSettings.qrCodeDataUrl, 50000),
            updatedAt: serverTimestamp(),
          },
        });
      }

      if (backup.gstTaxConfig) {
        const sanitizedCfg = sanitizeGstTaxConfig(backup.gstTaxConfig);
        phase2Ops.push({
          kind: 'set',
          ref: doc(db, 'settings', 'gstConfig'),
          data: {
            activeRates: sanitizedCfg.activeRates,
            hsnOverrides: sanitizedCfg.hsnOverrides.map((ov) => ({
              hsnSac: ov.hsnSac,
              gstRate: ov.gstRate,
              updatedAt: ov.updatedAt,
              ...(ov.note ? { note: ov.note } : {}),
            })),
            updatedAt: serverTimestamp(),
          },
        });
        setGstTaxConfig(sanitizedCfg);
      }

      await commitOps(phase2Ops);

      if (backup.activeShopId) {
        setActiveShopId(cleanId(backup.activeShopId, 64));
      } else if (normalizedShops[0]) {
        setActiveShopId(normalizedShops[0].id);
      }
      if (backup.selectedMonth && /^\d{4}-\d{2}$/.test(backup.selectedMonth)) {
        setSelectedMonth(backup.selectedMonth);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'restoreBackup');
    }
  };

  const clearTestBillData = async (
    options: ClearBillDataOptions = {}
  ): Promise<ClearBillDataResult> => {
    if (!uid || !userEmailLower || !isAdmin) {
      throw new Error('Only the Consultant Admin can clear cloud bill data.');
    }

    const targetShopId = options.shopId?.trim() || '';
    const includeInvoices = options.includeInvoices !== false;
    const includeChallans = options.includeChallans !== false;
    const includeFeeRecords = options.includeFeeRecords === true;
    const includePharmacyStock = options.includePharmacyStock === true;

    const deleteCollectionDocs = async (colName: string): Promise<number> => {
      let deleted = 0;
      try {
        while (true) {
          const q = targetShopId
            ? query(
                collection(db, colName),
                where('shopId', '==', targetShopId),
                limit(400)
              )
            : query(collection(db, colName), limit(400));
          const snap = await getDocs(q);
          if (snap.empty) break;
          const batch = writeBatch(db);
          for (const d of snap.docs) {
            batch.delete(d.ref);
          }
          await batch.commit();
          deleted += snap.size;
          if (snap.size < 400) break;
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, colName);
      }
      return deleted;
    };

    const filterLegacyStorageByShop = (storageKey: string) => {
      try {
        const raw = localStorage.getItem(storageKey);
        if (!raw) return;
        if (!targetShopId) {
          localStorage.removeItem(storageKey);
          return;
        }
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const remaining = parsed.filter(
            (item) => item && typeof item === 'object' && item.shopId !== targetShopId
          );
          if (remaining.length === 0) {
            localStorage.removeItem(storageKey);
          } else {
            localStorage.setItem(storageKey, JSON.stringify(remaining));
          }
        }
      } catch {
        // ignore localStorage cleanup errors
      }
    };

    let invoicesDeleted = 0;
    let challansDeleted = 0;
    let feeRecordsDeleted = 0;
    let stockDeleted = 0;

    if (includeInvoices) {
      invoicesDeleted = await deleteCollectionDocs('invoices');
      filterLegacyStorageByShop(LOCAL_STORAGE_KEYS.INVOICES);
      if (!targetShopId) {
        setCachedClientInvoices([]);
        setPendingOfflineQueue([]);
        try {
          localStorage.removeItem(OFFLINE_CLIENT_KEYS.CACHED_INVOICES);
          localStorage.removeItem(OFFLINE_CLIENT_KEYS.PENDING_QUEUE);
        } catch {
          // ignore
        }
      } else {
        setCachedClientInvoices((prev) =>
          prev.filter((inv) => inv.shopId !== targetShopId)
        );
        setPendingOfflineQueue((prev) =>
          prev.filter((q) => q.invoice.shopId !== targetShopId)
        );
      }
    }

    if (includeChallans) {
      challansDeleted = await deleteCollectionDocs('challans');
      filterLegacyStorageByShop(LOCAL_STORAGE_KEYS.CHALLANS);
    }

    if (includeFeeRecords) {
      feeRecordsDeleted = await deleteCollectionDocs('feeRecords');
      filterLegacyStorageByShop(LOCAL_STORAGE_KEYS.FEE_RECORDS);
    }

    if (includePharmacyStock) {
      stockDeleted = await deleteCollectionDocs('pharmacyStock');
      if (!targetShopId) {
        setCachedClientStock([]);
        try {
          localStorage.removeItem(OFFLINE_CLIENT_KEYS.CACHED_STOCK);
        } catch {
          // ignore
        }
      } else {
        setCachedClientStock((prev) =>
          prev.filter((stk) => stk.shopId !== targetShopId)
        );
      }
    }

    return {
      invoicesDeleted,
      challansDeleted,
      feeRecordsDeleted,
      stockDeleted,
    };
  };

  const migrateLocalStorageToCloud = async () => {
    try {
      const rawShops = localStorage.getItem(LOCAL_STORAGE_KEYS.SHOPS);
      const rawInvoices = localStorage.getItem(LOCAL_STORAGE_KEYS.INVOICES);
      const rawChallans = localStorage.getItem(LOCAL_STORAGE_KEYS.CHALLANS);
      const rawFirm = localStorage.getItem(LOCAL_STORAGE_KEYS.FIRM_SETTINGS);
      const rawFees = localStorage.getItem(LOCAL_STORAGE_KEYS.FEE_RECORDS);
      const parsedShops: ShopClient[] = rawShops ? JSON.parse(rawShops) : [];
      if (!Array.isArray(parsedShops) || parsedShops.length === 0) return false;

      await restoreBackupPayload({
        app: 'K9 GST Desk',
        version: 1,
        exportedAt: new Date().toISOString(),
        shops: parsedShops,
        invoices: rawInvoices ? JSON.parse(rawInvoices) : [],
        challans: rawChallans ? JSON.parse(rawChallans) : [],
        firmSettings: rawFirm
          ? { ...DEFAULT_FIRM_SETTINGS, ...JSON.parse(rawFirm) }
          : DEFAULT_FIRM_SETTINGS,
        feeRecords: rawFees ? JSON.parse(rawFees) : [],
        activeShopId:
          localStorage.getItem(LOCAL_STORAGE_KEYS.ACTIVE_SHOP) ||
          parsedShops[0].id,
        selectedMonth:
          localStorage.getItem(LOCAL_STORAGE_KEYS.SELECTED_MONTH) ||
          getCurrentYearMonth(),
      });
      return true;
    } catch {
      return false;
    }
  };

  const pendingOfflineCount = useMemo(
    () => pendingOfflineQueue.filter((q) => q.uid === uid).length,
    [pendingOfflineQueue, uid]
  );

  return {
    shops,
    invoices,
    pharmacyStock,
    challans,
    firmSettings,
    gstTaxConfig,
    feeRecords,
    shopGrants,
    accessRequests,
    myAccessRequest,
    accessRequestSynced,
    activeShop,
    activeShopId: activeShop?.id ?? activeShopId,
    setActiveShopId,
    selectedMonth,
    setSelectedMonth,
    cloudLoading,
    clientGrantsLoaded,
    clientAuthError,
    retryClientAuthCheck,
    isOnline,
    syncingOffline,
    pendingOfflineCount,
    syncOfflineInvoicesNow,
    hasMoreInvoices,
    loadingMoreInvoices,
    loadMoreInvoices,
    loadAllInvoices,
    addShop,
    updateShop,
    deleteShop,
    addInvoice,
    addInvoicesBulk,
    updateInvoice,
    deleteInvoice,
    upsertPharmacyStockItem,
    deletePharmacyStockItem,
    bulkImportPharmacyStock,
    addChallansBulk,
    deleteChallan,
    updateFirmSettings,
    updateGstTaxConfig,
    applyHsnRateToExistingStock,
    upsertFeeRecord,
    grantClientAccess,
    toggleClientAccess,
    revokeClientAccess,
    submitMyAccessRequest,
    approveAccessRequest,
    dismissAccessRequest,
    deleteAccessRequest,
    clearTestBillData,
    restoreBackupPayload,
    migrateLocalStorageToCloud,
  };
}
