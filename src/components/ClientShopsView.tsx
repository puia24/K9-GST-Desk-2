import {
  AlertTriangle,
  Bell,
  Check,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  Loader2,
  PauseCircle,
  Percent,
  PlayCircle,
  Plus,
  ShieldCheck,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { FormEvent, useMemo, useState } from 'react';
import {
  DEFAULT_STATE_CODE,
  formatINR,
  getStateByCode,
  INDIAN_STATES,
  validateGstin,
} from '../data/indianStates';
import {
  ClearBillDataOptions,
  ClearBillDataResult,
} from '../hooks/useFirestoreGstStore';
import {
  BusinessMode,
  ClientAccessRequest,
  ClientMonthlyFeeRecord,
  GstChallanCredit,
  GstInvoice,
  GstRegistrationType,
  GstTaxConfig,
  PharmacyStockItem,
  ShopClient,
  ShopClientGrant,
  TaxDeskBackupPayload,
} from '../types/gst';
import { FigureRoundOffControl } from './FigureRoundOffControl';
import { GstTaxConfigPanel } from './GstTaxConfigPanel';
import { LocalBackupCard, LocalBackupController } from './LocalBackupCard';

interface ClientShopsViewProps {
  shops: ShopClient[];
  invoices: GstInvoice[];
  challans: GstChallanCredit[];
  feeRecords: ClientMonthlyFeeRecord[];
  pharmacyStock: PharmacyStockItem[];
  gstTaxConfig: GstTaxConfig;
  shopGrants: ShopClientGrant[];
  accessRequests: ClientAccessRequest[];
  activeShopId: string;
  onSelectShop: (shopId: string) => void;
  onAddShop: (shop: Omit<ShopClient, 'id' | 'createdAt'>) => void;
  onUpdateShop: (
    id: string,
    patch: Partial<Omit<ShopClient, 'id' | 'createdAt'>>
  ) => void;
  onDeleteShop: (id: string) => void;
  onGrantClientAccess: (shopId: string, email: string) => Promise<void>;
  onToggleClientAccess: (grantId: string, active: boolean) => Promise<void>;
  onRevokeClientAccess: (grantId: string) => Promise<void>;
  onApproveAccessRequest: (requestId: string, shopId: string) => Promise<void>;
  onDismissAccessRequest: (requestId: string) => Promise<void>;
  onDeleteAccessRequest: (requestId: string) => Promise<void>;
  onClearTestBillData: (
    options: ClearBillDataOptions
  ) => Promise<ClearBillDataResult>;
  onUpdateGstTaxConfig: (
    patch: Partial<Pick<GstTaxConfig, 'activeRates' | 'hsnOverrides'>>
  ) => Promise<GstTaxConfig>;
  onApplyHsnRateToExistingStock: (params: {
    hsnSac: string;
    newRate: number;
    adjustSellingRate: boolean;
    shopId?: string;
  }) => Promise<{ updatedCount: number; skippedCount: number }>;
  backup: LocalBackupController;
  onRestoreBackup: (payload: TaxDeskBackupPayload) => Promise<void> | void;
}

export function ClientShopsView({
  shops,
  invoices,
  challans,
  feeRecords,
  pharmacyStock,
  gstTaxConfig,
  shopGrants,
  accessRequests,
  activeShopId,
  onSelectShop,
  onAddShop,
  onUpdateShop,
  onDeleteShop,
  onGrantClientAccess,
  onToggleClientAccess,
  onRevokeClientAccess,
  onApproveAccessRequest,
  onDismissAccessRequest,
  onDeleteAccessRequest,
  onClearTestBillData,
  onUpdateGstTaxConfig,
  onApplyHsnRateToExistingStock,
  backup,
  onRestoreBackup,
}: ClientShopsViewProps) {
  const [editingShopId, setEditingShopId] = useState<string | null>(null);
  const [shopName, setShopName] = useState('');
  const [gstin, setGstin] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [stateCode, setStateCode] = useState(DEFAULT_STATE_CODE);
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [monthlyFeeStr, setMonthlyFeeStr] = useState('1500');
  const [registrationType, setRegistrationType] =
    useState<GstRegistrationType>('REGULAR');
  const [businessMode, setBusinessMode] = useState<BusinessMode>('GENERAL');
  const [armsLicenseNumber, setArmsLicenseNumber] = useState('');
  const [ndalAlisDealerId, setNdalAlisDealerId] = useState('');
  const [drugLicenseNumber, setDrugLicenseNumber] = useState('');
  const [gstPortalUsername, setGstPortalUsername] = useState('');
  const [gstPortalPassword, setGstPortalPassword] = useState('');
  const [showPortalPassword, setShowPortalPassword] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [showBillCleanupPanel, setShowBillCleanupPanel] = useState(false);
  const [cleanupShopId, setCleanupShopId] = useState('');
  const [cleanupInvoices, setCleanupInvoices] = useState(true);
  const [cleanupChallans, setCleanupChallans] = useState(true);
  const [cleanupFeeRecords, setCleanupFeeRecords] = useState(false);
  const [cleanupStock, setCleanupStock] = useState(false);
  const [cleanupArmed, setCleanupArmed] = useState(false);
  const [cleanupBusy, setCleanupBusy] = useState(false);
  const [cleanupStatusMsg, setCleanupStatusMsg] = useState('');
  const [cleanupErrorMsg, setCleanupErrorMsg] = useState('');
  const [grantShopId, setGrantShopId] = useState(activeShopId || shops[0]?.id || '');
  const [grantEmail, setGrantEmail] = useState('');
  const [grantStatusMsg, setGrantStatusMsg] = useState('');
  const [grantBusy, setGrantBusy] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [requestShopMap, setRequestShopMap] = useState<Record<string, string>>({});
  const [requestBusyId, setRequestBusyId] = useState<string | null>(null);

  const pendingRequests = useMemo(
    () => accessRequests.filter((r) => r.status === 'PENDING'),
    [accessRequests]
  );
  const resolvedRequests = useMemo(
    () => accessRequests.filter((r) => r.status !== 'PENDING'),
    [accessRequests]
  );

  const gstinCheck = useMemo(() => {
    if (!gstin.trim()) return null;
    return validateGstin(gstin);
  }, [gstin]);

  const invoiceCountsByShop = useMemo(() => {
    const map = new Map<string, number>();
    for (const inv of invoices) {
      map.set(inv.shopId, (map.get(inv.shopId) ?? 0) + 1);
    }
    return map;
  }, [invoices]);

  const cleanupCounts = useMemo(() => {
    const matchShop = (shopId: string) => !cleanupShopId || shopId === cleanupShopId;
    return {
      invoices: invoices.filter((i) => matchShop(i.shopId)).length,
      challans: challans.filter((c) => matchShop(c.shopId)).length,
      feeRecords: feeRecords.filter((f) => matchShop(f.shopId)).length,
      stock: pharmacyStock.filter((s) => matchShop(s.shopId)).length,
    };
  }, [cleanupShopId, invoices, challans, feeRecords, pharmacyStock]);

  const resetForm = () => {
    setEditingShopId(null);
    setShopName('');
    setGstin('');
    setOwnerName('');
    setStateCode(DEFAULT_STATE_CODE);
    setAddress('');
    setPhone('');
    setMonthlyFeeStr('1500');
    setRegistrationType('REGULAR');
    setBusinessMode('GENERAL');
    setArmsLicenseNumber('');
    setNdalAlisDealerId('');
    setDrugLicenseNumber('');
    setGstPortalUsername('');
    setGstPortalPassword('');
    setShowPortalPassword(false);
    setError('');
  };

  const handleGstinInput = (raw: string) => {
    const upper = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 15);
    setGstin(upper);
    if (upper.length >= 2) {
      const matched = getStateByCode(upper.slice(0, 2));
      if (matched) {
        setStateCode(matched.code);
      }
    }
  };

  const handleEdit = (shop: ShopClient) => {
    setEditingShopId(shop.id);
    setShopName(shop.shopName);
    setGstin(shop.gstin);
    setOwnerName(shop.ownerName);
    setStateCode(shop.stateCode);
    setAddress(shop.address);
    setPhone(shop.phone);
    setMonthlyFeeStr(String(shop.monthlyFee ?? 1500));
    setRegistrationType(shop.registrationType ?? 'REGULAR');
    setBusinessMode(
      shop.businessMode === 'ARMS_DEALER'
        ? 'ARMS_DEALER'
        : shop.businessMode === 'PHARMACY'
          ? 'PHARMACY'
          : 'GENERAL'
    );
    setArmsLicenseNumber(shop.armsLicenseNumber ?? '');
    setNdalAlisDealerId(shop.ndalAlisDealerId ?? '');
    setDrugLicenseNumber(shop.drugLicenseNumber ?? '');
    setGstPortalUsername(shop.gstPortalUsername ?? '');
    setGstPortalPassword(shop.gstPortalPassword ?? '');
    setShowPortalPassword(false);
    setError('');
    setNotice('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');

    if (!shopName.trim()) {
      setError('Shop Name is required.');
      return;
    }
    const check = validateGstin(gstin);
    if (!check.valid) {
      setError(check.error || 'Please enter a valid 15-character GSTIN.');
      return;
    }
    if (!ownerName.trim()) {
      setError('Owner / Proprietor Name is required.');
      return;
    }

    const st = getStateByCode(stateCode) ?? { code: '15', name: 'Mizoram' };
    if (check.stateCode && check.stateCode !== st.code) {
      setError(
        `GSTIN starts with state code "${check.stateCode}" (${check.stateName}), which does not match selected state "${st.code} - ${st.name}".`
      );
      return;
    }

    const payload = {
      shopName: shopName.trim(),
      gstin: check.normalized,
      ownerName: ownerName.trim(),
      stateCode: st.code,
      stateName: st.name,
      address: address.trim(),
      phone: phone.trim(),
      monthlyFee: Math.max(0, Number(monthlyFeeStr) || 0),
      registrationType,
      businessMode,
      armsLicenseNumber:
        businessMode === 'ARMS_DEALER' ? armsLicenseNumber.trim() : '',
      ndalAlisDealerId:
        businessMode === 'ARMS_DEALER' ? ndalAlisDealerId.trim() : '',
      drugLicenseNumber:
        businessMode === 'PHARMACY' ? drugLicenseNumber.trim() : '',
      gstPortalUsername: gstPortalUsername.trim(),
      gstPortalPassword,
    };

    if (editingShopId) {
      onUpdateShop(editingShopId, payload);
      setNotice(`Updated shop "${payload.shopName}".`);
    } else {
      onAddShop(payload);
      setNotice(`Added "${payload.shopName}" and set as active client.`);
    }
    resetForm();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Client Shop Management
          </h1>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            Register multiple GST client shops (default state: Mizoram — Code 15)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          <FigureRoundOffControl id="clients-round-off-select" />
          <button
            type="button"
            onClick={() => {
              document
                .getElementById('gst-tax-config-panel')
                ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border text-teal-800 dark:text-teal-200 bg-teal-50/70 dark:bg-teal-950/40 border-teal-200 dark:border-teal-800 hover:bg-teal-100/80 dark:hover:bg-teal-950/60 cursor-pointer"
          >
            <Percent className="w-3.5 h-3.5" />
            GST Rates &amp; HSN
          </button>
          <button
            type="button"
            onClick={() => {
              setShowBillCleanupPanel((prev) => !prev);
              setCleanupArmed(false);
              setCleanupErrorMsg('');
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border cursor-pointer ${
              showBillCleanupPanel
                ? 'bg-rose-600 text-white border-rose-600'
                : 'text-rose-700 dark:text-rose-300 bg-rose-50/70 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 hover:bg-rose-100/80 dark:hover:bg-rose-950/60'
            }`}
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear Test Bill Data
          </button>
        </div>
      </div>

      {cleanupStatusMsg && (
        <div className="text-xs font-medium text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-md px-4 py-2.5 flex items-center justify-between gap-3">
          <span>{cleanupStatusMsg}</span>
          <button
            type="button"
            onClick={() => setCleanupStatusMsg('')}
            className="p-0.5 text-emerald-700 dark:text-emerald-300 hover:opacity-75 cursor-pointer"
            aria-label="Dismiss cleanup notice"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {showBillCleanupPanel && (
        <section className="k9-surface p-5 sm:p-6 space-y-4 border-rose-200 dark:border-rose-800/70 bg-rose-50/35 dark:bg-rose-950/20">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                Clear Cloud Test Bill Data (Keep Saved Client Shops)
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Delete test invoices and challan entries from Cloud Firestore and browser cache so your shops start clean.
              </p>
            </div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded-md self-start">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              All saved Client Shops &amp; permissions stay safe
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
            <div>
              <label
                htmlFor="cleanup-shop-scope"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Target Client Shop Scope
              </label>
              <select
                id="cleanup-shop-scope"
                value={cleanupShopId}
                onChange={(e) => {
                  setCleanupShopId(e.target.value);
                  setCleanupArmed(false);
                }}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md cursor-pointer"
              >
                <option value="">All Saved Client Shops ({shops.length})</option>
                {shops.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.shopName} ({s.gstin})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <label className="flex items-center gap-2 px-3 py-2 rounded-md bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cleanupInvoices}
                  onChange={(e) => {
                    setCleanupInvoices(e.target.checked);
                    setCleanupArmed(false);
                  }}
                  className="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                />
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  Bills / Invoices ({cleanupCounts.invoices})
                </span>
              </label>

              <label className="flex items-center gap-2 px-3 py-2 rounded-md bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cleanupChallans}
                  onChange={(e) => {
                    setCleanupChallans(e.target.checked);
                    setCleanupArmed(false);
                  }}
                  className="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                />
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  ITC Challans ({cleanupCounts.challans})
                </span>
              </label>

              <label className="flex items-center gap-2 px-3 py-2 rounded-md bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cleanupFeeRecords}
                  onChange={(e) => {
                    setCleanupFeeRecords(e.target.checked);
                    setCleanupArmed(false);
                  }}
                  className="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                />
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  Fee Records ({cleanupCounts.feeRecords})
                </span>
              </label>

              <label className="flex items-center gap-2 px-3 py-2 rounded-md bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cleanupStock}
                  onChange={(e) => {
                    setCleanupStock(e.target.checked);
                    setCleanupArmed(false);
                  }}
                  className="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                />
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  Pharmacy Stock ({cleanupCounts.stock})
                </span>
              </label>
            </div>
          </div>

          {cleanupErrorMsg && (
            <div className="text-xs font-medium text-red-700 dark:text-rose-300 bg-red-50 dark:bg-rose-950/50 border border-red-200 dark:border-rose-800 rounded-md px-3.5 py-2">
              {cleanupErrorMsg}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              disabled={cleanupBusy}
              onClick={() => {
                setShowBillCleanupPanel(false);
                setCleanupArmed(false);
                setCleanupErrorMsg('');
              }}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 cursor-pointer"
            >
              Close
            </button>

            {!cleanupArmed ? (
              <button
                type="button"
                disabled={
                  cleanupBusy ||
                  (!cleanupInvoices &&
                    !cleanupChallans &&
                    !cleanupFeeRecords &&
                    !cleanupStock)
                }
                onClick={() => {
                  setCleanupErrorMsg('');
                  setCleanupArmed(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-rose-600 rounded-md hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Selected Bill Data Only
              </button>
            ) : (
              <div className="inline-flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={cleanupBusy}
                  onClick={async () => {
                    setCleanupBusy(true);
                    setCleanupErrorMsg('');
                    try {
                      const res = await onClearTestBillData({
                        shopId: cleanupShopId || undefined,
                        includeInvoices: cleanupInvoices,
                        includeChallans: cleanupChallans,
                        includeFeeRecords: cleanupFeeRecords,
                        includePharmacyStock: cleanupStock,
                      });
                      const parts: string[] = [];
                      if (cleanupInvoices) parts.push(`${res.invoicesDeleted} bill(s)`);
                      if (cleanupChallans) parts.push(`${res.challansDeleted} challan(s)`);
                      if (cleanupFeeRecords) parts.push(`${res.feeRecordsDeleted} fee record(s)`);
                      if (cleanupStock) parts.push(`${res.stockDeleted} stock item(s)`);
                      setCleanupStatusMsg(
                        `Cleared ${parts.join(', ')} from Cloud Firestore. All saved Client Shops were kept intact.`
                      );
                      setShowBillCleanupPanel(false);
                      setCleanupArmed(false);
                    } catch (err) {
                      setCleanupErrorMsg(
                        err instanceof Error
                          ? err.message
                          : 'Failed to clear cloud bill data.'
                      );
                    } finally {
                      setCleanupBusy(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-700 rounded-md hover:bg-red-800 disabled:opacity-60 cursor-pointer"
                >
                  {cleanupBusy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="w-3.5 h-3.5" />
                  )}
                  {cleanupBusy
                    ? 'Deleting from Cloud...'
                    : 'Confirm Delete from Cloud'}
                </button>
                <button
                  type="button"
                  disabled={cleanupBusy}
                  onClick={() => setCleanupArmed(false)}
                  className="px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Add / Edit Client Form */}
      <form
        onSubmit={handleSubmit}
        className="k9-surface p-5 sm:p-6 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {editingShopId ? 'Edit Client Shop' : 'Add New Client Shop'}
          </h2>
          {!editingShopId && (
            <span className="text-xs text-slate-500 dark:text-slate-400">Default State: Mizoram (15)</span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Shop / Trade Name *
            </label>
            <input
              type="text"
              value={shopName}
              onChange={(e) => setShopName(e.target.value)}
              placeholder="e.g. Aizawl Timber & Hardware"
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              GSTIN (15 Characters) *
            </label>
            <input
              type="text"
              value={gstin}
              onChange={(e) => handleGstinInput(e.target.value)}
              placeholder={
                registrationType === 'GOVT_TDS'
                  ? 'e.g. 15SHLD01234A1D1 (TAN-based DDO GSTIN)'
                  : 'e.g. 15AAACP4821M1Z7'
              }
              className="w-full px-3 py-2 text-sm font-mono uppercase bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
            {gstinCheck && !gstinCheck.valid && (
              <p className="mt-1 text-xs text-red-600 dark:text-rose-400">{gstinCheck.error}</p>
            )}
            {gstinCheck?.valid && (
              <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-400">
                Verified{gstinCheck.gstinType === 'GOVT_TAN' ? ' (Govt TAN/DDO)' : ''} ·{' '}
                {gstinCheck.stateCode} ({gstinCheck.stateName})
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Owner / Proprietor Name *
            </label>
            <input
              type="text"
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              placeholder="e.g. Lalhmangaiha"
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              State &amp; GST Code *
            </label>
            <select
              value={stateCode}
              onChange={(e) => setStateCode(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700 cursor-pointer"
            >
              {INDIAN_STATES.map((st) => (
                <option key={st.code} value={st.code}>
                  {st.code} — {st.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              GST Registration Type *
            </label>
            <select
              value={registrationType}
              onChange={(e) =>
                setRegistrationType(e.target.value as GstRegistrationType)
              }
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700 cursor-pointer"
            >
              <option value="REGULAR">Regular GST</option>
              <option value="COMPOSITION">Composition Scheme (1%)</option>
              <option value="GOVT_TDS">Govt Dept / DDO (GSTR-7 TDS · 2%)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Monthly Fee (Rs.)
            </label>
            <input
              type="number"
              min="0"
              step="100"
              value={monthlyFeeStr}
              onChange={(e) => setMonthlyFeeStr(e.target.value)}
              placeholder="1500"
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Contact Phone
            </label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 94361 ..."
              className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Business Mode *
            </label>
            <select
              value={businessMode}
              onChange={(e) => setBusinessMode(e.target.value as BusinessMode)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700 cursor-pointer"
            >
              <option value="GENERAL">General Store / Retail / Hardware</option>
              <option value="PHARMACY">Pharmacy / Medical Store</option>
              <option value="ARMS_DEALER">Arms &amp; Ammunition Dealer</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Shop Address
            </label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="e.g. Chanmari West, Aizawl"
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
          </div>

          {registrationType === 'GOVT_TDS' && (
            <div className="sm:col-span-2 lg:col-span-4 rounded-lg border border-sky-200 dark:border-sky-800/80 bg-sky-50/50 dark:bg-sky-950/35 px-4 py-3 text-xs text-sky-950 dark:text-sky-100 leading-relaxed">
              <strong className="font-semibold">Govt Dept / DDO Mode (Section 51 CGST Act — GSTR-7):</strong>{' '}
              Designed for departments/offices with only Contractor &amp; Purchase bills (no sales bills). Automatically computes <strong className="font-semibold">2% GST TDS</strong> (1% CGST + 1% SGST intra-state, or 2% IGST inter-state) on contracts over ₹2,50,000 and prepares monthly <strong className="font-semibold">GSTR-7</strong> (due 10th of next month).
            </div>
          )}

          {businessMode === 'PHARMACY' && (
            <div className="sm:col-span-2 lg:col-span-4 rounded-lg border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/40 dark:bg-emerald-950/35 p-4 grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
              <div>
                <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1">
                  Drug License Number (Form 20 / 21 · Optional)
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={drugLicenseNumber}
                  onChange={(e) => setDrugLicenseNumber(e.target.value)}
                  placeholder="e.g. MZ-AZL-20B-2024/118"
                  className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                />
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Pharmacy Mode enables <strong className="text-slate-800 dark:text-slate-200">Medicine Stock Tracker</strong>, auto-deduction on sales, and customer-visible <strong className="text-slate-800 dark:text-slate-200">Batch No. &amp; Expiry Date</strong> columns on printed invoices.
              </div>
            </div>
          )}

          {businessMode === 'ARMS_DEALER' && (
            <div className="sm:col-span-2 lg:col-span-4 rounded-lg border border-teal-200 dark:border-teal-800/80 bg-teal-50/40 dark:bg-teal-950/35 p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1">
                  Arms Dealership License Number (Form VIII / XI / XII)
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={armsLicenseNumber}
                  onChange={(e) => setArmsLicenseNumber(e.target.value)}
                  placeholder="e.g. Form VIII / AZL-DM / 2024-09"
                  className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1">
                  NDAL-ALIS Dealer ID (Optional)
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={ndalAlisDealerId}
                  onChange={(e) => setNdalAlisDealerId(e.target.value)}
                  placeholder="e.g. NDAL-MZ-00142"
                  className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                />
              </div>
            </div>
          )}

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              GST Portal Username (Optional · gst.gov.in)
            </label>
            <input
              type="text"
              autoComplete="off"
              value={gstPortalUsername}
              onChange={(e) => setGstPortalUsername(e.target.value)}
              placeholder="e.g. rfpharmacy_15"
              className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              GST Portal Password (Optional)
            </label>
            <div className="relative">
              <input
                type={showPortalPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={gstPortalPassword}
                onChange={(e) => setGstPortalPassword(e.target.value)}
                placeholder="Consultant Admin access only (optional)"
                className="w-full pl-3 pr-10 py-2 text-sm font-mono bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
              <button
                type="button"
                onClick={() => setShowPortalPassword((prev) => !prev)}
                aria-label={
                  showPortalPassword
                    ? 'Hide GST Portal Password'
                    : 'Show GST Portal Password'
                }
                title={
                  showPortalPassword ? 'Hide password' : 'Show password'
                }
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
              >
                {showPortalPassword ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>
        </div>

        {error && (
          <div className="text-xs font-medium text-red-700 dark:text-rose-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/80 rounded-md px-3.5 py-2">
            {error}
          </div>
        )}
        {notice && (
          <div className="text-xs font-medium text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/80 rounded-md px-3.5 py-2">
            {notice}
          </div>
        )}

        <div className="flex justify-end gap-3">
          {editingShopId && (
            <button
              type="button"
              onClick={resetForm}
              className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
            >
              Cancel
            </button>
          )}
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-teal-600 rounded-md hover:bg-slate-800 dark:hover:bg-teal-500 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            {editingShopId ? 'Save Changes' : 'Add Client Shop'}
          </button>
        </div>
      </form>

      {/* Registered Client Shops Table */}
      <section className="k9-surface overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Registered Client Shops ({shops.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-4 py-2.5 text-left font-semibold">Shop Name</th>
                <th className="px-4 py-2.5 text-left font-semibold">GSTIN</th>
                <th className="px-4 py-2.5 text-left font-semibold">Scheme</th>
                <th className="px-4 py-2.5 text-left font-semibold">Owner Name</th>
                <th className="px-4 py-2.5 text-left font-semibold">State</th>
                <th className="px-4 py-2.5 text-right font-semibold">Monthly Fee</th>
                <th className="px-4 py-2.5 text-right font-semibold">Entries</th>
                <th className="px-4 py-2.5 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {shops.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500 dark:text-slate-400">
                    No client shops registered yet. Add your first shop above.
                  </td>
                </tr>
              ) : (
                shops.map((shop) => {
                  const isActive = shop.id === activeShopId;
                  const count = invoiceCountsByShop.get(shop.id) ?? 0;

                  return (
                    <tr
                      key={shop.id}
                      className={isActive ? 'bg-teal-50/50 dark:bg-teal-950/40' : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/50'}
                    >
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">{shop.shopName}</span>
                          {shop.businessMode === 'ARMS_DEALER' && (
                            <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-slate-900 dark:bg-teal-600 text-white rounded">
                              Arms &amp; Ammo
                            </span>
                          )}
                          {shop.businessMode === 'PHARMACY' && (
                            <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-emerald-700 text-white rounded">
                              Pharmacy
                            </span>
                          )}
                        </div>
                        {shop.address && (
                          <div className="text-slate-500 dark:text-slate-400 mt-0.5">{shop.address}</div>
                        )}
                        {shop.businessMode === 'PHARMACY' && shop.drugLicenseNumber && (
                          <div className="text-[11px] font-mono text-emerald-800 dark:text-emerald-300 mt-0.5">
                            DL No.: {shop.drugLicenseNumber}
                          </div>
                        )}
                        {shop.businessMode === 'ARMS_DEALER' && shop.armsLicenseNumber && (
                          <div className="text-[11px] font-mono text-slate-700 dark:text-slate-300 mt-0.5">
                            Arms Lic: {shop.armsLicenseNumber}
                          </div>
                        )}
                        {shop.gstPortalUsername && (
                          <div className="text-[11px] font-mono text-teal-800 dark:text-teal-300 mt-0.5">
                            Portal ID: {shop.gstPortalUsername}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {shop.gstin}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap font-medium">
                        {shop.registrationType === 'COMPOSITION' ? (
                          <span className="text-amber-700 dark:text-amber-400">Composition (1%)</span>
                        ) : shop.registrationType === 'GOVT_TDS' ? (
                          <span className="text-sky-700 dark:text-sky-300">Govt Dept (GSTR-7)</span>
                        ) : (
                          <span className="text-slate-700 dark:text-slate-300">Regular GST</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{shop.ownerName}</td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {shop.stateCode} — {shop.stateName}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                        {formatINR(shop.monthlyFee ?? 0)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {count}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSelectShop(shop.id)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded border cursor-pointer ${
                              isActive
                                ? 'bg-teal-700 text-white border-teal-700'
                                : 'bg-white dark:bg-slate-800/90 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                            }`}
                          >
                            {isActive && <Check className="w-3 h-3" />}
                            {isActive ? 'Active' : 'Select'}
                          </button>
                          <button
                            type="button"
                            title="Edit Shop"
                            onClick={() => handleEdit(shop)}
                            className="p-1.5 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          {confirmDeleteId === shop.id ? (
                            <span className="inline-flex items-center gap-1 ml-1">
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteShop(shop.id);
                                  setConfirmDeleteId(null);
                                }}
                                className="px-2 py-1 text-xs font-medium text-white bg-red-600 rounded hover:bg-red-700 cursor-pointer"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1 text-xs font-medium text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 rounded hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              title="Delete Shop"
                              onClick={() => setConfirmDeleteId(shop.id)}
                              className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-rose-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded cursor-pointer"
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
      </section>

      {/* Client Invoice Generator Access Control */}
      <section className="k9-surface p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              Client Invoice Generator Access (Permission Control)
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              Authorize a client&apos;s Google email so they can use ONLY the Invoice Generator for their shop. All invoices they save sync live to your dashboard.
            </p>
          </div>
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(window.location.origin);
                setCopiedLink(true);
                window.setTimeout(() => setCopiedLink(false), 2000);
              } catch {
                // ignore clipboard failure
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800/50 self-start cursor-pointer whitespace-nowrap"
          >
            {copiedLink ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                Copied App Link
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                Copy Client App Link
              </>
            )}
          </button>
        </div>

        {/* Incoming Login Requests */}
        <div
          className={`rounded-lg border p-4 space-y-3 ${
            pendingRequests.length > 0
              ? 'border-amber-300 dark:border-amber-700/80 bg-amber-50/70 dark:bg-amber-950/40'
              : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bell
                className={`w-4 h-4 ${
                  pendingRequests.length > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-slate-500 dark:text-slate-400'
                }`}
              />
              <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Incoming Login Requests ({pendingRequests.length} pending)
              </h3>
            </div>
            <span className="text-[11px] text-slate-600 dark:text-slate-400">
              Unapproved Google sign-ins appear here live for one-click shop approval
            </span>
          </div>

          {pendingRequests.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No pending login requests right now.
            </p>
          ) : (
            <div className="space-y-2.5">
              {pendingRequests.map((req) => {
                const selectedShop =
                  requestShopMap[req.id] ||
                  grantShopId ||
                  activeShopId ||
                  shops[0]?.id ||
                  '';
                const isBusy = requestBusyId === req.id;
                return (
                  <div
                    key={req.id}
                    className="bg-white dark:bg-slate-800/90 border border-amber-200 dark:border-amber-800/80 rounded-md p-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 break-all">
                          {req.email}
                        </span>
                        {req.displayName && (
                          <span className="text-xs text-slate-600 dark:text-slate-400">
                            · {req.displayName}
                          </span>
                        )}
                      </div>
                      {req.shopNote && (
                        <div className="text-xs text-teal-800 dark:text-teal-300 font-medium">
                          Shop Note: {req.shopNote}
                        </div>
                      )}
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Requested:{' '}
                        {new Date(req.updatedAt).toLocaleString('en-IN', {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        })}
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center gap-2 shrink-0">
                      <select
                        value={selectedShop}
                        onChange={(e) =>
                          setRequestShopMap((prev) => ({
                            ...prev,
                            [req.id]: e.target.value,
                          }))
                        }
                        aria-label={`Assign shop for ${req.email}`}
                        className="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md cursor-pointer max-w-full sm:max-w-[220px]"
                      >
                        {shops.length === 0 ? (
                          <option value="">Add a shop first</option>
                        ) : (
                          shops.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.shopName}
                            </option>
                          ))
                        )}
                      </select>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy || !selectedShop || shops.length === 0}
                          onClick={async () => {
                            if (!selectedShop) return;
                            setRequestBusyId(req.id);
                            setGrantStatusMsg('');
                            try {
                              await onApproveAccessRequest(req.id, selectedShop);
                              setGrantStatusMsg(
                                `Approved login request for ${req.email}.`
                              );
                            } catch (err) {
                              setGrantStatusMsg(
                                err instanceof Error
                                  ? err.message
                                  : 'Could not approve request.'
                              );
                            } finally {
                              setRequestBusyId(null);
                            }
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          {isBusy ? 'Approving...' : 'Approve'}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          title="Dismiss request"
                          onClick={async () => {
                            setRequestBusyId(req.id);
                            try {
                              await onDismissAccessRequest(req.id);
                            } finally {
                              setRequestBusyId(null);
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                          Dismiss
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {resolvedRequests.length > 0 && (
            <details className="pt-1">
              <summary className="text-[11px] font-medium text-slate-600 dark:text-slate-400 cursor-pointer hover:text-slate-900 dark:hover:text-white select-none">
                Recent handled requests ({resolvedRequests.length})
              </summary>
              <div className="mt-2 space-y-1.5">
                {resolvedRequests.slice(0, 10).map((req) => (
                  <div
                    key={req.id}
                    className="bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-800 rounded px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-mono font-medium text-slate-800 dark:text-slate-200 break-all">
                        {req.email}
                      </span>
                      {req.assignedShopName && (
                        <span className="text-slate-500 dark:text-slate-400 ml-2">
                          → {req.assignedShopName}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`font-semibold text-[11px] ${
                          req.status === 'APPROVED'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {req.status === 'APPROVED' ? 'Approved' : 'Dismissed'}
                      </span>
                      <button
                        type="button"
                        title="Remove request log"
                        onClick={() => void onDeleteAccessRequest(req.id)}
                        className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-rose-400 rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </details>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Select Client Shop
            </label>
            <select
              value={grantShopId || activeShopId || shops[0]?.id || ''}
              onChange={(e) => setGrantShopId(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md cursor-pointer"
            >
              {shops.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.shopName} ({s.gstin})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Client Google Email *
            </label>
            <input
              type="email"
              value={grantEmail}
              onChange={(e) => setGrantEmail(e.target.value)}
              placeholder="e.g. client.shop@gmail.com"
              className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
          </div>
          <div>
            <button
              type="button"
              disabled={grantBusy || shops.length === 0}
              onClick={async () => {
                const targetShopId = grantShopId || activeShopId || shops[0]?.id;
                if (!targetShopId) return;
                setGrantBusy(true);
                setGrantStatusMsg('');
                try {
                  await onGrantClientAccess(targetShopId, grantEmail);
                  setGrantStatusMsg(
                    `Approved ${grantEmail.trim().toLowerCase()} for Invoice Generator.`
                  );
                  setGrantEmail('');
                } catch (err) {
                  setGrantStatusMsg(
                    err instanceof Error ? err.message : 'Could not grant access.'
                  );
                } finally {
                  setGrantBusy(false);
                }
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              {grantBusy ? 'Granting...' : 'Approve Client Email'}
            </button>
          </div>
        </div>

        {grantStatusMsg && (
          <div className="text-xs font-medium text-slate-800 dark:text-slate-200 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-md px-3.5 py-2">
            {grantStatusMsg}
          </div>
        )}

        <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-4 py-2 text-left font-semibold">Client Google Email</th>
                <th className="px-4 py-2 text-left font-semibold">Authorized Shop</th>
                <th className="px-4 py-2 text-left font-semibold">Status</th>
                <th className="px-4 py-2 text-right font-semibold">Access Control</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 bg-white dark:bg-slate-800/90">
              {shopGrants.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-5 text-center text-slate-500 dark:text-slate-400">
                    No client emails authorized yet. Add a client&apos;s Google email above to let them generate invoices.
                  </td>
                </tr>
              ) : (
                shopGrants.map((grant) => (
                  <tr key={grant.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                    <td className="px-4 py-2.5 font-mono font-medium text-slate-900 dark:text-slate-100">
                      {grant.email}
                    </td>
                    <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">{grant.shopName}</td>
                    <td className="px-4 py-2.5">
                      {grant.active ? (
                        <span className="font-semibold text-emerald-700 dark:text-emerald-400">Approved</span>
                      ) : (
                        <span className="font-semibold text-amber-700 dark:text-amber-400">Paused</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            void onToggleClientAccess(grant.id, !grant.active)
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
                        >
                          {grant.active ? (
                            <>
                              <PauseCircle className="w-3.5 h-3.5 text-amber-600" />
                              Pause
                            </>
                          ) : (
                            <>
                              <PlayCircle className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                              Enable
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          title="Revoke Access"
                          onClick={() => void onRevokeClientAccess(grant.id)}
                          className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-rose-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <GstTaxConfigPanel
        gstTaxConfig={gstTaxConfig}
        pharmacyStock={pharmacyStock}
        onUpdateGstTaxConfig={onUpdateGstTaxConfig}
        onApplyHsnRateToExistingStock={onApplyHsnRateToExistingStock}
      />

      <LocalBackupCard
        backup={backup}
        onRestoreBackup={onRestoreBackup}
        variant="full"
      />
    </div>
  );
}
