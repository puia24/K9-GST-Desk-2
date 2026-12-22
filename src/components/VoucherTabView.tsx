import {
  Download,
  Edit3,
  FilePlus2,
  Plus,
  Printer,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  amountToGrandTotalWords,
  formatExactINR,
  formatExactNumberIN,
  formatGrandTotalINR,
  formatGrandTotalNumberIN,
  formatNumberIN,
  getFigureRoundRuleLabel,
  getGrandTotalRoundOff,
} from '../data/indianStates';
import { useFigureRounding } from '../hooks/useFigureRounding';
import { VoucherItem, VoucherRecord } from '../types/voucher';
import { exportVoucherPdf } from '../utils/voucherExport';
import { FigureRoundOffControl } from './FigureRoundOffControl';

const STORAGE_VOUCHERS_KEY = 'k9_vouchers_v1';

interface DraftVoucherRow {
  id: string;
  description: string;
  rate: string;
  quantity: string;
}

function createId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function createEmptyRow(): DraftVoucherRow {
  return {
    id: createId('v-item'),
    description: '',
    rate: '',
    quantity: '1',
  };
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDisplayDate(isoDate: string): string {
  const parts = isoDate.trim().split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

function formatQty(val: number): string {
  if (!Number.isFinite(val)) return '0';
  return Number.isInteger(val) ? String(val) : String(Number(val.toFixed(3)));
}

function readStoredVouchers(): VoucherRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_VOUCHERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as VoucherRecord[]) : [];
  } catch {
    return [];
  }
}

