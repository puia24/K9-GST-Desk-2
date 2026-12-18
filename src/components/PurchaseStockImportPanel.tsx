import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Loader2,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { ChangeEvent, DragEvent, useMemo, useRef, useState } from 'react';
import { formatINR } from '../data/indianStates';
import {
  DEFAULT_GST_RATES,
  DEFAULT_GST_TAX_CONFIG,
  GstRate,
  GstTaxConfig,
  PharmacyStockItem,
  ShopClient,
} from '../types/gst';
import { round2 } from '../utils/gstCalculations';
import { normalizeBatchNo } from '../utils/pharmacyUtils';
import {
  buildRowWarning,
  extractPurchaseStockFromDocument,
  findMatchingExistingStock,
  parsePurchaseSpreadsheetForStock,
  PurchaseStockPreviewRow,
  recomputePurchaseStockPreviewRows,
} from '../utils/purchaseStockParser';

interface PurchaseStockImportPanelProps {
  shop: ShopClient;
  shopStockItems: PharmacyStockItem[];
  gstTaxConfig?: GstTaxConfig;
  onBulkImportStock: (
    shopId: string,
    items: Array<{
      itemName: string;
      batchNo: string;
      expiryDate: string;
      hsnSac: string;
      gstRate: GstRate;
      unit: string;
      rateInclGst: number;
      addQty: number;
      reorderLevel?: number;
    }>
  ) => Promise<{ createdCount: number; restockedCount: number }>;
  onImportedSuccess?: (summary: { createdCount: number; restockedCount: number }) => void;
}

const SPREADSHEET_EXTS = ['.xlsx', '.xls', '.csv'];
const AI_DOC_EXTS = ['.pdf', '.jpg', '.jpeg', '.png', '.webp'];

function getFileExtension(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx).toLowerCase() : '';
}

