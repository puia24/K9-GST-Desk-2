import {
  CheckCircle2,
  Loader2,
  Percent,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { FormEvent, useMemo, useState } from 'react';
import { getDefaultGstRateForHsn } from '../data/hsnCatalog';
import {
  DEFAULT_GST_RATES,
  GstTaxConfig,
  HsnRateOverride,
  PharmacyStockItem,
} from '../types/gst';
import { round2 } from '../utils/gstCalculations';

interface GstTaxConfigPanelProps {
  gstTaxConfig: GstTaxConfig;
  pharmacyStock: PharmacyStockItem[];
  onUpdateGstTaxConfig: (
    patch: Partial<Pick<GstTaxConfig, 'activeRates' | 'hsnOverrides'>>
  ) => Promise<GstTaxConfig>;
  onApplyHsnRateToExistingStock: (params: {
    hsnSac: string;
    newRate: number;
    adjustSellingRate: boolean;
    shopId?: string;
  }) => Promise<{ updatedCount: number; skippedCount: number }>;
}

function normalizeHsnInput(raw: string): string {
  return raw.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 16);
}

function countMatchingStock(
  stock: PharmacyStockItem[],
  hsnCode: string
): PharmacyStockItem[] {
  const clean = normalizeHsnInput(hsnCode);
  if (clean.length < 2) return [];
  return stock.filter((stk) => {
    const sHsn = normalizeHsnInput(stk.hsnSac);
    return sHsn === clean || (clean.length === 4 && sHsn.startsWith(clean));
  });
}

