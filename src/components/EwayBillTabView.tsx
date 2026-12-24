import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Edit3,
  FileCode2,
  FileDown,
  Save,
  Search,
  Trash2,
  Truck,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  formatExactINR,
  formatExactNumberIN,
  validateGstin,
} from '../data/indianStates';
import { resolveSupplierDetails } from '../data/supplierConfig';
import {
  EWAY_DOC_TYPE_OPTIONS,
  EWAY_SUB_SUPPLY_OPTIONS_INWARD,
  EWAY_SUB_SUPPLY_OPTIONS_OUTWARD,
  EWAY_TRANS_MODE_OPTIONS,
  EWAY_TRANSACTION_TYPE_OPTIONS,
  EwayBillDraft,
  EwayDocType,
  EwaySupplyType,
  EwayTransactionType,
  EwayTransportMode,
  EwayVehicleType,
} from '../types/ewayBill';
import { GstInvoice, ShopClient } from '../types/gst';
import {
  buildEwayBillJsonPayload,
  createDefaultEwayDraft,
  downloadEwayBillJson,
  EWAY_THRESHOLD_AMOUNT,
  exportEwayBillSummaryPdf,
  formatDateToDdMmYyyy,
  mapUnitToEwayUqc,
  normalizePincode,
  normalizeVehicleNo,
  validateEwayBillDraft,
} from '../utils/ewayBillExport';

const STORAGE_EWAY_BILLS_KEY = 'k9_eway_bills_v1';
const STORAGE_EWAY_SHOP_DEFAULTS_KEY = 'k9_eway_shop_from_v1';

interface ShopFromDefaults {
  fromAddr1: string;
  fromPlace: string;
  fromPincode: string;
}

interface EwayBillTabViewProps {
  shop: ShopClient;
  invoices: GstInvoice[];
}

function readDraftMap(): Record<string, EwayBillDraft> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_EWAY_BILLS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, EwayBillDraft>)
      : {};
  } catch {
    return {};
  }
}

function readShopDefaultsMap(): Record<string, ShopFromDefaults> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_EWAY_SHOP_DEFAULTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, ShopFromDefaults>)
      : {};
  } catch {
    return {};
  }
}

function writeDraftMap(map: Record<string, EwayBillDraft>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_EWAY_BILLS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

function writeShopDefaultsMap(map: Record<string, ShopFromDefaults>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      STORAGE_EWAY_SHOP_DEFAULTS_KEY,
      JSON.stringify(map)
    );
  } catch {
    // Ignore storage quota errors
  }
}

const inputBaseClass =
  'w-full px-3 py-2 text-sm bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600';

const labelBaseClass =
  'block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1';

