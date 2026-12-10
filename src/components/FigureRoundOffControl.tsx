import { Calculator } from 'lucide-react';
import { FigureRoundMode } from '../data/indianStates';
import { useFigureRounding } from '../hooks/useFigureRounding';

const ROUND_OPTIONS: { value: FigureRoundMode; label: string }[] = [
  { value: 'exact', label: 'Off (.00)' },
  { value: 'nearest', label: 'Nearest ₹1' },
  { value: 'ceil', label: 'Round Up ₹1' },
  { value: 'floor', label: 'Round Down ₹1' },
];

export function FigureRoundOffControl({ id }: { id?: string }) {
  const { roundMode, setRoundMode } = useFigureRounding();
  const isRounded = roundMode !== 'exact';
  const selectId = id ?? 'figure-round-off-select';

  return (
    <div
      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 transition-colors ${
        isRounded
          ? 'bg-teal-50/80 border-teal-500 text-teal-950'
          : 'bg-white border-slate-300 text-slate-700'
      }`}
      title="Round off displayed & exported currency figures"
    >
      <Calculator
        className={`w-3.5 h-3.5 shrink-0 ${
          isRounded ? 'text-teal-700' : 'text-slate-400'
        }`}
      />
      <label
        htmlFor={selectId}
        className={`text-xs font-medium whitespace-nowrap ${
          isRounded ? 'text-teal-900' : 'text-slate-500'
        }`}
      >
        Round Off
      </label>
      <select
        id={selectId}
        value={roundMode}
        onChange={(e) => setRoundMode(e.target.value as FigureRoundMode)}
        className={`text-xs font-mono font-semibold bg-transparent focus:outline-none cursor-pointer ${
          isRounded ? 'text-teal-900' : 'text-slate-900'
        }`}
      >
        {ROUND_OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value} className="text-slate-900 bg-white">
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}