export function PurchaseStockImportPanel({
  shop,
  shopStockItems,
  gstTaxConfig = DEFAULT_GST_TAX_CONFIG,
  onBulkImportStock,
  onImportedSuccess,
}: PurchaseStockImportPanelProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingLabel, setProcessingLabel] = useState('');
  const [previewRows, setPreviewRows] = useState<PurchaseStockPreviewRow[]>([]);
  const [uploadError, setUploadError] = useState('');
  const [failedFiles, setFailedFiles] = useState<File[]>([]);
  const [importNotice, setImportNotice] = useState('');
  const [savingStock, setSavingStock] = useState(false);

  const isPharmacy = shop.businessMode === 'PHARMACY';
  const businessMode = shop.businessMode ?? 'GENERAL';

  const activeRates =
    gstTaxConfig.activeRates.length > 0
      ? gstTaxConfig.activeRates
      : DEFAULT_GST_RATES;

  const syncedRows = useMemo(
    () => recomputePurchaseStockPreviewRows(previewRows, shopStockItems, isPharmacy),
    [previewRows, shopStockItems, isPharmacy]
  );

  const processFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setUploadError('');
    setFailedFiles([]);
    setImportNotice('');
    setIsProcessing(true);

    const extractedRows: PurchaseStockPreviewRow[] = [];
    const errors: string[] = [];
    const failed: File[] = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const ext = getFileExtension(file.name);
      setProcessingLabel(`Reading ${i + 1} of ${files.length}: ${file.name}...`);

      try {
        if (SPREADSHEET_EXTS.includes(ext)) {
          const parsed = await parsePurchaseSpreadsheetForStock(
            file,
            gstTaxConfig,
            shopStockItems,
            businessMode
          );
          extractedRows.push(...parsed);
        } else if (
          AI_DOC_EXTS.includes(ext) ||
          file.type === 'application/pdf' ||
          file.type.startsWith('image/')
        ) {
          const res = await extractPurchaseStockFromDocument(
            file,
            shop,
            gstTaxConfig,
            shopStockItems
          );
          extractedRows.push(...res.rows);
        } else {
          errors.push(
            `Unsupported file "${file.name}". Allowed: .pdf, .jpg, .png, .webp, .xlsx, .xls, .csv.`
          );
        }
      } catch (err: unknown) {
        const msg =
          err instanceof Error
            ? err.message
            : `Could not read "${file.name}".`;
        errors.push(msg);
        failed.push(file);
      }
    }

    if (extractedRows.length > 0) {
      setPreviewRows((prev) => [...prev, ...extractedRows]);
    }
    if (errors.length > 0) {
      setUploadError(errors.join(' | '));
      setFailedFiles(failed);
    }

    setIsProcessing(false);
    setProcessingLabel('');
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      void processFiles(e.target.files);
      e.target.value = '';
    }
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void processFiles(e.dataTransfer.files);
    }
  };

  const updatePreviewRow = (
    id: string,
    patch: Partial<PurchaseStockPreviewRow>
  ) => {
    setPreviewRows((prev) =>
      prev.map((row) => {
        if (row.id !== id) return row;
        const next: PurchaseStockPreviewRow = { ...row, ...patch };
        if (patch.batchNo !== undefined) {
          next.batchNo = normalizeBatchNo(patch.batchNo);
        }
        if (patch.qty !== undefined) {
          next.qty = Math.max(0, round2(Number(patch.qty) || 0));
        }
        if (patch.freeQty !== undefined) {
          next.freeQty = Math.max(0, round2(Number(patch.freeQty) || 0));
        }
        if (patch.packMultiplier !== undefined) {
          next.packMultiplier = Math.max(1, round2(Number(patch.packMultiplier) || 1));
        }
        if (patch.mrp !== undefined) {
          next.mrp = Math.max(0, round2(Number(patch.mrp) || 0));
        }
        next.totalStockToAdd = round2(
          (next.qty + next.freeQty) * Math.max(1, next.packMultiplier)
        );
        const effectiveBatch = next.batchNo.trim() || (isPharmacy ? '' : 'STD');
        const matched = findMatchingExistingStock(
          next.itemName,
          effectiveBatch,
          shopStockItems
        );
        next.matchStatus = matched ? 'RESTOCK' : 'NEW';
        next.matchedStockId = matched?.id;
        next.existingQty = matched?.stockQty;
        next.warning = buildRowWarning({
          batchNo: next.batchNo,
          expiryDate: next.expiryDate,
          mrp: next.mrp,
          totalStockToAdd: next.totalStockToAdd,
          isPharmacy,
        });
        return next;
      })
    );
  };

  const removePreviewRow = (id: string) => {
    setPreviewRows((prev) => prev.filter((r) => r.id !== id));
  };

  const selectedValidRows = useMemo(
    () =>
      syncedRows.filter(
        (r) =>
          r.selected &&
          r.itemName.trim().length > 0 &&
          (isPharmacy ? r.batchNo.trim().length > 0 : true) &&
          r.totalStockToAdd > 0
      ),
    [syncedRows, isPharmacy]
  );

  const summaryStats = useMemo(() => {
    let newCount = 0;
    let restockCount = 0;
    let totalUnits = 0;
    let missingMrpCount = 0;
    for (const r of selectedValidRows) {
      if (r.matchStatus === 'RESTOCK') restockCount += 1;
      else newCount += 1;
      totalUnits = round2(totalUnits + r.totalStockToAdd);
      if (r.mrp <= 0) missingMrpCount += 1;
    }
    return { newCount, restockCount, totalUnits, missingMrpCount };
  }, [selectedValidRows]);

  const allSelected =
    syncedRows.length > 0 && syncedRows.every((r) => r.selected);

  const handleToggleSelectAll = () => {
    const nextVal = !allSelected;
    setPreviewRows((prev) => prev.map((r) => ({ ...r, selected: nextVal })));
  };

  const handleConfirmImport = async () => {
    if (selectedValidRows.length === 0) {
      setUploadError(
        isPharmacy
          ? 'Select at least one valid row with Medicine Name, Batch No., and Qty > 0.'
          : 'Select at least one valid row with Product Name and Qty > 0.'
      );
      return;
    }

    setSavingStock(true);
    setUploadError('');
    setImportNotice('');

    try {
      const payload = selectedValidRows.map((r) => ({
        itemName: r.itemName.trim(),
        batchNo: r.batchNo.trim() || (isPharmacy ? '' : 'STD'),
        expiryDate: r.expiryDate.trim(),
        hsnSac: r.hsnSac.trim() || (isPharmacy ? '3004' : '9997'),
        gstRate: r.gstRate,
        unit: r.unit.trim() || (isPharmacy ? 'Strip' : 'Nos'),
        rateInclGst: r.mrp,
        addQty: r.totalStockToAdd,
      }));

      const res = await onBulkImportStock(shop.id, payload);
      const importedIds = new Set(selectedValidRows.map((r) => r.id));
      setPreviewRows((prev) => prev.filter((r) => !importedIds.has(r.id)));
      setImportNotice(
        `Stock updated: ${res.createdCount} new item(s) added, ${res.restockedCount} existing item(s) restocked.`
      );
      onImportedSuccess?.(res);
    } catch (err: unknown) {
      setUploadError(
        err instanceof Error
          ? err.message
          : 'Failed to save imported stock batches.'
      );
    } finally {
      setSavingStock(false);
    }
  };

  return (
    <div className="rounded-lg border border-teal-200 dark:border-teal-800/70 bg-teal-50/35 dark:bg-teal-950/20 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
            <Upload className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
            Upload Purchase Invoice to Update Stock
          </h3>
          <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
            Upload a wholesaler bill (<span className="font-medium">PDF / Photo</span>) or distributor export (<span className="font-medium">Excel / CSV</span>). Existing batches restock automatically; review MRP &amp; Pack before saving.
          </p>
        </div>
        <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1">
            <FileText className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
            PDF / Photo
          </span>
          <span>·</span>
          <span className="inline-flex items-center gap-1">
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
            Excel / CSV
          </span>
        </div>
      </div>

      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`rounded-md border border-dashed px-4 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 transition-colors ${
          isDragging
            ? 'border-teal-500 bg-teal-50 dark:bg-teal-950/50'
            : 'border-slate-300 dark:border-slate-700 bg-white/90 dark:bg-slate-900/70'
        }`}
      >
        <div className="text-xs text-slate-700 dark:text-slate-300">
          {isProcessing ? (
            <span className="inline-flex items-center gap-2 font-medium text-teal-800 dark:text-teal-300">
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              {processingLabel || 'Reading purchase invoice items...'}
            </span>
          ) : (
            <span>
              Drag &amp; drop wholesaler bill(s) here, or click{' '}
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                Choose Purchase Bill
              </span>{' '}
              (multi-page PDFs supported).
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <input
            ref={inputRef}
            type="file"
            multiple
            accept=".pdf,.jpg,.jpeg,.png,.webp,.xlsx,.xls,.csv"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            disabled={isProcessing || savingStock}
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-55 whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Choose Purchase Bill
          </button>
        </div>
      </div>

      {uploadError && (
        <div className="rounded-md border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-800 dark:text-rose-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-red-600 dark:text-rose-400 shrink-0 mt-0.5" />
            <span>{uploadError}</span>
          </div>
          {failedFiles.length > 0 && (
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => void processFiles(failedFiles)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-white dark:bg-slate-800 border border-red-300 dark:border-red-700 text-red-800 dark:text-rose-200 rounded hover:bg-red-100 dark:hover:bg-red-900/40 whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              Retry Failed
            </button>
          )}
        </div>
      )}

      {importNotice && (
        <div className="rounded-md border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2 text-xs font-medium text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{importNotice}</span>
        </div>
      )}

      {syncedRows.length > 0 && (
        <div className="space-y-2.5 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md px-3 py-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                Preview ({syncedRows.length} extracted{' '}
                {syncedRows.length === 1 ? 'item' : 'items'})
              </span>
              <span className="text-slate-400">·</span>
              <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-300">
                {summaryStats.newCount} New
              </span>
              <span className="text-slate-400">·</span>
              <span className="font-mono text-[11px] text-blue-700 dark:text-blue-300">
                {summaryStats.restockCount} Restock
              </span>
              <span className="text-slate-400">·</span>
              <span className="font-mono tabular-nums text-[11px] text-slate-700 dark:text-slate-300">
                +{summaryStats.totalUnits} total units
              </span>
              {summaryStats.missingMrpCount > 0 && (
                <>
                  <span className="text-slate-400">·</span>
                  <span className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                    {summaryStats.missingMrpCount} row(s) missing MRP
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={savingStock}
                onClick={() => setPreviewRows([])}
                className="px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-200 dark:hover:bg-slate-700 whitespace-nowrap cursor-pointer"
              >
                Clear Preview
              </button>
              <button
                type="button"
                disabled={savingStock || selectedValidRows.length === 0}
                onClick={() => void handleConfirmImport()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 rounded-md hover:bg-emerald-800 disabled:opacity-55 whitespace-nowrap cursor-pointer"
              >
                {savingStock ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Saving to Stock...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Import Selected to Stock ({selectedValidRows.length})
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-md bg-white dark:bg-slate-900">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-2 py-2 text-center w-8">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={handleToggleSelectAll}
                      title="Select / Deselect all"
                      className="cursor-pointer"
                    />
                  </th>
                  <th className="px-2 py-2 text-left font-semibold whitespace-nowrap">
                    Status
                  </th>
                  <th className="px-2 py-2 text-left font-semibold min-w-[180px]">
                    {isPharmacy ? 'Medicine / Item Name *' : 'Product / Item Name *'}
                  </th>
                  <th className="px-2 py-2 text-left font-semibold min-w-[105px]">
                    {isPharmacy ? 'Batch No. *' : 'SKU / Batch'}
                  </th>
                  <th className="px-2 py-2 text-left font-semibold min-w-[92px]">
                    {isPharmacy ? 'Expiry' : 'Expiry (Opt)'}
                  </th>
                  <th className="px-2 py-2 text-left font-semibold min-w-[125px]">
                    HSN / GST %
                  </th>
                  <th className="px-2 py-2 text-left font-semibold min-w-[74px]">
                    Unit
                  </th>
                  <th className="px-2 py-2 text-right font-semibold min-w-[110px]">
                    Qty + Free
                  </th>
                  <th
                    className="px-2 py-2 text-right font-semibold whitespace-nowrap"
                    title="Multiply Box qty into retail Strips/Units (e.g. 10 if 1 Box = 10 Strips)"
                  >
                    Pack ×
                  </th>
                  <th className="px-2 py-2 text-right font-semibold whitespace-nowrap">
                    Stock +Qty
                  </th>
                  <th className="px-2 py-2 text-right font-semibold min-w-[105px]">
                    {isPharmacy ? 'Selling MRP (₹)' : 'Selling Rate (₹)'}
                  </th>
                  <th className="px-2 py-2 text-center w-8">Del</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {syncedRows.map((row) => {
                  const missingBatch = isPharmacy && !row.batchNo.trim();
                  const missingMrp = row.mrp <= 0;
                  return (
                    <tr
                      key={row.id}
                      className={`${
                        !row.selected
                          ? 'opacity-55 bg-slate-50/50 dark:bg-slate-900/40'
                          : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30'
                      }`}
                    >
                      <td className="px-2 py-1.5 text-center">
                        <input
                          type="checkbox"
                          checked={row.selected}
                          onChange={(e) =>
                            updatePreviewRow(row.id, {
                              selected: e.target.checked,
                            })
                          }
                          className="cursor-pointer"
                        />
                      </td>
                      <td className="px-2 py-1.5 whitespace-nowrap">
                        {row.matchStatus === 'RESTOCK' ? (
                          <div className="space-y-0.5">
                            <span className="inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                              Restock
                            </span>
                            <div className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                              Cur: {row.existingQty ?? 0}
                            </div>
                          </div>
                        ) : (
                          <span className="inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                            New Batch
                          </span>
                        )}
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          type="text"
                          maxLength={200}
                          value={row.itemName}
                          onChange={(e) =>
                            updatePreviewRow(row.id, {
                              itemName: e.target.value,
                            })
                          }
                          className="w-full px-2 py-1 text-xs bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded"
                        />
                        {row.warning && (
                          <div className="text-[10px] text-amber-700 dark:text-amber-300 mt-0.5 leading-tight">
                            {row.warning}
                          </div>
                        )}
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          type="text"
                          maxLength={48}
                          value={row.batchNo}
                          placeholder={isPharmacy ? 'Required' : 'STD (auto)'}
                          onChange={(e) =>
                            updatePreviewRow(row.id, {
                              batchNo: e.target.value,
                            })
                          }
                          className={`w-full px-2 py-1 text-xs font-mono uppercase bg-white dark:bg-slate-800/90 border rounded ${
                            missingBatch
                              ? 'border-red-400 dark:border-rose-500'
                              : 'border-slate-300 dark:border-slate-700'
                          }`}
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          type="text"
                          maxLength={20}
                          value={row.expiryDate}
                          placeholder="YYYY-MM"
                          onChange={(e) =>
                            updatePreviewRow(row.id, {
                              expiryDate: e.target.value,
                            })
                          }
                          className="w-full px-2 py-1 text-xs font-mono bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded"
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            maxLength={16}
                            value={row.hsnSac}
                            onChange={(e) =>
                              updatePreviewRow(row.id, {
                                hsnSac: e.target.value,
                              })
                            }
                            className="w-16 px-1.5 py-1 text-xs font-mono bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded"
                          />
                          <select
                            value={row.gstRate}
                            onChange={(e) =>
                              updatePreviewRow(row.id, {
                                gstRate: Number(e.target.value),
                              })
                            }
                            className="px-1 py-1 text-xs font-mono bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded cursor-pointer"
                          >
                            {(activeRates.includes(row.gstRate)
                              ? activeRates
                              : [...activeRates, row.gstRate].sort((a, b) => a - b)
                            ).map((r) => (
                              <option key={r} value={r}>
                                {r}%
                              </option>
                            ))}
                          </select>
                        </div>
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          type="text"
                          maxLength={24}
                          value={row.unit}
                          onChange={(e) =>
                            updatePreviewRow(row.id, { unit: e.target.value })
                          }
                          className="w-full px-1.5 py-1 text-xs bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded"
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <div className="flex items-center justify-end gap-1">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={row.qty}
                            onChange={(e) =>
                              updatePreviewRow(row.id, {
                                qty: Number(e.target.value),
                              })
                            }
                            title="Billed Qty"
                            className="w-14 px-1.5 py-1 text-xs font-mono tabular-nums text-right bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded"
                          />
                          <span className="text-[10px] text-slate-400">+</span>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={row.freeQty}
                            onChange={(e) =>
                              updatePreviewRow(row.id, {
                                freeQty: Number(e.target.value),
                              })
                            }
                            title="Free / Scheme Qty"
                            className="w-11 px-1 py-1 text-xs font-mono tabular-nums text-right bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded"
                          />
                        </div>
                      </td>
                      <td className="px-2 py-1.5 text-right">
                        <input
                          type="number"
                          min="1"
                          step="1"
                          value={row.packMultiplier}
                          onChange={(e) =>
                            updatePreviewRow(row.id, {
                              packMultiplier: Number(e.target.value),
                            })
                          }
                          title="Pack multiplier (e.g. 10 Strips per Box)"
                          className="w-12 px-1.5 py-1 text-xs font-mono tabular-nums text-right bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded"
                        />
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="font-semibold text-emerald-700 dark:text-emerald-300">
                          +{row.totalStockToAdd}
                        </div>
                        {row.matchStatus === 'RESTOCK' && (
                          <div className="text-[10px] text-slate-500 dark:text-slate-400">
                            → {round2((row.existingQty ?? 0) + row.totalStockToAdd)}
                          </div>
                        )}
                      </td>
                      <td className="px-2 py-1.5 text-right">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={row.mrp}
                          onChange={(e) =>
                            updatePreviewRow(row.id, {
                              mrp: Number(e.target.value),
                            })
                          }
                          className={`w-20 px-1.5 py-1 text-xs font-mono tabular-nums text-right bg-white dark:bg-slate-800/90 border rounded ${
                            missingMrp
                              ? 'border-amber-400 dark:border-amber-500 bg-amber-50/60 dark:bg-amber-950/30'
                              : 'border-slate-300 dark:border-slate-700'
                          }`}
                        />
                        {row.ptrRate > 0 && (
                          <div className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                            PTR {formatINR(row.ptrRate)}
                          </div>
                        )}
                      </td>
                      <td className="px-2 py-1.5 text-center">
                        <button
                          type="button"
                          onClick={() => removePreviewRow(row.id)}
                          title="Remove row"
                          className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-rose-400 rounded cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
