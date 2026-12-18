import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  FolderOpen,
  HardDriveDownload,
  RefreshCw,
  Unlink,
  Upload,
  X,
} from 'lucide-react';
import { ChangeEvent, FormEvent, useEffect, useRef, useState } from 'react';
import {
  parseTaxDeskBackupText,
  PendingSaveDialogState,
} from '../hooks/useLocalDriveBackup';
import { useBackOverlay } from '../hooks/useMobileBackNavigation';
import { TaxDeskBackupPayload } from '../types/gst';

export interface LocalBackupController {
  supportsFolderPicker: boolean;
  linkedFileName: string | null;
  autoSaveEnabled: boolean;
  lastSavedAt: string | null;
  isSaving: boolean;
  statusMessage: string;
  errorMessage: string;
  pendingSaveDialog: PendingSaveDialogState | null;
  saveBackupAs: () => Promise<boolean>;
  confirmSaveDialogDownload: (customFilename: string) => void;
  cancelSaveDialog: () => void;
  saveToLinkedFile: () => Promise<boolean>;
  setAutoSaveEnabled: (next: boolean) => Promise<void>;
  unlinkFile: () => Promise<void>;
}

interface LocalBackupCardProps {
  backup: LocalBackupController;
  onRestoreBackup: (payload: TaxDeskBackupPayload) => Promise<void> | void;
  variant?: 'compact' | 'full';
  tone?: 'light' | 'dark';
}

