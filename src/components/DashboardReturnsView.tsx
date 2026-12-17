import {
  ArrowRight,
  Download,
  FileDown,
  FileSpreadsheet,
  Plus,
  Printer,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { formatINR } from '../data/indianStates';
import {
  ClientMonthlyFeeRecord,
  Cmp08Quarter,
  GstChallanCredit,
  GstInvoice,
  ShopClient,
} from '../types/gst';
import {
  exportMonthlyGstr1Json,
  exportMonthlyGstr7Excel,
  exportMonthlyGstr7Json,
  exportMonthlyGstr7Pdf,
  exportMonthlyGstrCsv,
  exportMonthlyGstrExcel,
  exportMonthlyGstrPdf,
  exportQuarterlyCmp08Excel,
  exportQuarterlyCmp08Pdf,
} from '../utils/exports';
import {
  computeMonthlyGstr7,
  computeMonthlyReturns,
  computeQuarterlyCmp08,
  computeQuarterlyRegularReturns,
  getFiscalQuarterFromMonth,
  getInvoiceDocumentType,
  getInvoiceRateBuckets,
  getInvoiceSign,
  round2,
} from '../utils/gstCalculations';
import { FigureRoundOffControl } from './FigureRoundOffControl';
import { GstPortalFilingBar } from './GstPortalFilingBar';

interface DashboardReturnsViewProps {
  shop: ShopClient | null;
  invoices: GstInvoice[];
  challans: GstChallanCredit[];
  feeRecords: ClientMonthlyFeeRecord[];
  selectedMonth: string;
  onChangeMonth: (month: string) => void;
  onUpsertFeeRecord: (
    shopId: string,
    month: string,
    patch: Partial<Omit<ClientMonthlyFeeRecord, 'id' | 'shopId' | 'month'>>
  ) => void;
  onUpdateInvoice?: (
    id: string,
    patch: Partial<Omit<GstInvoice, 'id' | 'createdAt'>>
  ) => void;
  onGoToEntry: () => void;
  onGoToClients: () => void;
  onPreviewInvoice: (invoice: GstInvoice) => void;
  hasMoreInvoices?: boolean;
  loadingMoreInvoices?: boolean;
  onLoadMoreInvoices?: () => Promise<number>;
  onLoadAllInvoices?: () => Promise<number>;
}

const QUARTER_OPTIONS: { id: Cmp08Quarter; label: string; monthsLabel: string }[] = [
  { id: 'Q1', label: 'Q1', monthsLabel: 'Apr-Jun' },
  { id: 'Q2', label: 'Q2', monthsLabel: 'Jul-Sep' },
  { id: 'Q3', label: 'Q3', monthsLabel: 'Oct-Dec' },
  { id: 'Q4', label: 'Q4', monthsLabel: 'Jan-Mar' },
];

const REGULAR_RETURN_MODE_STORAGE_KEY = 'k9_regular_return_mode_v1';

function readShopRegularReturnMode(shopId?: string): 'monthly' | 'quarterly' {
  if (!shopId || typeof window === 'undefined') return 'monthly';
  try {
    const raw = window.localStorage.getItem(REGULAR_RETURN_MODE_STORAGE_KEY);
    if (!raw) return 'monthly';
    const parsed = JSON.parse(raw) as Record<string, string>;
    return parsed[shopId] === 'quarterly' ? 'quarterly' : 'monthly';
  } catch {
    return 'monthly';
  }
}

function writeShopRegularReturnMode(
  shopId: string,
  mode: 'monthly' | 'quarterly'
): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(REGULAR_RETURN_MODE_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    parsed[shopId] = mode;
    window.localStorage.setItem(
      REGULAR_RETURN_MODE_STORAGE_KEY,
      JSON.stringify(parsed)
    );
  } catch {
    // ignore storage quota errors
  }
}

