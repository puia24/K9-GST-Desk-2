import {
  ArrowRight,
  Building2,
  FileSpreadsheet,
  LayoutDashboard,
  Plus,
  ReceiptText,
  Wallet,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatINR } from '../data/indianStates';
import {
  ClientMonthlyFeeRecord,
  FirmSettings,
  GstInvoice,
  GstRate,
  ShopClient,
} from '../types/gst';
import { formatMonthLabel } from '../utils/feeBillExport';
import { FigureRoundOffControl } from './FigureRoundOffControl';
import { WorkspaceTab } from './Sidebar';

interface HomeOverviewViewProps {
  shops: ShopClient[];
  invoices: GstInvoice[];
  feeRecords: ClientMonthlyFeeRecord[];
  firmSettings: FirmSettings;
  selectedMonth: string;
  onChangeMonth: (month: string) => void;
  onNavigateTab: (tab: WorkspaceTab) => void;
  pendingRequestCount: number;
}

const WORKSPACE_MODULES: {
  id: WorkspaceTab;
  title: string;
  description: string;
  icon: typeof LayoutDashboard;
}[] = [
  {
    id: 'invoice-generator',
    title: 'Invoice Generator',
    description: 'Create & print A4 / A5 GST tax invoices',
    icon: ReceiptText,
  },
  {
    id: 'ledger',
    title: 'Purchase & Sales',
    description: 'Log bills, Excel/CSV & AI bill imports',
    icon: FileSpreadsheet,
  },
  {
    id: 'dashboard',
    title: 'GST Return Dashboard',
    description: 'GSTR-1, GSTR-3B & CMP-08 summary',
    icon: LayoutDashboard,
  },
  {
    id: 'clients',
    title: 'Client Shops',
    description: 'Manage shops, GSTINs & client access',
    icon: Building2,
  },
  {
    id: 'consultant-billing',
    title: 'Consultant Fee Tracker',
    description: 'Track filing status, fees & UPI bills',
    icon: Wallet,
  },
];

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function getTrailingMonths(anchorMonth: string, count = 6): string[] {
  const [yStr, mStr] = anchorMonth.split('-');
  const year = Number(yStr) || new Date().getFullYear();
  const month = Number(mStr) || new Date().getMonth() + 1;
  const list: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const dt = new Date(year, month - 1 - i, 1);
    const yyyy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    list.push(`${yyyy}-${mm}`);
  }
  return list;
}

function formatShortMonth(yyyyMm: string): string {
  const [yStr, mStr] = yyyyMm.split('-');
  const mIdx = (Number(mStr) || 1) - 1;
  const shortYear = yStr ? yStr.slice(2) : '';
  return `${SHORT_MONTHS[mIdx] ?? yyyyMm} '${shortYear}`;
}

function formatCompactINR(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 10000000) return `₹${(value / 10000000).toFixed(1)}Cr`;
  if (abs >= 100000) return `₹${(value / 100000).toFixed(1)}L`;
  if (abs >= 1000) return `₹${(value / 1000).toFixed(0)}K`;
  return `₹${Math.round(value)}`;
}

interface DonutSegment {
  label: string;
  value: number;
  colorClass: string;
}

