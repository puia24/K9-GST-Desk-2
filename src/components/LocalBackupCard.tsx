import {
  AlertCircle,
  CheckCircle2,
  FolderOpen,
  HardDriveDownload,
  RefreshCw,
  Unlink,
  Upload,
} from 'lucide-react';
import { ChangeEvent, useRef, useState } from 'react';
import { parseTaxDeskBackupText } from '../hooks/useLocalDriveBackup';
import { TaxDeskBackupPayload } from '../types/gst';

export interface LocalBackupController {
  supportsFolderPicker: boolean;
  linkedFileName: string | null;
  autoSaveEnabled: boolean;
  lastSavedAt: string | null;
  isSaving: boolean;
  statusMessage: string;
  errorMessage: string;
  saveBackupAs: () => Promise<boolean>;
  saveToLinkedFile: () => Promise<boolean>;
  setAutoSaveEnabled: (next: boolean) => Promise<void>;
  unlinkFile: () => Promise<void>;
}

interface LocalBackupCardProps {
  backup: LocalBackupController;
  onRestoreBackup: (payload: TaxDeskBackupPayload) => void;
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

  const confirmRestore = () => {
    if (!pendingRestore) return;
    onRestoreBackup(pendingRestore.payload);
    setRestoreMsg(
      `Restored ${pendingRestore.payload.shops.length} shops and ${pendingRestore.payload.invoices.length} invoices from "${pendingRestore.fileName}".`
    );
    setPendingRestore(null);
  };

  if (variant === 'compact') {
    const isDark = tone === 'dark';
    return (
      <div
        className={
          isDark
            ? 'bg-slate-800/70 border border-slate-700/80 rounded-lg p-3 space-y-2.5'
            : 'bg-slate-50 border border-slate-200 rounded-lg p-2.5 space-y-2'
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
              isDark ? 'text-slate-200' : 'text-slate-700'
            }`}
          >
            <HardDriveDownload
              className={`w-3.5 h-3.5 shrink-0 ${
                isDark ? 'text-teal-400' : 'text-teal-700'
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
                  : 'text-teal-800 bg-teal-50 border border-teal-200'
              }`}
            >
              {backup.linkedFileName}
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={backup.isSaving}
            onClick={() =>
              void (backup.linkedFileName
                ? backup.saveToLinkedFile()
                : backup.saveBackupAs())
            }
            className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-semibold rounded-md transition-colors disabled:opacity-50 cursor-pointer ${
              isDark
                ? 'text-white bg-teal-600 hover:bg-teal-500'
                : 'text-white bg-slate-900 hover:bg-slate-800'
            }`}
          >
            <FolderOpen className="w-3 h-3 shrink-0" />
            {backup.linkedFileName ? 'Save Now' : 'Save to Drive'}
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-medium rounded-md border transition-colors cursor-pointer ${
              isDark
                ? 'text-slate-200 bg-slate-800 border-slate-700 hover:bg-slate-700'
                : 'text-slate-700 bg-white border-slate-300 hover:bg-slate-100'
            }`}
          >
            <Upload className="w-3 h-3 shrink-0" />
            Restore
          </button>
        </div>

        {pendingRestore && (
          <div className="bg-amber-50 border border-amber-200 rounded-md p-2 space-y-1.5 text-[11px] text-amber-900">
            <div className="font-medium leading-snug">
              Restore {pendingRestore.payload.shops.length} shops &amp;{' '}
              {pendingRestore.payload.invoices.length} invoices?
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={confirmRestore}
                className="px-2 py-1 text-[10px] font-semibold text-white bg-teal-700 rounded hover:bg-teal-800 cursor-pointer"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setPendingRestore(null)}
                className="px-2 py-1 text-[10px] font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {(backup.statusMessage || restoreMsg) && (
          <div
            className={`text-[10px] leading-snug ${
              isDark ? 'text-emerald-400' : 'text-emerald-700'
            }`}
          >
            {restoreMsg || backup.statusMessage}
          </div>
        )}
        {(backup.errorMessage || restoreErr) && (
          <div
            className={`text-[10px] leading-snug ${
              isDark ? 'text-rose-400' : 'text-red-700'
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
          <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <HardDriveDownload className="w-4 h-4 text-teal-700" />
            Local Drive Backup &amp; Restore
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Save all Client Shops, Invoices, PMT-06 Challans, Portal Credentials,
            Fee Records, and Firm/UPI Settings to any folder on your PC, Pendrive,
            or Cloud Sync folder (.json).
          </p>
        </div>

        <div className="text-xs text-slate-500 whitespace-nowrap">
          Last Drive Backup:{' '}
          <span className="font-mono text-slate-800">
            {formatSavedTime(backup.lastSavedAt)}
          </span>
        </div>
      </div>

      {/* Linked File Status + Auto-Save */}
      <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs font-semibold text-slate-900">
            {backup.linkedFileName
              ? `Linked Local File: ${backup.linkedFileName}`
              : backup.supportsFolderPicker
                ? 'Choose any folder on your local drive (e.g. D:\\GST Backups\\K9_GST_Desk_Backup.json)'
                : 'Export a full .json backup file to save anywhere on your device'}
          </div>
          <div className="text-xs text-slate-500">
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
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Save to Linked File
              </button>
              <button
                type="button"
                disabled={backup.isSaving}
                onClick={() => void backup.saveBackupAs()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                Change Location
              </button>
              <button
                type="button"
                onClick={() => void backup.unlinkFile()}
                title="Unlink local file"
                className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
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
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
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
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Restore from Backup (.json)
          </button>
        </div>
      </div>

      {backup.supportsFolderPicker && (
        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={backup.autoSaveEnabled}
            onChange={(e) => void backup.setAutoSaveEnabled(e.target.checked)}
            className="rounded border-slate-300 text-teal-700 focus:ring-teal-700 cursor-pointer"
          />
          <span>
            Auto-save changes to my linked local drive file automatically
          </span>
        </label>
      )}

      {pendingRestore && (
        <div className="bg-amber-50 border border-amber-200 rounded-md p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="text-xs text-amber-900">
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
              onClick={() => setPendingRestore(null)}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={confirmRestore}
              className="px-3.5 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800 cursor-pointer"
            >
              Yes, Restore Backup
            </button>
          </div>
        </div>
      )}

      {(backup.statusMessage || restoreMsg) && (
        <div className="flex items-start gap-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md px-3.5 py-2.5">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{restoreMsg || backup.statusMessage}</span>
        </div>
      )}

      {(backup.errorMessage || restoreErr) && (
        <div className="flex items-start gap-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md px-3.5 py-2.5">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{restoreErr || backup.errorMessage}</span>
        </div>
      )}
    </section>
  );
}