export function EwayBillTabView({ shop, invoices }: EwayBillTabViewProps) {
  const [draftMap, setDraftMap] = useState<Record<string, EwayBillDraft>>(() =>
    readDraftMap()
  );
  const [shopDefaultsMap, setShopDefaultsMap] = useState<
    Record<string, ShopFromDefaults>
  >(() => readShopDefaultsMap());

  const [filterMode, setFilterMode] = useState<'ALL' | 'OVER_50K'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>('');
  const [draft, setDraft] = useState<EwayBillDraft | null>(null);
  const [showJsonPreview, setShowJsonPreview] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [statusKind, setStatusKind] = useState<'idle' | 'success' | 'error'>(
    'idle'
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const supplier = useMemo(() => resolveSupplierDetails(shop), [shop]);

  const sortedInvoices = useMemo(() => {
    return [...invoices].sort((a, b) => {
      const dateCmp = (b.date || '').localeCompare(a.date || '');
      if (dateCmp !== 0) return dateCmp;
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });
  }, [invoices]);

  const over50kCount = useMemo(
    () =>
      sortedInvoices.filter((inv) => inv.totalAmount >= EWAY_THRESHOLD_AMOUNT)
        .length,
    [sortedInvoices]
  );

  const filteredInvoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortedInvoices.filter((inv) => {
      if (filterMode === 'OVER_50K' && inv.totalAmount < EWAY_THRESHOLD_AMOUNT) {
        return false;
      }
      if (!q) return true;
      return (
        inv.invoiceNo.toLowerCase().includes(q) ||
        inv.partyName.toLowerCase().includes(q) ||
        (inv.partyGstin ?? '').toLowerCase().includes(q)
      );
    });
  }, [sortedInvoices, filterMode, searchQuery]);

  // Select default invoice when shop or invoices change
  useEffect(() => {
    if (sortedInvoices.length === 0) {
      setSelectedInvoiceId('');
      setDraft(null);
      return;
    }
    const stillExists = sortedInvoices.some(
      (inv) => inv.id === selectedInvoiceId
    );
    if (!stillExists) {
      const firstOver50k = sortedInvoices.find(
        (inv) => inv.totalAmount >= EWAY_THRESHOLD_AMOUNT
      );
      setSelectedInvoiceId(firstOver50k?.id ?? sortedInvoices[0].id);
    }
  }, [sortedInvoices, selectedInvoiceId]);

  const selectedInvoice = useMemo(
    () => sortedInvoices.find((inv) => inv.id === selectedInvoiceId) ?? null,
    [sortedInvoices, selectedInvoiceId]
  );

  // Load saved draft or initialize a fresh one when selected invoice changes
  useEffect(() => {
    if (!selectedInvoice) {
      setDraft(null);
      return;
    }
    const existing = draftMap[selectedInvoice.id];
    if (existing) {
      setDraft(existing);
    } else {
      setDraft(
        createDefaultEwayDraft(
          shop,
          selectedInvoice,
          shopDefaultsMap[shop.id]
        )
      );
    }
    setStatusMessage('');
    setStatusKind('idle');
    // Only re-initialize when switching invoice or shop
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedInvoice?.id, shop.id]);

  const showToast = (msg: string, kind: 'success' | 'error') => {
    setStatusMessage(msg);
    setStatusKind(kind);
  };

  const validation = useMemo(() => {
    if (!selectedInvoice || !draft) return null;
    return validateEwayBillDraft(shop, selectedInvoice, draft);
  }, [shop, selectedInvoice, draft]);

  const jsonPayload = useMemo(() => {
    if (!selectedInvoice || !draft) return null;
    return buildEwayBillJsonPayload(shop, selectedInvoice, draft);
  }, [shop, selectedInvoice, draft]);

  const jsonString = useMemo(
    () => (jsonPayload ? JSON.stringify(jsonPayload, null, 2) : ''),
    [jsonPayload]
  );

  const partyPreview = useMemo(() => {
    if (!selectedInvoice || !draft) return null;
    const isOutward = draft.supplyType === 'O';
    const rawBuyerGstin = (selectedInvoice.partyGstin ?? '')
      .trim()
      .toUpperCase();
    const buyerGstin =
      rawBuyerGstin && validateGstin(rawBuyerGstin) ? rawBuyerGstin : 'URP';
    return {
      fromGstin: isOutward ? supplier.gstin : buyerGstin,
      fromName: isOutward
        ? supplier.shopName
        : selectedInvoice.partyName || 'Supplier',
      fromState: isOutward
        ? `${supplier.stateName} (${supplier.stateCode})`
        : `${selectedInvoice.partyStateName || supplier.stateName} (${selectedInvoice.partyStateCode || supplier.stateCode})`,
      toGstin: isOutward ? buyerGstin : supplier.gstin,
      toName: isOutward
        ? selectedInvoice.partyName || 'Cash Buyer'
        : supplier.shopName,
      toState: isOutward
        ? `${selectedInvoice.partyStateName || supplier.stateName} (${selectedInvoice.partyStateCode || supplier.stateCode})`
        : `${supplier.stateName} (${supplier.stateCode})`,
    };
  }, [selectedInvoice, draft, supplier]);

  const subSupplyOptions =
    draft?.supplyType === 'I'
      ? EWAY_SUB_SUPPLY_OPTIONS_INWARD
      : EWAY_SUB_SUPPLY_OPTIONS_OUTWARD;

  const updateDraft = (patch: Partial<EwayBillDraft>) => {
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            ...patch,
            updatedAt: new Date().toISOString(),
          }
        : prev
    );
  };

  const handleSupplyTypeChange = (nextType: EwaySupplyType) => {
    if (!draft || draft.supplyType === nextType) return;
    const allowedSubTypes =
      nextType === 'I'
        ? EWAY_SUB_SUPPLY_OPTIONS_INWARD
        : EWAY_SUB_SUPPLY_OPTIONS_OUTWARD;
    const nextSubSupply = allowedSubTypes.some(
      (o) => o.value === draft.subSupplyType
    )
      ? draft.subSupplyType
      : 1;
    updateDraft({
      supplyType: nextType,
      subSupplyType: nextSubSupply,
      fromAddr1: draft.toAddr1,
      fromPlace: draft.toPlace,
      fromPincode: draft.toPincode,
      toAddr1: draft.fromAddr1,
      toPlace: draft.fromPlace,
      toPincode: draft.fromPincode,
    });
  };

  const persistDraft = (targetDraft: EwayBillDraft) => {
    const updatedDraft: EwayBillDraft = {
      ...targetDraft,
      vehicleNo: normalizeVehicleNo(targetDraft.vehicleNo),
      fromPincode: normalizePincode(targetDraft.fromPincode),
      toPincode: normalizePincode(targetDraft.toPincode),
      transporterId: targetDraft.transporterId.trim().toUpperCase(),
      updatedAt: new Date().toISOString(),
    };
    const nextMap = {
      ...draftMap,
      [updatedDraft.invoiceId]: updatedDraft,
    };
    setDraft(updatedDraft);
    setDraftMap(nextMap);
    writeDraftMap(nextMap);

    // Remember this shop's dispatch details for faster future E-Way Bills
    if (updatedDraft.supplyType === 'O' && updatedDraft.fromPincode.length === 6) {
      const nextDefaults = {
        ...shopDefaultsMap,
        [shop.id]: {
          fromAddr1: updatedDraft.fromAddr1.trim(),
          fromPlace: updatedDraft.fromPlace.trim(),
          fromPincode: updatedDraft.fromPincode.trim(),
        },
      };
      setShopDefaultsMap(nextDefaults);
      writeShopDefaultsMap(nextDefaults);
    }

    return updatedDraft;
  };

  const handleSave = () => {
    if (!draft || !selectedInvoice) return;
    persistDraft(draft);
    showToast(
      `Saved E-Way Bill details for ${selectedInvoice.invoiceNo}.`,
      'success'
    );
  };

  const handleDownloadJson = () => {
    if (!draft || !selectedInvoice || !validation) return;
    if (!validation.valid) {
      showToast(
        'Fix the highlighted required fields before downloading the official JSON.',
        'error'
      );
      return;
    }
    const saved = persistDraft(draft);
    downloadEwayBillJson(shop, selectedInvoice, saved);
    showToast(
      `Official JSON downloaded for ${selectedInvoice.invoiceNo}. Upload it on ewaybillgst.gov.in.`,
      'success'
    );
  };

  const handleDownloadPdf = () => {
    if (!draft || !selectedInvoice) return;
    const saved = persistDraft(draft);
    exportEwayBillSummaryPdf(shop, selectedInvoice, saved);
    showToast(
      `Preparation slip PDF downloaded for ${selectedInvoice.invoiceNo}.`,
      'success'
    );
  };

  const handleCopyJson = async () => {
    if (!jsonString) return;
    try {
      await navigator.clipboard.writeText(jsonString);
      showToast('E-Way Bill JSON copied to clipboard.', 'success');
    } catch {
      showToast('Could not copy automatically. Open JSON Preview below to copy manually.', 'error');
    }
  };

  const handleDeleteRecord = (invoiceId: string) => {
    const nextMap = { ...draftMap };
    delete nextMap[invoiceId];
    setDraftMap(nextMap);
    writeDraftMap(nextMap);
    setConfirmDeleteId(null);
    if (selectedInvoice && selectedInvoice.id === invoiceId) {
      setDraft(
        createDefaultEwayDraft(shop, selectedInvoice, shopDefaultsMap[shop.id])
      );
    }
    showToast('Removed saved E-Way Bill record from this device.', 'success');
  };

  const savedRecordsForShop = useMemo(() => {
    const invoiceById = new Map(sortedInvoices.map((inv) => [inv.id, inv]));
    return Object.values(draftMap)
      .filter((rec) => invoiceById.has(rec.invoiceId))
      .map((rec) => ({
        draft: rec,
        invoice: invoiceById.get(rec.invoiceId)!,
      }))
      .sort((a, b) => (b.draft.updatedAt || '').localeCompare(a.draft.updatedAt || ''));
  }, [draftMap, sortedInvoices]);

  const activeItems = useMemo(() => {
    if (!selectedInvoice) return [];
    if (selectedInvoice.lineItems && selectedInvoice.lineItems.length > 0) {
      return selectedInvoice.lineItems;
    }
    return [
      {
        id: 'fallback-item',
        description: selectedInvoice.description || 'Goods',
        hsnSac: selectedInvoice.hsnCode || '-',
        quantity: 1,
        unit: 'NOS',
        ratePerUnit: selectedInvoice.taxableValue,
        taxableValue: selectedInvoice.taxableValue,
        gstRate: selectedInvoice.gstRate,
      },
    ];
  }, [selectedInvoice]);

  if (sortedInvoices.length === 0) {
    return (
      <div className="k9-surface p-10 text-center max-w-2xl mx-auto">
        <Truck className="w-8 h-8 mx-auto text-teal-700 dark:text-teal-400" />
        <h2 className="mt-3 text-lg font-semibold text-slate-900 dark:text-slate-100">
          No Saved GST Invoices Yet
        </h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Save a GST invoice for <span className="font-semibold text-slate-800 dark:text-slate-200">{supplier.shopName}</span> in the Bill / Invoice tab first. You can then prepare transport details and export the official <span className="font-mono">ewaybillgst.gov.in</span> bulk JSON file here.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Toolbar */}
      <div className="no-print flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            E-Way Bill JSON Generator
          </h1>
          <p className="mt-1 text-[13px] text-slate-600 dark:text-slate-400">
            {supplier.shopName} · <span className="font-mono">{supplier.gstin}</span> · Official portal bulk upload format (<span className="font-mono">ewaybillgst.gov.in</span> · schema v1.0.0524)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 xl:justify-end">
          <button
            type="button"
            disabled={!draft}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
            Save Details
          </button>

          <button
            type="button"
            disabled={!jsonString}
            onClick={() => void handleCopyJson()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            Copy JSON
          </button>

          <button
            type="button"
            disabled={!draft}
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileDown className="w-3.5 h-3.5" />
            Prep Slip (PDF)
          </button>

          <button
            type="button"
            disabled={!draft || !validation?.valid}
            onClick={handleDownloadJson}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Download Official JSON
          </button>
        </div>
      </div>

      {/* Status Notice */}
      {statusMessage && (
        <div
          className={`px-4 py-3 text-sm rounded-lg border flex items-start gap-2.5 ${
            statusKind === 'error'
              ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
              : 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
          }`}
        >
          {statusKind === 'error' ? (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>{statusMessage}</span>
        </div>
      )}

      {/* 1. Saved GST Invoice Picker */}
      <section className="k9-surface p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              1. Select Saved GST Invoice
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              Choose an invoice to auto-fill GSTIN, HSN, quantities, taxable value, and GST breakdown.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800/90 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setFilterMode('ALL')}
                className={`px-3 py-1 rounded font-semibold cursor-pointer ${
                  filterMode === 'ALL'
                    ? 'bg-slate-900 dark:bg-teal-600 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                All Bills ({sortedInvoices.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('OVER_50K')}
                className={`px-3 py-1 rounded font-semibold cursor-pointer ${
                  filterMode === 'OVER_50K'
                    ? 'bg-slate-900 dark:bg-teal-600 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                ₹50,000+ ({over50kCount})
              </button>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search invoice or party..."
                className="pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 w-52 focus:outline-none focus:ring-2 focus:ring-teal-600/30"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto border border-slate-200 dark:border-slate-700 rounded-lg max-h-60 overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="py-2.5 px-3 font-semibold">Invoice No.</th>
                <th className="py-2.5 px-3 font-semibold">Date</th>
                <th className="py-2.5 px-3 font-semibold">Party Name</th>
                <th className="py-2.5 px-3 font-semibold text-right">Total Value</th>
                <th className="py-2.5 px-3 font-semibold text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredInvoices.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="py-6 text-center text-slate-500 dark:text-slate-400"
                  >
                    No matching invoices found for this filter.
                  </td>
                </tr>
              ) : (
                filteredInvoices.map((inv) => {
                  const isSelected = inv.id === selectedInvoiceId;
                  const savedRec = draftMap[inv.id];
                  const isOver50k = inv.totalAmount >= EWAY_THRESHOLD_AMOUNT;
                  return (
                    <tr
                      key={inv.id}
                      onClick={() => setSelectedInvoiceId(inv.id)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-teal-50/90 dark:bg-teal-950/35'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {inv.invoiceNo}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {formatDateToDdMmYyyy(inv.date)}
                      </td>
                      <td className="py-2.5 px-3 text-slate-800 dark:text-slate-200 truncate max-w-[240px]">
                        {inv.partyName || 'Cash Buyer'}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-right font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {formatExactINR(inv.totalAmount)}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        {savedRec?.ewayBillNo?.trim() ? (
                          <span className="font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                            EWB: {savedRec.ewayBillNo.trim()}
                          </span>
                        ) : savedRec ? (
                          <span className="text-[11px] font-semibold text-teal-700 dark:text-teal-400">
                            Draft Saved
                          </span>
                        ) : isOver50k ? (
                          <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                            ₹50k+ Required
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            Optional
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {selectedInvoice && draft && partyPreview && validation && (
        <>
          {/* Live Validation Summary */}
          <section className="k9-surface p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold">
                {validation.valid ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                    <span className="text-emerald-800 dark:text-emerald-300">
                      Ready to Download Official JSON
                    </span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                    <span className="text-rose-700 dark:text-rose-300">
                      {validation.errors.length} Required{' '}
                      {validation.errors.length === 1 ? 'Detail' : 'Details'} Missing
                    </span>
                  </>
                )}
              </div>
              <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
                {selectedInvoice.invoiceNo} · {formatExactINR(selectedInvoice.totalAmount)} ·{' '}
                {activeItems.length} {activeItems.length === 1 ? 'item' : 'items'}
              </div>
            </div>

            {validation.errors.length > 0 && (
              <ul className="list-disc list-inside text-xs text-rose-700 dark:text-rose-300 space-y-0.5">
                {validation.errors.map((err) => (
                  <li key={err}>{err}</li>
                ))}
              </ul>
            )}

            {validation.warnings.length > 0 && (
              <ul className="list-disc list-inside text-xs text-amber-700 dark:text-amber-300 space-y-0.5">
                {validation.warnings.map((warn) => (
                  <li key={warn}>{warn}</li>
                ))}
              </ul>
            )}
          </section>

          {/* 2. Part-A: Transaction, Dispatch & Delivery */}
          <section className="k9-surface p-5 space-y-5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                2. Transaction &amp; Party Details (Part-A)
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                Verify supply direction, document type, and 6-digit pincodes required by the GST E-Way Bill portal.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className={labelBaseClass} htmlFor="ewb-supply-type">
                  Supply Type
                </label>
                <select
                  id="ewb-supply-type"
                  value={draft.supplyType}
                  onChange={(e) =>
                    handleSupplyTypeChange(e.target.value as EwaySupplyType)
                  }
                  className={inputBaseClass}
                >
                  <option value="O">Outward (Sales / Dispatch)</option>
                  <option value="I">Inward (Purchase / Receipt)</option>
                </select>
              </div>

              <div>
                <label className={labelBaseClass} htmlFor="ewb-sub-supply">
                  Sub-Supply Type
                </label>
                <select
                  id="ewb-sub-supply"
                  value={draft.subSupplyType}
                  onChange={(e) =>
                    updateDraft({ subSupplyType: Number(e.target.value) })
                  }
                  className={inputBaseClass}
                >
                  {subSupplyOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className={labelBaseClass} htmlFor="ewb-doc-type">
                  Document Type
                </label>
                <select
                  id="ewb-doc-type"
                  value={draft.docType}
                  onChange={(e) =>
                    updateDraft({ docType: e.target.value as EwayDocType })
                  }
                  className={inputBaseClass}
                >
                  {EWAY_DOC_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className={labelBaseClass} htmlFor="ewb-trans-type">
                  Transaction Type
                </label>
                <select
                  id="ewb-trans-type"
                  value={draft.transactionType}
                  onChange={(e) =>
                    updateDraft({
                      transactionType: Number(e.target.value) as EwayTransactionType,
                    })
                  }
                  className={inputBaseClass}
                >
                  {EWAY_TRANSACTION_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {draft.subSupplyType === 8 && (
              <div className="max-w-md">
                <label className={labelBaseClass} htmlFor="ewb-sub-desc">
                  Sub-Supply Description (Required for Others)
                </label>
                <input
                  id="ewb-sub-desc"
                  type="text"
                  maxLength={20}
                  value={draft.subSupplyDesc ?? ''}
                  onChange={(e) => updateDraft({ subSupplyDesc: e.target.value })}
                  placeholder="Short reason (max 20 chars)"
                  className={inputBaseClass}
                />
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-2">
              {/* From Block */}
              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/35 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Dispatch From
                    </h3>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                      {partyPreview.fromName}
                    </p>
                  </div>
                  <div className="text-right text-xs">
                    <div className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                      {partyPreview.fromGstin}
                    </div>
                    <div className="text-slate-500 dark:text-slate-400">
                      {partyPreview.fromState}
                    </div>
                  </div>
                </div>

                <div>
                  <label className={labelBaseClass} htmlFor="ewb-from-addr">
                    Address Line
                  </label>
                  <input
                    id="ewb-from-addr"
                    type="text"
                    value={draft.fromAddr1}
                    onChange={(e) => updateDraft({ fromAddr1: e.target.value })}
                    placeholder="Street / Locality / Building"
                    className={inputBaseClass}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={labelBaseClass} htmlFor="ewb-from-place">
                      Place / Town *
                    </label>
                    <input
                      id="ewb-from-place"
                      type="text"
                      value={draft.fromPlace}
                      onChange={(e) => updateDraft({ fromPlace: e.target.value })}
                      placeholder="e.g. Aizawl"
                      className={inputBaseClass}
                    />
                  </div>
                  <div>
                    <label className={labelBaseClass} htmlFor="ewb-from-pin">
                      From Pincode (6 digits) *
                    </label>
                    <input
                      id="ewb-from-pin"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={draft.fromPincode}
                      onChange={(e) =>
                        updateDraft({ fromPincode: normalizePincode(e.target.value) })
                      }
                      placeholder="e.g. 796001"
                      className={`${inputBaseClass} font-mono tabular-nums`}
                    />
                  </div>
                </div>
              </div>

              {/* To Block */}
              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/35 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Deliver To
                    </h3>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                      {partyPreview.toName}
                    </p>
                  </div>
                  <div className="text-right text-xs">
                    <div className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                      {partyPreview.toGstin}
                    </div>
                    <div className="text-slate-500 dark:text-slate-400">
                      {partyPreview.toState}
                    </div>
                  </div>
                </div>

                <div>
                  <label className={labelBaseClass} htmlFor="ewb-to-addr">
                    Address Line
                  </label>
                  <input
                    id="ewb-to-addr"
                    type="text"
                    value={draft.toAddr1}
                    onChange={(e) => updateDraft({ toAddr1: e.target.value })}
                    placeholder="Street / Locality / Building"
                    className={inputBaseClass}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={labelBaseClass} htmlFor="ewb-to-place">
                      Place / Town *
                    </label>
                    <input
                      id="ewb-to-place"
                      type="text"
                      value={draft.toPlace}
                      onChange={(e) => updateDraft({ toPlace: e.target.value })}
                      placeholder="e.g. Lunglei"
                      className={inputBaseClass}
                    />
                  </div>
                  <div>
                    <label className={labelBaseClass} htmlFor="ewb-to-pin">
                      To Pincode (6 digits) *
                    </label>
                    <input
                      id="ewb-to-pin"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={draft.toPincode}
                      onChange={(e) =>
                        updateDraft({ toPincode: normalizePincode(e.target.value) })
                      }
                      placeholder="e.g. 796701"
                      className={`${inputBaseClass} font-mono tabular-nums`}
                    />
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* 3. Part-B: Transport Details */}
          <section className="k9-surface p-5 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                3. Transport Details (Part-B)
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                For Road transport, enter either Vehicle No. or a 15-character Transporter ID. Keep Distance as <span className="font-mono">0</span> to let the portal calculate automatically from pincodes.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className={labelBaseClass} htmlFor="ewb-trans-mode">
                  Transport Mode
                </label>
                <select
                  id="ewb-trans-mode"
                  value={draft.transMode}
                  onChange={(e) =>
                    updateDraft({ transMode: e.target.value as EwayTransportMode })
                  }
                  className={inputBaseClass}
                >
                  {EWAY_TRANS_MODE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className={labelBaseClass} htmlFor="ewb-distance">
                  Distance (km)
                </label>
                <input
                  id="ewb-distance"
                  type="number"
                  min={0}
                  max={4000}
                  value={draft.transDistance}
                  onChange={(e) => updateDraft({ transDistance: e.target.value })}
                  placeholder="0 = Auto-calculate"
                  className={`${inputBaseClass} font-mono tabular-nums`}
                />
              </div>

              <div>
                <label className={labelBaseClass} htmlFor="ewb-vehicle-type">
                  Vehicle Type
                </label>
                <select
                  id="ewb-vehicle-type"
                  value={draft.vehicleType}
                  onChange={(e) =>
                    updateDraft({ vehicleType: e.target.value as EwayVehicleType })
                  }
                  className={inputBaseClass}
                >
                  <option value="R">Regular</option>
                  <option value="O">ODC (Over Dimensional Cargo)</option>
                </select>
              </div>

              <div>
                <label className={labelBaseClass} htmlFor="ewb-vehicle-no">
                  Vehicle No. {draft.transMode === '1' ? '*' : ''}
                </label>
                <input
                  id="ewb-vehicle-no"
                  type="text"
                  maxLength={15}
                  value={draft.vehicleNo}
                  onChange={(e) =>
                    updateDraft({ vehicleNo: normalizeVehicleNo(e.target.value) })
                  }
                  placeholder="MZ01AB1234"
                  className={`${inputBaseClass} font-mono uppercase`}
                />
              </div>

              <div>
                <label className={labelBaseClass} htmlFor="ewb-transporter-id">
                  Transporter ID (GSTIN / TRANSIN)
                </label>
                <input
                  id="ewb-transporter-id"
                  type="text"
                  maxLength={15}
                  value={draft.transporterId}
                  onChange={(e) =>
                    updateDraft({
                      transporterId: e.target.value
                        .toUpperCase()
                        .replace(/[^A-Z0-9]/g, '')
                        .slice(0, 15),
                    })
                  }
                  placeholder="15-char ID (optional)"
                  className={`${inputBaseClass} font-mono uppercase`}
                />
              </div>

              <div>
                <label className={labelBaseClass} htmlFor="ewb-transporter-name">
                  Transporter Name
                </label>
                <input
                  id="ewb-transporter-name"
                  type="text"
                  value={draft.transporterName}
                  onChange={(e) =>
                    updateDraft({ transporterName: e.target.value })
                  }
                  placeholder="Carrier / logistics name"
                  className={inputBaseClass}
                />
              </div>

              <div>
                <label className={labelBaseClass} htmlFor="ewb-doc-no">
                  LR / RR / Airway Bill No.{' '}
                  {draft.transMode !== '1' ? '*' : ''}
                </label>
                <input
                  id="ewb-doc-no"
                  type="text"
                  maxLength={15}
                  value={draft.transDocNo}
                  onChange={(e) => updateDraft({ transDocNo: e.target.value })}
                  placeholder="Optional for Road"
                  className={`${inputBaseClass} font-mono`}
                />
              </div>

              <div>
                <label className={labelBaseClass} htmlFor="ewb-doc-date">
                  Transport Doc Date
                </label>
                <input
                  id="ewb-doc-date"
                  type="date"
                  value={draft.transDocDate}
                  onChange={(e) => updateDraft({ transDocDate: e.target.value })}
                  className={`${inputBaseClass} font-mono tabular-nums`}
                />
              </div>
            </div>
          </section>

          {/* 4. Goods / HSN Snapshot */}
          <section className="k9-surface p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                4. Goods &amp; Tax Snapshot (Auto-filled from Invoice)
              </h2>
              <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
                Taxable: {formatExactINR(selectedInvoice.taxableValue)} · GST:{' '}
                {formatExactINR(
                  selectedInvoice.cgst +
                    selectedInvoice.sgst +
                    selectedInvoice.igst
                )}{' '}
                · Total:{' '}
                <span className="font-bold text-slate-900 dark:text-slate-100">
                  {formatExactINR(selectedInvoice.totalAmount)}
                </span>
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 dark:border-slate-700 rounded-lg">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="py-2 px-3 font-semibold w-10">Sl.</th>
                    <th className="py-2 px-3 font-semibold">Item / Particulars</th>
                    <th className="py-2 px-3 font-semibold">HSN</th>
                    <th className="py-2 px-3 font-semibold text-right">Qty</th>
                    <th className="py-2 px-3 font-semibold">UQC</th>
                    <th className="py-2 px-3 font-semibold text-right">Taxable</th>
                    <th className="py-2 px-3 font-semibold text-right">GST %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {activeItems.map((item, idx) => (
                    <tr key={item.id || idx}>
                      <td className="py-2 px-3 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {idx + 1}
                      </td>
                      <td className="py-2 px-3 text-slate-900 dark:text-slate-100">
                        {item.description || 'Goods'}
                      </td>
                      <td className="py-2 px-3 font-mono text-slate-700 dark:text-slate-300">
                        {item.hsnSac || '-'}
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums text-right text-slate-800 dark:text-slate-200">
                        {item.quantity}
                      </td>
                      <td className="py-2 px-3 font-mono text-slate-700 dark:text-slate-300">
                        {mapUnitToEwayUqc(item.unit)}
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums text-right text-slate-900 dark:text-slate-100">
                        {formatExactNumberIN(item.taxableValue)}
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums text-right text-slate-700 dark:text-slate-300">
                        {item.gstRate}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* 5. Record Official Portal Result & JSON Preview */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <section className="k9-surface p-5 space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  5. Portal Tracking (After Upload)
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  Upload the downloaded JSON on <span className="font-mono">ewaybillgst.gov.in</span> &rarr; Generate Bulk, then record the 12-digit E-Way Bill No. here for quick reference.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelBaseClass} htmlFor="ewb-number">
                    Generated E-Way Bill No.
                  </label>
                  <input
                    id="ewb-number"
                    type="text"
                    value={draft.ewayBillNo}
                    onChange={(e) =>
                      updateDraft({
                        ewayBillNo: e.target.value.replace(/\D/g, '').slice(0, 12),
                      })
                    }
                    placeholder="12-digit EWB No."
                    className={`${inputBaseClass} font-mono tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelBaseClass} htmlFor="ewb-valid-upto">
                    Valid Upto
                  </label>
                  <input
                    id="ewb-valid-upto"
                    type="text"
                    value={draft.validUpto}
                    onChange={(e) => updateDraft({ validUpto: e.target.value })}
                    placeholder="e.g. 24/12/2026 11:59 PM"
                    className={`${inputBaseClass} font-mono tabular-nums`}
                  />
                </div>
              </div>

              <div className="pt-1 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleSave}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-teal-600 rounded-md hover:bg-slate-800 dark:hover:bg-teal-500 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  Save Tracking Details
                </button>
              </div>
            </section>

            <section className="k9-surface p-5 space-y-3">
              <button
                type="button"
                onClick={() => setShowJsonPreview((prev) => !prev)}
                className="w-full flex items-center justify-between text-left cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  <FileCode2 className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                  <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Official JSON Preview (v1.0.0524)
                  </span>
                </div>
                {showJsonPreview ? (
                  <ChevronUp className="w-4 h-4 text-slate-500" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-500" />
                )}
              </button>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Quickly inspect the exact bulk upload payload generated for the government portal.
              </p>

              {showJsonPreview && (
                <pre className="mt-2 p-3 text-[11px] font-mono leading-relaxed bg-slate-950 text-emerald-300 rounded-lg overflow-x-auto max-h-72 overflow-y-auto">
                  {jsonString}
                </pre>
              )}
            </section>
          </div>
        </>
      )}

      {/* Saved E-Way Bill Records for Active Shop */}
      {savedRecordsForShop.length > 0 && (
        <section className="k9-surface p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Saved E-Way Bill Records ({savedRecordsForShop.length})
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Stored locally on this device
            </span>
          </div>

          <div className="overflow-x-auto border border-slate-200 dark:border-slate-700 rounded-lg">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Invoice No.</th>
                  <th className="py-2.5 px-3 font-semibold">Party</th>
                  <th className="py-2.5 px-3 font-semibold">Vehicle / Trans ID</th>
                  <th className="py-2.5 px-3 font-semibold">E-Way Bill No.</th>
                  <th className="py-2.5 px-3 font-semibold">Valid Upto</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {savedRecordsForShop.map(({ draft: rec, invoice }) => {
                  const recValid = validateEwayBillDraft(
                    shop,
                    invoice,
                    rec
                  ).valid;
                  return (
                    <tr
                      key={rec.invoiceId}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {invoice.invoiceNo}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300 truncate max-w-[180px]">
                        {invoice.partyName || 'Cash Buyer'}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {rec.vehicleNo || rec.transporterId || '-'}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                        {rec.ewayBillNo ? (
                          <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                            {rec.ewayBillNo}
                          </span>
                        ) : (
                          <span className="text-slate-500 dark:text-slate-400">
                            Pending
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {rec.validUpto || '-'}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedInvoiceId(invoice.id)}
                            title="Load & Edit"
                            className="p-1.5 rounded text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={!recValid}
                            onClick={() =>
                              downloadEwayBillJson(shop, invoice, rec)
                            }
                            title={
                              recValid
                                ? 'Download Official JSON'
                                : 'Complete missing required fields first'
                            }
                            className="p-1.5 rounded text-teal-700 dark:text-teal-400 hover:bg-teal-100 dark:hover:bg-teal-950/50 disabled:opacity-40 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              exportEwayBillSummaryPdf(shop, invoice, rec)
                            }
                            title="Download Prep Slip PDF"
                            className="p-1.5 rounded text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                          >
                            <FileDown className="w-3.5 h-3.5" />
                          </button>
                          {confirmDeleteId === rec.invoiceId ? (
                            <span className="inline-flex items-center gap-1 ml-1">
                              <button
                                type="button"
                                onClick={() => handleDeleteRecord(rec.invoiceId)}
                                className="px-2 py-0.5 text-[11px] font-semibold text-white bg-rose-600 rounded hover:bg-rose-700 cursor-pointer"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 bg-slate-200 dark:bg-slate-700 rounded cursor-pointer"
                              >
                                Cancel
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(rec.invoiceId)}
                              title="Delete Saved Record"
                              className="p-1.5 rounded text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-950/40 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