export function GstTaxConfigPanel({
  gstTaxConfig,
  pharmacyStock,
  onUpdateGstTaxConfig,
  onApplyHsnRateToExistingStock,
}: GstTaxConfigPanelProps) {
  const [newSlabStr, setNewSlabStr] = useState('');
  const [slabBusy, setSlabBusy] = useState(false);

  const [hsnCode, setHsnCode] = useState('');
  const [newRateStr, setNewRateStr] = useState('5');
  const [overrideNote, setOverrideNote] = useState('');
  const [syncStockOnSave, setSyncStockOnSave] = useState(true);
  const [adjustSellingRate, setAdjustSellingRate] = useState(false);
  const [overrideBusy, setOverrideBusy] = useState(false);

  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const cleanInputHsn = useMemo(() => normalizeHsnInput(hsnCode), [hsnCode]);

  const builtInDefaultRate = useMemo(() => {
    if (cleanInputHsn.length < 4) return null;
    return getDefaultGstRateForHsn(cleanInputHsn);
  }, [cleanInputHsn]);

  const existingOverride = useMemo(
    () =>
      gstTaxConfig.hsnOverrides.find(
        (ov) => normalizeHsnInput(ov.hsnSac) === cleanInputHsn
      ) ?? null,
    [gstTaxConfig.hsnOverrides, cleanInputHsn]
  );

  const matchingStockRows = useMemo(
    () => countMatchingStock(pharmacyStock, cleanInputHsn),
    [pharmacyStock, cleanInputHsn]
  );

  const referenceOldRate = useMemo(() => {
    if (existingOverride) return existingOverride.gstRate;
    if (matchingStockRows.length > 0) return matchingStockRows[0].gstRate;
    return builtInDefaultRate;
  }, [existingOverride, matchingStockRows, builtInDefaultRate]);

  const parsedNewRate = Number(newRateStr);
  const isRateDecreasing =
    referenceOldRate !== null &&
    Number.isFinite(parsedNewRate) &&
    parsedNewRate < referenceOldRate;
  const isRateIncreasing =
    referenceOldRate !== null &&
    Number.isFinite(parsedNewRate) &&
    parsedNewRate > referenceOldRate;

  const handleSelectNewRate = (valStr: string) => {
    setNewRateStr(valStr);
    const nextNum = Number(valStr);
    if (referenceOldRate !== null && Number.isFinite(nextNum)) {
      // Smart Safe Default:
      // - GST decrease => adjust Selling Rate down (Anti-Profiteering safe)
      // - GST increase => keep Selling Rate unchanged (MRP safe)
      setAdjustSellingRate(nextNum < referenceOldRate);
    }
  };

  const handleHsnChange = (raw: string) => {
    const clean = normalizeHsnInput(raw);
    setHsnCode(clean);
    if (clean.length >= 2) {
      const ov = gstTaxConfig.hsnOverrides.find(
        (o) => normalizeHsnInput(o.hsnSac) === clean
      );
      const stockHits = countMatchingStock(pharmacyStock, clean);
      const refRate =
        ov?.gstRate ??
        stockHits[0]?.gstRate ??
        (clean.length >= 4 ? getDefaultGstRateForHsn(clean) : null);
      if (refRate !== null && Number.isFinite(parsedNewRate)) {
        setAdjustSellingRate(parsedNewRate < refRate);
      }
    }
  };

  const handleAddSlab = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setStatusMsg('');
    const num = round2(Number(newSlabStr));
    if (!Number.isFinite(num) || num < 0 || num > 100) {
      setErrorMsg('Enter a valid GST percentage between 0 and 100.');
      return;
    }
    if (gstTaxConfig.activeRates.includes(num)) {
      setErrorMsg(`GST slab ${num}% is already in the active list.`);
      return;
    }
    setSlabBusy(true);
    try {
      const nextRates = [...gstTaxConfig.activeRates, num].sort((a, b) => a - b);
      await onUpdateGstTaxConfig({ activeRates: nextRates });
      setNewSlabStr('');
      setStatusMsg(
        `Added ${num}% GST slab. All Consultant & Client dropdowns are now updated live.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not add GST slab.'
      );
    } finally {
      setSlabBusy(false);
    }
  };

  const handleRemoveSlab = async (rateToRemove: number) => {
    if (rateToRemove === 0) return;
    setErrorMsg('');
    setStatusMsg('');
    setSlabBusy(true);
    try {
      const nextRates = gstTaxConfig.activeRates.filter(
        (r) => r !== rateToRemove
      );
      await onUpdateGstTaxConfig({ activeRates: nextRates });
      setStatusMsg(`Removed ${rateToRemove}% from active GST slabs.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not remove GST slab.'
      );
    } finally {
      setSlabBusy(false);
    }
  };

  const handleResetDefaultSlabs = async () => {
    setErrorMsg('');
    setStatusMsg('');
    setSlabBusy(true);
    try {
      await onUpdateGstTaxConfig({ activeRates: [...DEFAULT_GST_RATES] });
      setStatusMsg('Restored default GST slabs (0%, 5%, 12%, 18%, 28%, 40%).');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not reset GST slabs.'
      );
    } finally {
      setSlabBusy(false);
    }
  };

  const handleSaveOverride = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setStatusMsg('');
    if (cleanInputHsn.length < 2) {
      setErrorMsg('Enter an HSN/SAC code (at least 2 characters, e.g. 3004).');
      return;
    }
    const rateNum = round2(Number(newRateStr));
    if (!Number.isFinite(rateNum) || rateNum < 0 || rateNum > 100) {
      setErrorMsg('Select a valid GST rate.');
      return;
    }

    setOverrideBusy(true);
    try {
      const nextRates = gstTaxConfig.activeRates.includes(rateNum)
        ? gstTaxConfig.activeRates
        : [...gstTaxConfig.activeRates, rateNum].sort((a, b) => a - b);

      const newEntry: HsnRateOverride = {
        hsnSac: cleanInputHsn,
        gstRate: rateNum,
        ...(overrideNote.trim() ? { note: overrideNote.trim().slice(0, 160) } : {}),
        updatedAt: new Date().toISOString(),
      };

      const filtered = gstTaxConfig.hsnOverrides.filter(
        (ov) => normalizeHsnInput(ov.hsnSac) !== cleanInputHsn
      );

      await onUpdateGstTaxConfig({
        activeRates: nextRates,
        hsnOverrides: [newEntry, ...filtered],
      });

      let stockMsg = '';
      if (syncStockOnSave && matchingStockRows.length > 0) {
        const res = await onApplyHsnRateToExistingStock({
          hsnSac: cleanInputHsn,
          newRate: rateNum,
          adjustSellingRate,
        });
        stockMsg = ` · Updated ${res.updatedCount} matching Pharmacy stock batch(es)${
          adjustSellingRate
            ? ' (Selling Rate adjusted by tax change)'
            : ' (Selling Rate kept unchanged)'
        }.`;
      }

      setStatusMsg(
        `Saved HSN ${cleanInputHsn} → ${rateNum}% GST across Cloud & Client apps${stockMsg}`
      );
      setHsnCode('');
      setOverrideNote('');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not save HSN rate override.'
      );
    } finally {
      setOverrideBusy(false);
    }
  };

  const handleRemoveOverride = async (targetHsn: string) => {
    setErrorMsg('');
    setStatusMsg('');
    setOverrideBusy(true);
    try {
      const nextOverrides = gstTaxConfig.hsnOverrides.filter(
        (ov) => ov.hsnSac !== targetHsn
      );
      await onUpdateGstTaxConfig({ hsnOverrides: nextOverrides });
      setStatusMsg(
        `Removed HSN override for ${targetHsn}. Future items will use the built-in catalog rate.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not remove HSN override.'
      );
    } finally {
      setOverrideBusy(false);
    }
  };

  const handleSyncOverrideRowToStock = async (ov: HsnRateOverride) => {
    const matches = countMatchingStock(pharmacyStock, ov.hsnSac);
    if (matches.length === 0) return;
    setErrorMsg('');
    setStatusMsg('');
    setOverrideBusy(true);
    try {
      const firstOldRate = matches[0]?.gstRate ?? ov.gstRate;
      const shouldAdjustSelling = ov.gstRate < firstOldRate;
      const res = await onApplyHsnRateToExistingStock({
        hsnSac: ov.hsnSac,
        newRate: ov.gstRate,
        adjustSellingRate: shouldAdjustSelling,
      });
      setStatusMsg(
        `Synced ${res.updatedCount} Pharmacy stock batch(es) for HSN ${ov.hsnSac} to ${ov.gstRate}%${
          shouldAdjustSelling ? ' (Selling Rate adjusted)' : ' (Selling Rate kept safe)'
        }.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not sync stock batches.'
      );
    } finally {
      setOverrideBusy(false);
    }
  };

  return (
    <section
      id="gst-tax-config-panel"
      className="k9-surface p-5 sm:p-6 space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Percent className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            GST Rate Slabs &amp; HSN Override Manager (Live Cloud Sync)
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            Update active GST % slabs or override specific HSN codes when government rates change. Updates sync live to all Client Shops without modifying past saved bills.
          </p>
        </div>

        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-md self-start">
          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
          Past saved invoices stay untouched
        </div>
      </div>

      {errorMsg && (
        <div className="text-xs font-medium text-red-700 dark:text-rose-300 bg-red-50 dark:bg-rose-950/40 border border-red-200 dark:border-red-800 rounded-md px-3.5 py-2">
          {errorMsg}
        </div>
      )}

      {statusMsg && (
        <div className="text-xs font-medium text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-md px-3.5 py-2 flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {statusMsg}
          </span>
          <button
            type="button"
            onClick={() => setStatusMsg('')}
            className="p-0.5 hover:opacity-75 cursor-pointer"
            aria-label="Dismiss GST settings notice"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 1. Active GST Slabs */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Active GST Rate Slabs ({gstTaxConfig.activeRates.length})
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Rates shown in Invoice Generator, Purchase/Sales Ledger, and Stock dropdowns
            </p>
          </div>
          <button
            type="button"
            disabled={slabBusy}
            onClick={() => void handleResetDefaultSlabs()}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="w-3 h-3" />
            Reset Defaults
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {gstTaxConfig.activeRates.map((rate) => (
            <span
              key={rate}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono font-semibold bg-white dark:bg-slate-800/90 text-slate-800 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-md"
            >
              {rate}%
              {rate !== 0 && (
                <button
                  type="button"
                  disabled={slabBusy}
                  onClick={() => void handleRemoveSlab(rate)}
                  title={`Remove ${rate}% slab`}
                  aria-label={`Remove ${rate}% slab`}
                  className="text-slate-400 hover:text-red-600 dark:hover:text-rose-400 cursor-pointer disabled:opacity-50"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </span>
          ))}
        </div>

        <form onSubmit={handleAddSlab} className="flex flex-wrap items-center gap-2 pt-1">
          <input
            type="number"
            min="0"
            max="100"
            step="0.25"
            value={newSlabStr}
            onChange={(e) => setNewSlabStr(e.target.value)}
            placeholder="Add new slab % (e.g. 8, 10, 35)"
            className="w-56 px-3 py-1.5 text-xs font-mono bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
          />
          <button
            type="submit"
            disabled={slabBusy || !newSlabStr.trim()}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 dark:bg-teal-600 rounded-md hover:bg-slate-800 dark:hover:bg-teal-500 disabled:opacity-50 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Slab
          </button>
        </form>
      </div>

      {/* 2. HSN / SAC Rate Override + Smart Safe Stock Sync */}
      <form
        onSubmit={handleSaveOverride}
        className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-4 bg-white dark:bg-slate-900/40"
      >
        <div>
          <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            Update GST % for Specific HSN / SAC Code
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Overrides built-in catalog &amp; past invoice auto-fill whenever this HSN code is used.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-start">
          <div>
            <label
              htmlFor="override-hsn-code"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              HSN / SAC Code *
            </label>
            <input
              id="override-hsn-code"
              type="text"
              value={hsnCode}
              onChange={(e) => handleHsnChange(e.target.value)}
              placeholder="e.g. 3004, 300490, 9302"
              className="w-full px-3 py-2 text-xs font-mono uppercase bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
            {cleanInputHsn.length >= 2 && (
              <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 space-y-0.5">
                {existingOverride && (
                  <div className="text-teal-700 dark:text-teal-400 font-medium">
                    Active override: {existingOverride.gstRate}%
                  </div>
                )}
                {builtInDefaultRate !== null && (
                  <div>Built-in catalog default: {builtInDefaultRate}%</div>
                )}
                <div>
                  Matching Pharmacy stock: {matchingStockRows.length} batch(es)
                </div>
              </div>
            )}
          </div>

          <div>
            <label
              htmlFor="override-gst-rate"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              New GST Rate (%) *
            </label>
            <select
              id="override-gst-rate"
              value={newRateStr}
              onChange={(e) => handleSelectNewRate(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md cursor-pointer"
            >
              {gstTaxConfig.activeRates.map((r) => (
                <option key={r} value={String(r)}>
                  {r}%
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="override-note"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Notification / Note (Optional)
            </label>
            <input
              id="override-note"
              type="text"
              value={overrideNote}
              onChange={(e) => setOverrideNote(e.target.value)}
              placeholder="e.g. GST Council Rate Change"
              className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
          </div>
        </div>

        {/* Smart Safe Stock Sync Controls */}
        {matchingStockRows.length > 0 && (
          <div className="rounded-md border border-teal-200 dark:border-teal-800/80 bg-teal-50/50 dark:bg-teal-950/30 p-3.5 space-y-2">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-900 dark:text-slate-100 cursor-pointer">
              <input
                type="checkbox"
                checked={syncStockOnSave}
                onChange={(e) => setSyncStockOnSave(e.target.checked)}
                className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
              />
              <span>
                Also update GST % on existing Pharmacy stock ({matchingStockRows.length}{' '}
                matching {matchingStockRows.length === 1 ? 'batch' : 'batches'})
              </span>
            </label>

            {syncStockOnSave && (
              <div className="pl-6 space-y-1">
                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={adjustSellingRate}
                    onChange={(e) => setAdjustSellingRate(e.target.checked)}
                    className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                  />
                  <span>
                    Adjust Selling Rate (Rate Incl. GST) by tax change to keep pre-tax Price constant
                  </span>
                </label>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  {isRateDecreasing
                    ? 'Recommended (Checked): GST rate decreased — lowering Selling Rate avoids Anti-Profiteering issues while keeping your margin unchanged.'
                    : isRateIncreasing
                      ? 'Recommended (Unchecked): GST rate increased — keeping Selling Rate unchanged avoids exceeding printed MRP on existing stock.'
                      : 'Checked = recalculate Selling Rate from pre-tax Price · Unchecked = keep existing Selling Rate.'}
                </p>
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={overrideBusy || cleanInputHsn.length < 2}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
          >
            {overrideBusy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Plus className="w-3.5 h-3.5" />
            )}
            {overrideBusy ? 'Saving...' : 'Save HSN Rate Override'}
          </button>
        </div>
      </form>

      {/* Active HSN Overrides Table */}
      <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className="px-4 py-2 text-left font-semibold">HSN / SAC</th>
              <th className="px-4 py-2 text-center font-semibold">Active Rate %</th>
              <th className="px-4 py-2 text-left font-semibold">Note</th>
              <th className="px-4 py-2 text-right font-semibold">Stock Matches</th>
              <th className="px-4 py-2 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800 bg-white dark:bg-slate-800/90">
            {gstTaxConfig.hsnOverrides.length === 0 ? (
              <tr>
                <td
                  colSpan={5}
                  className="px-4 py-5 text-center text-slate-500 dark:text-slate-400"
                >
                  No HSN overrides configured. Built-in Indian GST catalog rates are currently active.
                </td>
              </tr>
            ) : (
              gstTaxConfig.hsnOverrides.map((ov) => {
                const stockMatches = countMatchingStock(pharmacyStock, ov.hsnSac);
                const needsSync = stockMatches.some(
                  (s) => s.gstRate !== ov.gstRate
                );
                return (
                  <tr
                    key={ov.hsnSac}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50"
                  >
                    <td className="px-4 py-2.5 font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {ov.hsnSac}
                    </td>
                    <td className="px-4 py-2.5 text-center font-mono font-bold text-teal-700 dark:text-teal-300">
                      {ov.gstRate}%
                    </td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-400">
                      {ov.note || '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {stockMatches.length}
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {needsSync && (
                          <button
                            type="button"
                            disabled={overrideBusy}
                            onClick={() => void handleSyncOverrideRowToStock(ov)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 rounded hover:bg-teal-100 cursor-pointer disabled:opacity-50"
                            title="Update matching Pharmacy stock batches to this GST %"
                          >
                            <RefreshCw className="w-3 h-3" />
                            Sync Stock
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={overrideBusy}
                          onClick={() => void handleRemoveOverride(ov.hsnSac)}
                          title="Remove override"
                          className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-rose-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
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
  );
}