export function DashboardReturnsView({
  shop,
  invoices,
  challans,
  feeRecords,
  selectedMonth,
  onChangeMonth,
  onUpsertFeeRecord,
  onUpdateInvoice,
  onGoToEntry,
  onGoToClients,
  onPreviewInvoice,
  hasMoreInvoices = false,
  loadingMoreInvoices = false,
  onLoadMoreInvoices,
  onLoadAllInvoices,
}: DashboardReturnsViewProps) {
  const [returnTab, setReturnTab] = useState<'gstr3b' | 'gstr1'>('gstr3b');

  const initialPeriod = getFiscalQuarterFromMonth(selectedMonth);
  const [cmpQuarter, setCmpQuarter] = useState<Cmp08Quarter>(initialPeriod.quarter);
  const [cmpFyStart, setCmpFyStart] = useState<number>(initialPeriod.fiscalYearStart);
  const [regularReturnMode, setRegularReturnMode] = useState<'monthly' | 'quarterly'>(
    () => readShopRegularReturnMode(shop?.id)
  );

  useEffect(() => {
    setRegularReturnMode(readShopRegularReturnMode(shop?.id));
  }, [shop?.id]);

  useEffect(() => {
    const derived = getFiscalQuarterFromMonth(selectedMonth);
    setCmpQuarter(derived.quarter);
    setCmpFyStart(derived.fiscalYearStart);
  }, [selectedMonth]);

  const handleRegularModeChange = (mode: 'monthly' | 'quarterly') => {
    setRegularReturnMode(mode);
    if (shop?.id) {
      writeShopRegularReturnMode(shop.id, mode);
    }
  };

  const isRegularQuarterly =
    shop?.registrationType === 'REGULAR' && regularReturnMode === 'quarterly';

  const shopInvoices = useMemo(
    () => (shop ? invoices.filter((i) => i.shopId === shop.id) : []),
    [invoices, shop]
  );

  const shopChallans = useMemo(
    () => (shop ? challans.filter((c) => c.shopId === shop.id) : []),
    [challans, shop]
  );

  const monthlySummary = useMemo(() => {
    if (!shop) return null;
    return computeMonthlyReturns(shop, shopInvoices, selectedMonth);
  }, [shop, shopInvoices, selectedMonth]);

  const qrmpSummary = useMemo(() => {
    if (!shop || shop.registrationType !== 'REGULAR') return null;
    return computeQuarterlyRegularReturns(
      shop,
      shopInvoices,
      cmpFyStart,
      cmpQuarter
    );
  }, [shop, shopInvoices, cmpFyStart, cmpQuarter]);

  const activePeriodKey =
    isRegularQuarterly && qrmpSummary ? qrmpSummary.periodKey : selectedMonth;
  const activePeriodLabel =
    isRegularQuarterly && qrmpSummary
      ? `${qrmpSummary.fyLabel} · ${qrmpSummary.quarterLabel}`
      : selectedMonth;
  const summary =
    isRegularQuarterly && qrmpSummary ? qrmpSummary.summary : monthlySummary;

  const activeMonthFeeRecord = useMemo(
    () =>
      shop
        ? feeRecords.find(
            (r) => r.shopId === shop.id && r.month === activePeriodKey
          )
        : undefined,
    [feeRecords, shop, activePeriodKey]
  );

  const persistedTdsCgst = round2(Math.max(0, activeMonthFeeRecord?.tdsCgst ?? 0));
  const persistedTdsSgst = round2(Math.max(0, activeMonthFeeRecord?.tdsSgst ?? 0));

  const [tdsCgstInput, setTdsCgstInput] = useState<string>(
    persistedTdsCgst > 0 ? String(persistedTdsCgst) : ''
  );
  const [tdsSgstInput, setTdsSgstInput] = useState<string>(
    persistedTdsSgst > 0 ? String(persistedTdsSgst) : ''
  );

  useEffect(() => {
    setTdsCgstInput(persistedTdsCgst > 0 ? String(persistedTdsCgst) : '');
    setTdsSgstInput(persistedTdsSgst > 0 ? String(persistedTdsSgst) : '');
  }, [shop?.id, activePeriodKey, persistedTdsCgst, persistedTdsSgst]);

  const parseTdsAmount = (raw: string): number => {
    const num = Number(raw);
    if (!Number.isFinite(num) || num <= 0) return 0;
    return Math.min(1000000000, round2(num));
  };

  const draftTdsCgst = parseTdsAmount(tdsCgstInput);
  const draftTdsSgst = parseTdsAmount(tdsSgstInput);
  const draftTdsTotal = round2(draftTdsCgst + draftTdsSgst);
  const tdsHasUnsavedChanges =
    draftTdsCgst !== persistedTdsCgst || draftTdsSgst !== persistedTdsSgst;

  const commitTdsCredit = (nextCgst: number, nextSgst: number) => {
    if (!shop) return;
    const cleanCgst = round2(Math.max(0, nextCgst));
    const cleanSgst = round2(Math.max(0, nextSgst));
    if (cleanCgst === persistedTdsCgst && cleanSgst === persistedTdsSgst) return;
    onUpsertFeeRecord(shop.id, activePeriodKey, {
      tdsCgst: cleanCgst,
      tdsSgst: cleanSgst,
    });
  };

  const monthChallans = useMemo(() => {
    if (isRegularQuarterly && qrmpSummary) {
      const monthSet = new Set(qrmpSummary.months);
      return shopChallans
        .filter((c) => monthSet.has(c.date.slice(0, 7)))
        .sort((a, b) => a.date.localeCompare(b.date));
    }
    return shopChallans
      .filter((c) => c.date.startsWith(selectedMonth))
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [shopChallans, selectedMonth, isRegularQuarterly, qrmpSummary]);

  const monthChallanTotals = useMemo(
    () =>
      monthChallans.reduce(
        (acc, c) => ({
          igst: round2(acc.igst + c.igst),
          cgst: round2(acc.cgst + c.cgst),
          sgst: round2(acc.sgst + c.sgst),
          total: round2(acc.total + c.totalAmount),
        }),
        { igst: 0, cgst: 0, sgst: 0, total: 0 }
      ),
    [monthChallans]
  );

  const cmp08Summary = useMemo(() => {
    if (!shop || shop.registrationType !== 'COMPOSITION') return null;
    return computeQuarterlyCmp08(shop, shopInvoices, cmpFyStart, cmpQuarter);
  }, [shop, shopInvoices, cmpFyStart, cmpQuarter]);

  const gstr7Summary = useMemo(() => {
    if (!shop || shop.registrationType !== 'GOVT_TDS') return null;
    return computeMonthlyGstr7(shop, shopInvoices, selectedMonth);
  }, [shop, shopInvoices, selectedMonth]);

  const quarterChallans = useMemo(() => {
    if (!cmp08Summary) return [];
    const monthSet = new Set(cmp08Summary.months);
    return shopChallans
      .filter((c) => monthSet.has(c.date.slice(0, 7)))
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [shopChallans, cmp08Summary]);

  const quarterChallanTotals = useMemo(
    () =>
      quarterChallans.reduce(
        (acc, c) => ({
          igst: round2(acc.igst + c.igst),
          cgst: round2(acc.cgst + c.cgst),
          sgst: round2(acc.sgst + c.sgst),
          total: round2(acc.total + c.totalAmount),
        }),
        { igst: 0, cgst: 0, sgst: 0, total: 0 }
      ),
    [quarterChallans]
  );

  if (!shop || !summary) {
    return (
      <div className="k9-surface p-10 text-center max-w-xl mx-auto mt-10">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          No Client Shop Selected
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-2">
          Add or select a client shop to prepare GST returns.
        </p>
        <button
          type="button"
          onClick={onGoToClients}
          className="mt-5 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 dark:bg-teal-600 rounded-lg hover:bg-slate-800 dark:hover:bg-teal-500 transition-colors cursor-pointer"
        >
          Manage Client Shops
        </button>
      </div>
    );
  }

  if (shop.registrationType === 'COMPOSITION' && cmp08Summary) {
    const fyOptions = [cmpFyStart - 1, cmpFyStart, cmpFyStart + 1];
    const hasQuarterActivity =
      cmp08Summary.salesInvoices.length > 0 ||
      cmp08Summary.purchaseInvoices.length > 0 ||
      quarterChallans.length > 0;
    const cmpBalanceCashPayable = Math.max(
      0,
      round2(cmp08Summary.totalTaxPayable - quarterChallanTotals.total)
    );

    return (
      <div className="space-y-6">
        {/* Top Toolbar */}
        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Quarterly CMP-08 Return Summary
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
              <span className="font-medium text-slate-900 dark:text-slate-100">{shop.shopName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{shop.gstin}</span>
              <span aria-hidden="true">·</span>
              <span>
                {shop.stateName} (Code {shop.stateCode})
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-teal-800 dark:text-teal-300">Composition Scheme (1%)</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2 bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md px-3 py-1.5">
              <label
                htmlFor="cmp08-fy-select"
                className="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap"
              >
                Fiscal Year
              </label>
              <select
                id="cmp08-fy-select"
                value={cmpFyStart}
                onChange={(e) => setCmpFyStart(Number(e.target.value))}
                className="text-xs font-mono font-medium text-slate-900 dark:text-slate-100 bg-transparent focus:outline-none cursor-pointer"
              >
                {fyOptions.map((fy) => {
                  const nextShort = String((fy + 1) % 100).padStart(2, '0');
                  return (
                    <option key={fy} value={fy}>
                      FY {fy}-{nextShort}
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-700/70 rounded-lg">
              {QUARTER_OPTIONS.map((q) => (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setCmpQuarter(q.id)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    cmpQuarter === q.id
                      ? 'bg-white dark:bg-slate-800/90 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {q.label}: {q.monthsLabel}
                </button>
              ))}
            </div>

            <FigureRoundOffControl id="cmp08-round-off-select" />

            <button
              type="button"
              onClick={() => exportQuarterlyCmp08Excel(shop, cmp08Summary)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Export Excel
            </button>

            <button
              type="button"
              onClick={() => exportQuarterlyCmp08Pdf(shop, cmp08Summary)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export PDF
            </button>

            <button
              type="button"
              onClick={onGoToEntry}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 dark:bg-teal-600 rounded-md hover:bg-slate-800 dark:hover:bg-teal-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Record Entry
            </button>
          </div>
        </div>

        {/* Direct GST Portal Filing & Credentials Bar */}
        <GstPortalFilingBar
          shop={shop}
          periodKey={`${cmpFyStart}-${cmpQuarter}`}
          periodLabel={`${cmp08Summary.fiscalYearLabel} ${cmp08Summary.quarter}`}
          feeRecord={feeRecords.find(
            (r) =>
              r.shopId === shop.id &&
              r.month === `${cmpFyStart}-${cmpQuarter}`
          )}
          onUpdateFilingRecord={(patch) =>
            onUpsertFeeRecord(
              shop.id,
              `${cmpFyStart}-${cmpQuarter}`,
              patch
            )
          }
          onGoToClients={onGoToClients}
        />

        {/* 4-Column Composition Tax Summary Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="k9-surface p-5 transition-colors hover:border-slate-300 dark:hover:border-slate-600">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Total Quarterly Sales Turnover
            </div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums tracking-tight text-slate-900 dark:text-slate-100">
              {formatINR(cmp08Summary.totalTurnover)}
            </div>
            <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400">
              {cmp08Summary.salesInvoices.length}{' '}
              {cmp08Summary.salesInvoices.length === 1 ? 'Bill of Supply' : 'Bills of Supply'} in{' '}
              {cmp08Summary.quarter}
            </div>
          </div>

          <div className="k9-surface p-5 transition-colors hover:border-slate-300 dark:hover:border-slate-600">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Eligible Input Tax Credit (ITC)
            </div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums tracking-tight text-slate-900 dark:text-slate-100">
              {formatINR(cmp08Summary.itcEligible)}
            </div>
            <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-600 dark:text-slate-400">
              Not Eligible · Composition u/s 10
            </div>
          </div>

          <div className="k9-surface p-5 transition-colors hover:border-slate-300 dark:hover:border-slate-600">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              1% Tax Payable (CMP-08 Cash)
            </div>
            <div
              className={`mt-1.5 text-2xl font-bold font-mono tabular-nums tracking-tight ${
                cmp08Summary.totalTaxPayable > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {formatINR(cmp08Summary.totalTaxPayable)}
            </div>
            <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              0.5% CGST {formatINR(cmp08Summary.cgstPayable)} · 0.5% SGST{' '}
              {formatINR(cmp08Summary.sgstPayable)}
            </div>
            {quarterChallanTotals.total > 0 && (
              <div className="mt-1 text-xs font-mono tabular-nums text-teal-800 dark:text-teal-300">
                PMT-06 Paid: {formatINR(quarterChallanTotals.total)} · Bal:{' '}
                {formatINR(cmpBalanceCashPayable)}
              </div>
            )}
          </div>

          <div className="k9-surface p-5 transition-colors hover:border-slate-300 dark:hover:border-slate-600">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Quarter Return Period
            </div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums tracking-tight text-slate-900 dark:text-slate-100">
              {cmp08Summary.quarter}
            </div>
            <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400">
              {cmp08Summary.fiscalYearLabel} · {cmp08Summary.quarterLabel}
            </div>
          </div>
        </div>

        {!hasQuarterActivity ? (
          <div className="k9-surface p-8 text-center">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              No Bills of Supply recorded for {cmp08Summary.fiscalYearLabel} ·{' '}
              {cmp08Summary.quarterLabel}
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5 max-w-lg mx-auto">
              Record Bills of Supply for {shop.shopName} during{' '}
              {cmp08Summary.quarterLabel} to calculate quarterly 1% CMP-08 tax payable
              automatically.
            </p>
            <button
              type="button"
              onClick={onGoToEntry}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-slate-900 dark:bg-teal-600 rounded-md hover:bg-slate-800 dark:hover:bg-teal-500 transition-colors cursor-pointer"
            >
              Record First Bill of Supply
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Form GST CMP-08 Summary Table */}
            <section className="k9-surface overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Form GST CMP-08 — Quarterly Tax Liability Summary
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Flat 1% Composition levy (0.5% CGST + 0.5% SGST) on outward turnover for{' '}
                  {cmp08Summary.fiscalYearLabel} · {cmp08Summary.quarterLabel}
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="px-4 py-2.5 text-left font-semibold">
                        Particulars (CMP-08 Table 3)
                      </th>
                      <th className="px-4 py-2.5 text-right font-semibold">
                        Turnover Value
                      </th>
                      <th className="px-4 py-2.5 text-right font-semibold">IGST</th>
                      <th className="px-4 py-2.5 text-right font-semibold">
                        CGST (0.5%)
                      </th>
                      <th className="px-4 py-2.5 text-right font-semibold">
                        SGST (0.5%)
                      </th>
                      <th className="px-4 py-2.5 text-right font-semibold">
                        Total Tax Payable
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                      <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">
                        3(a) Outward Supplies (including exempted supplies)
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {formatINR(cmp08Summary.totalTurnover)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {formatINR(cmp08Summary.igstPayable)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {formatINR(cmp08Summary.cgstPayable)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {formatINR(cmp08Summary.sgstPayable)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                        {formatINR(cmp08Summary.totalTaxPayable)}
                      </td>
                    </tr>
                    <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                      <td className="px-4 py-3 font-medium text-slate-600 dark:text-slate-400">
                        Eligible Input Tax Credit (Composition Dealer — Not Eligible)
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {formatINR(0)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {formatINR(0)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {formatINR(0)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {formatINR(0)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {formatINR(0)}
                      </td>
                    </tr>
                    <tr className="bg-slate-50 dark:bg-slate-800/60 font-semibold">
                      <td className="px-4 py-3 text-slate-900 dark:text-slate-100">
                        Net Tax Payable on GST Portal (CMP-08 Electronic Cash Ledger)
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {formatINR(cmp08Summary.totalTurnover)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {formatINR(0)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-amber-800 dark:text-amber-300">
                        {formatINR(cmp08Summary.cgstPayable)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-amber-800 dark:text-amber-300">
                        {formatINR(cmp08Summary.sgstPayable)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-amber-800 dark:text-amber-300">
                        {formatINR(cmp08Summary.totalTaxPayable)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>

            {/* Bills of Supply Register for Quarter */}
            <section className="k9-surface overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Outward Bills of Supply — {cmp08Summary.quarterLabel}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Composition outward supplies (zero tax charged on bills)
                  </p>
                </div>
                <span className="text-xs font-mono text-slate-600 dark:text-slate-400">
                  {cmp08Summary.salesInvoices.length} Bills
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="px-4 py-2.5 text-left font-semibold">Date</th>
                      <th className="px-4 py-2.5 text-left font-semibold">Bill No</th>
                      <th className="px-4 py-2.5 text-left font-semibold">Customer</th>
                      <th className="px-4 py-2.5 text-left font-semibold">Place of Supply</th>
                      <th className="px-4 py-2.5 text-left font-semibold">Description</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Bill Value</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Bill of Supply</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {cmp08Summary.salesInvoices.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-6 text-center text-slate-500 dark:text-slate-400">
                          No outward Bills of Supply recorded in {cmp08Summary.quarterLabel}.
                        </td>
                      </tr>
                    ) : (
                      <>
                        {cmp08Summary.salesInvoices.map((inv) => (
                          <tr key={inv.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                            <td className="px-4 py-2.5 font-mono tabular-nums whitespace-nowrap">
                              {inv.date}
                            </td>
                            <td className="px-4 py-2.5 font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                              {inv.invoiceNo}
                            </td>
                            <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                              {inv.partyName}
                            </td>
                            <td className="px-4 py-2.5 whitespace-nowrap text-slate-600 dark:text-slate-400">
                              {inv.partyStateCode}-{inv.partyStateName}
                            </td>
                            <td className="px-4 py-2.5 text-slate-600 dark:text-slate-400 max-w-xs truncate">
                              {inv.description}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                              {formatINR(inv.taxableValue)}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() => onPreviewInvoice(inv)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer whitespace-nowrap"
                              >
                                <Printer className="w-3 h-3" />
                                Print
                              </button>
                            </td>
                          </tr>
                        ))}
                        <tr className="bg-slate-50 dark:bg-slate-800/60 font-semibold">
                          <td colSpan={5} className="px-4 py-2.5 text-slate-900 dark:text-slate-100">
                            Total Quarterly Sales Turnover ({cmp08Summary.salesInvoices.length}{' '}
                            Bills)
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                            {formatINR(cmp08Summary.totalTurnover)}
                          </td>
                          <td />
                        </tr>
                      </>
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Inward Purchases recorded in Quarter (No ITC) */}
            {cmp08Summary.purchaseInvoices.length > 0 && (
              <section className="k9-surface overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Inward Purchases (Bookkeeping Only · ITC {formatINR(0)} Not Eligible)
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Composition dealers cannot claim ITC on inward purchases
                    </p>
                  </div>
                  <span className="text-xs font-mono text-slate-600 dark:text-slate-400">
                    {cmp08Summary.purchaseInvoices.length} Bills
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="px-4 py-2.5 text-left font-semibold">Date</th>
                        <th className="px-4 py-2.5 text-left font-semibold">Invoice No</th>
                        <th className="px-4 py-2.5 text-left font-semibold">Supplier</th>
                        <th className="px-4 py-2.5 text-right font-semibold">Taxable</th>
                        <th className="px-4 py-2.5 text-right font-semibold">
                          GST Paid (No ITC)
                        </th>
                        <th className="px-4 py-2.5 text-right font-semibold">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {cmp08Summary.purchaseInvoices.map((inv) => (
                        <tr key={inv.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                          <td className="px-4 py-2.5 font-mono tabular-nums whitespace-nowrap">
                            {inv.date}
                          </td>
                          <td className="px-4 py-2.5 font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                            {inv.invoiceNo}
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="font-medium text-slate-900 dark:text-slate-100">{inv.partyName}</div>
                            {inv.partyGstin && (
                              <div className="font-mono text-slate-500 dark:text-slate-400">{inv.partyGstin}</div>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {formatINR(inv.taxableValue)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {formatINR(inv.totalTax)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                            {formatINR(inv.totalAmount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
            {quarterChallans.length > 0 && (
              <section className="k9-surface overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Electronic Cash Ledger Credits (PMT-06 Challans) — {cmp08Summary.quarterLabel}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Challan deposits available against CMP-08 quarterly cash tax liability
                    </p>
                  </div>
                  <span className="text-xs font-mono font-semibold text-teal-800 dark:text-teal-300">
                    Total Paid: {formatINR(quarterChallanTotals.total)}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="px-4 py-2.5 text-left font-semibold">Date</th>
                        <th className="px-4 py-2.5 text-left font-semibold">CPIN / Challan No</th>
                        <th className="px-4 py-2.5 text-right font-semibold">IGST</th>
                        <th className="px-4 py-2.5 text-right font-semibold">CGST</th>
                        <th className="px-4 py-2.5 text-right font-semibold">SGST</th>
                        <th className="px-4 py-2.5 text-right font-semibold">Total Paid</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {quarterChallans.map((c) => (
                        <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                          <td className="px-4 py-2.5 font-mono tabular-nums whitespace-nowrap">
                            {c.date}
                          </td>
                          <td className="px-4 py-2.5 font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                            {c.challanNo}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {formatINR(c.igst)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {formatINR(c.cgst)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {formatINR(c.sgst)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-teal-800 dark:text-teal-300">
                            {formatINR(c.totalAmount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    );
  }

  if (shop.registrationType === 'GOVT_TDS' && gstr7Summary) {
    const hasGstr7Activity =
      gstr7Summary.allPurchases.length > 0 || monthChallans.length > 0;
    const gstr7BalanceCashPayable = Math.max(
      0,
      round2(gstr7Summary.totalTds - monthChallanTotals.total)
    );

    return (
      <div className="space-y-6">
        {/* Top Toolbar */}
        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Monthly GSTR-7 Return Summary
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
              <span className="font-medium text-slate-900 dark:text-slate-100">{shop.shopName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{shop.gstin}</span>
              <span aria-hidden="true">·</span>
              <span>
                {shop.stateName} (Code {shop.stateCode})
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-sky-700 dark:text-sky-300">
                Govt Dept / DDO (2% GST TDS · Due 10th)
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2 bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md px-3 py-1.5">
              <label
                htmlFor="gstr7-month-picker"
                className="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap"
              >
                Return Period
              </label>
              <input
                id="gstr7-month-picker"
                type="month"
                value={selectedMonth}
                onChange={(e) => e.target.value && onChangeMonth(e.target.value)}
                className="text-xs font-mono font-medium text-slate-900 dark:text-slate-100 bg-transparent focus:outline-none cursor-pointer"
              />
            </div>

            <FigureRoundOffControl id="gstr7-round-off-select" />

            <button
              type="button"
              onClick={() => exportMonthlyGstr7Json(shop, gstr7Summary)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5" />
              Export JSON (GSTR-7)
            </button>

            <button
              type="button"
              onClick={() => exportMonthlyGstr7Excel(shop, gstr7Summary)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Export Excel
            </button>

            <button
              type="button"
              onClick={() => exportMonthlyGstr7Pdf(shop, gstr7Summary)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export PDF
            </button>

            <button
              type="button"
              onClick={onGoToEntry}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 dark:bg-teal-600 rounded-md hover:bg-slate-800 dark:hover:bg-teal-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Record Bill
            </button>
          </div>
        </div>

        {/* Direct GST Portal Filing & Credentials Bar */}
        <GstPortalFilingBar
          shop={shop}
          periodKey={selectedMonth}
          periodLabel={selectedMonth}
          feeRecord={feeRecords.find(
            (r) => r.shopId === shop.id && r.month === selectedMonth
          )}
          onUpdateFilingRecord={(patch) =>
            onUpsertFeeRecord(shop.id, selectedMonth, patch)
          }
          onGoToClients={onGoToClients}
        />

        {/* 4-Column GSTR-7 Summary Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="k9-surface p-5 transition-colors hover:border-slate-300 dark:hover:border-slate-600">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Total Contractor Purchases
            </div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums tracking-tight text-slate-900 dark:text-slate-100">
              {formatINR(gstr7Summary.totalPurchaseTaxable)}
            </div>
            <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400">
              {gstr7Summary.allPurchases.length}{' '}
              {gstr7Summary.allPurchases.length === 1 ? 'Bill' : 'Bills'} · {formatINR(0)} ITC (TDS Deductor)
            </div>
          </div>

          <div className="k9-surface p-5 transition-colors hover:border-slate-300 dark:hover:border-slate-600">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              TDS-Eligible Contracts (&gt; ₹2.5L)
            </div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums tracking-tight text-slate-900 dark:text-slate-100">
              {formatINR(gstr7Summary.eligibleTaxable)}
            </div>
            <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-600 dark:text-slate-400">
              {gstr7Summary.eligibleCount} Eligible · {gstr7Summary.excludedCount} Excluded
            </div>
          </div>

          <div className="k9-surface p-5 transition-colors hover:border-slate-300 dark:hover:border-slate-600">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Total 2% GST TDS Payable
            </div>
            <div
              className={`mt-1.5 text-2xl font-bold font-mono tabular-nums tracking-tight ${
                gstr7Summary.totalTds > 0
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {formatINR(gstr7Summary.totalTds)}
            </div>
            <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              CGST {formatINR(gstr7Summary.cgstTds)} · SGST {formatINR(gstr7Summary.sgstTds)} · IGST {formatINR(gstr7Summary.igstTds)}
            </div>
          </div>

          <div className="k9-surface p-5 transition-colors hover:border-slate-300 dark:hover:border-slate-600">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Balance Cash Payable (Challan)
            </div>
            <div
              className={`mt-1.5 text-2xl font-bold font-mono tabular-nums tracking-tight ${
                gstr7BalanceCashPayable > 0
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {formatINR(gstr7BalanceCashPayable)}
            </div>
            <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {gstr7Summary.isNilReturn ? (
                <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                  Nil GSTR-7 Return (Due 10th)
                </span>
              ) : (
                <>PMT-06 Paid: {formatINR(monthChallanTotals.total)}</>
              )}
            </div>
          </div>
        </div>

        {!hasGstr7Activity ? (
          <div className="k9-surface p-8 text-center">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              No Contractor / Purchase Bills recorded for {selectedMonth}
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5 max-w-lg mx-auto">
              Record or upload contractor and vendor purchase bills for {shop.shopName} to compute Section 51 2% GST TDS and generate GSTR-7 Table 3 automatically. If no bills exceed ₹2,50,000, file a Nil GSTR-7 return by the 10th.
            </p>
            <button
              type="button"
              onClick={onGoToEntry}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-slate-900 dark:bg-teal-600 rounded-md hover:bg-slate-800 dark:hover:bg-teal-500 transition-colors cursor-pointer"
            >
              Record First Contractor / Purchase Bill
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            {gstr7Summary.isNilReturn && gstr7Summary.allPurchases.length > 0 && (
              <div className="k9-surface px-5 py-3.5 border-sky-200 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/30 text-xs text-sky-950 dark:text-sky-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <span className="font-semibold">Nil GSTR-7 Return Eligible:</span>{' '}
                  All {gstr7Summary.allPurchases.length} purchase{' '}
                  {gstr7Summary.allPurchases.length === 1 ? 'bill' : 'bills'} in {selectedMonth} are below ₹2,50,000 (or marked exempt). If a bill is a part-payment under a contract exceeding ₹2,50,000, click its TDS button below to include 2% TDS.
                </div>
              </div>
            )}

            {/* Section 1: GSTR-7 Table 3 — Deductee-wise 2% TDS Summary */}
            <section className="k9-surface overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    1. GSTR-7 Table 3 — Deductee-wise 2% GST TDS Summary
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Grouped by Contractor / Supplier GSTIN for {selectedMonth} (1% CGST + 1% SGST intra-state · 2% IGST inter-state)
                  </p>
                </div>
                <span className="text-xs font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">
                  {gstr7Summary.deducteeRows.length}{' '}
                  {gstr7Summary.deducteeRows.length === 1 ? 'Deductee' : 'Deductees'}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="px-4 py-2.5 text-left font-semibold">Contractor / Supplier</th>
                      <th className="px-4 py-2.5 text-left font-semibold">GSTIN</th>
                      <th className="px-4 py-2.5 text-left font-semibold">State</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Bills</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Taxable Value</th>
                      <th className="px-4 py-2.5 text-right font-semibold">IGST (2%)</th>
                      <th className="px-4 py-2.5 text-right font-semibold">CGST (1%)</th>
                      <th className="px-4 py-2.5 text-right font-semibold">SGST (1%)</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Total 2% TDS</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {gstr7Summary.deducteeRows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={9}
                          className="px-4 py-6 text-center text-slate-500 dark:text-slate-400"
                        >
                          No TDS-eligible deductees for {selectedMonth}. File Nil GSTR-7 or mark eligible part-payment bills below.
                        </td>
                      </tr>
                    ) : (
                      <>
                        {gstr7Summary.deducteeRows.map((row) => (
                          <tr
                            key={row.partyGstin}
                            className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50"
                          >
                            <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                              {row.partyName}
                            </td>
                            <td className="px-4 py-2.5 font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap">
                              {row.partyGstin}
                            </td>
                            <td className="px-4 py-2.5 whitespace-nowrap text-slate-600 dark:text-slate-400">
                              {row.partyStateCode}-{row.partyStateName}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              {row.billCount}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              {formatINR(row.taxableValue)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              {formatINR(row.igstTds)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              {formatINR(row.cgstTds)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              {formatINR(row.sgstTds)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-amber-800 dark:text-amber-300">
                              {formatINR(row.totalTds)}
                            </td>
                          </tr>
                        ))}
                        <tr className="bg-slate-50 dark:bg-slate-800/60 font-semibold">
                          <td colSpan={3} className="px-4 py-2.5 text-slate-900 dark:text-slate-100">
                            Total Table 3 ({gstr7Summary.deducteeRows.length} Deductees)
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {gstr7Summary.eligibleCount}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                            {formatINR(gstr7Summary.eligibleTaxable)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {formatINR(gstr7Summary.igstTds)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {formatINR(gstr7Summary.cgstTds)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {formatINR(gstr7Summary.sgstTds)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-amber-800 dark:text-amber-300">
                            {formatINR(gstr7Summary.totalTds)}
                          </td>
                        </tr>
                      </>
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Section 2: Contractor & Purchase Bill Register */}
            <section className="k9-surface overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    2. Contractor &amp; Purchase Bill Register — {selectedMonth}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Bills with taxable value &gt; ₹2,50,000 auto-apply 2% TDS; toggle any bill to override for part-payments or exemptions
                  </p>
                </div>
                <span className="text-xs font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">
                  {gstr7Summary.billRows.length} Bills
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="px-4 py-2.5 text-left font-semibold">Date</th>
                      <th className="px-4 py-2.5 text-left font-semibold">Bill No</th>
                      <th className="px-4 py-2.5 text-left font-semibold">Contractor / Supplier</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Taxable Value</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Bill GST</th>
                      <th className="px-4 py-2.5 text-left font-semibold">Section 51 TDS</th>
                      <th className="px-4 py-2.5 text-right font-semibold">2% TDS Split</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {gstr7Summary.billRows.map((b) => (
                      <tr
                        key={b.invoice.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50"
                      >
                        <td className="px-4 py-2.5 font-mono tabular-nums whitespace-nowrap">
                          {b.invoice.date}
                        </td>
                        <td className="px-4 py-2.5 font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {b.invoice.invoiceNo}
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {b.invoice.partyName}
                          </div>
                          <div className="font-mono text-slate-500 dark:text-slate-400">
                            {b.invoice.partyGstin || 'No GSTIN'} · {b.invoice.partyStateCode}-{b.invoice.partyStateName}
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                          {formatINR(b.taxableValue)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                          {formatINR(b.invoice.totalTax)}
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          {onUpdateInvoice && b.isValidGstin ? (
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateInvoice(b.invoice.id, {
                                  tdsApplicable: !b.tdsEligible,
                                })
                              }
                              title="Click to toggle 2% GST TDS deduction for this bill"
                              className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border transition-colors cursor-pointer ${
                                b.tdsEligible
                                  ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-800 dark:text-sky-200 border-sky-200 dark:border-sky-800 hover:bg-sky-100 dark:hover:bg-sky-900/60'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:bg-slate-200/70 dark:hover:bg-slate-700'
                              }`}
                            >
                              {b.tdsEligible
                                ? `2% TDS: ${formatINR(b.totalTds)}`
                                : b.autoAboveThreshold
                                  ? 'Exempted (Override)'
                                  : 'No TDS (< ₹2.5L)'}
                            </button>
                          ) : (
                            <span className="text-xs text-slate-500 dark:text-slate-400">
                              {!b.isValidGstin
                                ? 'No valid GSTIN'
                                : b.tdsEligible
                                  ? `2% TDS: ${formatINR(b.totalTds)}`
                                  : 'No TDS (< ₹2.5L)'}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                          {b.tdsEligible ? (
                            b.igstTds > 0 ? (
                              <span className="font-semibold text-amber-800 dark:text-amber-300">
                                IGST {formatINR(b.igstTds)}
                              </span>
                            ) : (
                              <span className="font-semibold text-amber-800 dark:text-amber-300">
                                C {formatINR(b.cgstTds)} + S {formatINR(b.sgstTds)}
                              </span>
                            )
                          ) : (
                            <span className="text-slate-400 dark:text-slate-500">—</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => onPreviewInvoice(b.invoice)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer whitespace-nowrap"
                          >
                            <Printer className="w-3 h-3" />
                            Print
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Section 3: Electronic Cash Ledger Credits (PMT-06 Challans) */}
            {monthChallans.length > 0 && (
              <section className="k9-surface overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      3. Electronic Cash Ledger Credits (PMT-06 Challans) — {selectedMonth}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      TDS challan deposits available against monthly GSTR-7 liability
                    </p>
                  </div>
                  <span className="text-xs font-mono font-semibold text-teal-800 dark:text-teal-300">
                    Total Paid: {formatINR(monthChallanTotals.total)}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="px-4 py-2.5 text-left font-semibold">Date</th>
                        <th className="px-4 py-2.5 text-left font-semibold">CPIN / Challan No</th>
                        <th className="px-4 py-2.5 text-right font-semibold">IGST</th>
                        <th className="px-4 py-2.5 text-right font-semibold">CGST</th>
                        <th className="px-4 py-2.5 text-right font-semibold">SGST</th>
                        <th className="px-4 py-2.5 text-right font-semibold">Total Paid</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {monthChallans.map((c) => (
                        <tr
                          key={c.id}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50"
                        >
                          <td className="px-4 py-2.5 font-mono tabular-nums whitespace-nowrap">
                            {c.date}
                          </td>
                          <td className="px-4 py-2.5 font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                            {c.challanNo}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {formatINR(c.igst)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {formatINR(c.cgst)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {formatINR(c.sgst)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-teal-800 dark:text-teal-300">
                            {formatINR(c.totalAmount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    );
  }

  const { gstr1, gstr3b, salesB2B, salesB2C, purchasesB2B } = summary;
  const { settlement } = gstr3b;
  const hasAnyMonthData =
    salesB2B.length > 0 ||
    salesB2C.length > 0 ||
    purchasesB2B.length > 0 ||
    monthChallans.length > 0 ||
    draftTdsTotal > 0;

  const netCashAfterTds = {
    igst: settlement.netCashPayable.igst,
    cgst: Math.max(0, round2(settlement.netCashPayable.cgst - draftTdsCgst)),
    sgst: Math.max(0, round2(settlement.netCashPayable.sgst - draftTdsSgst)),
    total: 0,
  };
  netCashAfterTds.total = round2(
    netCashAfterTds.igst + netCashAfterTds.cgst + netCashAfterTds.sgst
  );

  const netBalanceAfterCashAndTds = {
    igst: Math.max(0, round2(settlement.netCashPayable.igst - monthChallanTotals.igst)),
    cgst: Math.max(
      0,
      round2(settlement.netCashPayable.cgst - monthChallanTotals.cgst - draftTdsCgst)
    ),
    sgst: Math.max(
      0,
      round2(settlement.netCashPayable.sgst - monthChallanTotals.sgst - draftTdsSgst)
    ),
    total: 0,
  };
  netBalanceAfterCashAndTds.total = round2(
    netBalanceAfterCashAndTds.igst +
      netBalanceAfterCashAndTds.cgst +
      netBalanceAfterCashAndTds.sgst
  );

  const excessCashLedgerBalance = {
    igst: Math.max(0, round2(monthChallanTotals.igst - settlement.netCashPayable.igst)),
    cgst: Math.max(
      0,
      round2(monthChallanTotals.cgst + draftTdsCgst - settlement.netCashPayable.cgst)
    ),
    sgst: Math.max(
      0,
      round2(monthChallanTotals.sgst + draftTdsSgst - settlement.netCashPayable.sgst)
    ),
    total: 0,
  };
  excessCashLedgerBalance.total = round2(
    excessCashLedgerBalance.igst +
      excessCashLedgerBalance.cgst +
      excessCashLedgerBalance.sgst
  );

  const regFyOptions = [cmpFyStart - 1, cmpFyStart, cmpFyStart + 1];

  return (
    <div className="space-y-6">
      {/* Top Toolbar */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {isRegularQuarterly
              ? 'Quarterly GST Return Dashboard (QRMP)'
              : 'GST Return Dashboard'}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
            <span className="font-medium text-slate-900 dark:text-slate-100">{shop.shopName}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{shop.gstin}</span>
            <span aria-hidden="true">·</span>
            <span>
              {shop.stateName} (Code {shop.stateCode})
            </span>
            <span aria-hidden="true">·</span>
            <span>Owner: {shop.ownerName}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Monthly vs Quarterly (QRMP) Mode Toggle */}
          <div
            role="group"
            aria-label="Regular Return Filing Frequency"
            className="inline-flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-700/70 rounded-lg"
          >
            <button
              type="button"
              onClick={() => handleRegularModeChange('monthly')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                regularReturnMode === 'monthly'
                  ? 'bg-white dark:bg-slate-800/90 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => handleRegularModeChange('quarterly')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                regularReturnMode === 'quarterly'
                  ? 'bg-white dark:bg-slate-800/90 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Quarterly (QRMP)
            </button>
          </div>

          {isRegularQuarterly ? (
            <>
              <div className="flex items-center gap-2 bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md px-3 py-1.5">
                <label
                  htmlFor="qrmp-fy-select"
                  className="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap"
                >
                  Fiscal Year
                </label>
                <select
                  id="qrmp-fy-select"
                  value={cmpFyStart}
                  onChange={(e) => setCmpFyStart(Number(e.target.value))}
                  className="text-xs font-mono font-medium text-slate-900 dark:text-slate-100 bg-transparent focus:outline-none cursor-pointer"
                >
                  {regFyOptions.map((fy) => {
                    const nextShort = String((fy + 1) % 100).padStart(2, '0');
                    return (
                      <option key={fy} value={fy}>
                        FY {fy}-{nextShort}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-700/70 rounded-lg">
                {QUARTER_OPTIONS.map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setCmpQuarter(q.id)}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      cmpQuarter === q.id
                        ? 'bg-white dark:bg-slate-800/90 text-slate-900 dark:text-slate-100 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {q.label}: {q.monthsLabel}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className="flex items-center gap-2 bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md px-3 py-1.5">
              <label
                htmlFor="dashboard-month-picker"
                className="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap"
              >
                Return Period
              </label>
              <input
                id="dashboard-month-picker"
                type="month"
                value={selectedMonth}
                onChange={(e) => e.target.value && onChangeMonth(e.target.value)}
                className="text-xs font-mono font-medium text-slate-900 dark:text-slate-100 bg-transparent focus:outline-none cursor-pointer"
              />
            </div>
          )}

          <FigureRoundOffControl id="dashboard-round-off-select" />

          <button
            type="button"
            onClick={() =>
              exportMonthlyGstr1Json(shop, activePeriodKey, summary)
            }
            title="Download GSTN GSTR-1 Offline Portal JSON (B2B, B2C & HSN)"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/50 border border-teal-300 dark:border-teal-800 rounded-md hover:bg-teal-100 dark:hover:bg-teal-900/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileDown className="w-3.5 h-3.5" />
            Export JSON (GSTR-1)
          </button>

          <button
            type="button"
            onClick={() =>
              exportMonthlyGstrCsv(
                shop,
                activePeriodKey,
                summary,
                {
                  cgst: draftTdsCgst,
                  sgst: draftTdsSgst,
                },
                activePeriodLabel
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileDown className="w-3.5 h-3.5" />
            Export CSV
          </button>

          <button
            type="button"
            onClick={() =>
              exportMonthlyGstrExcel(
                shop,
                activePeriodKey,
                summary,
                {
                  cgst: draftTdsCgst,
                  sgst: draftTdsSgst,
                },
                activePeriodLabel
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Export Excel
          </button>

          <button
            type="button"
            onClick={() =>
              exportMonthlyGstrPdf(
                shop,
                activePeriodKey,
                summary,
                {
                  cgst: draftTdsCgst,
                  sgst: draftTdsSgst,
                },
                activePeriodLabel
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export PDF
          </button>

          <button
            type="button"
            onClick={onGoToEntry}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 dark:bg-teal-600 rounded-md hover:bg-slate-800 dark:hover:bg-teal-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Record Entry
          </button>
        </div>
      </div>

      {/* Direct GST Portal Filing & Credentials Bar */}
      <GstPortalFilingBar
        shop={shop}
        periodKey={activePeriodKey}
        periodLabel={activePeriodLabel}
        feeRecord={feeRecords.find(
          (r) => r.shopId === shop.id && r.month === activePeriodKey
        )}
        onUpdateFilingRecord={(patch) =>
          onUpsertFeeRecord(shop.id, activePeriodKey, patch)
        }
        onGoToClients={onGoToClients}
      />

      {hasMoreInvoices && (onLoadMoreInvoices || onLoadAllInvoices) && (
        <div className="k9-surface px-4 py-3 border-amber-200 dark:border-amber-800/80 bg-amber-50/70 dark:bg-amber-950/35 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 text-xs">
          <div className="text-amber-950 dark:text-amber-100">
            <span className="font-semibold">Older cloud bills available:</span>{' '}
            Showing the latest {invoices.length} invoices synced live. Load older history if this return period has earlier bills.
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onLoadMoreInvoices && (
              <button
                type="button"
                disabled={loadingMoreInvoices}
                onClick={() => void onLoadMoreInvoices()}
                className="px-3 py-1.5 font-medium text-amber-900 dark:text-amber-100 bg-white dark:bg-slate-800 border border-amber-300 dark:border-amber-700 rounded-md hover:bg-amber-100/70 dark:hover:bg-slate-700 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                {loadingMoreInvoices ? 'Loading...' : 'Load Older (+500)'}
              </button>
            )}
            {onLoadAllInvoices && (
              <button
                type="button"
                disabled={loadingMoreInvoices}
                onClick={() => void onLoadAllInvoices()}
                className="px-3 py-1.5 font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-md disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                Load All History
              </button>
            )}
          </div>
        </div>
      )}

      {/* 4-Column Tax Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="k9-surface p-5 transition-colors hover:border-slate-300 dark:hover:border-slate-600">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total Output Tax (Sales)
          </div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums tracking-tight text-slate-900 dark:text-slate-100">
            {formatINR(gstr3b.table31a.totalTax)}
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Taxable: {formatINR(gstr3b.table31a.taxableValue)}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            CGST {formatINR(gstr3b.table31a.cgst)} · SGST {formatINR(gstr3b.table31a.sgst)} · IGST{' '}
            {formatINR(gstr3b.table31a.igst)}
          </div>
          {gstr3b.table31d.totalTax > 0 && (
            <div className="mt-1 text-xs font-mono tabular-nums text-amber-700 dark:text-amber-300">
              + RCM 3.1(d) Cash Tax: {formatINR(gstr3b.table31d.totalTax)}
            </div>
          )}
          {gstr3b.outwardRcm.taxableValue > 0 && (
            <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              Outward RCM: {formatINR(gstr3b.outwardRcm.taxableValue)} (buyer pays)
            </div>
          )}
        </div>

        <div className="k9-surface p-5 transition-colors hover:border-slate-300 dark:hover:border-slate-600">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total Eligible ITC (Purchases)
          </div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums tracking-tight text-emerald-700 dark:text-emerald-400">
            {formatINR(gstr3b.table4Itc.totalTax)}
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Purchases: {formatINR(gstr3b.table4Itc.taxableValue)}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            CGST {formatINR(gstr3b.table4Itc.cgst)} · SGST {formatINR(gstr3b.table4Itc.sgst)} · IGST{' '}
            {formatINR(gstr3b.table4Itc.igst)}
          </div>
          {gstr3b.table4ItcRcm.totalTax > 0 && (
            <div className="mt-1 text-xs font-mono tabular-nums text-teal-700 dark:text-teal-300">
              4(A)(3) RCM ITC: {formatINR(gstr3b.table4ItcRcm.totalTax)}
            </div>
          )}
        </div>

        <div className="k9-surface p-5 transition-colors hover:border-slate-300 dark:hover:border-slate-600">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Net GST Payable (Cash)
          </div>
          <div
            className={`mt-1.5 text-2xl font-bold font-mono tabular-nums tracking-tight ${
              netCashAfterTds.total > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {formatINR(netCashAfterTds.total)}
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-600 dark:text-slate-400">
            {netCashAfterTds.total > 0
              ? 'Payable on GST portal via Electronic Cash Ledger'
              : draftTdsTotal > 0 && settlement.netCashPayable.total > 0
                ? 'Nil Cash Payable · Settled by ITC & GST TDS (2%)'
                : 'Nil Cash Payable · Fully settled by ITC'}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            IGST {formatINR(netCashAfterTds.igst)} · CGST{' '}
            {formatINR(netCashAfterTds.cgst)} · SGST{' '}
            {formatINR(netCashAfterTds.sgst)}
          </div>
          {(settlement.rcmCashPayable?.total ?? 0) > 0 && (
            <div className="mt-1 text-xs font-mono tabular-nums text-amber-800 dark:text-amber-300">
              Mandatory RCM Cash 3.1(d): {formatINR(settlement.rcmCashPayable.total)}
            </div>
          )}
          {draftTdsTotal > 0 && (
            <div className="mt-1 text-xs font-mono tabular-nums text-sky-800 dark:text-sky-300">
              GST TDS (2%): -{formatINR(draftTdsTotal)} (Gross{' '}
              {formatINR(settlement.netCashPayable.total)})
            </div>
          )}
          {monthChallanTotals.total > 0 && (
            <div className="mt-1 text-xs font-mono tabular-nums text-teal-800 dark:text-teal-300">
              Cash Ledger (PMT-06): {formatINR(monthChallanTotals.total)} · Bal:{' '}
              {formatINR(netBalanceAfterCashAndTds.total)}
            </div>
          )}
        </div>

        <div className="k9-surface p-5 transition-colors hover:border-slate-300 dark:hover:border-slate-600">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Excess ITC Carried Forward
          </div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums tracking-tight text-slate-900 dark:text-slate-100">
            {formatINR(settlement.excessItcCarriedForward.total)}
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400">
            {salesB2B.length + salesB2C.length} Sales · {purchasesB2B.length} Purchases in{' '}
            <span className="font-mono">{activePeriodLabel}</span>
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            IGST {formatINR(settlement.excessItcCarriedForward.igst)} · CGST{' '}
            {formatINR(settlement.excessItcCarriedForward.cgst)} · SGST{' '}
            {formatINR(settlement.excessItcCarriedForward.sgst)}
          </div>
        </div>
      </div>

      {/* Empty State Banner for Period */}
      {!hasAnyMonthData ? (
        <div className="k9-surface p-8 text-center">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            No GST entries recorded for {activePeriodLabel}
          </h3>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5 max-w-lg mx-auto">
            Record Sales (B2B/B2C) or Purchase (B2B) invoices for {shop.shopName} in{' '}
            {activePeriodLabel} to populate GSTR-1 and GSTR-3B return tables automatically.
          </p>
          <button
            type="button"
            onClick={onGoToEntry}
            className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-slate-900 dark:bg-teal-600 rounded-md hover:bg-slate-800 dark:hover:bg-teal-500 transition-colors cursor-pointer"
          >
            Record First Invoice
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <>
          {/* Return View Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-700/70 rounded-lg">
              <button
                type="button"
                onClick={() => setReturnTab('gstr3b')}
                className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  returnTab === 'gstr3b'
                    ? 'bg-white dark:bg-slate-800/90 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {isRegularQuarterly
                  ? 'GSTR-3B Quarterly Summary (QRMP)'
                  : 'GSTR-3B Monthly Return Summary'}
              </button>
              <button
                type="button"
                onClick={() => setReturnTab('gstr1')}
                className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  returnTab === 'gstr1'
                    ? 'bg-white dark:bg-slate-800/90 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                GSTR-1 Outward Supplies ({salesB2B.length} B2B · {salesB2C.length} B2C)
              </button>
            </div>
          </div>

          {returnTab === 'gstr3b' ? (
            <div className="space-y-6">
              {/* GSTR-3B Table 3.1 & Table 4 */}
              <section className="k9-surface overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Table 3.1 &amp; Table 4 — Outward Taxable Supplies vs. Eligible ITC
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Summary values ready for GSTR-3B portal filing for period {activePeriodLabel}
                  </p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="px-4 py-2.5 text-left font-semibold">
                          Nature of Supplies
                        </th>
                        <th className="px-4 py-2.5 text-right font-semibold">
                          Total Taxable Value
                        </th>
                        <th className="px-4 py-2.5 text-right font-semibold">IGST</th>
                        <th className="px-4 py-2.5 text-right font-semibold">CGST</th>
                        <th className="px-4 py-2.5 text-right font-semibold">SGST / UTGST</th>
                        <th className="px-4 py-2.5 text-right font-semibold">Total Tax</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                        <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">
                          3.1(a) Outward Taxable Supplies (Forward Charge Sales)
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                          {formatINR(gstr3b.table31a.taxableValue)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {formatINR(gstr3b.table31a.igst)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {formatINR(gstr3b.table31a.cgst)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {formatINR(gstr3b.table31a.sgst)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                          {formatINR(gstr3b.table31a.totalTax)}
                        </td>
                      </tr>
                      {(gstr3b.table31d.taxableValue > 0 || gstr3b.table31d.totalTax > 0) && (
                        <tr className="bg-amber-50/50 dark:bg-amber-950/25 hover:bg-amber-50/80 dark:hover:bg-amber-950/40">
                          <td className="px-4 py-3 font-medium text-amber-900 dark:text-amber-200">
                            3.1(d) Inward Supplies Liable to Reverse Charge (RCM · Cash Only)
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                            {formatINR(gstr3b.table31d.taxableValue)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-amber-800 dark:text-amber-300">
                            {formatINR(gstr3b.table31d.igst)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-amber-800 dark:text-amber-300">
                            {formatINR(gstr3b.table31d.cgst)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-amber-800 dark:text-amber-300">
                            {formatINR(gstr3b.table31d.sgst)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-amber-800 dark:text-amber-300">
                            {formatINR(gstr3b.table31d.totalTax)}
                          </td>
                        </tr>
                      )}
                      {gstr3b.outwardRcm.taxableValue > 0 && (
                        <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                          <td className="px-4 py-3 font-medium text-slate-600 dark:text-slate-300">
                            Outward Sales under RCM (Tax Payable by Buyer · Excluded from 3.1(a))
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {formatINR(gstr3b.outwardRcm.taxableValue)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {formatINR(gstr3b.outwardRcm.igst)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {formatINR(gstr3b.outwardRcm.cgst)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {formatINR(gstr3b.outwardRcm.sgst)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {formatINR(gstr3b.outwardRcm.totalTax)}
                          </td>
                        </tr>
                      )}
                      {gstr3b.table4ItcRcm.totalTax > 0 ? (
                        <>
                          <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                            <td className="px-4 py-3 font-medium text-teal-800 dark:text-teal-300">
                              4(A)(3) Inward Supplies Liable to Reverse Charge ITC (Available After Cash Payment)
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                              {formatINR(gstr3b.table4ItcRcm.taxableValue)}
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums text-teal-700 dark:text-teal-400">
                              {formatINR(gstr3b.table4ItcRcm.igst)}
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums text-teal-700 dark:text-teal-400">
                              {formatINR(gstr3b.table4ItcRcm.cgst)}
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums text-teal-700 dark:text-teal-400">
                              {formatINR(gstr3b.table4ItcRcm.sgst)}
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-teal-700 dark:text-teal-400">
                              {formatINR(gstr3b.table4ItcRcm.totalTax)}
                            </td>
                          </tr>
                          <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                            <td className="px-4 py-3 font-medium text-emerald-800 dark:text-emerald-300">
                              4(A)(5) All Other Eligible ITC (Regular B2B Purchases)
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                              {formatINR(gstr3b.table4ItcOther.taxableValue)}
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                              {formatINR(gstr3b.table4ItcOther.igst)}
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                              {formatINR(gstr3b.table4ItcOther.cgst)}
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                              {formatINR(gstr3b.table4ItcOther.sgst)}
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                              {formatINR(gstr3b.table4ItcOther.totalTax)}
                            </td>
                          </tr>
                          <tr className="bg-slate-50 dark:bg-slate-800/60 font-semibold">
                            <td className="px-4 py-3 text-emerald-900 dark:text-emerald-200">
                              4(A) Total Eligible ITC Claimable
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                              {formatINR(gstr3b.table4Itc.taxableValue)}
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                              {formatINR(gstr3b.table4Itc.igst)}
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                              {formatINR(gstr3b.table4Itc.cgst)}
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                              {formatINR(gstr3b.table4Itc.sgst)}
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                              {formatINR(gstr3b.table4Itc.totalTax)}
                            </td>
                          </tr>
                        </>
                      ) : (
                        <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                          <td className="px-4 py-3 font-medium text-emerald-800 dark:text-emerald-300">
                            4(A)(5) Eligible Input Tax Credit (All Other ITC from B2B Purchases)
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {formatINR(gstr3b.table4Itc.taxableValue)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                            {formatINR(gstr3b.table4Itc.igst)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                            {formatINR(gstr3b.table4Itc.cgst)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                            {formatINR(gstr3b.table4Itc.sgst)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                            {formatINR(gstr3b.table4Itc.totalTax)}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* GSTR-3B Table 6.1 Payment of Tax */}
              <section className="k9-surface overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Table 6.1 — Payment of Tax (Rule 88A ITC Cross-Utilization)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    IGST credit is utilized first against IGST, CGST, and SGST before CGST/SGST credits
                  </p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="px-4 py-2.5 text-left font-semibold">Tax Head</th>
                        <th className="px-4 py-2.5 text-right font-semibold">
                          Output Tax Payable
                        </th>
                        <th className="px-4 py-2.5 text-right font-semibold">
                          Paid via IGST ITC
                        </th>
                        <th className="px-4 py-2.5 text-right font-semibold">
                          Paid via CGST ITC
                        </th>
                        <th className="px-4 py-2.5 text-right font-semibold">
                          Paid via SGST ITC
                        </th>
                        <th className="px-4 py-2.5 text-right font-semibold">
                          Net Cash Payable
                        </th>
                        <th className="px-4 py-2.5 text-right font-semibold">
                          Excess ITC C/F
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                        <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">IGST</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {formatINR(settlement.outputIgst)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                          {formatINR(settlement.paidIgstWithIgst)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                          {formatINR(settlement.paidIgstWithCgst)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                          {formatINR(settlement.paidIgstWithSgst)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-amber-700 dark:text-amber-400">
                          {formatINR(settlement.netCashPayable.igst)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                          {formatINR(settlement.excessItcCarriedForward.igst)}
                        </td>
                      </tr>
                      <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                        <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">CGST</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {formatINR(settlement.outputCgst)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                          {formatINR(settlement.paidCgstWithIgst)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                          {formatINR(settlement.paidCgstWithCgst)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-400">
                          —
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-amber-700 dark:text-amber-400">
                          {formatINR(settlement.netCashPayable.cgst)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                          {formatINR(settlement.excessItcCarriedForward.cgst)}
                        </td>
                      </tr>
                      <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                        <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">SGST</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {formatINR(settlement.outputSgst)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                          {formatINR(settlement.paidSgstWithIgst)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-400">
                          —
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                          {formatINR(settlement.paidSgstWithSgst)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-amber-700 dark:text-amber-400">
                          {formatINR(settlement.netCashPayable.sgst)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                          {formatINR(settlement.excessItcCarriedForward.sgst)}
                        </td>
                      </tr>
                      <tr className="bg-slate-50 dark:bg-slate-800/60 font-semibold">
                        <td className="px-4 py-3 text-slate-900 dark:text-slate-100">TOTAL</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                          {formatINR(settlement.outputTotal)}
                        </td>
                        <td
                          colSpan={3}
                          className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400"
                        >
                          Total ITC Set-Off: {formatINR(settlement.totalPaidThroughItc.total)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-amber-800 dark:text-amber-300">
                          {formatINR(settlement.netCashPayable.total)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                          {formatINR(settlement.excessItcCarriedForward.total)}
                        </td>
                      </tr>
                      {(settlement.rcmCashPayable?.total ?? 0) > 0 && (
                        <tr className="bg-amber-50/70 dark:bg-amber-950/35 font-medium text-amber-950 dark:text-amber-100">
                          <td colSpan={5} className="px-4 py-2.5">
                            Includes Table 3.1(d) Mandatory RCM Cash (100% Cash · Cannot use ITC)
                            <span className="ml-2 text-[11px] font-mono text-amber-800 dark:text-amber-300">
                              (IGST {formatINR(settlement.rcmCashPayable.igst)} · CGST{' '}
                              {formatINR(settlement.rcmCashPayable.cgst)} · SGST{' '}
                              {formatINR(settlement.rcmCashPayable.sgst)})
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-amber-800 dark:text-amber-300">
                            {formatINR(settlement.rcmCashPayable.total)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            Reg Cash: {formatINR(settlement.regularNetCashPayable?.total ?? 0)}
                          </td>
                        </tr>
                      )}
                      {(settlement.rcmCashPayable?.total ?? 0) > 0 && (
                        <tr className="bg-amber-50/70 dark:bg-amber-950/35 font-medium text-amber-950 dark:text-amber-100">
                          <td colSpan={5} className="px-4 py-2.5">
                            Includes Table 3.1(d) Mandatory RCM Cash (100% Cash · Cannot use ITC)
                            <span className="ml-2 text-[11px] font-mono text-amber-800 dark:text-amber-300">
                              (IGST {formatINR(settlement.rcmCashPayable.igst)} · CGST{' '}
                              {formatINR(settlement.rcmCashPayable.cgst)} · SGST{' '}
                              {formatINR(settlement.rcmCashPayable.sgst)})
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-amber-800 dark:text-amber-300">
                            {formatINR(settlement.rcmCashPayable.total)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            Reg Cash: {formatINR(settlement.regularNetCashPayable?.total ?? 0)}
                          </td>
                        </tr>
                      )}
                      {draftTdsTotal > 0 && (
                        <tr className="bg-sky-50/70 dark:bg-sky-950/35 font-medium text-sky-950 dark:text-sky-100">
                          <td colSpan={5} className="px-4 py-2.5">
                            Less: GST TDS Credit Received (2%)
                            <span className="ml-2 text-[11px] font-mono text-sky-800 dark:text-sky-300">
                              (CGST {formatINR(draftTdsCgst)} + SGST {formatINR(draftTdsSgst)})
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-sky-900 dark:text-sky-200">
                            -{formatINR(draftTdsTotal)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-sky-900 dark:text-sky-200">
                            After TDS: {formatINR(netCashAfterTds.total)}
                          </td>
                        </tr>
                      )}
                      {monthChallanTotals.total > 0 && (
                        <tr className="bg-teal-50/70 dark:bg-teal-950/45 font-medium text-teal-900 dark:text-teal-200">
                          <td colSpan={5} className="px-4 py-2.5">
                            Less: PMT-06 Electronic Cash Ledger Credits ({monthChallans.length}{' '}
                            {monthChallans.length === 1 ? 'Challan' : 'Challans'})
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            -{formatINR(monthChallanTotals.total)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            Bal: {formatINR(netBalanceAfterCashAndTds.total)}
                          </td>
                        </tr>
                      )}
                      {(draftTdsTotal > 0 || monthChallanTotals.total > 0) && (
                        <tr className="bg-slate-900 dark:bg-[#071224] text-white font-semibold">
                          <td colSpan={5} className="px-4 py-3">
                            Final Net Cash Payable (After Cash Ledger &amp; GST TDS)
                            <span className="ml-2 text-[11px] font-mono font-normal text-slate-300">
                              IGST {formatINR(netBalanceAfterCashAndTds.igst)} · CGST{' '}
                              {formatINR(netBalanceAfterCashAndTds.cgst)} · SGST{' '}
                              {formatINR(netBalanceAfterCashAndTds.sgst)}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-amber-300">
                            {formatINR(netBalanceAfterCashAndTds.total)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-300">
                            {excessCashLedgerBalance.total > 0
                              ? `Cash Bal: ${formatINR(excessCashLedgerBalance.total)}`
                              : '—'}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Electronic Cash Ledger — Optional GST TDS Credit Received (2%) */}
              <section className="k9-surface p-5">
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 pb-3.5 border-b border-slate-200 dark:border-slate-800">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Electronic Cash Ledger — GST TDS Credit Received (2%)
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Optional for Government Contractors. Any 2% TDS (CGST + SGST) deducted by
                      government departments is automatically subtracted from Net Cash Payable.
                    </p>
                  </div>
                  {draftTdsTotal > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setTdsCgstInput('');
                        setTdsSgstInput('');
                        commitTdsCredit(0, 0);
                      }}
                      className="self-start px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Clear TDS
                    </button>
                  )}
                </div>

                <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 items-end">
                  <div>
                    <label
                      htmlFor="tds-cgst-input"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      CGST TDS (₹)
                    </label>
                    <input
                      id="tds-cgst-input"
                      type="number"
                      min="0"
                      step="0.01"
                      inputMode="decimal"
                      placeholder="0.00"
                      value={tdsCgstInput}
                      onChange={(e) => setTdsCgstInput(e.target.value)}
                      onBlur={() => commitTdsCredit(draftTdsCgst, draftTdsSgst)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          commitTdsCredit(draftTdsCgst, draftTdsSgst);
                        }
                      }}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-500"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="tds-sgst-input"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      SGST TDS (₹)
                    </label>
                    <input
                      id="tds-sgst-input"
                      type="number"
                      min="0"
                      step="0.01"
                      inputMode="decimal"
                      placeholder="0.00"
                      value={tdsSgstInput}
                      onChange={(e) => setTdsSgstInput(e.target.value)}
                      onBlur={() => commitTdsCredit(draftTdsCgst, draftTdsSgst)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          commitTdsCredit(draftTdsCgst, draftTdsSgst);
                        }
                      }}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-500"
                    />
                  </div>

                  <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-md px-3.5 py-2">
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Total GST TDS Credit (2%)
                    </div>
                    <div className="text-base font-bold font-mono tabular-nums text-sky-800 dark:text-sky-300 mt-0.5">
                      {formatINR(draftTdsTotal)}
                    </div>
                  </div>

                  <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-md px-3.5 py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                        {monthChallanTotals.total > 0
                          ? 'Net Cash Payable (After TDS & PMT-06)'
                          : 'Net Cash Payable (After TDS)'}
                      </div>
                      <div
                        className={`text-base font-bold font-mono tabular-nums mt-0.5 ${
                          netBalanceAfterCashAndTds.total > 0
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {formatINR(netBalanceAfterCashAndTds.total)}
                      </div>
                    </div>
                    {tdsHasUnsavedChanges && (
                      <button
                        type="button"
                        onClick={() => commitTdsCredit(draftTdsCgst, draftTdsSgst)}
                        className="px-2.5 py-1.5 text-xs font-semibold text-white bg-slate-900 dark:bg-teal-600 hover:bg-slate-800 dark:hover:bg-teal-500 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Save
                      </button>
                    )}
                  </div>
                </div>
              </section>

              {isRegularQuarterly && qrmpSummary && (
                <section className="k9-surface overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        QRMP Month-by-Month Tax Breakdown — {qrmpSummary.quarterLabel}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Review Month 1 &amp; Month 2 cash estimates for monthly PMT-06 challan deposits, combined into your Quarterly GSTR-3B
                      </p>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                        <tr>
                          <th className="px-4 py-2.5 text-left font-semibold">Month</th>
                          <th className="px-4 py-2.5 text-right font-semibold">Bills</th>
                          <th className="px-4 py-2.5 text-right font-semibold">Taxable Sales</th>
                          <th className="px-4 py-2.5 text-right font-semibold">Output Tax</th>
                          <th className="px-4 py-2.5 text-right font-semibold">Eligible ITC</th>
                          <th className="px-4 py-2.5 text-right font-semibold">Est. Cash Payable</th>
                          <th className="px-4 py-2.5 text-right font-semibold">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {qrmpSummary.monthlyBreakdown.map((mRow, idx) => (
                          <tr key={mRow.month} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                            <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                              <span className="font-mono text-slate-500 dark:text-slate-400 mr-2">
                                M{idx + 1}
                              </span>
                              {mRow.monthLabel}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                              {mRow.salesCount}S · {mRow.purchaseCount}P
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              {formatINR(mRow.taxableSales)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              {formatINR(mRow.outputTax)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                              {formatINR(mRow.eligibleItc)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-amber-700 dark:text-amber-400">
                              {formatINR(mRow.netCashPayable)}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  onChangeMonth(mRow.month);
                                  handleRegularModeChange('monthly');
                                }}
                                className="px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap"
                              >
                                Inspect Month
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {monthChallans.length > 0 && (
                <section className="k9-surface overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <div>
                      <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Electronic Cash Ledger Credits (PMT-06 Challans) — {activePeriodLabel}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Imported GST challans deposited toward GSTR-3B cash liability
                      </p>
                    </div>
                    <span className="text-xs font-mono font-semibold text-teal-800 dark:text-teal-300">
                      Total Deposited: {formatINR(monthChallanTotals.total)}
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                        <tr>
                          <th className="px-4 py-2.5 text-left font-semibold">Date</th>
                          <th className="px-4 py-2.5 text-left font-semibold">CPIN / Challan No</th>
                          <th className="px-4 py-2.5 text-right font-semibold">IGST</th>
                          <th className="px-4 py-2.5 text-right font-semibold">CGST</th>
                          <th className="px-4 py-2.5 text-right font-semibold">SGST</th>
                          <th className="px-4 py-2.5 text-right font-semibold">Total Cash Credit</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {monthChallans.map((c) => (
                          <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                            <td className="px-4 py-2.5 font-mono tabular-nums whitespace-nowrap">
                              {c.date}
                            </td>
                            <td className="px-4 py-2.5 font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                              {c.challanNo}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              {formatINR(c.igst)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              {formatINR(c.cgst)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              {formatINR(c.sgst)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-teal-800 dark:text-teal-300">
                              {formatINR(c.totalAmount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {/* GSTR-3B Table 3.2 if inter-state B2C exists */}
              {gstr3b.table32Rows.length > 0 && (
                <section className="k9-surface overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Table 3.2 — Inter-State Supplies to Unregistered Persons (B2C)
                    </h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                        <tr>
                          <th className="px-4 py-2.5 text-left font-semibold">
                            Place of Supply (State/UT)
                          </th>
                          <th className="px-4 py-2.5 text-right font-semibold">
                            Total Taxable Value
                          </th>
                          <th className="px-4 py-2.5 text-right font-semibold">
                            Amount of IGST
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {gstr3b.table32Rows.map((row) => (
                          <tr key={row.stateCode}>
                            <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                              {row.stateCode} — {row.stateName}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              {formatINR(row.taxableValue)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              {formatINR(row.igst)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}
            </div>
          ) : (
            <div className="space-y-6">
              {/* GSTR-1 Table 4A B2B */}
              <section className="k9-surface overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      GSTR-1 Table 4A/4B — B2B Outward Supplies (Registered Buyers)
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Regular B2B tax invoices issued to GST-registered parties (Credit/Debit notes in Table 9B below)
                    </p>
                  </div>
                  <span className="text-xs font-mono text-slate-600 dark:text-slate-400">
                    {gstr1.b2bInvoices.length} Invoices
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="px-4 py-2.5 text-left font-semibold">Date</th>
                        <th className="px-4 py-2.5 text-left font-semibold">Invoice No</th>
                        <th className="px-4 py-2.5 text-left font-semibold">Receiver</th>
                        <th className="px-4 py-2.5 text-left font-semibold">POS</th>
                        <th className="px-4 py-2.5 text-right font-semibold">Rate</th>
                        <th className="px-4 py-2.5 text-right font-semibold">Taxable</th>
                        <th className="px-4 py-2.5 text-right font-semibold">IGST</th>
                        <th className="px-4 py-2.5 text-right font-semibold">CGST</th>
                        <th className="px-4 py-2.5 text-right font-semibold">SGST</th>
                        <th className="px-4 py-2.5 text-right font-semibold">Total</th>
                        <th className="px-4 py-2.5 text-right font-semibold">Invoice</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {gstr1.b2bInvoices.length === 0 ? (
                        <tr>
                          <td colSpan={11} className="px-4 py-6 text-center text-slate-500 dark:text-slate-400">
                            No regular B2B Sales invoices recorded in {activePeriodLabel}.
                          </td>
                        </tr>
                      ) : (
                        <>
                          {gstr1.b2bInvoices.map((inv) => {
                            const rateBuckets = getInvoiceRateBuckets(inv);
                            return rateBuckets.map((slab, slabIdx) => (
                              <tr
                                key={`${inv.id}-${slab.gstRate}`}
                                className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50"
                              >
                                {slabIdx === 0 && (
                                  <>
                                    <td
                                      rowSpan={rateBuckets.length}
                                      className="px-4 py-2.5 font-mono tabular-nums whitespace-nowrap align-top"
                                    >
                                      {inv.date}
                                    </td>
                                    <td
                                      rowSpan={rateBuckets.length}
                                      className="px-4 py-2.5 font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap align-top"
                                    >
                                      <div>{inv.invoiceNo}</div>
                                      {inv.isReverseCharge && (
                                        <span className="mt-1 inline-block px-1.5 py-0.5 text-[10px] font-sans font-semibold rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
                                          RCM (Buyer Pays)
                                        </span>
                                      )}
                                    </td>
                                    <td
                                      rowSpan={rateBuckets.length}
                                      className="px-4 py-2.5 align-top"
                                    >
                                      <div className="font-medium text-slate-900 dark:text-slate-100">
                                        {inv.partyName}
                                      </div>
                                      <div className="font-mono text-slate-500 dark:text-slate-400">
                                        {inv.partyGstin}
                                      </div>
                                    </td>
                                    <td
                                      rowSpan={rateBuckets.length}
                                      className="px-4 py-2.5 whitespace-nowrap align-top"
                                    >
                                      {inv.partyStateCode}-{inv.partyStateName}
                                    </td>
                                  </>
                                )}
                                <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                                  {slab.gstRate}%
                                </td>
                                <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                                  {formatINR(slab.taxableValue)}
                                </td>
                                <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                                  {formatINR(slab.igst)}
                                </td>
                                <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                                  {formatINR(slab.cgst)}
                                </td>
                                <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                                  {formatINR(slab.sgst)}
                                </td>
                                {slabIdx === 0 && (
                                  <>
                                    <td
                                      rowSpan={rateBuckets.length}
                                      className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 align-top"
                                    >
                                      {formatINR(inv.totalAmount)}
                                    </td>
                                    <td
                                      rowSpan={rateBuckets.length}
                                      className="px-4 py-2.5 text-right align-top"
                                    >
                                      <button
                                        type="button"
                                        onClick={() => onPreviewInvoice(inv)}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer whitespace-nowrap"
                                      >
                                        <Printer className="w-3 h-3" />
                                        Print
                                      </button>
                                    </td>
                                  </>
                                )}
                              </tr>
                            ));
                          })}
                          <tr className="bg-slate-50 dark:bg-slate-800/60 font-semibold">
                            <td colSpan={5} className="px-4 py-2.5 text-slate-900 dark:text-slate-100">
                              Total B2B Outward Supplies (Table 4A)
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              {formatINR(gstr1.b2bTotals.taxableValue)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              {formatINR(gstr1.b2bTotals.igst)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              {formatINR(gstr1.b2bTotals.cgst)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              {formatINR(gstr1.b2bTotals.sgst)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                              {formatINR(gstr1.b2bTotals.totalAmount)}
                            </td>
                            <td />
                          </tr>
                        </>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* GSTR-1 Table 9B Credit / Debit Notes (CDNR & CDNUR) */}
              {(gstr1.cdnrNotes.length > 0 || gstr1.cdnurNotes.length > 0) && (
                <section className="k9-surface overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <div>
                      <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        GSTR-1 Table 9B — Credit &amp; Debit Notes (CDNR / CDNUR)
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        B2B registered notes (CDNR) &amp; Inter-State B2CL &gt; ₹2.5L notes (CDNUR). Credit Notes reduce outward tax; Debit Notes add outward tax.
                      </p>
                    </div>
                    <span className="text-xs font-mono text-slate-600 dark:text-slate-400">
                      {gstr1.cdnrNotes.length + gstr1.cdnurNotes.length} Notes
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                        <tr>
                          <th className="px-4 py-2.5 text-left font-semibold">Date</th>
                          <th className="px-4 py-2.5 text-left font-semibold">Note No / Type</th>
                          <th className="px-4 py-2.5 text-left font-semibold">Receiver &amp; Orig. Inv</th>
                          <th className="px-4 py-2.5 text-left font-semibold">POS</th>
                          <th className="px-4 py-2.5 text-right font-semibold">Rate</th>
                          <th className="px-4 py-2.5 text-right font-semibold">Taxable</th>
                          <th className="px-4 py-2.5 text-right font-semibold">IGST</th>
                          <th className="px-4 py-2.5 text-right font-semibold">CGST</th>
                          <th className="px-4 py-2.5 text-right font-semibold">SGST</th>
                          <th className="px-4 py-2.5 text-right font-semibold">Note Total</th>
                          <th className="px-4 py-2.5 text-right font-semibold">View</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {[...gstr1.cdnrNotes, ...gstr1.cdnurNotes].map((inv) => {
                          const sign = getInvoiceSign(inv);
                          const docType = getInvoiceDocumentType(inv);
                          const isCr = docType === 'CREDIT_NOTE';
                          const tableTag = inv.partyGstin ? 'CDNR' : 'CDNUR';
                          const rateBuckets = getInvoiceRateBuckets(inv);
                          return rateBuckets.map((slab, slabIdx) => (
                            <tr
                              key={`${inv.id}-${slab.gstRate}`}
                              className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50"
                            >
                              {slabIdx === 0 && (
                                <>
                                  <td
                                    rowSpan={rateBuckets.length}
                                    className="px-4 py-2.5 font-mono tabular-nums whitespace-nowrap align-top"
                                  >
                                    {inv.date}
                                  </td>
                                  <td
                                    rowSpan={rateBuckets.length}
                                    className="px-4 py-2.5 font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap align-top"
                                  >
                                    <div>{inv.invoiceNo}</div>
                                    <div className="mt-1 flex flex-wrap gap-1">
                                      <span
                                        className={`px-1.5 py-0.5 text-[10px] font-sans font-semibold rounded border ${
                                          isCr
                                            ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                                            : 'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800'
                                        }`}
                                      >
                                        {isCr ? 'CR NOTE' : 'DR NOTE'} · {tableTag}
                                      </span>
                                      {inv.isReverseCharge && (
                                        <span className="px-1.5 py-0.5 text-[10px] font-sans font-semibold rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
                                          RCM
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                  <td
                                    rowSpan={rateBuckets.length}
                                    className="px-4 py-2.5 align-top"
                                  >
                                    <div className="font-medium text-slate-900 dark:text-slate-100">
                                      {inv.partyName}
                                    </div>
                                    <div className="font-mono text-slate-500 dark:text-slate-400">
                                      {inv.partyGstin || 'Unregistered (B2CL)'}
                                    </div>
                                    {inv.originalInvoiceNo && (
                                      <div className="text-[11px] font-mono text-slate-600 dark:text-slate-300 mt-0.5">
                                        Orig: {inv.originalInvoiceNo}
                                        {inv.originalInvoiceDate ? ` (${inv.originalInvoiceDate})` : ''}
                                      </div>
                                    )}
                                    {inv.noteReason && (
                                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                        {inv.noteReason}
                                      </div>
                                    )}
                                  </td>
                                  <td
                                    rowSpan={rateBuckets.length}
                                    className="px-4 py-2.5 whitespace-nowrap align-top"
                                  >
                                    {inv.partyStateCode}-{inv.partyStateName}
                                  </td>
                                </>
                              )}
                              <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                                {slab.gstRate}%
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                                {formatINR(sign * slab.taxableValue)}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                                {formatINR(sign * slab.igst)}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                                {formatINR(sign * slab.cgst)}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                                {formatINR(sign * slab.sgst)}
                              </td>
                              {slabIdx === 0 && (
                                <>
                                  <td
                                    rowSpan={rateBuckets.length}
                                    className={`px-4 py-2.5 text-right font-mono tabular-nums font-semibold align-top ${
                                      isCr
                                        ? 'text-rose-700 dark:text-rose-300'
                                        : 'text-sky-700 dark:text-sky-300'
                                    }`}
                                  >
                                    {formatINR(sign * inv.totalAmount)}
                                  </td>
                                  <td
                                    rowSpan={rateBuckets.length}
                                    className="px-4 py-2.5 text-right align-top"
                                  >
                                    <button
                                      type="button"
                                      onClick={() => onPreviewInvoice(inv)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer whitespace-nowrap"
                                    >
                                      <Printer className="w-3 h-3" />
                                      Print
                                    </button>
                                  </td>
                                </>
                              )}
                            </tr>
                          ));
                        })}
                        <tr className="bg-slate-50 dark:bg-slate-800/60 font-semibold">
                          <td colSpan={5} className="px-4 py-2.5 text-slate-900 dark:text-slate-100">
                            Net Effect of Credit / Debit Notes (Table 9B)
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {formatINR(round2(gstr1.cdnrTotals.taxableValue + gstr1.cdnurTotals.taxableValue))}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {formatINR(round2(gstr1.cdnrTotals.igst + gstr1.cdnurTotals.igst))}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {formatINR(round2(gstr1.cdnrTotals.cgst + gstr1.cdnurTotals.cgst))}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {formatINR(round2(gstr1.cdnrTotals.sgst + gstr1.cdnurTotals.sgst))}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                            {formatINR(round2(gstr1.cdnrTotals.totalAmount + gstr1.cdnurTotals.totalAmount))}
                          </td>
                          <td />
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {/* GSTR-1 Table 7 B2C */}
              <section className="k9-surface overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      GSTR-1 Table 7 — B2C (Others) State &amp; Rate-Wise Summary
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Consolidated unregistered retail sales grouped by Place of Supply and GST rate
                    </p>
                  </div>
                  <span className="text-xs font-mono text-slate-600 dark:text-slate-400">
                    {salesB2C.length} Invoices
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="px-4 py-2.5 text-left font-semibold">
                          Place of Supply
                        </th>
                        <th className="px-4 py-2.5 text-left font-semibold">Supply Type</th>
                        <th className="px-4 py-2.5 text-right font-semibold">GST Rate</th>
                        <th className="px-4 py-2.5 text-right font-semibold">Bills</th>
                        <th className="px-4 py-2.5 text-right font-semibold">Taxable</th>
                        <th className="px-4 py-2.5 text-right font-semibold">IGST</th>
                        <th className="px-4 py-2.5 text-right font-semibold">CGST</th>
                        <th className="px-4 py-2.5 text-right font-semibold">SGST</th>
                        <th className="px-4 py-2.5 text-right font-semibold">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {gstr1.b2cOthersRows.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="px-4 py-6 text-center text-slate-500 dark:text-slate-400">
                            No B2C Sales recorded in {activePeriodLabel}.
                          </td>
                        </tr>
                      ) : (
                        <>
                          {gstr1.b2cOthersRows.map((row) => (
                            <tr
                              key={`${row.stateCode}-${row.gstRate}`}
                              className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50"
                            >
                              <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                                {row.stateCode} — {row.stateName}
                              </td>
                              <td className="px-4 py-2.5 text-slate-600 dark:text-slate-400">{row.supplyType}</td>
                              <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                                {row.gstRate}%
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                                {row.invoiceCount}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                                {formatINR(row.taxableValue)}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                                {formatINR(row.igst)}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                                {formatINR(row.cgst)}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                                {formatINR(row.sgst)}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                                {formatINR(row.totalAmount)}
                              </td>
                            </tr>
                          ))}
                          <tr className="bg-slate-50 dark:bg-slate-800/60 font-semibold">
                            <td colSpan={4} className="px-4 py-2.5 text-slate-900 dark:text-slate-100">
                              Total B2C Outward Supplies
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              {formatINR(gstr1.b2cTotals.taxableValue)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              {formatINR(gstr1.b2cTotals.igst)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              {formatINR(gstr1.b2cTotals.cgst)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              {formatINR(gstr1.b2cTotals.sgst)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                              {formatINR(gstr1.b2cTotals.totalAmount)}
                            </td>
                          </tr>
                        </>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* GSTR-1 Table 12 HSN Summary */}
              {gstr1.hsnRows.length > 0 && (
                <section className="k9-surface overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        GSTR-1 Table 12 — HSN-Wise Summary of Outward Supplies
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Includes GSTN UQC unit codes &amp; total quantities for GST portal filing
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        exportMonthlyGstr1Json(shop, activePeriodKey, summary)
                      }
                      className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/50 border border-teal-300 dark:border-teal-800 rounded-md hover:bg-teal-100 dark:hover:bg-teal-900/60 cursor-pointer whitespace-nowrap"
                    >
                      <FileDown className="w-3.5 h-3.5" />
                      Download GSTR-1 JSON
                    </button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                        <tr>
                          <th className="px-4 py-2.5 text-left font-semibold">HSN / SAC</th>
                          <th className="px-4 py-2.5 text-left font-semibold">Description</th>
                          <th className="px-4 py-2.5 text-center font-semibold">UQC</th>
                          <th className="px-4 py-2.5 text-right font-semibold">Total Qty</th>
                          <th className="px-4 py-2.5 text-right font-semibold">Rate</th>
                          <th className="px-4 py-2.5 text-right font-semibold">Taxable</th>
                          <th className="px-4 py-2.5 text-right font-semibold">IGST</th>
                          <th className="px-4 py-2.5 text-right font-semibold">CGST</th>
                          <th className="px-4 py-2.5 text-right font-semibold">SGST</th>
                          <th className="px-4 py-2.5 text-right font-semibold">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {gstr1.hsnRows.map((row) => (
                          <tr key={`${row.hsnCode}-${row.uqc}-${row.gstRate}`}>
                            <td className="px-4 py-2.5 font-mono font-medium text-slate-900 dark:text-slate-100">
                              {row.hsnCode}
                            </td>
                            <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">{row.description}</td>
                            <td className="px-4 py-2.5 text-center font-mono text-slate-600 dark:text-slate-400">
                              {row.uqc}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                              {row.totalQty}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              {row.gstRate}%
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              {formatINR(row.taxableValue)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              {formatINR(row.igst)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              {formatINR(row.cgst)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              {formatINR(row.sgst)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">
                              {formatINR(row.totalAmount)}
                            </td>
                          </tr>
                        ))}
                        <tr className="bg-slate-50 dark:bg-slate-800/60 font-semibold">
                          <td colSpan={3} className="px-4 py-2.5 text-slate-900 dark:text-slate-100">
                            Total HSN Outward Supplies
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                            {round2(gstr1.hsnRows.reduce((s, r) => s + r.totalQty, 0))}
                          </td>
                          <td />
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {formatINR(gstr1.overallOutwardTotals.taxableValue)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {formatINR(gstr1.overallOutwardTotals.igst)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {formatINR(gstr1.overallOutwardTotals.cgst)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {formatINR(gstr1.overallOutwardTotals.sgst)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                            {formatINR(gstr1.overallOutwardTotals.totalAmount)}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </section>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
