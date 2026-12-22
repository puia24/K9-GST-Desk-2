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
import { useEffect, useMemo, useState } from 'react';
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
import {
  CashMemoCustomerDetails,
  CashMemoDealerDetails,
  CashMemoItem,
  CashMemoRecord,
} from '../types/cashMemo';
import { exportCashMemoPdf } from '../utils/cashMemoExport';
import { FigureRoundOffControl } from './FigureRoundOffControl';

const STORAGE_MEMOS_KEY = 'k9_cash_memos_v1';
const STORAGE_LAST_DEALER_KEY = 'k9_cash_memo_dealer_v1';

interface DraftCashMemoRow {
  id: string;
  description: string;
  rate: string;
  quantity: string;
}

function createId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function createEmptyRow(): DraftCashMemoRow {
  return {
    id: createId('cm-item'),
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

function readStoredMemos(): CashMemoRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_MEMOS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CashMemoRecord[]) : [];
  } catch {
    return [];
  }
}

function readLastDealer(): CashMemoDealerDetails {
  const empty: CashMemoDealerDetails = {
    name: '',
    tagline: '',
    address: '',
    phone: '',
    email: '',
  };
  if (typeof window === 'undefined') return empty;
  try {
    const raw = window.localStorage.getItem(STORAGE_LAST_DEALER_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<CashMemoDealerDetails>;
    return {
      name: typeof parsed.name === 'string' ? parsed.name : '',
      tagline: typeof parsed.tagline === 'string' ? parsed.tagline : '',
      address: typeof parsed.address === 'string' ? parsed.address : '',
      phone: typeof parsed.phone === 'string' ? parsed.phone : '',
      email: typeof parsed.email === 'string' ? parsed.email : '',
    };
  } catch {
    return empty;
  }
}

function suggestNextMemoNo(memos: CashMemoRecord[]): string {
  let maxNum = 0;
  for (const m of memos) {
    const match = /(\d+)\s*$/.exec((m.memoNo || '').trim());
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) {
        maxNum = n;
      }
    }
  }
  return `CM-${String(maxNum + 1).padStart(3, '0')}`;
}