function formatSavedTime(iso: string | null): string {
  if (!iso) return 'Not backed up to drive yet';
  try {
    const dt = new Date(iso);
    return dt.toLocaleString(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  } catch {
    return iso;
  }
}

export function LocalBackupCard({
  backup,
  onRestoreBackup,
  variant = 'full',
  tone = 'light',
}: LocalBackupCardProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingRestore, setPendingRestore] = useState<{
    fileName: string;
    payload: TaxDeskBackupPayload;
  } | null>(null);
  const [restoreMsg, setRestoreMsg] = useState('');
  const [restoreErr, setRestoreErr] = useState('');
  const [restoring, setRestoring] = useState(false);

  const handleFileSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setRestoreErr('');
    setRestoreMsg('');
    try {
      const text = await file.text();
      const payload = parseTaxDeskBackupText(text);
      setPendingRestore({ fileName: file.name, payload });
    } catch (err: unknown) {
      setPendingRestore(null);
      setRestoreErr(
        err instanceof Error ? err.message : 'Could not read backup file.'
      );
    }
  };

  const confirmRestore = async () => {
    if (!pendingRestore || restoring) return;
    setRestoring(true);
    setRestoreErr('');
    setRestoreMsg('');
    try {
      await onRestoreBackup(pendingRestore.payload);
      const stockCount = pendingRestore.payload.pharmacyStock?.length ?? 0;
      const grantCount = pendingRestore.payload.shopGrants?.length ?? 0;
      const extras = [
        stockCount > 0 ? `${stockCount} stock items` : '',
        grantCount > 0 ? `${grantCount} client grants` : '',
        pendingRestore.payload.gstTaxConfig ? 'GST tax config' : '',
      ].filter(Boolean);
      setRestoreMsg(
        `Restored ${pendingRestore.payload.shops.length} shops, ${pendingRestore.payload.invoices.length} invoices${extras.length > 0 ? `, ${extras.join(', ')}` : ''} from "${pendingRestore.fileName}".`
      );
      setPendingRestore(null);
    } catch (err: unknown) {
      setRestoreErr(
        err instanceof Error ? err.message : 'Could not restore backup to cloud.'
      );
    } finally {
      setRestoring(false);
    }
  };

  if (variant === 'compact') {
    const isDark = tone === 'dark';
    return (
      <div
        className={
          isDark
            ? 'bg-slate-800/70 border border-slate-700/80 rounded-lg p-3 space-y-2.5'
            : 'bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-lg p-2.5 space-y-2'
        }
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleFileSelected}
          className="hidden"
        />

        <div className="flex items-center justify-between gap-2">
          <span
            className={`text-[11px] font-semibold flex items-center gap-1.5 ${
              isDark ? 'text-slate-200' : 'text-slate-700 dark:text-slate-200'
            }`}
          >
            <HardDriveDownload
              className={`w-3.5 h-3.5 shrink-0 ${
                isDark ? 'text-teal-400' : 'text-teal-700 dark:text-teal-400'
              }`}
            />
            Local Drive Backup
          </span>
          {backup.linkedFileName && (
            <span
              title={`Linked: ${backup.linkedFileName}`}
              className={`text-[10px] font-mono px-1.5 py-0.5 rounded truncate max-w-[96px] ${
                isDark
                  ? 'text-teal-300 bg-teal-950/70 border border-teal-800/80'
                  : 'text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/70 border border-teal-200 dark:border-teal-800'
              }`}
            >
              {backup.linkedFileName}
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {backup.linkedFileName ? (
            <div className="flex items-stretch gap-1">
              <button
                type="button"
                disabled={backup.isSaving}
                onClick={() => void backup.saveToLinkedFile()}
                className={`flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-semibold rounded-md transition-colors disabled:opacity-50 cursor-pointer ${
                  isDark
                    ? 'text-white bg-teal-600 hover:bg-teal-500'
                    : 'text-white bg-slate-900 dark:bg-teal-600 hover:bg-slate-800 dark:hover:bg-teal-500'
                }`}
              >
                <RefreshCw className="w-3 h-3 shrink-0" />
                Save Now
              </button>
              <button
                type="button"
                disabled={backup.isSaving}
                title="Save As / Choose Location"
                aria-label="Save As / Choose Location"
                onClick={() => void backup.saveBackupAs()}
                className={`inline-flex items-center justify-center px-2 py-1.5 rounded-md border transition-colors disabled:opacity-50 cursor-pointer ${
                  isDark
                    ? 'text-slate-200 bg-slate-800 border-slate-700 hover:bg-slate-700'
                    : 'text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                <FolderOpen className="w-3 h-3 shrink-0" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={backup.isSaving}
              onClick={() => void backup.saveBackupAs()}
              className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-semibold rounded-md transition-colors disabled:opacity-50 cursor-pointer ${
                isDark
                  ? 'text-white bg-teal-600 hover:bg-teal-500'
                  : 'text-white bg-slate-900 dark:bg-teal-600 hover:bg-slate-800 dark:hover:bg-teal-500'
              }`}
            >
              <FolderOpen className="w-3 h-3 shrink-0" />
              Save to Drive
            </button>
          )}

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-medium rounded-md border transition-colors cursor-pointer ${
              isDark
                ? 'text-slate-200 bg-slate-800 border-slate-700 hover:bg-slate-700'
                : 'text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
            }`}
          >
            <Upload className="w-3 h-3 shrink-0" />
            Restore
          </button>
        </div>

        {pendingRestore && (
          <div className="bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded-md p-2 space-y-1.5 text-[11px] text-amber-900 dark:text-amber-200">
            <div className="font-medium leading-snug">
              Restore {pendingRestore.payload.shops.length} shops &amp;{' '}
              {pendingRestore.payload.invoices.length} invoices?
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={restoring}
                onClick={() => void confirmRestore()}
                className="px-2 py-1 text-[10px] font-semibold text-white bg-teal-600 rounded hover:bg-teal-700 disabled:opacity-50 cursor-pointer"
              >
                {restoring ? 'Restoring...' : 'Confirm'}
              </button>
              <button
                type="button"
                disabled={restoring}
                onClick={() => setPendingRestore(null)}
                className="px-2 py-1 text-[10px] font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {(backup.statusMessage || restoreMsg) && (
          <div
            className={`text-[10px] leading-snug ${
              isDark ? 'text-emerald-400' : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {restoreMsg || backup.statusMessage}
          </div>
        )}
        {(backup.errorMessage || restoreErr) && (
          <div
            className={`text-[10px] leading-snug ${
              isDark ? 'text-rose-400' : 'text-red-700 dark:text-rose-400'
            }`}
          >
            {restoreErr || backup.errorMessage}
          </div>
        )}
      </div>
    );
  }

  return (
    <section className="k9-surface p-5 sm:p-6 space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        onChange={handleFileSelected}
        className="hidden"
      />

      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <HardDriveDownload className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            Local Drive Backup &amp; Restore
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Save all Client Shops, Invoices, PMT-06 Challans, Pharmacy Stock,
            Client Access Grants, GST Rates/HSN Overrides, Fee Records, and Firm/UPI Settings (.json).
          </p>
        </div>

        <div className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
          Last Drive Backup:{' '}
          <span className="font-mono text-slate-800 dark:text-slate-200">
            {formatSavedTime(backup.lastSavedAt)}
          </span>
        </div>
      </div>

      {/* Linked File Status + Auto-Save */}
      <div className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-lg p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            {backup.linkedFileName
              ? `Linked Local File: ${backup.linkedFileName}`
              : backup.supportsFolderPicker
                ? 'Choose any folder on your local drive (e.g. D:\\GST Backups\\K9_GST_Desk_Backup.json)'
                : 'Export a full .json backup file to save anywhere on your device'}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {backup.linkedFileName
              ? 'Click "Save to Linked File" anytime or turn on Auto-Save to keep your local drive file automatically updated.'
              : backup.supportsFolderPicker
                ? 'Works directly with Chrome, Edge, and the installed Desktop app.'
                : 'Open in Chrome/Edge (or the Desktop app) to pick a persistent local folder, or download your backup file now.'}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {backup.linkedFileName ? (
            <>
              <button
                type="button"
                disabled={backup.isSaving}
                onClick={() => void backup.saveToLinkedFile()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-600 rounded-md hover:bg-teal-700 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Save to Linked File
              </button>
              <button
                type="button"
                disabled={backup.isSaving}
                onClick={() => void backup.saveBackupAs()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                Change Location
              </button>
              <button
                type="button"
                onClick={() => void backup.unlinkFile()}
                title="Unlink local file"
                className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
              >
                <Unlink className="w-3.5 h-3.5" />
                Unlink
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={backup.isSaving}
              onClick={() => void backup.saveBackupAs()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-teal-600 rounded-md hover:bg-slate-800 dark:hover:bg-teal-500 disabled:opacity-50 cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              {backup.supportsFolderPicker
                ? 'Choose Folder & Save Backup'
                : 'Download Backup (.json)'}
            </button>
          )}

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Restore from Backup (.json)
          </button>
        </div>
      </div>

      {backup.supportsFolderPicker && (
        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={backup.autoSaveEnabled}
            onChange={(e) => void backup.setAutoSaveEnabled(e.target.checked)}
            className="rounded border-slate-300 dark:border-slate-600 text-teal-600 focus:ring-teal-600 cursor-pointer"
          />
          <span>
            Auto-save changes to my linked local drive file automatically
          </span>
        </label>
      )}

      {pendingRestore && (
        <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-md p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="text-xs text-amber-900 dark:text-amber-200">
            <div className="font-semibold">
              Confirm Restore from &ldquo;{pendingRestore.fileName}&rdquo;
            </div>
            <div className="mt-0.5">
              This will replace current browser data with{' '}
              <strong>{pendingRestore.payload.shops.length} client shops</strong>,{' '}
              <strong>{pendingRestore.payload.invoices.length} invoices</strong>,
              and{' '}
              <strong>{pendingRestore.payload.challans.length} challans</strong>.
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={restoring}
              onClick={() => setPendingRestore(null)}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={restoring}
              onClick={() => void confirmRestore()}
              className="px-3.5 py-1.5 text-xs font-semibold text-white bg-teal-600 rounded-md hover:bg-teal-700 disabled:opacity-50 cursor-pointer"
            >
              {restoring ? 'Restoring to Cloud...' : 'Yes, Restore Backup'}
            </button>
          </div>
        </div>
      )}

      {(backup.statusMessage || restoreMsg) && (
        <div className="flex items-start gap-2 text-xs font-medium text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-md px-3.5 py-2.5">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{restoreMsg || backup.statusMessage}</span>
        </div>
      )}

      {(backup.errorMessage || restoreErr) && (
        <div className="flex items-start gap-2 text-xs font-medium text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-md px-3.5 py-2.5">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{restoreErr || backup.errorMessage}</span>
        </div>
      )}
    </section>
  );
}

export function SaveBackupDialogModal({
  backup,
}: {
  backup: LocalBackupController;
}) {
  const dialog = backup.pendingSaveDialog;
  const [fileName, setFileName] = useState('');

  useBackOverlay('save-backup-dialog', Boolean(dialog), () =>
    backup.cancelSaveDialog()
  );

  useEffect(() => {
    if (dialog) {
      setFileName(dialog.suggestedName);
    }
  }, [dialog]);

  if (!dialog) return null;

  const currentUrl = typeof window !== 'undefined' ? window.location.href : '';

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    backup.confirmSaveDialogDownload(fileName);
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="save-backup-dialog-title"
      onClick={() => backup.cancelSaveDialog()}
    >
      <div
        className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-teal-600 text-white flex items-center justify-center shrink-0">
              <HardDriveDownload className="w-4 h-4" />
            </span>
            <div>
              <h3
                id="save-backup-dialog-title"
                className="text-sm font-semibold text-slate-900 dark:text-slate-100"
              >
                Save Backup to Device
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Choose a file name to save your K9 Tax Care backup (.json)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => backup.cancelSaveDialog()}
            aria-label="Close save backup dialog"
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-700/60 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-300 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>
              <strong className="font-semibold text-slate-900 dark:text-slate-100">
                {dialog.shopsCount}
              </strong>{' '}
              Shops
            </span>
            <span className="text-slate-300 dark:text-slate-600">•</span>
            <span>
              <strong className="font-semibold text-slate-900 dark:text-slate-100">
                {dialog.invoicesCount}
              </strong>{' '}
              Invoices
            </span>
            <span className="text-slate-300 dark:text-slate-600">•</span>
            <span>
              <strong className="font-semibold text-slate-900 dark:text-slate-100">
                {dialog.challansCount}
              </strong>{' '}
              Challans
            </span>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="backup-filename-input"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Backup File Name
            </label>
            <input
              id="backup-filename-input"
              type="text"
              value={fileName}
              onChange={(e) => setFileName(e.target.value)}
              placeholder="K9_GST_Desk_Backup.json"
              autoFocus
              className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800/90 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600/25 focus:border-teal-600"
            />
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Saves as a <span className="font-mono">.json</span> backup file in
              your device&apos;s Downloads folder (or asks where to save if
              enabled in browser settings).
            </p>
          </div>

          {dialog.reason === 'iframe_blocked' && (
            <div className="rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-3 space-y-2 text-xs text-amber-950 dark:text-amber-200">
              <div className="leading-relaxed">
                This embedded window restricts direct folder selection. To
                browse any drive or folder directly (such as{' '}
                <span className="font-mono">D:\</span> or Pendrive), open the
                app in a full browser tab:
              </div>
              {currentUrl && (
                <a
                  href={currentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => backup.cancelSaveDialog()}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-800 dark:text-teal-300 hover:text-teal-900 underline underline-offset-2"
                >
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                  Open in Full Browser Tab for Folder Picker
                </a>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => backup.cancelSaveDialog()}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-600 rounded-md hover:bg-teal-700 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              Save Backup (.json)
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