export function VoucherTabView() {
  const { roundMode } = useFigureRounding();
  const [savedVouchers, setSavedVouchers] = useState<VoucherRecord[]>(() =>
    readStoredVouchers()
  );
  const [editingVoucherId, setEditingVoucherId] = useState<string | null>(null);
  const [date, setDate] = useState<string>(() => getTodayIso());
  const [note, setNote] = useState<string>('');
  const [rows, setRows] = useState<DraftVoucherRow[]>(() => [
    createEmptyRow(),
    createEmptyRow(),
    createEmptyRow(),
  ]);
  const [paperSize, setPaperSize] = useState<'A4' | 'A5'>('A4');
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [statusKind, setStatusKind] = useState<'idle' | 'success' | 'error'>(
    'idle'
  );
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const parsedItems: VoucherItem[] = useMemo(
    () =>
      rows.map((r) => {
        const rateNum = Number(r.rate);
        const qtyNum = Number(r.quantity);
        return {
          id: r.id,
          description: r.description,
          rate: Number.isFinite(rateNum) && rateNum > 0 ? rateNum : 0,
          quantity: Number.isFinite(qtyNum) && qtyNum > 0 ? qtyNum : 0,
        };
      }),
    [rows]
  );

  const activeItems = useMemo(
    () =>
      parsedItems.filter(
        (item) => item.description.trim() || item.rate > 0
      ),
    [parsedItems]
  );

  const totalAmount = useMemo(
    () =>
      activeItems.reduce((sum, item) => sum + item.rate * item.quantity, 0),
    [activeItems]
  );

  const currentVoucherRecord: VoucherRecord = useMemo(
    () => ({
      id: editingVoucherId ?? 'preview-voucher',
      date: date || getTodayIso(),
      items: activeItems,
      note: note.trim(),
      totalAmount,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }),
    [editingVoucherId, date, activeItems, note, totalAmount]
  );

  const persistVouchers = (next: VoucherRecord[]) => {
    setSavedVouchers(next);
    try {
      window.localStorage.setItem(STORAGE_VOUCHERS_KEY, JSON.stringify(next));
    } catch {
      setStatusKind('error');
      setStatusMessage('Could not save to browser storage (storage limit reached).');
    }
  };

  const handleRowChange = (
    id: string,
    field: 'description' | 'rate' | 'quantity',
    value: string
  ) => {
    setRows((prev) =>
      prev.map((row) => (row.id === id ? { ...row, [field]: value } : row))
    );
  };

  const handleAddRow = () => {
    setRows((prev) => [...prev, createEmptyRow()]);
  };

  const handleRemoveRow = (id: string) => {
    setRows((prev) => {
      if (prev.length <= 1) return [createEmptyRow()];
      return prev.filter((row) => row.id !== id);
    });
  };

  const handleNewVoucher = (message = '') => {
    setEditingVoucherId(null);
    setConfirmDeleteId(null);
    setDate(getTodayIso());
    setNote('');
    setRows([createEmptyRow(), createEmptyRow(), createEmptyRow()]);
    if (message) {
      setStatusKind('success');
      setStatusMessage(message);
    } else {
      setStatusKind('idle');
      setStatusMessage('');
    }
  };

  const handleSaveVoucher = () => {
    if (activeItems.length === 0) {
      setStatusKind('error');
      setStatusMessage('Add at least one item in the voucher list.');
      return;
    }

    const nowIso = new Date().toISOString();
    if (editingVoucherId) {
      const next = savedVouchers.map((v) =>
        v.id === editingVoucherId
          ? {
              ...currentVoucherRecord,
              id: editingVoucherId,
              createdAt: v.createdAt,
              updatedAt: nowIso,
            }
          : v
      );
      persistVouchers(next);
      setStatusKind('success');
      setStatusMessage(`Updated Voucher (${formatDisplayDate(currentVoucherRecord.date)}).`);
      return;
    }

    const created: VoucherRecord = {
      ...currentVoucherRecord,
      id: createId('voucher'),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    persistVouchers([created, ...savedVouchers]);
    setEditingVoucherId(created.id);
    setStatusKind('success');
    setStatusMessage(
      `Saved Voucher (${formatDisplayDate(created.date)}) locally (separate from GST Sales Ledger).`
    );
  };

  const handleLoadVoucher = (voucher: VoucherRecord) => {
    setEditingVoucherId(voucher.id);
    setDate(voucher.date);
    setNote(voucher.note ?? '');
    setRows(
      voucher.items.length > 0
        ? voucher.items.map((item) => ({
            id: item.id || createId('v-item'),
            description: item.description,
            rate: item.rate ? String(item.rate) : '',
            quantity: item.quantity ? String(item.quantity) : '1',
          }))
        : [createEmptyRow()]
    );
    setStatusKind('idle');
    setStatusMessage(
      `Loaded Voucher (${formatDisplayDate(voucher.date)}) for editing or reprint.`
    );
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleDeleteVoucher = (voucher: VoucherRecord) => {
    const next = savedVouchers.filter((v) => v.id !== voucher.id);
    persistVouchers(next);
    setConfirmDeleteId(null);
    if (editingVoucherId === voucher.id) {
      setEditingVoucherId(null);
    }
    setStatusKind('success');
    setStatusMessage(`Deleted Voucher (${formatDisplayDate(voucher.date)}).`);
  };

  const filteredVouchers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return savedVouchers;
    return savedVouchers.filter(
      (v) =>
        v.date.toLowerCase().includes(q) ||
        formatDisplayDate(v.date).toLowerCase().includes(q) ||
        v.note.toLowerCase().includes(q) ||
        v.items.some((item) => item.description.toLowerCase().includes(q))
    );
  }, [savedVouchers, searchQuery]);

  const isA5 = paperSize === 'A5';
  const { roundOffDiff } = getGrandTotalRoundOff(
    currentVoucherRecord.totalAmount,
    roundMode
  );
  const isRoundedTotal = roundMode !== 'exact';
  const roundRuleLabel = getFigureRoundRuleLabel(roundMode);
  const formattedRoundDiff = `${roundOffDiff >= 0 ? '+' : '-'}₹${formatExactNumberIN(Math.abs(roundOffDiff))}`;

  return (
    <div className="space-y-6">
      {/* Voucher Toolbar */}
      <div className="no-print k9-surface p-4 sm:p-5 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Simple Voucher
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            Date leh particulars chauh — Dealer/Customer hming leh Voucher No. a ngai lo, Signatory-ah Treasurer chiah a lang ang.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 xl:justify-end">
          {editingVoucherId && (
            <button
              type="button"
              onClick={() => handleNewVoucher()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-md hover:bg-rose-100 dark:hover:bg-rose-950/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              Cancel Edit
            </button>
          )}

          <button
            type="button"
            onClick={() => handleNewVoucher()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FilePlus2 className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
            New Voucher
          </button>

          <button
            type="button"
            onClick={handleSaveVoucher}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            {editingVoucherId ? 'Update Voucher' : 'Save Voucher'}
          </button>

          <FigureRoundOffControl id="voucher-round-off-select" />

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
            onClick={() => exportVoucherPdf(currentVoucherRecord, paperSize)}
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
            Print Voucher ({paperSize})
          </button>
        </div>
      </div>

      {statusMessage && (
        <div
          role="status"
          className={`no-print text-xs font-medium rounded-lg px-4 py-2.5 border ${
            statusKind === 'error'
              ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 border-rose-200 dark:border-rose-800'
              : statusKind === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800'
                : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
          }`}
        >
          {statusMessage}
        </div>
      )}

      {/* Date & Optional Note only */}
      <section className="no-print k9-surface p-5">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
          <div>
            <label
              htmlFor="voucher-date"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Date
            </label>
            <input
              id="voucher-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full min-h-[40px] px-3 py-2 text-sm bg-white dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
            />
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="voucher-note"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Note / Remarks (Optional)
            </label>
            <input
              id="voucher-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional note or purpose"
              className="w-full min-h-[40px] px-3 py-2 text-sm bg-white dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
            />
          </div>
        </div>
      </section>

      {/* Voucher Items Entry Table */}
      <section className="no-print k9-surface overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Voucher List
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Sl. No. · Particulars / Items · Rate · Qnty · Total Amount
            </p>
          </div>
          <button
            type="button"
            onClick={handleAddRow}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Item
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse min-w-[640px]">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <th className="py-2.5 px-3 text-center w-16">Sl. No.</th>
                <th className="py-2.5 px-3 text-left">Particulars / Items</th>
                <th className="py-2.5 px-3 text-right w-36">Rate (₹)</th>
                <th className="py-2.5 px-3 text-center w-28">Qnty</th>
                <th className="py-2.5 px-3 text-right w-40">Total Amount (₹)</th>
                <th className="py-2.5 px-2 w-12" aria-label="Actions" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {rows.map((row, index) => {
                const rateVal = Number(row.rate) || 0;
                const qtyVal = Number(row.quantity) || 0;
                const rowTotal = rateVal > 0 && qtyVal > 0 ? rateVal * qtyVal : 0;

                return (
                  <tr
                    key={row.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                  >
                    <td className="py-2 px-3 text-center text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {index + 1}
                    </td>
                    <td className="py-2 px-3">
                      <input
                        type="text"
                        value={row.description}
                        onChange={(e) =>
                          handleRowChange(row.id, 'description', e.target.value)
                        }
                        placeholder="Enter item / particulars"
                        aria-label={`Item ${index + 1} particulars`}
                        className="w-full min-h-[38px] px-2.5 py-1.5 text-sm bg-white dark:bg-slate-900/60 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
                      />
                    </td>
                    <td className="py-2 px-3">
                      <input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="any"
                        value={row.rate}
                        onChange={(e) =>
                          handleRowChange(row.id, 'rate', e.target.value)
                        }
                        placeholder="0.00"
                        aria-label={`Item ${index + 1} rate`}
                        className="no-spinner w-full min-h-[38px] px-2.5 py-1.5 text-sm text-right font-mono tabular-nums bg-white dark:bg-slate-900/60 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
                      />
                    </td>
                    <td className="py-2 px-3">
                      <input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="any"
                        value={row.quantity}
                        onChange={(e) =>
                          handleRowChange(row.id, 'quantity', e.target.value)
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && index === rows.length - 1) {
                            e.preventDefault();
                            handleAddRow();
                          }
                        }}
                        placeholder="1"
                        aria-label={`Item ${index + 1} quantity`}
                        className="no-spinner w-full min-h-[38px] px-2.5 py-1.5 text-sm text-center font-mono tabular-nums bg-white dark:bg-slate-900/60 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
                      />
                    </td>
                    <td className="py-2 px-3 text-right text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {formatNumberIN(rowTotal)}
                    </td>
                    <td className="py-2 px-2 text-center">
                      <button
                        type="button"
                        onClick={() => handleRemoveRow(row.id)}
                        title="Remove row"
                        aria-label={`Remove item ${index + 1}`}
                        className="inline-flex items-center justify-center w-8 h-8 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              {isRoundedTotal && roundOffDiff !== 0 && (
                <>
                  <tr className="bg-slate-50/70 dark:bg-slate-800/40 border-t border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300">
                    <td colSpan={4} className="py-2 px-3 text-right font-medium">
                      Sub Total
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">
                      {formatExactINR(totalAmount)}
                    </td>
                    <td />
                  </tr>
                  <tr className="bg-slate-50/70 dark:bg-slate-800/40 text-xs text-teal-800 dark:text-teal-300">
                    <td colSpan={4} className="py-1.5 px-3 text-right font-medium">
                      Round Off ({roundRuleLabel})
                    </td>
                    <td className="py-1.5 px-3 text-right font-mono tabular-nums font-semibold">
                      {formattedRoundDiff}
                    </td>
                    <td />
                  </tr>
                </>
              )}
              <tr className="bg-slate-50 dark:bg-slate-800/70 border-t border-slate-300 dark:border-slate-700">
                <td
                  colSpan={4}
                  className="py-3 px-3 text-right text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200"
                >
                  Total Amount
                </td>
                <td className="py-3 px-3 text-right text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                  {formatGrandTotalINR(totalAmount)}
                </td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      {/* Printable Plain Voucher Preview Sheet */}
      <section className="space-y-2.5">
        <div className="no-print flex items-center justify-between gap-2 px-1">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
            Printable Preview ({paperSize} Voucher)
          </span>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Print / PDF ah chuan a hnuai mi chiah hi a chhuak ang
          </span>
        </div>

        <div
          className={`print-only-container bg-white border border-slate-300 text-slate-900 mx-auto w-full ${
            isA5
              ? 'print-paper-a5 max-w-[580px] p-4 sm:p-6 text-[11px]'
              : 'max-w-[900px] p-6 sm:p-10 text-sm'
          }`}
        >
          {/* Simple Centered Title */}
          <div className="text-center border-b-2 border-slate-900 pb-3 mb-4">
            <h2
              className={`font-bold tracking-[0.14em] uppercase text-slate-900 ${
                isA5 ? 'text-xl' : 'text-2xl'
              }`}
            >
              VOUCHER
            </h2>
          </div>

          {/* Date Only */}
          <div className="flex justify-end mb-4 text-xs">
            <div>
              <span className="text-slate-500 font-medium">Date: </span>
              <span className="font-mono tabular-nums font-bold text-slate-900">
                {formatDisplayDate(currentVoucherRecord.date)}
              </span>
            </div>
          </div>

          {/* Exact 5-Column Plain Voucher Table */}
          <table className="w-full border-collapse border border-slate-400">
            <thead>
              <tr className="bg-slate-900 text-white text-xs">
                <th className="border border-slate-700 py-2 px-2 text-center w-14">
                  Sl. No.
                </th>
                <th className="border border-slate-700 py-2 px-2.5 text-left">
                  Particulars / Items
                </th>
                <th className="border border-slate-700 py-2 px-2.5 text-right w-24">
                  Rate
                </th>
                <th className="border border-slate-700 py-2 px-2 text-center w-16">
                  Qnty
                </th>
                <th className="border border-slate-700 py-2 px-2.5 text-right w-28">
                  Total Amount
                </th>
              </tr>
            </thead>
            <tbody>
              {currentVoucherRecord.items.length === 0 ? (
                <tr>
                  <td className="border border-slate-300 py-6 px-2 text-center text-slate-400">
                    1
                  </td>
                  <td className="border border-slate-300 py-6 px-2.5 text-slate-400 italic">
                    Add items above to preview your Voucher
                  </td>
                  <td className="border border-slate-300 py-6 px-2.5 text-right font-mono tabular-nums text-slate-400">
                    0.00
                  </td>
                  <td className="border border-slate-300 py-6 px-2 text-center font-mono tabular-nums text-slate-400">
                    0
                  </td>
                  <td className="border border-slate-300 py-6 px-2.5 text-right font-mono tabular-nums text-slate-400">
                    0.00
                  </td>
                </tr>
              ) : (
                currentVoucherRecord.items.map((item, idx) => (
                  <tr key={item.id}>
                    <td className="border border-slate-300 py-2 px-2 text-center font-mono tabular-nums text-slate-700">
                      {idx + 1}
                    </td>
                    <td className="border border-slate-300 py-2 px-2.5 text-slate-900">
                      {item.description.trim() || '-'}
                    </td>
                    <td className="border border-slate-300 py-2 px-2.5 text-right font-mono tabular-nums text-slate-900">
                      {formatNumberIN(item.rate)}
                    </td>
                    <td className="border border-slate-300 py-2 px-2 text-center font-mono tabular-nums text-slate-900">
                      {formatQty(item.quantity)}
                    </td>
                    <td className="border border-slate-300 py-2 px-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {formatNumberIN(item.rate * item.quantity)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            <tfoot>
              {isRoundedTotal && roundOffDiff !== 0 && (
                <>
                  <tr className="bg-slate-50 text-slate-700 text-xs">
                    <td
                      colSpan={4}
                      className="border border-slate-300 py-1.5 px-2.5 text-right font-medium"
                    >
                      Sub Total
                    </td>
                    <td className="border border-slate-300 py-1.5 px-2.5 text-right font-mono tabular-nums">
                      ₹{formatExactNumberIN(currentVoucherRecord.totalAmount)}
                    </td>
                  </tr>
                  <tr className="bg-slate-50 text-slate-700 text-xs">
                    <td
                      colSpan={4}
                      className="border border-slate-300 py-1.5 px-2.5 text-right font-medium"
                    >
                      Round Off ({roundRuleLabel})
                    </td>
                    <td className="border border-slate-300 py-1.5 px-2.5 text-right font-mono tabular-nums">
                      {formattedRoundDiff}
                    </td>
                  </tr>
                </>
              )}
              <tr className="bg-slate-100 font-bold text-slate-900">
                <td
                  colSpan={4}
                  className="border border-slate-400 py-2 px-2.5 text-right text-xs uppercase tracking-wide"
                >
                  Total
                </td>
                <td className="border border-slate-400 py-2 px-2.5 text-right font-mono tabular-nums">
                  ₹{formatGrandTotalNumberIN(currentVoucherRecord.totalAmount)}
                </td>
              </tr>
            </tfoot>
          </table>

          {/* Amount in Words */}
          <div className="mt-3 text-xs text-slate-700">
            <span className="font-semibold text-slate-900">
              Amount in words:{' '}
            </span>
            <span>
              {amountToGrandTotalWords(currentVoucherRecord.totalAmount)}
            </span>
          </div>

          {currentVoucherRecord.note && (
            <div className="mt-2.5 text-xs text-slate-700">
              <span className="font-semibold text-slate-900">Note: </span>
              <span>{currentVoucherRecord.note}</span>
            </div>
          )}

          {/* Signatory: Treasurer ONLY */}
          <div className="mt-16 pt-2 flex justify-end text-xs">
            <div className="text-center min-w-[160px]">
              <div className="border-t border-slate-400 pt-1.5 font-semibold text-slate-900">
                Treasurer
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Saved Vouchers History (Local Only) */}
      <section className="no-print k9-surface overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Saved Vouchers
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {savedVouchers.length}{' '}
              {savedVouchers.length === 1 ? 'voucher' : 'vouchers'} saved on this device
            </p>
          </div>

          {savedVouchers.length > 0 && (
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search date, item, note..."
                className="w-full min-h-[36px] pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
              />
            </div>
          )}
        </div>

        {savedVouchers.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
            No Vouchers saved yet. Add items above, then tap{' '}
            <strong className="text-slate-700 dark:text-slate-200">
              Save Voucher
            </strong>
            .
          </div>
        ) : filteredVouchers.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
            No Vouchers match &ldquo;{searchQuery}&rdquo;.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse min-w-[540px] text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 font-semibold">
                  <th className="py-2.5 px-4 text-left">Date</th>
                  <th className="py-2.5 px-3 text-left">Items Summary</th>
                  <th className="py-2.5 px-3 text-right">Amount</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredVouchers.map((voucher) => {
                  const isEditingThis = editingVoucherId === voucher.id;
                  const summary = voucher.items
                    .map((i) => i.description.trim())
                    .filter(Boolean)
                    .slice(0, 3)
                    .join(', ');
                  return (
                    <tr
                      key={voucher.id}
                      className={
                        isEditingThis
                          ? 'bg-teal-50/70 dark:bg-teal-950/25'
                          : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30'
                      }
                    >
                      <td className="py-2.5 px-4 font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {formatDisplayDate(voucher.date)}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">
                        {summary || `${voucher.items.length} item(s)`}
                        {voucher.items.length > 3 ? ` +${voucher.items.length - 3} more` : ''}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {formatGrandTotalINR(voucher.totalAmount)}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleLoadVoucher(voucher)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => exportVoucherPdf(voucher, paperSize)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                          >
                            <Download className="w-3 h-3" />
                            PDF
                          </button>
                          {confirmDeleteId === voucher.id ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handleDeleteVoucher(voucher)}
                                className="px-2.5 py-1.5 rounded bg-rose-600 text-white font-semibold hover:bg-rose-700 cursor-pointer"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                              >
                                No
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(voucher.id)}
                              title="Delete Voucher"
                              aria-label={`Delete voucher from ${formatDisplayDate(voucher.date)}`}
                              className="inline-flex items-center justify-center w-7 h-7 rounded border border-slate-300 dark:border-slate-700 text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 hover:border-rose-300 dark:hover:border-rose-800 cursor-pointer"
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
        )}
      </section>
    </div>
  );
}