export function CashMemoTabView() {
  const { roundMode } = useFigureRounding();
  const [savedMemos, setSavedMemos] = useState<CashMemoRecord[]>(() =>
    readStoredMemos()
  );
  const [editingMemoId, setEditingMemoId] = useState<string | null>(null);
  const [dealer, setDealer] = useState<CashMemoDealerDetails>(() =>
    readLastDealer()
  );
  const [customer, setCustomer] = useState<CashMemoCustomerDetails>({
    name: '',
    address: '',
    phone: '',
  });
  const [memoNo, setMemoNo] = useState<string>(() =>
    suggestNextMemoNo(readStoredMemos())
  );
  const [date, setDate] = useState<string>(() => getTodayIso());
  const [note, setNote] = useState<string>('');
  const [rows, setRows] = useState<DraftCashMemoRow[]>(() => [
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

  // Persist dealer defaults locally whenever user edits dealer name/details
  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_LAST_DEALER_KEY,
        JSON.stringify(dealer)
      );
    } catch {
      // Ignore storage quota issues
    }
  }, [dealer]);

  const parsedItems: CashMemoItem[] = useMemo(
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

  const currentMemoRecord: CashMemoRecord = useMemo(
    () => ({
      id: editingMemoId ?? 'preview-cash-memo',
      memoNo: memoNo.trim() || 'CM-001',
      date: date || getTodayIso(),
      dealer: {
        name: dealer.name.trim(),
        tagline: dealer.tagline?.trim() ?? '',
        address: dealer.address.trim(),
        phone: dealer.phone.trim(),
        email: dealer.email?.trim() ?? '',
      },
      customer: {
        name: customer.name.trim(),
        address: customer.address.trim(),
        phone: customer.phone.trim(),
      },
      items: activeItems,
      note: note.trim(),
      totalAmount,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }),
    [editingMemoId, memoNo, date, dealer, customer, activeItems, note, totalAmount]
  );

  const persistMemos = (next: CashMemoRecord[]) => {
    setSavedMemos(next);
    try {
      window.localStorage.setItem(STORAGE_MEMOS_KEY, JSON.stringify(next));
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

  const handleNewMemo = (keepDealer = true, message = '') => {
    setEditingMemoId(null);
    setConfirmDeleteId(null);
    if (!keepDealer) {
      setDealer({ name: '', tagline: '', address: '', phone: '', email: '' });
    }
    setCustomer({ name: '', address: '', phone: '' });
    setMemoNo(suggestNextMemoNo(savedMemos));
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

  const handleSaveMemo = () => {
    if (!dealer.name.trim()) {
      setStatusKind('error');
      setStatusMessage('Enter Dealer / Shop Name before saving the Cash Memo.');
      return;
    }
    if (activeItems.length === 0) {
      setStatusKind('error');
      setStatusMessage('Add at least one item in the memo list.');
      return;
    }

    const nowIso = new Date().toISOString();
    const cleanMemoNo = memoNo.trim() || suggestNextMemoNo(savedMemos);

    if (editingMemoId) {
      const next = savedMemos.map((m) =>
        m.id === editingMemoId
          ? {
              ...currentMemoRecord,
              id: editingMemoId,
              memoNo: cleanMemoNo,
              createdAt: m.createdAt,
              updatedAt: nowIso,
            }
          : m
      );
      persistMemos(next);
      setMemoNo(cleanMemoNo);
      setStatusKind('success');
      setStatusMessage(`Updated Cash Memo ${cleanMemoNo}.`);
      return;
    }

    const created: CashMemoRecord = {
      ...currentMemoRecord,
      id: createId('cash-memo'),
      memoNo: cleanMemoNo,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const next = [created, ...savedMemos];
    persistMemos(next);
    setEditingMemoId(created.id);
    setMemoNo(cleanMemoNo);
    setStatusKind('success');
    setStatusMessage(
      `Saved Cash Memo ${cleanMemoNo} locally (separate from GST Sales Ledger).`
    );
  };

  const handleLoadMemo = (memo: CashMemoRecord) => {
    setEditingMemoId(memo.id);
    setDealer({
      name: memo.dealer.name ?? '',
      tagline: memo.dealer.tagline ?? '',
      address: memo.dealer.address ?? '',
      phone: memo.dealer.phone ?? '',
      email: memo.dealer.email ?? '',
    });
    setCustomer({
      name: memo.customer.name ?? '',
      address: memo.customer.address ?? '',
      phone: memo.customer.phone ?? '',
    });
    setMemoNo(memo.memoNo);
    setDate(memo.date);
    setNote(memo.note ?? '');
    setRows(
      memo.items.length > 0
        ? memo.items.map((item) => ({
            id: item.id || createId('cm-item'),
            description: item.description,
            rate: item.rate ? String(item.rate) : '',
            quantity: item.quantity ? String(item.quantity) : '1',
          }))
        : [createEmptyRow()]
    );
    setStatusKind('idle');
    setStatusMessage(`Loaded Cash Memo ${memo.memoNo} for editing or reprint.`);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleDeleteMemo = (memo: CashMemoRecord) => {
    const next = savedMemos.filter((m) => m.id !== memo.id);
    persistMemos(next);
    setConfirmDeleteId(null);
    if (editingMemoId === memo.id) {
      setEditingMemoId(null);
      setMemoNo(suggestNextMemoNo(next));
    }
    setStatusKind('success');
    setStatusMessage(`Deleted Cash Memo ${memo.memoNo}.`);
  };

  const filteredMemos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return savedMemos;
    return savedMemos.filter(
      (m) =>
        m.memoNo.toLowerCase().includes(q) ||
        m.dealer.name.toLowerCase().includes(q) ||
        m.customer.name.toLowerCase().includes(q) ||
        m.date.toLowerCase().includes(q) ||
        m.items.some((item) => item.description.toLowerCase().includes(q))
    );
  }, [savedMemos, searchQuery]);

  const isA5 = paperSize === 'A5';
  const { roundOffDiff } = getGrandTotalRoundOff(
    currentMemoRecord.totalAmount,
    roundMode
  );
  const isRoundedTotal = roundMode !== 'exact';
  const roundRuleLabel = getFigureRoundRuleLabel(roundMode);
  const formattedRoundDiff = `${roundOffDiff >= 0 ? '+' : '-'}₹${formatExactNumberIN(Math.abs(roundOffDiff))}`;

  return (
    <div className="space-y-6">
      {/* Cash Memo Toolbar */}
      <div className="no-print k9-surface p-4 sm:p-5 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Simple Cash Memo
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            Type any Dealer Details directly — no client shop or GSTIN needed. Saved separately on this device (does not affect GST Returns).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 xl:justify-end">
          {editingMemoId && (
            <button
              type="button"
              onClick={() => handleNewMemo(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-md hover:bg-rose-100 dark:hover:bg-rose-950/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              Cancel Edit
            </button>
          )}

          <button
            type="button"
            onClick={() => handleNewMemo(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FilePlus2 className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
            New Memo
          </button>

          <button
            type="button"
            onClick={handleSaveMemo}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            {editingMemoId ? 'Update Memo' : 'Save Memo'}
          </button>

          <FigureRoundOffControl id="cash-memo-round-off-select" />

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
            onClick={() => exportCashMemoPdf(currentMemoRecord, paperSize)}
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
            Print Memo ({paperSize})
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

      {/* Dealer Details + Memo/Customer Details */}
      <div className="no-print grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
        {/* Dealer Details (No GSTIN required) */}
        <section className="k9-surface p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Dealer Details (From)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Ziah chawp mai tur — GSTIN a ngai lo
              </p>
            </div>
            {(dealer.name || dealer.address || dealer.phone || dealer.tagline || dealer.email) && (
              <button
                type="button"
                onClick={() =>
                  setDealer({
                    name: '',
                    tagline: '',
                    address: '',
                    phone: '',
                    email: '',
                  })
                }
                className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 whitespace-nowrap cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label
                htmlFor="cm-dealer-name"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Dealer / Shop Name *
              </label>
              <input
                id="cm-dealer-name"
                type="text"
                value={dealer.name}
                onChange={(e) =>
                  setDealer((prev) => ({ ...prev, name: e.target.value }))
                }
                placeholder="e.g. Zoram General Store"
                className="w-full min-h-[40px] px-3 py-2 text-sm bg-white dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="cm-dealer-tagline"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Subtitle / Business Line (Optional)
              </label>
              <input
                id="cm-dealer-tagline"
                type="text"
                value={dealer.tagline ?? ''}
                onChange={(e) =>
                  setDealer((prev) => ({ ...prev, tagline: e.target.value }))
                }
                placeholder="e.g. Dealers in Grocery, Hardware & Daily Needs"
                className="w-full min-h-[40px] px-3 py-2 text-sm bg-white dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="cm-dealer-address"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Dealer Address
              </label>
              <input
                id="cm-dealer-address"
                type="text"
                value={dealer.address}
                onChange={(e) =>
                  setDealer((prev) => ({ ...prev, address: e.target.value }))
                }
                placeholder="e.g. Bazar Bungkawn, Aizawl, Mizoram"
                className="w-full min-h-[40px] px-3 py-2 text-sm bg-white dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
              />
            </div>

            <div>
              <label
                htmlFor="cm-dealer-phone"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Phone / Mobile
              </label>
              <input
                id="cm-dealer-phone"
                type="text"
                value={dealer.phone}
                onChange={(e) =>
                  setDealer((prev) => ({ ...prev, phone: e.target.value }))
                }
                placeholder="e.g. 98620 XXXXX"
                className="w-full min-h-[40px] px-3 py-2 text-sm bg-white dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
              />
            </div>

            <div>
              <label
                htmlFor="cm-dealer-email"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Email (Optional)
              </label>
              <input
                id="cm-dealer-email"
                type="email"
                value={dealer.email ?? ''}
                onChange={(e) =>
                  setDealer((prev) => ({ ...prev, email: e.target.value }))
                }
                placeholder="e.g. dealer@example.com"
                className="w-full min-h-[40px] px-3 py-2 text-sm bg-white dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
              />
            </div>
          </div>
        </section>

        {/* Memo & Customer Details */}
        <section className="k9-surface p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Memo &amp; Customer Details (To)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Memo No., Date leh leitu hming
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="cm-memo-no"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Memo No.
              </label>
              <input
                id="cm-memo-no"
                type="text"
                value={memoNo}
                onChange={(e) => setMemoNo(e.target.value)}
                placeholder="CM-001"
                className="w-full min-h-[40px] px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
              />
            </div>

            <div>
              <label
                htmlFor="cm-date"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Date
              </label>
              <input
                id="cm-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 text-sm bg-white dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="cm-customer-name"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Customer / Buyer Name (Optional)
              </label>
              <input
                id="cm-customer-name"
                type="text"
                value={customer.name}
                onChange={(e) =>
                  setCustomer((prev) => ({ ...prev, name: e.target.value }))
                }
                placeholder="Cash Customer"
                className="w-full min-h-[40px] px-3 py-2 text-sm bg-white dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
              />
            </div>

            <div>
              <label
                htmlFor="cm-customer-phone"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Customer Phone (Optional)
              </label>
              <input
                id="cm-customer-phone"
                type="text"
                value={customer.phone}
                onChange={(e) =>
                  setCustomer((prev) => ({ ...prev, phone: e.target.value }))
                }
                placeholder="Mobile number"
                className="w-full min-h-[40px] px-3 py-2 text-sm bg-white dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
              />
            </div>

            <div>
              <label
                htmlFor="cm-customer-address"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Customer Address (Optional)
              </label>
              <input
                id="cm-customer-address"
                type="text"
                value={customer.address}
                onChange={(e) =>
                  setCustomer((prev) => ({ ...prev, address: e.target.value }))
                }
                placeholder="Village / Locality"
                className="w-full min-h-[40px] px-3 py-2 text-sm bg-white dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="cm-note"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Note / Remarks (Optional)
              </label>
              <input
                id="cm-note"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. Goods once sold will not be taken back / Paid by Cash"
                className="w-full min-h-[40px] px-3 py-2 text-sm bg-white dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
              />
            </div>
          </div>
        </section>
      </div>

      {/* Memo Items Entry Table */}
      <section className="no-print k9-surface overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Memo List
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

      {/* Printable Plain Cash Memo Preview Sheet */}
      <section className="space-y-2.5">
        <div className="no-print flex items-center justify-between gap-2 px-1">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
            Printable Preview ({paperSize} Plain Cash Memo)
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
          {/* Centered Cash Memo Heading & Dealer Header */}
          <div className="text-center border-b-2 border-slate-900 pb-3 mb-4">
            <div className="text-[11px] font-bold tracking-[0.2em] uppercase text-slate-600">
              CASH MEMO
            </div>
            <h2
              className={`font-bold text-slate-900 mt-1 tracking-tight ${
                isA5 ? 'text-xl' : 'text-2xl'
              }`}
            >
              {currentMemoRecord.dealer.name || 'DEALER / SHOP NAME'}
            </h2>
            {currentMemoRecord.dealer.tagline && (
              <p className="text-xs text-slate-600 mt-0.5">
                {currentMemoRecord.dealer.tagline}
              </p>
            )}
            {currentMemoRecord.dealer.address && (
              <p className="text-xs text-slate-700 mt-1">
                {currentMemoRecord.dealer.address}
              </p>
            )}
            {(currentMemoRecord.dealer.phone ||
              currentMemoRecord.dealer.email) && (
              <p className="text-xs text-slate-700 mt-0.5">
                {[
                  currentMemoRecord.dealer.phone
                    ? `Ph: ${currentMemoRecord.dealer.phone}`
                    : '',
                  currentMemoRecord.dealer.email
                    ? `Email: ${currentMemoRecord.dealer.email}`
                    : '',
                ]
                  .filter(Boolean)
                  .join('  ·  ')}
              </p>
            )}
          </div>

          {/* Memo No / Date & Customer Row */}
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-4 pb-3 border-b border-slate-200">
            <div className="min-w-0 space-y-0.5">
              <div className="text-xs text-slate-500">To:</div>
              <div className="font-semibold text-slate-900">
                {currentMemoRecord.customer.name || 'Cash Customer'}
              </div>
              {currentMemoRecord.customer.address && (
                <div className="text-xs text-slate-700">
                  {currentMemoRecord.customer.address}
                </div>
              )}
              {currentMemoRecord.customer.phone && (
                <div className="text-xs text-slate-700">
                  Ph: {currentMemoRecord.customer.phone}
                </div>
              )}
            </div>

            <div className="sm:text-right text-xs space-y-1 shrink-0">
              <div>
                <span className="text-slate-500">Memo No.: </span>
                <span className="font-mono font-bold text-slate-900">
                  {currentMemoRecord.memoNo}
                </span>
              </div>
              <div>
                <span className="text-slate-500">Date: </span>
                <span className="font-mono tabular-nums font-medium text-slate-900">
                  {formatDisplayDate(currentMemoRecord.date)}
                </span>
              </div>
            </div>
          </div>

          {/* Exact 5-Column Plain Memo Table */}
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
              {currentMemoRecord.items.length === 0 ? (
                <tr>
                  <td className="border border-slate-300 py-6 px-2 text-center text-slate-400">
                    1
                  </td>
                  <td className="border border-slate-300 py-6 px-2.5 text-slate-400 italic">
                    Add items above to preview your Cash Memo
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
                currentMemoRecord.items.map((item, idx) => (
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
                      ₹{formatExactNumberIN(currentMemoRecord.totalAmount)}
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
                  ₹{formatGrandTotalNumberIN(currentMemoRecord.totalAmount)}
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
              {amountToGrandTotalWords(currentMemoRecord.totalAmount)}
            </span>
          </div>

          {currentMemoRecord.note && (
            <div className="mt-2.5 text-xs text-slate-700">
              <span className="font-semibold text-slate-900">Note: </span>
              <span>{currentMemoRecord.note}</span>
            </div>
          )}

          {/* Signature Footer */}
          <div className="mt-14 pt-2 flex items-end justify-between gap-6 text-xs">
            <div className="text-center min-w-[130px]">
              <div className="border-t border-slate-400 pt-1 text-slate-600">
                Receiver Signature
              </div>
            </div>
            <div className="text-right min-w-[160px]">
              <div className="text-slate-700 mb-9 font-medium">
                For {currentMemoRecord.dealer.name || 'Dealer'}
              </div>
              <div className="border-t border-slate-400 pt-1 font-semibold text-slate-900">
                Authorised Signatory
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Saved Cash Memos History (Local Only) */}
      <section className="no-print k9-surface overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Saved Cash Memos
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {savedMemos.length}{' '}
              {savedMemos.length === 1 ? 'memo' : 'memos'} saved on this device
            </p>
          </div>

          {savedMemos.length > 0 && (
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search memo, dealer, buyer..."
                className="w-full min-h-[36px] pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
              />
            </div>
          )}
        </div>

        {savedMemos.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
            No Cash Memos saved yet. Fill in Dealer Details and items above, then tap{' '}
            <strong className="text-slate-700 dark:text-slate-200">
              Save Memo
            </strong>
            .
          </div>
        ) : filteredMemos.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
            No Cash Memos match &ldquo;{searchQuery}&rdquo;.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse min-w-[640px] text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 font-semibold">
                  <th className="py-2.5 px-4 text-left">Memo No.</th>
                  <th className="py-2.5 px-3 text-left">Date</th>
                  <th className="py-2.5 px-3 text-left">Dealer</th>
                  <th className="py-2.5 px-3 text-left">Customer</th>
                  <th className="py-2.5 px-3 text-right">Amount</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredMemos.map((memo) => {
                  const isEditingThis = editingMemoId === memo.id;
                  return (
                    <tr
                      key={memo.id}
                      className={
                        isEditingThis
                          ? 'bg-teal-50/70 dark:bg-teal-950/25'
                          : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30'
                      }
                    >
                      <td className="py-2.5 px-4 font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {memo.memoNo}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {formatDisplayDate(memo.date)}
                      </td>
                      <td className="py-2.5 px-3 text-slate-800 dark:text-slate-200 font-medium">
                        {memo.dealer.name || '-'}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">
                        {memo.customer.name || 'Cash Customer'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {formatGrandTotalINR(memo.totalAmount)}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleLoadMemo(memo)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => exportCashMemoPdf(memo, paperSize)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                          >
                            <Download className="w-3 h-3" />
                            PDF
                          </button>
                          {confirmDeleteId === memo.id ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handleDeleteMemo(memo)}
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
                              onClick={() => setConfirmDeleteId(memo.id)}
                              title="Delete Cash Memo"
                              aria-label={`Delete ${memo.memoNo}`}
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
