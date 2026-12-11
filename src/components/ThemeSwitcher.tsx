import { Monitor, Moon, Sun } from 'lucide-react';
import { ThemeMode, useTheme } from '../hooks/useTheme';

interface ThemeSwitcherProps {
  tone?: 'light' | 'dark';
  compact?: boolean;
  className?: string;
}

const THEME_OPTIONS: {
  id: ThemeMode;
  label: string;
  icon: typeof Sun;
}[] = [
  { id: 'light', label: 'Light', icon: Sun },
  { id: 'dark', label: 'Dark', icon: Moon },
  { id: 'system', label: 'System', icon: Monitor },
];

export function ThemeSwitcher({
  tone = 'light',
  compact = false,
  className = '',
}: ThemeSwitcherProps) {
  const { themeMode, setThemeMode } = useTheme();
  const isDarkChrome = tone === 'dark';

  return (
    <div
      role="group"
      aria-label="Color theme"
      className={`inline-flex items-center gap-0.5 rounded-lg p-1 border transition-colors ${
        isDarkChrome
          ? 'bg-slate-800/80 border-slate-700/90'
          : 'bg-slate-100 dark:bg-slate-800/90 border-slate-200 dark:border-slate-700'
      } ${className}`}
    >
      {THEME_OPTIONS.map((opt) => {
        const Icon = opt.icon;
        const active = themeMode === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            aria-pressed={active}
            title={`${opt.label} theme`}
            onClick={() => setThemeMode(opt.id)}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              compact ? 'px-2 py-1.5 text-[11px]' : 'px-2.5 py-1.5 text-xs flex-1'
            } ${
              active
                ? isDarkChrome
                  ? 'bg-teal-600 text-white shadow-xs'
                  : 'bg-white dark:bg-teal-600 text-slate-900 dark:text-white shadow-xs'
                : isDarkChrome
                  ? 'text-slate-300 hover:text-white hover:bg-slate-700/60'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Icon className="w-3.5 h-3.5 shrink-0" />
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
