import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ClientMonthlyFeeRecord,
  FirmSettings,
  GstChallanCredit,
  GstInvoice,
  GstTaxConfig,
  PharmacyStockItem,
  ShopClient,
  ShopClientGrant,
  TaxDeskBackupPayload,
} from '../types/gst';

interface FsWritableStream {
  write: (data: string) => Promise<void>;
  close: () => Promise<void>;
}

interface FsFileHandle {
  name: string;
  createWritable: () => Promise<FsWritableStream>;
  queryPermission?: (descriptor: {
    mode: 'read' | 'readwrite';
  }) => Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission?: (descriptor: {
    mode: 'read' | 'readwrite';
  }) => Promise<'granted' | 'denied' | 'prompt'>;
}

interface SavePickerWindow extends Window {
  showSaveFilePicker?: (options?: {
    suggestedName?: string;
    types?: {
      description?: string;
      accept: Record<string, string[]>;
    }[];
  }) => Promise<FsFileHandle>;
}

const IDB_NAME = 'taxdesk_local_drive_v1';
const IDB_STORE = 'handles';
const IDB_KEY = 'backupFileHandle';
const AUTOSAVE_KEY = 'taxdesk_local_autosave_v1';
const LAST_SAVED_KEY = 'taxdesk_local_last_saved_v1';

function openHandleDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function readStoredHandle(): Promise<FsFileHandle | null> {
  try {
    if (typeof indexedDB === 'undefined') return null;
    const db = await openHandleDb();
    return await new Promise<FsFileHandle | null>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(IDB_KEY);
      req.onsuccess = () => resolve((req.result as FsFileHandle) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function writeStoredHandle(handle: FsFileHandle | null): Promise<void> {
  try {
    if (typeof indexedDB === 'undefined') return;
    const db = await openHandleDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      if (handle) {
        store.put(handle, IDB_KEY);
      } else {
        store.delete(IDB_KEY);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore IndexedDB failures
  }
}

function triggerJsonDownload(jsonText: string, filename: string) {
  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function parseTaxDeskBackupText(rawText: string): TaxDeskBackupPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Invalid JSON file. Please select a valid K9 GST Desk backup file.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Backup file format is invalid.');
  }

  const obj = parsed as Partial<TaxDeskBackupPayload>;
  if (!Array.isArray(obj.shops) || !Array.isArray(obj.invoices)) {
    throw new Error(
      'This JSON file does not contain K9 GST Desk shops and invoices data.'
    );
  }

  return {
    app: 'K9 GST Desk',
    version: typeof obj.version === 'number' ? obj.version : 1,
    exportedAt:
      typeof obj.exportedAt === 'string'
        ? obj.exportedAt
        : new Date().toISOString(),
    shops: obj.shops,
    invoices: obj.invoices,
    challans: Array.isArray(obj.challans) ? obj.challans : [],
    firmSettings:
      obj.firmSettings && typeof obj.firmSettings === 'object'
        ? obj.firmSettings
        : {
            firmName: '',
            address: '',
            phone: '',
            upiId: '',
            qrCodeDataUrl: '',
          },
    feeRecords: Array.isArray(obj.feeRecords) ? obj.feeRecords : [],
    pharmacyStock: Array.isArray(obj.pharmacyStock) ? obj.pharmacyStock : [],
    shopGrants: Array.isArray(obj.shopGrants) ? obj.shopGrants : [],
    gstTaxConfig:
      obj.gstTaxConfig && typeof obj.gstTaxConfig === 'object'
        ? obj.gstTaxConfig
        : undefined,
    activeShopId: typeof obj.activeShopId === 'string' ? obj.activeShopId : '',
    selectedMonth:
      typeof obj.selectedMonth === 'string' ? obj.selectedMonth : '',
  };
}

export interface PendingSaveDialogState {
  suggestedName: string;
  reason: 'iframe_blocked' | 'unsupported_browser';
  shopsCount: number;
  invoicesCount: number;
  challansCount: number;
}

interface UseLocalDriveBackupParams {
  shops: ShopClient[];
  invoices: GstInvoice[];
  challans: GstChallanCredit[];
  firmSettings: FirmSettings;
  feeRecords: ClientMonthlyFeeRecord[];
  pharmacyStock?: PharmacyStockItem[];
  shopGrants?: ShopClientGrant[];
  gstTaxConfig?: GstTaxConfig;
  activeShopId: string;
  selectedMonth: string;
}

export function useLocalDriveBackup({
  shops,
  invoices,
  challans,
  firmSettings,
  feeRecords,
  pharmacyStock = [],
  shopGrants = [],
  gstTaxConfig,
  activeShopId,
  selectedMonth,
}: UseLocalDriveBackupParams) {
  const [linkedHandle, setLinkedHandle] = useState<FsFileHandle | null>(null);
  const [autoSaveEnabled, setAutoSaveEnabledState] = useState<boolean>(() => {
    try {
      return localStorage.getItem(AUTOSAVE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(() => {
    try {
      return localStorage.getItem(LAST_SAVED_KEY);
    } catch {
      return null;
    }
  });
  const [isSaving, setIsSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [pendingSaveDialog, setPendingSaveDialog] =
    useState<PendingSaveDialogState | null>(null);

  const supportsFolderPicker = useMemo(() => {
    if (typeof window === 'undefined') return false;
    const w = window as SavePickerWindow;
    const isTopLevel = (() => {
      try {
        return window.self === window.top;
      } catch {
        return false;
      }
    })();
    return typeof w.showSaveFilePicker === 'function' && isTopLevel;
  }, []);

  useEffect(() => {
    let active = true;
    void readStoredHandle().then((handle) => {
      if (active && handle) {
        setLinkedHandle(handle);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const buildSerializedPayload = useCallback(() => {
    const payload: TaxDeskBackupPayload = {
      app: 'K9 GST Desk',
      version: 2,
      exportedAt: new Date().toISOString(),
      shops,
      invoices,
      challans,
      firmSettings,
      feeRecords,
      pharmacyStock,
      shopGrants,
      ...(gstTaxConfig ? { gstTaxConfig } : {}),
      activeShopId,
      selectedMonth,
    };
    return JSON.stringify(payload, null, 2);
  }, [
    shops,
    invoices,
    challans,
    firmSettings,
    feeRecords,
    pharmacyStock,
    shopGrants,
    gstTaxConfig,
    activeShopId,
    selectedMonth,
  ]);

  const markSavedNow = useCallback(() => {
    const nowIso = new Date().toISOString();
    setLastSavedAt(nowIso);
    try {
      localStorage.setItem(LAST_SAVED_KEY, nowIso);
    } catch {
      // ignore
    }
  }, []);

  const writeHandleContent = useCallback(
    async (handle: FsFileHandle, promptIfNeeded: boolean): Promise<boolean> => {
      try {
        if (handle.queryPermission) {
          let perm = await handle.queryPermission({ mode: 'readwrite' });
          if (perm !== 'granted' && promptIfNeeded && handle.requestPermission) {
            perm = await handle.requestPermission({ mode: 'readwrite' });
          }
          if (perm !== 'granted') {
            return false;
          }
        }
        const writable = await handle.createWritable();
        await writable.write(buildSerializedPayload());
        await writable.close();
        markSavedNow();
        return true;
      } catch {
        return false;
      }
    },
    [buildSerializedPayload, markSavedNow]
  );

  const openFallbackSaveDialog = useCallback(
    (suggestedName: string) => {
      const isEmbedded = (() => {
        try {
          return window.self !== window.top;
        } catch {
          return true;
        }
      })();
      setPendingSaveDialog({
        suggestedName,
        reason: isEmbedded ? 'iframe_blocked' : 'unsupported_browser',
        shopsCount: shops.length,
        invoicesCount: invoices.length,
        challansCount: challans.length,
      });
    },
    [shops.length, invoices.length, challans.length]
  );

  const saveBackupAs = useCallback(async (): Promise<boolean> => {
    setErrorMessage('');
    setStatusMessage('');
    setIsSaving(true);
    const dateStamp = new Date().toISOString().slice(0, 10);
    const suggestedName = `K9_GST_Desk_Backup_${dateStamp}.json`;

    try {
      const w = window as SavePickerWindow;
      if (typeof w.showSaveFilePicker === 'function') {
        try {
          const handle = await w.showSaveFilePicker({
            suggestedName: 'K9_GST_Desk_Backup.json',
            types: [
              {
                description: 'K9 GST Desk Backup (JSON)',
                accept: { 'application/json': ['.json'] },
              },
            ],
          });
          const ok = await writeHandleContent(handle, true);
          if (!ok) {
            setErrorMessage('Could not write to the selected local file.');
            setIsSaving(false);
            return false;
          }
          setLinkedHandle(handle);
          await writeStoredHandle(handle);
          setStatusMessage(
            `Saved & linked to "${handle.name}" on your local drive.`
          );
          setIsSaving(false);
          return true;
        } catch (err: unknown) {
          const domErr = err as { name?: string; message?: string };
          if (domErr?.name === 'AbortError') {
            // User cancelled dialog
            setIsSaving(false);
            return false;
          }
          // Native picker was blocked (e.g. SecurityError in iframe) -> show in-app Save dialog
          openFallbackSaveDialog(suggestedName);
          setIsSaving(false);
          return false;
        }
      }

      // Native picker unsupported -> show in-app Save dialog instead of silent download
      openFallbackSaveDialog(suggestedName);
      setIsSaving(false);
      return false;
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to export backup file.'
      );
      setIsSaving(false);
      return false;
    }
  }, [writeHandleContent, openFallbackSaveDialog]);

  const confirmSaveDialogDownload = useCallback(
    (customFilename: string) => {
      const fallbackName =
        pendingSaveDialog?.suggestedName ??
        `K9_GST_Desk_Backup_${new Date().toISOString().slice(0, 10)}.json`;
      const cleaned = customFilename
        .trim()
        .replace(/[<>:"/\\|?*]+/g, '_');
      const baseName = cleaned || fallbackName;
      const finalName = baseName.toLowerCase().endsWith('.json')
        ? baseName
        : `${baseName}.json`;

      triggerJsonDownload(buildSerializedPayload(), finalName);
      markSavedNow();
      setPendingSaveDialog(null);
      setStatusMessage(
        `Backup file "${finalName}" saved to your device Downloads folder.`
      );
    },
    [pendingSaveDialog, buildSerializedPayload, markSavedNow]
  );

  const cancelSaveDialog = useCallback(() => {
    setPendingSaveDialog(null);
  }, []);

  const saveToLinkedFile = useCallback(async (): Promise<boolean> => {
    if (!linkedHandle) {
      return saveBackupAs();
    }
    setErrorMessage('');
    setStatusMessage('');
    setIsSaving(true);
    const ok = await writeHandleContent(linkedHandle, true);
    setIsSaving(false);
    if (ok) {
      setStatusMessage(`Updated "${linkedHandle.name}" on your local drive.`);
      return true;
    }
    setErrorMessage(
      `Permission expired or "${linkedHandle.name}" was moved. Click "Choose Location" to pick your folder again.`
    );
    return false;
  }, [linkedHandle, saveBackupAs, writeHandleContent]);

  const setAutoSaveEnabled = useCallback(
    async (next: boolean) => {
      setErrorMessage('');
      setAutoSaveEnabledState(next);
      try {
        localStorage.setItem(AUTOSAVE_KEY, String(next));
      } catch {
        // ignore
      }
      if (next && !linkedHandle) {
        const picked = await saveBackupAs();
        if (!picked) {
          setAutoSaveEnabledState(false);
          try {
            localStorage.setItem(AUTOSAVE_KEY, 'false');
          } catch {
            // ignore
          }
        }
      } else if (next && linkedHandle) {
        await writeHandleContent(linkedHandle, true);
      }
    },
    [linkedHandle, saveBackupAs, writeHandleContent]
  );

  const unlinkFile = useCallback(async () => {
    setLinkedHandle(null);
    setAutoSaveEnabledState(false);
    setStatusMessage('');
    setErrorMessage('');
    try {
      localStorage.setItem(AUTOSAVE_KEY, 'false');
    } catch {
      // ignore
    }
    await writeStoredHandle(null);
  }, []);

  // Debounced silent auto-sync when linked file handle has permission
  const isFirstMountRef = useRef(true);
  useEffect(() => {
    if (isFirstMountRef.current) {
      isFirstMountRef.current = false;
      return;
    }
    if (!autoSaveEnabled || !linkedHandle) return;

    const timer = window.setTimeout(() => {
      void writeHandleContent(linkedHandle, false);
    }, 1200);

    return () => window.clearTimeout(timer);
  }, [
    autoSaveEnabled,
    linkedHandle,
    shops,
    invoices,
    challans,
    firmSettings,
    feeRecords,
    pharmacyStock,
    shopGrants,
    gstTaxConfig,
    activeShopId,
    selectedMonth,
    writeHandleContent,
  ]);

  return {
    supportsFolderPicker,
    linkedFileName: linkedHandle?.name ?? null,
    autoSaveEnabled,
    lastSavedAt,
    isSaving,
    statusMessage,
    errorMessage,
    pendingSaveDialog,
    saveBackupAs,
    confirmSaveDialogDownload,
    cancelSaveDialog,
    saveToLinkedFile,
    setAutoSaveEnabled,
    unlinkFile,
  };
}
