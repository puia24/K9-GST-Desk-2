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
  exportMonthlyGstrCsv,
  exportMonthlyGstrExcel,
  exportMonthlyGstrPdf,
  exportQuarterlyCmp08Excel,
  exportQuarterlyCmp08Pdf,
} from '../utils/exports';
import {
  computeMonthlyReturns,
  computeQuarterlyCmp08,
  getFiscalQuarterFromMonth,
  getInvoiceRateBuckets,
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
  onGoToEntry: () => void;
  onGoToClients: () => void;
  onPreviewInvoice: (invoice: GstInvoice) => void;
}

const QUARTER_OPTIONS: { id: Cmp08Quarter; label: string; monthsLabel: string }[] = [
  { id: 'Q1', label: 'Q1', monthsLabel: 'Apr-Jun' },
  { id: 'Q2', label: 'Q2', monthsLabel: 'Jul-Sep' },
  { id: 'Q3', label: 'Q3', monthsLabel: 'Oct-Dec' },
  { id: 'Q4', label: 'Q4', monthsLabel: 'Jan-Mar' },
];

export function DashboardReturnsView({
  shop,
  invoices,
  challans,
  feeRecords,
  selectedMonth,
  onChangeMonth,
  onUpsertFeeRecord,
  onGoToEntry,
  onGoToClients,
  onPreviewInvoice,
}: DashboardReturnsViewProps) {
  const [returnTab, setReturnTab] = useState<'gstr3b' | 'gstr1'>('gstr3b');

  const initialPeriod = getFiscalQuarterFromMonth(selectedMonth);
  const [cmpQuarter, setCmpQuarter] = useState<Cmp08Quarter>(initialPeriod.quarter);
  const [cmpFyStart, setCmpFyStart] = useState<number>(initialPeriod.fiscalYearStart);

  useEffect(() => {
    const derived = getFiscalQuarterFromMonth(selectedMonth);
    setCmpQuarter(derived.quarter);
    setCmpFyStart(derived.fiscalYearStart);
  }, [selectedMonth]);

  const activeMonthFeeRecord = useMemo(
    () =>
      shop
        ? feeRecords.find((r) => r.shopId === shop.id && r.month === selectedMonth)
        : undefined,
    [feeRecords, shop, selectedMonth]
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
  }, [shop?.id, selectedMonth, persistedTdsCgst, persistedTdsSgst]);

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
    onUpsertFeeRecord(shop.id, selectedMonth, {
      tdsCgst: cleanCgst,
      tdsSgst: cleanSgst,
    });
  };

  const shopInvoices = useMemo(
    () => (shop ? invoices.filter((i) => i.shopId === shop.id) : []),
    [invoices, shop]
  );

  const shopChallans = useMemo(
    () => (shop ? challans.filter((c) => c.shopId === shop.id) : []),
    [challans, shop]
  );

  const monthChallans = useMemo(
    () =>
      shopChallans
        .filter((c) => c.date.startsWith(selectedMonth))
        .sort((a, b) => a.date.localeCompare(b.date)),
    [shopChallans, selectedMonth]
  );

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

  const summary = useMemo(() => {
    if (!shop) return null;
    return computeMonthlyReturns(shop, shopInvoices, selectedMonth);
  }, [shop, shopInvoices, selectedMonth]);

  const cmp08Summary = useMemo(() => {
    if (!shop || shop.registrationType !== 'COMPOSITION') return null;
    return computeQuarterlyCmp08(shop, shopInvoices, cmpFyStart, cmpQuarter);
  }, [shop, shopInvoices, cmpFyStart, cmpQuarter]);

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
        <h2 className="text-lg font-semibold text-slate-900">
          No Client Shop Selected
        </h2>
        <p className="text-sm text-slate-600 mt-2">
          Add or select a client shop to prepare GST returns.
        </p>
        <button
          type="button"
          onClick={onGoToClients}
          className="mt-5 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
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
        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4 pb-5 border-b border-slate-200">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Quarterly CMP-08 Return Summary
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
              <span className="font-medium text-slate-900">{shop.shopName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{shop.gstin}</span>
              <span aria-hidden="true">·</span>
              <span>
                {shop.stateName} (Code {shop.stateCode})
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-teal-800">Composition Scheme (1%)</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2 bg-white border border-slate-300 rounded-md px-3 py-1.5">
              <label
                htmlFor="cmp08-fy-select"
                className="text-xs font-medium text-slate-500 whitespace-nowrap"
              >
                Fiscal Year
              </label>
              <select
                id="cmp08-fy-select"
                value={cmpFyStart}
                onChange={(e) => setCmpFyStart(Number(e.target.value))}
                className="text-xs font-mono font-medium text-slate-900 bg-transparent focus:outline-none cursor-pointer"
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

            <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
              {QUARTER_OPTIONS.map((q) => (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setCmpQuarter(q.id)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    cmpQuarter === q.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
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
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
          <div className="k9-surface p-5 transition-colors hover:border-slate-300">
            <div className="text-xs font-medium text-slate-500">
              Total Quarterly Sales Turnover
            </div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums tracking-tight text-slate-900">
              {formatINR(cmp08Summary.totalTurnover)}
            </div>
            <div className="mt-3 pt-2.5 border-t border-slate-100 text-xs text-slate-500">
              {cmp08Summary.salesInvoices.length}{' '}
              {cmp08Summary.salesInvoices.length === 1 ? 'Bill of Supply' : 'Bills of Supply'} in{' '}
              {cmp08Summary.quarter}
            </div>
          </div>

          <div className="k9-surface p-5 transition-colors hover:border-slate-300">
            <div className="text-xs font-medium text-slate-500">
              Eligible Input Tax Credit (ITC)
            </div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums tracking-tight text-slate-900">
              {formatINR(cmp08Summary.itcEligible)}
            </div>
            <div className="mt-3 pt-2.5 border-t border-slate-100 text-xs text-slate-600">
              Not Eligible · Composition u/s 10
            </div>
          </div>

          <div className="k9-surface p-5 transition-colors hover:border-slate-300">
            <div className="text-xs font-medium text-slate-500">
              1% Tax Payable (CMP-08 Cash)
            </div>
            <div
              className={`mt-1.5 text-2xl font-bold font-mono tabular-nums tracking-tight ${
                cmp08Summary.totalTaxPayable > 0 ? 'text-amber-700' : 'text-emerald-700'
              }`}
            >
              {formatINR(cmp08Summary.totalTaxPayable)}
            </div>
            <div className="mt-3 pt-2.5 border-t border-slate-100 text-xs text-slate-500 font-mono tabular-nums">
              0.5% CGST {formatINR(cmp08Summary.cgstPayable)} · 0.5% SGST{' '}
              {formatINR(cmp08Summary.sgstPayable)}
            </div>
            {quarterChallanTotals.total > 0 && (
              <div className="mt-1 text-xs font-mono tabular-nums text-teal-800">
                PMT-06 Paid: {formatINR(quarterChallanTotals.total)} · Bal:{' '}
                {formatINR(cmpBalanceCashPayable)}
              </div>
            )}
          </div>

          <div className="k9-surface p-5 transition-colors hover:border-slate-300">
            <div className="text-xs font-medium text-slate-500">
              Quarter Return Period
            </div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums tracking-tight text-slate-900">
              {cmp08Summary.quarter}
            </div>
            <div className="mt-3 pt-2.5 border-t border-slate-100 text-xs text-slate-500">
              {cmp08Summary.fiscalYearLabel} · {cmp08Summary.quarterLabel}
            </div>
          </div>
        </div>

        {!hasQuarterActivity ? (
          <div className="k9-surface p-8 text-center">
            <h3 className="text-base font-semibold text-slate-900">
              No Bills of Supply recorded for {cmp08Summary.fiscalYearLabel} ·{' '}
              {cmp08Summary.quarterLabel}
            </h3>
            <p className="text-sm text-slate-600 mt-1.5 max-w-lg mx-auto">
              Record Bills of Supply for {shop.shopName} during{' '}
              {cmp08Summary.quarterLabel} to calculate quarterly 1% CMP-08 tax payable
              automatically.
            </p>
            <button
              type="button"
              onClick={onGoToEntry}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Record First Bill of Supply
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Form GST CMP-08 Summary Table */}
            <section className="k9-surface overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200">
                <h2 className="text-sm font-semibold text-slate-900">
                  Form GST CMP-08 — Quarterly Tax Liability Summary
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Flat 1% Composition levy (0.5% CGST + 0.5% SGST) on outward turnover for{' '}
                  {cmp08Summary.fiscalYearLabel} · {cmp08Summary.quarterLabel}
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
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
                  <tbody className="divide-y divide-slate-200">
                    <tr className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-medium text-slate-900">
                        3(a) Outward Supplies (including exempted supplies)
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900">
                        {formatINR(cmp08Summary.totalTurnover)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500">
                        {formatINR(cmp08Summary.igstPayable)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900">
                        {formatINR(cmp08Summary.cgstPayable)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900">
                        {formatINR(cmp08Summary.sgstPayable)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {formatINR(cmp08Summary.totalTaxPayable)}
                      </td>
                    </tr>
                    <tr className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-medium text-slate-600">
                        Eligible Input Tax Credit (Composition Dealer — Not Eligible)
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500">
                        {formatINR(0)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500">
                        {formatINR(0)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500">
                        {formatINR(0)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500">
                        {formatINR(0)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500">
                        {formatINR(0)}
                      </td>
                    </tr>
                    <tr className="bg-slate-50 font-semibold">
                      <td className="px-4 py-3 text-slate-900">
                        Net Tax Payable on GST Portal (CMP-08 Electronic Cash Ledger)
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900">
                        {formatINR(cmp08Summary.totalTurnover)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600">
                        {formatINR(0)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-amber-800">
                        {formatINR(cmp08Summary.cgstPayable)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-amber-800">
                        {formatINR(cmp08Summary.sgstPayable)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-amber-800">
                        {formatINR(cmp08Summary.totalTaxPayable)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>

            {/* Bills of Supply Register for Quarter */}
            <section className="k9-surface overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Outward Bills of Supply — {cmp08Summary.quarterLabel}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Composition outward supplies (zero tax charged on bills)
                  </p>
                </div>
                <span className="text-xs font-mono text-slate-600">
                  {cmp08Summary.salesInvoices.length} Bills
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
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
                  <tbody className="divide-y divide-slate-200">
                    {cmp08Summary.salesInvoices.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-6 text-center text-slate-500">
                          No outward Bills of Supply recorded in {cmp08Summary.quarterLabel}.
                        </td>
                      </tr>
                    ) : (
                      <>
                        {cmp08Summary.salesInvoices.map((inv) => (
                          <tr key={inv.id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-2.5 font-mono tabular-nums whitespace-nowrap">
                              {inv.date}
                            </td>
                            <td className="px-4 py-2.5 font-mono font-medium text-slate-900 whitespace-nowrap">
                              {inv.invoiceNo}
                            </td>
                            <td className="px-4 py-2.5 font-medium text-slate-900">
                              {inv.partyName}
                            </td>
                            <td className="px-4 py-2.5 whitespace-nowrap text-slate-600">
                              {inv.partyStateCode}-{inv.partyStateName}
                            </td>
                            <td className="px-4 py-2.5 text-slate-600 max-w-xs truncate">
                              {inv.description}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                              {formatINR(inv.taxableValue)}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() => onPreviewInvoice(inv)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                              >
                                <Printer className="w-3 h-3" />
                                Print
                              </button>
                            </td>
                          </tr>
                        ))}
                        <tr className="bg-slate-50 font-semibold">
                          <td colSpan={5} className="px-4 py-2.5 text-slate-900">
                            Total Quarterly Sales Turnover ({cmp08Summary.salesInvoices.length}{' '}
                            Bills)
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-900">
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
                <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      Inward Purchases (Bookkeeping Only · ITC {formatINR(0)} Not Eligible)
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Composition dealers cannot claim ITC on inward purchases
                    </p>
                  </div>
                  <span className="text-xs font-mono text-slate-600">
                    {cmp08Summary.purchaseInvoices.length} Bills
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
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
                    <tbody className="divide-y divide-slate-200">
                      {cmp08Summary.purchaseInvoices.map((inv) => (
                        <tr key={inv.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-2.5 font-mono tabular-nums whitespace-nowrap">
                            {inv.date}
                          </td>
                          <td className="px-4 py-2.5 font-mono font-medium text-slate-900 whitespace-nowrap">
                            {inv.invoiceNo}
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="font-medium text-slate-900">{inv.partyName}</div>
                            {inv.partyGstin && (
                              <div className="font-mono text-slate-500">{inv.partyGstin}</div>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {formatINR(inv.taxableValue)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-500">
                            {formatINR(inv.totalTax)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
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
                <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      Electronic Cash Ledger Credits (PMT-06 Challans) — {cmp08Summary.quarterLabel}
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Challan deposits available against CMP-08 quarterly cash tax liability
                    </p>
                  </div>
                  <span className="text-xs font-mono font-semibold text-teal-800">
                    Total Paid: {formatINR(quarterChallanTotals.total)}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-2.5 text-left font-semibold">Date</th>
                        <th className="px-4 py-2.5 text-left font-semibold">CPIN / Challan No</th>
                        <th className="px-4 py-2.5 text-right font-semibold">IGST</th>
                        <th className="px-4 py-2.5 text-right font-semibold">CGST</th>
                        <th className="px-4 py-2.5 text-right font-semibold">SGST</th>
                        <th className="px-4 py-2.5 text-right font-semibold">Total Paid</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {quarterChallans.map((c) => (
                        <tr key={c.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-2.5 font-mono tabular-nums whitespace-nowrap">
                            {c.date}
                          </td>
                          <td className="px-4 py-2.5 font-mono font-medium text-slate-900 whitespace-nowrap">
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
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-teal-800">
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

  return (
    <div className="space-y-6">
      {/* Top Toolbar */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            GST Return Dashboard
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
            <span className="font-medium text-slate-900">{shop.shopName}</span>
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
          <div className="flex items-center gap-2 bg-white border border-slate-300 rounded-md px-3 py-1.5">
            <label
              htmlFor="dashboard-month-picker"
              className="text-xs font-medium text-slate-500 whitespace-nowrap"
            >
              Return Period
            </label>
            <input
              id="dashboard-month-picker"
              type="month"
              value={selectedMonth}
              onChange={(e) => e.target.value && onChangeMonth(e.target.value)}
              className="text-xs font-mono font-medium text-slate-900 bg-transparent focus:outline-none cursor-pointer"
            />
          </div>

          <FigureRoundOffControl id="dashboard-round-off-select" />

          <button
            type="button"
            onClick={() =>
              exportMonthlyGstrCsv(shop, selectedMonth, summary, {
                cgst: draftTdsCgst,
                sgst: draftTdsSgst,
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileDown className="w-3.5 h-3.5" />
            Export CSV
          </button>

          <button
            type="button"
            onClick={() =>
              exportMonthlyGstrExcel(shop, selectedMonth, summary, {
                cgst: draftTdsCgst,
                sgst: draftTdsSgst,
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Export Excel
          </button>

          <button
            type="button"
            onClick={() =>
              exportMonthlyGstrPdf(shop, selectedMonth, summary, {
                cgst: draftTdsCgst,
                sgst: draftTdsSgst,
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export PDF
          </button>

          <button
            type="button"
            onClick={onGoToEntry}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Record Entry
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

      {/* 4-Column Tax Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="k9-surface p-5 transition-colors hover:border-slate-300">
          <div className="text-xs font-medium text-slate-500">
            Total Output Tax (Sales)
          </div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums tracking-tight text-slate-900">
            {formatINR(gstr3b.table31a.totalTax)}
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 text-xs text-slate-500 font-mono tabular-nums">
            Taxable: {formatINR(gstr3b.table31a.taxableValue)}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 font-mono tabular-nums">
            CGST {formatINR(gstr3b.table31a.cgst)} · SGST {formatINR(gstr3b.table31a.sgst)} · IGST{' '}
            {formatINR(gstr3b.table31a.igst)}
          </div>
        </div>

        <div className="k9-surface p-5 transition-colors hover:border-slate-300">
          <div className="text-xs font-medium text-slate-500">
            Total Eligible ITC (Purchases)
          </div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums tracking-tight text-emerald-700">
            {formatINR(gstr3b.table4Itc.totalTax)}
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 text-xs text-slate-500 font-mono tabular-nums">
            Purchases: {formatINR(gstr3b.table4Itc.taxableValue)}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 font-mono tabular-nums">
            CGST {formatINR(gstr3b.table4Itc.cgst)} · SGST {formatINR(gstr3b.table4Itc.sgst)} · IGST{' '}
            {formatINR(gstr3b.table4Itc.igst)}
          </div>
        </div>

        <div className="k9-surface p-5 transition-colors hover:border-slate-300">
          <div className="text-xs font-medium text-slate-500">
            Net GST Payable (Cash)
          </div>
          <div
            className={`mt-1.5 text-2xl font-bold font-mono tabular-nums tracking-tight ${
              netCashAfterTds.total > 0 ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {formatINR(netCashAfterTds.total)}
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 text-xs text-slate-600">
            {netCashAfterTds.total > 0
              ? 'Payable on GST portal via Electronic Cash Ledger'
              : draftTdsTotal > 0 && settlement.netCashPayable.total > 0
                ? 'Nil Cash Payable · Settled by ITC & GST TDS (2%)'
                : 'Nil Cash Payable · Fully settled by ITC'}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 font-mono tabular-nums">
            IGST {formatINR(netCashAfterTds.igst)} · CGST{' '}
            {formatINR(netCashAfterTds.cgst)} · SGST{' '}
            {formatINR(netCashAfterTds.sgst)}
          </div>
          {draftTdsTotal > 0 && (
            <div className="mt-1 text-xs font-mono tabular-nums text-sky-800">
              GST TDS (2%): -{formatINR(draftTdsTotal)} (Gross{' '}
              {formatINR(settlement.netCashPayable.total)})
            </div>
          )}
          {monthChallanTotals.total > 0 && (
            <div className="mt-1 text-xs font-mono tabular-nums text-teal-800">
              Cash Ledger (PMT-06): {formatINR(monthChallanTotals.total)} · Bal:{' '}
              {formatINR(netBalanceAfterCashAndTds.total)}
            </div>
          )}
        </div>

        <div className="k9-surface p-5 transition-colors hover:border-slate-300">
          <div className="text-xs font-medium text-slate-500">
            Excess ITC Carried Forward
          </div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums tracking-tight text-slate-900">
            {formatINR(settlement.excessItcCarriedForward.total)}
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 text-xs text-slate-500">
            {salesB2B.length + salesB2C.length} Sales · {purchasesB2B.length} Purchases in{' '}
            <span className="font-mono">{selectedMonth}</span>
          </div>
          <div className="mt-0.5 text-xs text-slate-500 font-mono tabular-nums">
            IGST {formatINR(settlement.excessItcCarriedForward.igst)} · CGST{' '}
            {formatINR(settlement.excessItcCarriedForward.cgst)} · SGST{' '}
            {formatINR(settlement.excessItcCarriedForward.sgst)}
          </div>
        </div>
      </div>

      {/* Empty State Banner for Month */}
      {!hasAnyMonthData ? (
        <div className="k9-surface p-8 text-center">
          <h3 className="text-base font-semibold text-slate-900">
            No GST entries recorded for {selectedMonth}
          </h3>
          <p className="text-sm text-slate-600 mt-1.5 max-w-lg mx-auto">
            Record Sales (B2B/B2C) or Purchase (B2B) invoices for {shop.shopName} in{' '}
            {selectedMonth} to populate GSTR-1 and GSTR-3B return tables automatically.
          </p>
          <button
            type="button"
            onClick={onGoToEntry}
            className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors cursor-pointer"
          >
            Record First Invoice
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <>
          {/* Return View Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
              <button
                type="button"
                onClick={() => setReturnTab('gstr3b')}
                className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  returnTab === 'gstr3b'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                GSTR-3B Monthly Return Summary
              </button>
              <button
                type="button"
                onClick={() => setReturnTab('gstr1')}
                className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  returnTab === 'gstr1'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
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
                <div className="px-5 py-3.5 border-b border-slate-200">
                  <h2 className="text-sm font-semibold text-slate-900">
                    Table 3.1 &amp; Table 4 — Outward Taxable Supplies vs. Eligible ITC
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Summary values ready for GSTR-3B portal filing for period {selectedMonth}
                  </p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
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
                    <tbody className="divide-y divide-slate-200">
                      <tr className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-medium text-slate-900">
                          3.1(a) Outward Taxable Supplies (B2B + B2C Sales)
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900">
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
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {formatINR(gstr3b.table31a.totalTax)}
                        </td>
                      </tr>
                      <tr className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-medium text-emerald-800">
                          4(A)(5) Eligible Input Tax Credit (All Other ITC from B2B Purchases)
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                          {formatINR(gstr3b.table4Itc.taxableValue)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700">
                          {formatINR(gstr3b.table4Itc.igst)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700">
                          {formatINR(gstr3b.table4Itc.cgst)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700">
                          {formatINR(gstr3b.table4Itc.sgst)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-emerald-700">
                          {formatINR(gstr3b.table4Itc.totalTax)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </section>

              {/* GSTR-3B Table 6.1 Payment of Tax */}
              <section className="k9-surface overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200">
                  <h2 className="text-sm font-semibold text-slate-900">
                    Table 6.1 — Payment of Tax (Rule 88A ITC Cross-Utilization)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    IGST credit is utilized first against IGST, CGST, and SGST before CGST/SGST credits
                  </p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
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
                    <tbody className="divide-y divide-slate-200">
                      <tr className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-semibold text-slate-900">IGST</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {formatINR(settlement.outputIgst)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700">
                          {formatINR(settlement.paidIgstWithIgst)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700">
                          {formatINR(settlement.paidIgstWithCgst)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700">
                          {formatINR(settlement.paidIgstWithSgst)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-amber-700">
                          {formatINR(settlement.netCashPayable.igst)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600">
                          {formatINR(settlement.excessItcCarriedForward.igst)}
                        </td>
                      </tr>
                      <tr className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-semibold text-slate-900">CGST</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {formatINR(settlement.outputCgst)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700">
                          {formatINR(settlement.paidCgstWithIgst)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700">
                          {formatINR(settlement.paidCgstWithCgst)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-400">
                          —
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-amber-700">
                          {formatINR(settlement.netCashPayable.cgst)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600">
                          {formatINR(settlement.excessItcCarriedForward.cgst)}
                        </td>
                      </tr>
                      <tr className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-semibold text-slate-900">SGST</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {formatINR(settlement.outputSgst)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700">
                          {formatINR(settlement.paidSgstWithIgst)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-400">
                          —
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700">
                          {formatINR(settlement.paidSgstWithSgst)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-amber-700">
                          {formatINR(settlement.netCashPayable.sgst)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600">
                          {formatINR(settlement.excessItcCarriedForward.sgst)}
                        </td>
                      </tr>
                      <tr className="bg-slate-50 font-semibold">
                        <td className="px-4 py-3 text-slate-900">TOTAL</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900">
                          {formatINR(settlement.outputTotal)}
                        </td>
                        <td
                          colSpan={3}
                          className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700"
                        >
                          Total ITC Set-Off: {formatINR(settlement.totalPaidThroughItc.total)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-amber-800">
                          {formatINR(settlement.netCashPayable.total)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900">
                          {formatINR(settlement.excessItcCarriedForward.total)}
                        </td>
                      </tr>
                      {draftTdsTotal > 0 && (
                        <tr className="bg-sky-50/70 font-medium text-sky-950">
                          <td colSpan={5} className="px-4 py-2.5">
                            Less: GST TDS Credit Received (2%)
                            <span className="ml-2 text-[11px] font-mono text-sky-800">
                              (CGST {formatINR(draftTdsCgst)} + SGST {formatINR(draftTdsSgst)})
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-sky-900">
                            -{formatINR(draftTdsTotal)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-sky-900">
                            After TDS: {formatINR(netCashAfterTds.total)}
                          </td>
                        </tr>
                      )}
                      {monthChallanTotals.total > 0 && (
                        <tr className="bg-teal-50/70 font-medium text-teal-900">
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
                        <tr className="bg-slate-900 text-white font-semibold">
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
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 pb-3.5 border-b border-slate-200">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      Electronic Cash Ledger — GST TDS Credit Received (2%)
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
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
                      className="self-start px-2.5 py-1 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Clear TDS
                    </button>
                  )}
                </div>

                <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 items-end">
                  <div>
                    <label
                      htmlFor="tds-cgst-input"
                      className="block text-xs font-medium text-slate-700 mb-1"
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
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-500"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="tds-sgst-input"
                      className="block text-xs font-medium text-slate-700 mb-1"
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
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-500"
                    />
                  </div>

                  <div className="bg-slate-50 border border-slate-200 rounded-md px-3.5 py-2">
                    <div className="text-[11px] font-medium text-slate-500">
                      Total GST TDS Credit (2%)
                    </div>
                    <div className="text-base font-bold font-mono tabular-nums text-sky-800 mt-0.5">
                      {formatINR(draftTdsTotal)}
                    </div>
                  </div>

                  <div className="bg-slate-50 border border-slate-200 rounded-md px-3.5 py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[11px] font-medium text-slate-500 truncate">
                        {monthChallanTotals.total > 0
                          ? 'Net Cash Payable (After TDS & PMT-06)'
                          : 'Net Cash Payable (After TDS)'}
                      </div>
                      <div
                        className={`text-base font-bold font-mono tabular-nums mt-0.5 ${
                          netBalanceAfterCashAndTds.total > 0
                            ? 'text-amber-700'
                            : 'text-emerald-700'
                        }`}
                      >
                        {formatINR(netBalanceAfterCashAndTds.total)}
                      </div>
                    </div>
                    {tdsHasUnsavedChanges && (
                      <button
                        type="button"
                        onClick={() => commitTdsCredit(draftTdsCgst, draftTdsSgst)}
                        className="px-2.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Save
                      </button>
                    )}
                  </div>
                </div>
              </section>

              {monthChallans.length > 0 && (
                <section className="k9-surface overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                    <div>
                      <h2 className="text-sm font-semibold text-slate-900">
                        Electronic Cash Ledger Credits (PMT-06 Challans) — {selectedMonth}
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Imported GST challans deposited toward GSTR-3B cash liability
                      </p>
                    </div>
                    <span className="text-xs font-mono font-semibold text-teal-800">
                      Total Deposited: {formatINR(monthChallanTotals.total)}
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                        <tr>
                          <th className="px-4 py-2.5 text-left font-semibold">Date</th>
                          <th className="px-4 py-2.5 text-left font-semibold">CPIN / Challan No</th>
                          <th className="px-4 py-2.5 text-right font-semibold">IGST</th>
                          <th className="px-4 py-2.5 text-right font-semibold">CGST</th>
                          <th className="px-4 py-2.5 text-right font-semibold">SGST</th>
                          <th className="px-4 py-2.5 text-right font-semibold">Total Cash Credit</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {monthChallans.map((c) => (
                          <tr key={c.id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-2.5 font-mono tabular-nums whitespace-nowrap">
                              {c.date}
                            </td>
                            <td className="px-4 py-2.5 font-mono font-medium text-slate-900 whitespace-nowrap">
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
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-teal-800">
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
                  <div className="px-5 py-3.5 border-b border-slate-200">
                    <h2 className="text-sm font-semibold text-slate-900">
                      Table 3.2 — Inter-State Supplies to Unregistered Persons (B2C)
                    </h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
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
                      <tbody className="divide-y divide-slate-200">
                        {gstr3b.table32Rows.map((row) => (
                          <tr key={row.stateCode}>
                            <td className="px-4 py-2.5 font-medium text-slate-900">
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
                <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      GSTR-1 Table 4A/4B — B2B Outward Supplies (Registered Buyers)
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Invoice-wise outward supplies to GST-registered parties
                    </p>
                  </div>
                  <span className="text-xs font-mono text-slate-600">
                    {salesB2B.length} Invoices
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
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
                    <tbody className="divide-y divide-slate-200">
                      {salesB2B.length === 0 ? (
                        <tr>
                          <td colSpan={11} className="px-4 py-6 text-center text-slate-500">
                            No B2B Sales invoices recorded in {selectedMonth}.
                          </td>
                        </tr>
                      ) : (
                        <>
                          {salesB2B.map((inv) => {
                            const rateBuckets = getInvoiceRateBuckets(inv);
                            return rateBuckets.map((slab, slabIdx) => (
                              <tr
                                key={`${inv.id}-${slab.gstRate}`}
                                className="hover:bg-slate-50/70"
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
                                      className="px-4 py-2.5 font-mono font-medium text-slate-900 whitespace-nowrap align-top"
                                    >
                                      {inv.invoiceNo}
                                    </td>
                                    <td
                                      rowSpan={rateBuckets.length}
                                      className="px-4 py-2.5 align-top"
                                    >
                                      <div className="font-medium text-slate-900">
                                        {inv.partyName}
                                      </div>
                                      <div className="font-mono text-slate-500">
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
                                      className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 align-top"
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
                                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer whitespace-nowrap"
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
                          <tr className="bg-slate-50 font-semibold">
                            <td colSpan={5} className="px-4 py-2.5 text-slate-900">
                              Total B2B Outward Supplies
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
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-900">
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

              {/* GSTR-1 Table 7 B2C */}
              <section className="k9-surface overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      GSTR-1 Table 7 — B2C (Others) State &amp; Rate-Wise Summary
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Consolidated unregistered retail sales grouped by Place of Supply and GST rate
                    </p>
                  </div>
                  <span className="text-xs font-mono text-slate-600">
                    {salesB2C.length} Invoices
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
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
                    <tbody className="divide-y divide-slate-200">
                      {gstr1.b2cOthersRows.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="px-4 py-6 text-center text-slate-500">
                            No B2C Sales recorded in {selectedMonth}.
                          </td>
                        </tr>
                      ) : (
                        <>
                          {gstr1.b2cOthersRows.map((row) => (
                            <tr
                              key={`${row.stateCode}-${row.gstRate}`}
                              className="hover:bg-slate-50/70"
                            >
                              <td className="px-4 py-2.5 font-medium text-slate-900">
                                {row.stateCode} — {row.stateName}
                              </td>
                              <td className="px-4 py-2.5 text-slate-600">{row.supplyType}</td>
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
                              <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                                {formatINR(row.totalAmount)}
                              </td>
                            </tr>
                          ))}
                          <tr className="bg-slate-50 font-semibold">
                            <td colSpan={4} className="px-4 py-2.5 text-slate-900">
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
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-900">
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
                  <div className="px-5 py-3.5 border-b border-slate-200">
                    <h2 className="text-sm font-semibold text-slate-900">
                      GSTR-1 Table 12 — HSN-Wise Summary of Outward Supplies
                    </h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                        <tr>
                          <th className="px-4 py-2.5 text-left font-semibold">HSN / SAC</th>
                          <th className="px-4 py-2.5 text-left font-semibold">Description</th>
                          <th className="px-4 py-2.5 text-right font-semibold">Rate</th>
                          <th className="px-4 py-2.5 text-right font-semibold">Taxable</th>
                          <th className="px-4 py-2.5 text-right font-semibold">IGST</th>
                          <th className="px-4 py-2.5 text-right font-semibold">CGST</th>
                          <th className="px-4 py-2.5 text-right font-semibold">SGST</th>
                          <th className="px-4 py-2.5 text-right font-semibold">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {gstr1.hsnRows.map((row) => (
                          <tr key={`${row.hsnCode}-${row.gstRate}`}>
                            <td className="px-4 py-2.5 font-mono font-medium text-slate-900">
                              {row.hsnCode}
                            </td>
                            <td className="px-4 py-2.5 text-slate-700">{row.description}</td>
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
