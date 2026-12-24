import { Cloud, CloudOff, FileText, LogOut, Smartphone } from 'lucide-react';
import { TaxDeskBackupPayload } from '../types/gst';
import { LocalBackupCard, LocalBackupController } from './LocalBackupCard';
import { PWAInstallButton } from './PWAInstallButton';
import { ThemeSwitcher } from './ThemeSwitcher';

interface SettingsViewProps {
  shopCount: number;
  isOnline: boolean;
  userEmail?: string;
  backup: LocalBackupController;
  onRestoreBackup: (payload: TaxDeskBackupPayload) => void;
  onSignOut: () => void;
}

export function SettingsView({
  shopCount,
  isOnline,
  userEmail,
  backup,
  onRestoreBackup,
  onSignOut,
}: SettingsViewProps) {
  return (
    <div className="space-y-6 max-w-4xl">
      {/* Header */}
      <div className="pb-5 border-b border-slate-200 dark:border-slate-800">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Settings
        </h1>
        <p className="mt-1 text-[13px] text-slate-600 dark:text-slate-400">
          Manage appearance, local backups, app installation, and your account session.
        </p>
      </div>

      {/* Appearance */}
      <section className="k9-surface p-5 space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Appearance
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            Choose light, dark, or system color theme for K9 Tax Care.
          </p>
        </div>
        <div className="pt-1">
          <ThemeSwitcher tone="light" />
        </div>
      </section>

      {/* Local Backup & Restore */}
      <section className="space-y-2">
        <LocalBackupCard
          backup={backup}
          onRestoreBackup={onRestoreBackup}
          variant="full"
          tone="light"
        />
      </section>

      {/* App Install */}
      <section className="k9-surface p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
            <Smartphone className="w-4 h-4 text-teal-700 dark:text-teal-400" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Install App
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              Install K9 Tax Care on your phone or desktop for faster access. If the button is hidden, the app is already installed or your browser manages installation from the menu.
            </p>
          </div>
        </div>
        <div className="shrink-0">
          <PWAInstallButton tone="light" />
        </div>
      </section>

      {/* Account & Sync */}
      <section className="k9-surface p-5 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Account &amp; Sync Status
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            Your active cloud session and client workspace overview.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 flex items-center gap-3">
            <FileText className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Client Shops
              </div>
              <div className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                {shopCount} {shopCount === 1 ? 'Client' : 'Clients'}
              </div>
            </div>
          </div>

          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 flex items-center gap-3">
            {isOnline ? (
              <Cloud className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
            ) : (
              <CloudOff className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            )}
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Sync Status
              </div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                {isOnline ? 'Cloud Sync Active' : 'Offline Mode'}
              </div>
            </div>
          </div>
        </div>

        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Signed in as
            </div>
            <div className="text-sm font-mono font-medium text-slate-900 dark:text-slate-100 truncate">
              {userEmail || 'Admin Account'}
            </div>
          </div>

          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-md hover:bg-rose-100 dark:hover:bg-rose-950/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </section>
    </div>
  );
}