function DonutRing({
  segments,
  centerValue,
  centerLabel,
  size = 124,
  strokeWidth = 14,
}: {
  segments: DonutSegment[];
  centerValue: string;
  centerLabel: string;
  size?: number;
  strokeWidth?: number;
}) {
  const total = segments.reduce((acc, s) => acc + Math.max(0, s.value), 0);
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const center = size / 2;

  let cumulativeOffset = 0;

  return (
    <div className="relative inline-flex items-center justify-center shrink-0">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        aria-label={`${centerValue} ${centerLabel}`}
      >
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className="text-slate-200 dark:text-slate-800"
        />
        {total > 0 &&
          segments.map((seg) => {
            if (seg.value <= 0) return null;
            const fraction = seg.value / total;
            const dashLength = fraction * circumference;
            const dashOffset = -cumulativeOffset * circumference;
            cumulativeOffset += fraction;
            return (
              <circle
                key={seg.label}
                cx={center}
                cy={center}
                r={radius}
                fill="none"
                stroke="currentColor"
                strokeWidth={strokeWidth}
                strokeDasharray={`${dashLength} ${circumference}`}
                strokeDashoffset={dashOffset}
                strokeLinecap="butt"
                transform={`rotate(-90 ${center} ${center})`}
                className={seg.colorClass}
              />
            );
          })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-2">
        <span className="font-display text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums leading-none">
          {centerValue}
        </span>
        <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 mt-1 leading-tight">
          {centerLabel}
        </span>
      </div>
    </div>
  );
}

export function HomeOverviewView({
  shops,
  invoices,
  feeRecords,
  firmSettings,
  selectedMonth,
  onChangeMonth,
  onNavigateTab,
  pendingRequestCount,
}: HomeOverviewViewProps) {
  const [hoveredMonth, setHoveredMonth] = useState<string | null>(null);

  const monthInvoices = useMemo(
    () => invoices.filter((inv) => inv.date.startsWith(selectedMonth)),
    [invoices, selectedMonth]
  );

  const feeRecordByShop = useMemo(() => {
    const map = new Map<string, ClientMonthlyFeeRecord>();
    for (const rec of feeRecords) {
      if (rec.month === selectedMonth) {
        map.set(rec.shopId, rec);
      }
    }
    return map;
  }, [feeRecords, selectedMonth]);

  const summary = useMemo(() => {
    let regularCount = 0;
    let compositionCount = 0;
    let govtTdsCount = 0;
    let armsCount = 0;
    let generalCount = 0;

    let stageFiledCount = 0;
    let stage1OnlyCount = 0;
    let stagePendingCount = 0;

    let totalFeeExpected = 0;
    let collectedFeeAmount = 0;
    let pendingFeeAmount = 0;
    let paidCount = 0;
    let unpaidCount = 0;

    for (const shop of shops) {
      if (shop.registrationType === 'COMPOSITION') {
        compositionCount += 1;
      } else if (shop.registrationType === 'GOVT_TDS') {
        govtTdsCount += 1;
      } else {
        regularCount += 1;
      }

      if (shop.businessMode === 'ARMS_DEALER') {
        armsCount += 1;
      } else {
        generalCount += 1;
      }

      const rec = feeRecordByShop.get(shop.id);
      if (rec?.gstr3bStatus === 'Filed') {
        stageFiledCount += 1;
      } else if (rec?.gstr1Status === 'Filed') {
        stage1OnlyCount += 1;
      } else {
        stagePendingCount += 1;
      }

      const feeAmount =
        typeof rec?.feeAmount === 'number' ? rec.feeAmount : shop.monthlyFee ?? 1500;
      totalFeeExpected += feeAmount;
      if (rec?.paymentStatus === 'Paid') {
        collectedFeeAmount += feeAmount;
        paidCount += 1;
      } else {
        pendingFeeAmount += feeAmount;
        unpaidCount += 1;
      }
    }

    let salesTotal = 0;
    let purchaseTotal = 0;
    let outputTax = 0;
    let inputItc = 0;
    let b2bSalesTotal = 0;
    let b2cSalesTotal = 0;
    let b2bSalesCount = 0;
    let b2cSalesCount = 0;
    let purchaseCount = 0;

    const rateTotals = new Map<GstRate, { taxable: number; count: number }>([
      [0, { taxable: 0, count: 0 }],
      [5, { taxable: 0, count: 0 }],
      [12, { taxable: 0, count: 0 }],
      [18, { taxable: 0, count: 0 }],
      [28, { taxable: 0, count: 0 }],
      [40, { taxable: 0, count: 0 }],
    ]);

    for (const inv of monthInvoices) {
      if (inv.category === 'PURCHASE_B2B') {
        purchaseTotal += inv.totalAmount;
        inputItc += inv.totalTax;
        purchaseCount += 1;
      } else {
        salesTotal += inv.totalAmount;
        outputTax += inv.totalTax;
        if (inv.category === 'SALES_B2B') {
          b2bSalesTotal += inv.totalAmount;
          b2bSalesCount += 1;
        } else {
          b2cSalesTotal += inv.totalAmount;
          b2cSalesCount += 1;
        }
      }

      if (inv.taxSlabs && inv.taxSlabs.length > 0) {
        for (const slab of inv.taxSlabs) {
          const entry = rateTotals.get(slab.gstRate) ?? { taxable: 0, count: 0 };
          entry.taxable += slab.taxableValue;
          entry.count += 1;
          rateTotals.set(slab.gstRate, entry);
        }
      } else {
        const entry = rateTotals.get(inv.gstRate) ?? { taxable: 0, count: 0 };
        entry.taxable += inv.taxableValue;
        entry.count += 1;
        rateTotals.set(inv.gstRate, entry);
      }
    }

    const slabRows = Array.from(rateTotals.entries())
      .map(([rate, data]) => ({ rate, ...data }))
      .filter((r) => r.taxable > 0 || r.count > 0)
      .sort((a, b) => b.taxable - a.taxable);

    return {
      totalClients: shops.length,
      regularCount,
      compositionCount,
      govtTdsCount,
      armsCount,
      generalCount,
      stageFiledCount,
      stage1OnlyCount,
      stagePendingCount,
      totalFeeExpected,
      collectedFeeAmount,
      pendingFeeAmount,
      paidCount,
      unpaidCount,
      monthInvoiceCount: monthInvoices.length,
      salesTotal,
      purchaseTotal,
      outputTax,
      inputItc,
      b2bSalesTotal,
      b2cSalesTotal,
      b2bSalesCount,
      b2cSalesCount,
      purchaseCount,
      slabRows,
    };
  }, [shops, monthInvoices, feeRecordByShop]);

  const sixMonthSeries = useMemo(() => {
    const months = getTrailingMonths(selectedMonth, 6);
    const byMonth = new Map<
      string,
      { sales: number; purchases: number; tax: number; count: number }
    >();
    for (const m of months) {
      byMonth.set(m, { sales: 0, purchases: 0, tax: 0, count: 0 });
    }
    for (const inv of invoices) {
      const m = inv.date.slice(0, 7);
      const bucket = byMonth.get(m);
      if (!bucket) continue;
      bucket.count += 1;
      bucket.tax += inv.totalTax;
      if (inv.category === 'PURCHASE_B2B') {
        bucket.purchases += inv.totalAmount;
      } else {
        bucket.sales += inv.totalAmount;
      }
    }
    return months.map((m) => ({
      month: m,
      label: formatShortMonth(m),
      ...(byMonth.get(m) ?? { sales: 0, purchases: 0, tax: 0, count: 0 }),
    }));
  }, [invoices, selectedMonth]);

  const maxChartVal = useMemo(() => {
    let max = 0;
    for (const pt of sixMonthSeries) {
      max = Math.max(max, pt.sales, pt.purchases);
    }
    return max > 0 ? max * 1.15 : 10000;
  }, [sixMonthSeries]);

  const activeChartPoint = useMemo(() => {
    const targetMonth = hoveredMonth ?? selectedMonth;
    return (
      sixMonthSeries.find((p) => p.month === targetMonth) ??
      sixMonthSeries[sixMonthSeries.length - 1]
    );
  }, [sixMonthSeries, hoveredMonth, selectedMonth]);

  const filingPct =
    summary.totalClients > 0
      ? Math.round((summary.stageFiledCount / summary.totalClients) * 100)
      : 0;

  const feePct =
    summary.totalFeeExpected > 0
      ? Math.round((summary.collectedFeeAmount / summary.totalFeeExpected) * 100)
      : 0;

  const maxSlabTaxable = useMemo(
    () =>
      summary.slabRows.reduce((m, r) => Math.max(m, r.taxable), 0) || 1,
    [summary.slabRows]
  );

  const totalVolume = summary.b2bSalesTotal + summary.b2cSalesTotal + summary.purchaseTotal;

  return (
    <div className="space-y-6">
      {/* Page Header (Anonymized Practice Summary) */}
      <div className="k9-surface p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="min-w-0">
          <div className="text-xs font-medium text-teal-700 dark:text-teal-400">
            {firmSettings.firmName || 'K9 Tax Care'} · Billing · Returns · Tax Care
          </div>
          <h1 className="font-display text-2xl sm:text-[26px] font-bold tracking-tight text-slate-900 dark:text-slate-100 mt-1">
            Practice Overview
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Combined summary across all {summary.totalClients}{' '}
            {summary.totalClients === 1 ? 'client' : 'clients'} for{' '}
            {formatMonthLabel(selectedMonth)}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-2 bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md px-3 min-h-[44px]">
            <label
              htmlFor="home-month-picker"
              className="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap"
            >
              Period
            </label>
            <input
              id="home-month-picker"
              type="month"
              value={selectedMonth}
              onChange={(e) => {
                if (e.target.value) onChangeMonth(e.target.value);
              }}
              className="text-sm font-medium text-slate-900 dark:text-slate-100 bg-transparent focus:outline-none cursor-pointer"
            />
          </div>

          <div className="min-h-[44px] flex items-center">
            <FigureRoundOffControl id="home-round-off-select" />
          </div>

          <button
            type="button"
            onClick={() =>
              onNavigateTab(shops.length === 0 ? 'clients' : 'dashboard')
            }
            className="inline-flex items-center justify-center gap-1.5 px-4 min-h-[44px] text-sm font-semibold text-white bg-slate-900 dark:bg-teal-600 rounded-md hover:bg-slate-800 dark:hover:bg-teal-500 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {shops.length === 0 ? (
              <>
                <Plus className="w-4 h-4" />
                Add Client
              </>
            ) : (
              <>
                <LayoutDashboard className="w-4 h-4" />
                Open Returns
              </>
            )}
          </button>
        </div>
      </div>

      {/* Anonymized KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="k9-surface p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total Registered Clients
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {summary.totalClients}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {summary.regularCount} Regular · {summary.compositionCount} Composition
            {pendingRequestCount > 0 ? ` · ${pendingRequestCount} requests` : ''}
          </div>
        </div>

        <div className="k9-surface p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total Outward Sales ({formatMonthLabel(selectedMonth)})
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {formatINR(summary.salesTotal)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {summary.b2bSalesCount + summary.b2cSalesCount} sales ·{' '}
            {summary.purchaseCount} purchase bills
          </div>
        </div>

        <div className="k9-surface p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Aggregate Output Tax &amp; ITC
          </div>
          <div className="mt-2 text-2xl font-bold text-teal-700 dark:text-teal-400 tabular-nums">
            {formatINR(summary.outputTax)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Input ITC: {formatINR(summary.inputItc)}
          </div>
        </div>

        <div className="k9-surface p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Fee Collection Progress
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {formatINR(summary.collectedFeeAmount)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Pending: {formatINR(summary.pendingFeeAmount)} ({summary.unpaidCount} unpaid)
          </div>
        </div>
      </div>

      {shops.length === 0 ? (
        <section className="k9-surface p-8 text-center space-y-3">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
            No client data yet
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Add your first GST client to view combined practice charts, return filing progress, and tax volume analytics here.
          </p>
          <button
            type="button"
            onClick={() => onNavigateTab('clients')}
            className="inline-flex items-center justify-center gap-1.5 px-4 min-h-[44px] text-sm font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-md cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Go to Client Shops
          </button>
        </section>
      ) : (
        <>
          {/* Primary Graphics Row: 6-Month Bar Trend + Return/Fee Donut Rings */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Grouped 6-Month Sales vs Purchase SVG Bar Chart */}
            <section className="k9-surface p-5 sm:p-6 lg:col-span-7 flex flex-col justify-between gap-4">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                    6-Month Aggregate Billing Trend
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Combined sales &amp; purchase volume across all clients
                  </p>
                </div>

                <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-300 shrink-0">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#008648] dark:bg-[#10b981]" />
                    Sales
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#0B1C36] dark:bg-[#60a5fa]" />
                    Purchases
                  </span>
                </div>
              </div>

              {/* SVG Grouped Bar Chart */}
              <div className="w-full overflow-x-auto">
                <svg
                  viewBox="0 0 600 220"
                  className="w-full h-52 sm:h-56 select-none"
                  role="img"
                  aria-label="6-month aggregate sales and purchase volume bar chart"
                >
                  {/* Horizontal Gridlines */}
                  {[0, 0.25, 0.5, 0.75, 1].map((step) => {
                    const y = 182 - step * 150;
                    const tickVal = maxChartVal * step;
                    return (
                      <g key={step}>
                        <line
                          x1="56"
                          y1={y}
                          x2="584"
                          y2={y}
                          stroke="currentColor"
                          strokeDasharray={step === 0 ? undefined : '3 4'}
                          className="text-slate-200 dark:text-slate-800"
                        />
                        <text
                          x="48"
                          y={y + 4}
                          textAnchor="end"
                          className="fill-slate-400 dark:fill-slate-500 text-[10px] font-medium tabular-nums"
                        >
                          {formatCompactINR(tickVal)}
                        </text>
                      </g>
                    );
                  })}

                  {/* Month Groups */}
                  {sixMonthSeries.map((pt, idx) => {
                    const slotWidth = (584 - 64) / sixMonthSeries.length;
                    const groupX = 64 + idx * slotWidth + slotWidth / 2;
                    const barW = 22;
                    const gap = 5;
                    const salesH = Math.max(
                      pt.sales > 0 ? 4 : 0,
                      (pt.sales / maxChartVal) * 150
                    );
                    const purchH = Math.max(
                      pt.purchases > 0 ? 4 : 0,
                      (pt.purchases / maxChartVal) * 150
                    );
                    const isFocused = activeChartPoint?.month === pt.month;

                    return (
                      <g
                        key={pt.month}
                        onMouseEnter={() => setHoveredMonth(pt.month)}
                        onMouseLeave={() => setHoveredMonth(null)}
                        onClick={() => setHoveredMonth(pt.month)}
                        className="cursor-pointer"
                      >
                        <rect
                          x={groupX - slotWidth / 2 + 4}
                          y={20}
                          width={slotWidth - 8}
                          height={186}
                          rx={8}
                          className={
                            isFocused
                              ? 'fill-slate-100/80 dark:fill-slate-800/60 transition-colors'
                              : 'fill-transparent hover:fill-slate-100/50 dark:hover:fill-slate-800/35 transition-colors'
                          }
                        />
                        {/* Sales Bar */}
                        <rect
                          x={groupX - barW - gap / 2}
                          y={182 - salesH}
                          width={barW}
                          height={salesH}
                          rx={4}
                          className="fill-[#008648] dark:fill-[#10b981]"
                        />
                        {/* Purchase Bar */}
                        <rect
                          x={groupX + gap / 2}
                          y={182 - purchH}
                          width={barW}
                          height={purchH}
                          rx={4}
                          className="fill-[#0B1C36] dark:fill-[#60a5fa]"
                        />
                        {/* X-axis label */}
                        <text
                          x={groupX}
                          y={204}
                          textAnchor="middle"
                          className={`text-[11px] font-medium ${
                            isFocused
                              ? 'fill-slate-900 dark:fill-white font-semibold'
                              : 'fill-slate-500 dark:fill-slate-400'
                          }`}
                        >
                          {pt.label}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              {/* Active Month Readout Strip */}
              {activeChartPoint && (
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    {formatMonthLabel(activeChartPoint.month)} ·{' '}
                    <span className="font-normal text-slate-500 dark:text-slate-400 tabular-nums">
                      {activeChartPoint.count} total bills
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 tabular-nums">
                    <span className="text-slate-600 dark:text-slate-300">
                      Sales:{' '}
                      <strong className="text-teal-700 dark:text-teal-400">
                        {formatINR(activeChartPoint.sales)}
                      </strong>
                    </span>
                    <span className="text-slate-600 dark:text-slate-300">
                      Purchases:{' '}
                      <strong className="text-slate-900 dark:text-slate-100">
                        {formatINR(activeChartPoint.purchases)}
                      </strong>
                    </span>
                    <span className="text-slate-600 dark:text-slate-300">
                      Tax:{' '}
                      <strong className="text-slate-900 dark:text-slate-100">
                        {formatINR(activeChartPoint.tax)}
                      </strong>
                    </span>
                  </div>
                </div>
              )}
            </section>

            {/* Right Column: Filing Progress & Fee Collection Donut Graphics */}
            <section className="k9-surface p-5 sm:p-6 lg:col-span-5 flex flex-col justify-between gap-5">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                  Compliance &amp; Fee Status
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Aggregate progress for {formatMonthLabel(selectedMonth)}
                </p>
              </div>

              <div className="space-y-5">
                {/* Filing Ring */}
                <div className="flex items-center gap-4 sm:gap-5 pb-5 border-b border-slate-200 dark:border-slate-800">
                  <DonutRing
                    centerValue={`${filingPct}%`}
                    centerLabel="Filed"
                    segments={[
                      {
                        label: 'Paid & Filed',
                        value: summary.stageFiledCount,
                        colorClass: 'text-[#008648] dark:text-[#10b981]',
                      },
                      {
                        label: 'Stage 1 Filed',
                        value: summary.stage1OnlyCount,
                        colorClass: 'text-amber-600 dark:text-amber-400',
                      },
                      {
                        label: 'Pending',
                        value: summary.stagePendingCount,
                        colorClass: 'text-slate-300 dark:text-slate-600',
                      },
                    ]}
                  />
                  <div className="flex-1 min-w-0 space-y-2 text-xs">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      GST Return Filing Progress
                    </div>
                    <div className="flex items-center justify-between text-slate-600 dark:text-slate-300 tabular-nums">
                      <span className="inline-flex items-center gap-2">
                        <span className="w-2 h-2 rounded-xs bg-[#008648] dark:bg-[#10b981]" />
                        3B / CMP-08 Filed
                      </span>
                      <strong className="text-slate-900 dark:text-slate-100">
                        {summary.stageFiledCount}
                      </strong>
                    </div>
                    <div className="flex items-center justify-between text-slate-600 dark:text-slate-300 tabular-nums">
                      <span className="inline-flex items-center gap-2">
                        <span className="w-2 h-2 rounded-xs bg-amber-600 dark:bg-amber-400" />
                        GSTR-1 / Challan Ready
                      </span>
                      <strong className="text-slate-900 dark:text-slate-100">
                        {summary.stage1OnlyCount}
                      </strong>
                    </div>
                    <div className="flex items-center justify-between text-slate-600 dark:text-slate-300 tabular-nums">
                      <span className="inline-flex items-center gap-2">
                        <span className="w-2 h-2 rounded-xs bg-slate-300 dark:bg-slate-600" />
                        Pending Action
                      </span>
                      <strong className="text-slate-900 dark:text-slate-100">
                        {summary.stagePendingCount}
                      </strong>
                    </div>
                  </div>
                </div>

                {/* Fee Collection Ring */}
                <div className="flex items-center gap-4 sm:gap-5">
                  <DonutRing
                    centerValue={`${feePct}%`}
                    centerLabel="Collected"
                    segments={[
                      {
                        label: 'Collected',
                        value: summary.collectedFeeAmount,
                        colorClass: 'text-[#0B1C36] dark:text-[#60a5fa]',
                      },
                      {
                        label: 'Pending',
                        value: summary.pendingFeeAmount,
                        colorClass: 'text-slate-200 dark:text-slate-700',
                      },
                    ]}
                  />
                  <div className="flex-1 min-w-0 space-y-2 text-xs">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      Monthly Consultancy Fees
                    </div>
                    <div className="flex items-center justify-between text-slate-600 dark:text-slate-300 tabular-nums">
                      <span className="inline-flex items-center gap-2">
                        <span className="w-2 h-2 rounded-xs bg-[#0B1C36] dark:bg-[#60a5fa]" />
                        Collected ({summary.paidCount})
                      </span>
                      <strong className="text-emerald-700 dark:text-emerald-400">
                        {formatINR(summary.collectedFeeAmount)}
                      </strong>
                    </div>
                    <div className="flex items-center justify-between text-slate-600 dark:text-slate-300 tabular-nums">
                      <span className="inline-flex items-center gap-2">
                        <span className="w-2 h-2 rounded-xs bg-slate-200 dark:bg-slate-700" />
                        Pending ({summary.unpaidCount})
                      </span>
                      <strong className="text-slate-900 dark:text-slate-100">
                        {formatINR(summary.pendingFeeAmount)}
                      </strong>
                    </div>
                    <div className="pt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      Total Billing: {formatINR(summary.totalFeeExpected)}
                    </div>
                  </div>
                </div>
              </div>
            </section>
          </div>

          {/* Secondary Graphics Row: Portfolio Mix & GST Slab Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Portfolio & Supply Mix Visual Bars */}
            <section className="k9-surface p-5 sm:p-6 space-y-5">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                  Client Portfolio &amp; Transaction Mix
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Aggregate client distribution and invoice categories
                </p>
              </div>

              {/* Registration Type Proportion Bar */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    GST Registration Split
                  </span>
                  <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                    {summary.regularCount} Regular · {summary.compositionCount}{' '}
                    Composition{summary.govtTdsCount > 0 ? ` · ${summary.govtTdsCount} Govt (GSTR-7)` : ''}
                  </span>
                </div>
                <div className="h-3 w-full rounded-md bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
                  <div
                    style={{
                      width: `${
                        summary.totalClients > 0
                          ? (summary.regularCount / summary.totalClients) * 100
                          : 0
                      }%`,
                    }}
                    className="bg-[#0B1C36] dark:bg-blue-400 transition-all"
                  />
                  <div
                    style={{
                      width: `${
                        summary.totalClients > 0
                          ? (summary.compositionCount / summary.totalClients) * 100
                          : 0
                      }%`,
                    }}
                    className="bg-[#008648] dark:bg-teal-400 transition-all"
                  />
                  {summary.govtTdsCount > 0 && (
                    <div
                      style={{
                        width: `${
                          summary.totalClients > 0
                            ? (summary.govtTdsCount / summary.totalClients) * 100
                            : 0
                        }%`,
                      }}
                      className="bg-sky-500 dark:bg-sky-400 transition-all"
                    />
                  )}
                </div>
              </div>

              {/* Business Mode Split */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    Trade Profile Mix
                  </span>
                  <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                    {summary.generalCount} General · {summary.armsCount} Arms &amp;
                    Ammunition
                  </span>
                </div>
                <div className="h-3 w-full rounded-md bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
                  <div
                    style={{
                      width: `${
                        summary.totalClients > 0
                          ? (summary.generalCount / summary.totalClients) * 100
                          : 0
                      }%`,
                    }}
                    className="bg-slate-700 dark:bg-slate-400 transition-all"
                  />
                  <div
                    style={{
                      width: `${
                        summary.totalClients > 0
                          ? (summary.armsCount / summary.totalClients) * 100
                          : 0
                      }%`,
                    }}
                    className="bg-amber-600 transition-all"
                  />
                </div>
              </div>

              {/* Monthly Volume Breakdown */}
              <div className="space-y-2 pt-1 border-t border-slate-200 dark:border-slate-800">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    {formatMonthLabel(selectedMonth)} Volume Split
                  </span>
                  <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                    {summary.monthInvoiceCount} bills
                  </span>
                </div>
                <div className="h-3 w-full rounded-md bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
                  <div
                    style={{
                      width: `${
                        totalVolume > 0
                          ? (summary.b2bSalesTotal / totalVolume) * 100
                          : 0
                      }%`,
                    }}
                    className="bg-[#008648] dark:bg-teal-400 transition-all"
                  />
                  <div
                    style={{
                      width: `${
                        totalVolume > 0
                          ? (summary.b2cSalesTotal / totalVolume) * 100
                          : 0
                      }%`,
                    }}
                    className="bg-emerald-400 dark:bg-teal-600 transition-all"
                  />
                  <div
                    style={{
                      width: `${
                        totalVolume > 0
                          ? (summary.purchaseTotal / totalVolume) * 100
                          : 0
                      }%`,
                    }}
                    className="bg-[#0B1C36] dark:bg-blue-400 transition-all"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2 pt-1 text-xs tabular-nums">
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">
                      B2B Sales ({summary.b2bSalesCount})
                    </div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                      {formatINR(summary.b2bSalesTotal)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">
                      B2C Retail ({summary.b2cSalesCount})
                    </div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                      {formatINR(summary.b2cSalesTotal)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">
                      Purchases ({summary.purchaseCount})
                    </div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                      {formatINR(summary.purchaseTotal)}
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* GST Rate Slab Visual Breakdown */}
            <section className="k9-surface p-5 sm:p-6 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                    GST Tax Slab Distribution
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Combined taxable value by GST rate in{' '}
                    {formatMonthLabel(selectedMonth)}
                  </p>
                </div>
              </div>

              {summary.slabRows.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  No invoices recorded in {formatMonthLabel(selectedMonth)} yet.
                </div>
              ) : (
                <div className="space-y-3.5">
                  {summary.slabRows.map((row) => {
                    const widthPct = Math.max(
                      4,
                      Math.round((row.taxable / maxSlabTaxable) * 100)
                    );
                    return (
                      <div key={row.rate} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs tabular-nums">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {row.rate}% GST{' '}
                            <span className="font-normal text-slate-500 dark:text-slate-400">
                              · {row.count} {row.count === 1 ? 'entry' : 'entries'}
                            </span>
                          </span>
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {formatINR(row.taxable)}
                          </span>
                        </div>
                        <div className="h-2.5 w-full rounded-md bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            style={{ width: `${widthPct}%` }}
                            className="h-full rounded-md bg-gradient-to-r from-[#0B1C36] to-[#008648] dark:from-blue-500 dark:to-teal-400 transition-all"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </>
      )}

      {/* Quick Workspace Navigation */}
      <section className="space-y-3">
        <div className="flex items-center justify-between px-0.5">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
            Workspace Tools
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Open any module directly
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3">
          {WORKSPACE_MODULES.map((mod) => {
            const Icon = mod.icon;
            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => onNavigateTab(mod.id)}
                className="k9-surface p-4 text-left hover:border-teal-500 dark:hover:border-teal-500 hover:bg-teal-50/20 dark:hover:bg-teal-950/25 transition-colors flex flex-col justify-between gap-3 min-h-[104px] cursor-pointer group"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 group-hover:bg-teal-600 group-hover:text-white transition-colors flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4" />
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-teal-700 dark:group-hover:text-teal-400 group-hover:translate-x-0.5 transition-all shrink-0" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {mod.title}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                    {mod.description}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
