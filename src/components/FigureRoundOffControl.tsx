import { Calculator } from 'lucide-react';
import { FigureRoundMode } from '../data/indianStates';
import { useFigureRounding } from '../hooks/useFigureRounding';

const ROUND_OPTIONS: { value: FigureRoundMode; label: string }[] = [
  { value: 'exact', label: 'Off (.00)' },
  { value: 'grand_nearest', label: 'Grand Total Only (Nearest ₹1)' },
  { value: 'grand_ceil', label: 'Grand Total Only (Up ₹1)' },
  { value: 'grand_floor', label: 'Grand Total Only (Down ₹1)' },
  { value: 'nearest', label: 'All Figures (Nearest ₹1)' },
  { value: 'ceil', label: 'All Figures (Up ₹1)' },
  { value: 'floor', label: 'All Figures (Down ₹1)' },
];

export function FigureRoundOffControl({ id }: { id?: string }) {
  const { roundMode, setRoundMode } = useFigureRounding();
  const isRounded = roundMode !== 'exact';
  const selectId = id ?? 'figure-round-off-select';

  return (
    <div
      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 transition-colors ${
        isRounded
          ? 'bg-teal-50/80 dark:bg-teal-950/50 border-teal-500 text-teal-950 dark:text-teal-200'
          : 'bg-white dark:bg-slate-800/90 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
      }`}
      title="Round off displayed & exported currency figures"
    >
      <Calculator
        className={`w-3.5 h-3.5 shrink-0 ${
          isRounded ? 'text-teal-700 dark:text-teal-400' : 'text-slate-400'
        }`}
      />
      <label
        htmlFor={selectId}
        className={`text-xs font-medium whitespace-nowrap ${
          isRounded ? 'text-teal-900 dark:text-teal-300' : 'text-slate-500 dark:text-slate-400'
        }`}
      >
        Round Off
      </label>
      <select
        id={selectId}
        value={roundMode}
        onChange={(e) => setRoundMode(e.target.value as FigureRoundMode)}
        className={`text-xs font-mono font-semibold bg-transparent focus:outline-none cursor-pointer ${
          isRounded ? 'text-teal-900 dark:text-teal-200' : 'text-slate-900 dark:text-slate-100'
        }`}
      >
        {ROUND_OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value} className="text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-900">
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}
