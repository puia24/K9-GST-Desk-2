import {
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Loader2,
  Trash2,
  Upload,
} from 'lucide-react';
import { ChangeEvent, DragEvent, useMemo, useRef, useState } from 'react';
import { formatINR, getStateByCode } from '../data/indianStates';
import {
  GstChallanCredit,
  GstInvoice,
  GstRate,
  ShopClient,
  SmartImportDocType,
  SmartImportRow,
} from '../types/gst';
import { round2 } from '../utils/gstCalculations';
import {
  extractDocumentWithGemini,
  inferClosestGstRate,
  parseSpreadsheetImportFile,
} from '../utils/smartImportParser';

interface SmartUploadImportPanelProps {
  shop: ShopClient;
  selectedMonth: string;
  onSaveImported: (
    purchaseInvoices: Omit<GstInvoice, 'id' | 'createdAt'>[],
    challans: Omit<GstChallanCredit, 'id' | 'createdAt'>[]
  ) => void;
}

const SPREADSHEET_EXTS = ['.xlsx', '.xls', '.csv'];
const AI_DOC_EXTS = ['.pdf', '.jpg', '.jpeg', '.png', '.webp'];

function getFileExtension(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx).toLowerCase() : '';
}

export function SmartUploadImportPanel({
  shop,
  selectedMonth,
  onSaveImported,
}: SmartUploadImportPanelProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingLabel, setProcessingLabel] = useState('');
  const [reviewRows, setReviewRows] = useState<SmartImportRow[]>([]);
  const [uploadError, setUploadError] = useState('');
  const [saveNotice, setSaveNotice] = useState('');

  const defaultDate = `${selectedMonth}-15`;

  const processFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setUploadError('');
    setSaveNotice('');
    setIsProcessing(true);

    const newRows: SmartImportRow[] = [];
    const errors: string[] = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const ext = getFileExtension(file.name);
      setProcessingLabel(
        `Processing ${i + 1} of ${files.length}: ${file.name}...`
      );

      try {
        if (SPREADSHEET_EXTS.includes(ext)) {
          const parsed = await parseSpreadsheetImportFile(
            file,
            shop,
            defaultDate
          );
          newRows.push(...parsed);
        } else if (
          AI_DOC_EXTS.includes(ext) ||
          file.type === 'application/pdf' ||
          file.type.startsWith('image/')
        ) {
          const aiRow = await extractDocumentWithGemini(file, shop, defaultDate);
          newRows.push(aiRow);
        } else {
          errors.push(
            `Unsupported file "${file.name}". Allowed: .xlsx, .xls, .csv, .pdf, .jpg, .png.`
          );
        }
      } catch (err: unknown) {
        const msg =
          err instanceof Error ? err.message : `Could not parse "${file.name}".`;
        errors.push(msg);
      }
    }

    if (newRows.length > 0) {
      setReviewRows((prev) => [...prev, ...newRows]);
    }
    if (errors.length > 0) {
      setUploadError(errors.join(' | '));
    }
    setIsProcessing(false);
    setProcessingLabel('');
  };

  const handleFileInput = (e: ChangeEvent<HTMLInputElement>) => {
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

  const updateRow = (id: string, patch: Partial<SmartImportRow>) => {
    setReviewRows((prev) =>
      prev.map((row) => {
        if (row.id !== id) return row;
        const next = { ...row, ...patch };
        if (patch.partyGstin !== undefined) {
          const clean = patch.partyGstin
            .toUpperCase()
            .replace(/[^A-Z0-9]/g, '')
            .slice(0, 15);
          next.partyGstin = clean;
          if (clean.length >= 2) {
            const matched = getStateByCode(clean.slice(0, 2));
            if (matched) {
              next.stateCode = matched.code;
              next.stateName = matched.name;
            }
          }
        }
        const taxSum = round2(next.igst + next.cgst + next.sgst);
        if (next.documentType === 'CHALLAN_CREDIT') {
          next.taxableValue = 0;
          next.gstRate = 0;
          next.totalAmount = taxSum;
        } else {
          next.totalAmount = round2(next.taxableValue + taxSum);
          next.gstRate = inferClosestGstRate(next.taxableValue, taxSum);
        }
        return next;
      })
    );
  };

  const removeRow = (id: string) => {
    setReviewRows((prev) => prev.filter((r) => r.id !== id));
  };

  const summary = useMemo(() => {
    let selectedCount = 0;
    let purchaseCount = 0;
    let purchaseItc = 0;
    let challanCount = 0;
    let challanTotal = 0;

    for (const row of reviewRows) {
      if (!row.selected) continue;
      selectedCount += 1;
      const taxSum = round2(row.igst + row.cgst + row.sgst);
      if (row.documentType === 'CHALLAN_CREDIT') {
        challanCount += 1;
        challanTotal = round2(challanTotal + taxSum);
      } else {
        purchaseCount += 1;
        purchaseItc = round2(purchaseItc + taxSum);
      }
    }

    return {
      selectedCount,
      purchaseCount,
      purchaseItc,
      challanCount,
      challanTotal,
    };
  }, [reviewRows]);

  const allSelected =
    reviewRows.length > 0 && reviewRows.every((r) => r.selected);

  const toggleAll = () => {
    const nextVal = !allSelected;
    setReviewRows((prev) => prev.map((r) => ({ ...r, selected: nextVal })));
  };

  const handleSaveAll = () => {
    const selectedRows = reviewRows.filter((r) => r.selected);
    if (selectedRows.length === 0) return;

    const purchaseInvoices: Omit<GstInvoice, 'id' | 'createdAt'>[] = [];
    const challans: Omit<GstChallanCredit, 'id' | 'createdAt'>[] = [];

    for (const row of selectedRows) {
      const igst = round2(row.igst);
      const cgst = round2(row.cgst);
      const sgst = round2(row.sgst);
      const totalTax = round2(igst + cgst + sgst);

      if (row.documentType === 'CHALLAN_CREDIT') {
        challans.push({
          shopId: shop.id,
          challanNo: row.referenceNumber || 'PMT-06',
          date: row.date,
          partyOrBank: row.partyName || 'PMT-06 Challan Deposit',
          igst,
          cgst,
          sgst,
          totalAmount: totalTax,
          notes: row.description,
        });
      } else {
        const taxableValue = round2(row.taxableValue);
        const totalAmount = round2(taxableValue + totalTax);
        const isInterState =
          igst > 0 && cgst === 0 && sgst === 0
            ? true
            : row.stateCode !== shop.stateCode;
        const gstRate: GstRate = row.gstRate;

        purchaseInvoices.push({
          shopId: shop.id,
          category: 'PURCHASE_B2B',
          invoiceNo: row.referenceNumber || 'PUR-IMP',
          date: row.date,
          partyName: row.partyName || 'Registered Supplier',
          partyGstin: row.partyGstin,
          partyStateCode: row.stateCode,
          partyStateName: row.stateName,
          hsnCode: row.hsnCode || '9997',
          description: row.description || 'Imported Purchase ITC',
          taxableValue,
          gstRate,
          isInterState,
          cgst,
          sgst,
          igst,
          totalTax,
          totalAmount,
          taxSlabs: [
            {
              id: `slab-${row.id}`,
              gstRate,
              hsnCode: row.hsnCode || '9997',
              description: row.description || 'Imported Purchase ITC',
              taxableValue,
              cgst,
              sgst,
              igst,
              totalTax,
              totalAmount,
            },
          ],
        });
      }
    }

    onSaveImported(purchaseInvoices, challans);
    setReviewRows((prev) => prev.filter((r) => !r.selected));

    const parts: string[] = [];
    if (purchaseInvoices.length > 0) {
      parts.push(
        `${purchaseInvoices.length} Purchase ITC ${purchaseInvoices.length === 1 ? 'bill' : 'bills'} (${formatINR(summary.purchaseItc)} ITC)`
      );
    }
    if (challans.length > 0) {
      parts.push(
        `${challans.length} PMT-06 Challan ${challans.length === 1 ? 'credit' : 'credits'} (${formatINR(summary.challanTotal)} Cash)`
      );
    }
    setSaveNotice(`Saved ${parts.join(' and ')} to ${shop.shopName} ledger.`);
  };

  return (
    <section className="bg-white border border-slate-200 rounded-lg p-5 sm:p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Smart File Upload (Excel / CSV / PDF / Image)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Drop GSTR-2B Excel/CSV exports, GST Challan PDFs (PMT-06), or Purchase Invoice photos to auto-import ITC and Cash Ledger credits
          </p>
        </div>
        <div className="text-xs text-slate-500 whitespace-nowrap">
          .xlsx · .xls · .csv · .pdf · .jpg · .png
        </div>
      </div>

      {/* Drag & Drop Dropzone */}
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => !isProcessing && inputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ' ') && !isProcessing) {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        className={`border border-dashed rounded-lg px-5 py-6 text-center transition-colors cursor-pointer ${
          isDragging
            ? 'border-teal-700 bg-teal-50/50'
            : 'border-slate-300 bg-slate-50/70 hover:border-slate-400 hover:bg-slate-50'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".xlsx,.xls,.csv,.pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
          onChange={handleFileInput}
          className="hidden"
        />

        {isProcessing ? (
          <div className="flex flex-col items-center gap-2 py-1">
            <Loader2 className="w-6 h-6 text-teal-700 animate-spin" />
            <div className="text-xs font-semibold text-slate-900">
              {processingLabel || 'Extracting document details...'}
            </div>
            <div className="text-xs text-slate-500">
              Reading tax amounts, GSTIN, state code, and document type
            </div>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <div className="w-10 h-10 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-teal-700 shrink-0">
              <Upload className="w-5 h-5" />
            </div>
            <div className="text-left">
              <div className="text-sm font-semibold text-slate-900">
                Drag and drop GST files here, or click to browse
              </div>
              <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="inline-flex items-center gap-1">
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                  Excel / CSV (GSTR-2B &amp; Purchase Sheets)
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <FileText className="w-3.5 h-3.5 text-teal-700" />
                  PDF / Photo (PMT-06 Challan &amp; Purchase Bills via Gemini AI)
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {uploadError && (
        <div className="flex items-start gap-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md px-3.5 py-2.5">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{uploadError}</span>
        </div>
      )}

      {saveNotice && (
        <div className="flex items-start gap-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md px-3.5 py-2.5">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{saveNotice}</span>
        </div>
      )}

      {/* One-Click Review & Confirm Table */}
      {reviewRows.length > 0 && (
        <div className="border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-xs font-semibold text-slate-900">
                Extracted Rows Preview ({summary.selectedCount} of {reviewRows.length}{' '}
                selected)
              </h3>
              <div className="text-xs text-slate-600 mt-0.5 font-mono tabular-nums">
                Purchase ITC: {formatINR(summary.purchaseItc)} ({summary.purchaseCount}{' '}
                bills) · Challan Cash Credit: {formatINR(summary.challanTotal)} (
                {summary.challanCount} challans)
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setReviewRows([])}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Clear Preview
              </button>
              <button
                type="button"
                disabled={summary.selectedCount === 0}
                onClick={handleSaveAll}
                className="px-4 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Save All to Ledger ({summary.selectedCount})
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-white text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2.5 text-center w-9">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={toggleAll}
                      aria-label="Select all extracted rows"
                      className="rounded border-slate-300 text-teal-700 focus:ring-teal-700 cursor-pointer"
                    />
                  </th>
                  <th className="px-2.5 py-2.5 text-left font-semibold w-36">
                    Entry Type
                  </th>
                  <th className="px-2.5 py-2.5 text-left font-semibold w-32">
                    Date
                  </th>
                  <th className="px-2.5 py-2.5 text-left font-semibold w-32">
                    Ref / Inv No
                  </th>
                  <th className="px-2.5 py-2.5 text-left font-semibold min-w-[210px]">
                    Party / GSTIN / State
                  </th>
                  <th className="px-2.5 py-2.5 text-right font-semibold w-28">
                    Taxable (₹)
                  </th>
                  <th className="px-2.5 py-2.5 text-right font-semibold w-24">
                    IGST (₹)
                  </th>
                  <th className="px-2.5 py-2.5 text-right font-semibold w-24">
                    CGST (₹)
                  </th>
                  <th className="px-2.5 py-2.5 text-right font-semibold w-24">
                    SGST (₹)
                  </th>
                  <th className="px-2.5 py-2.5 text-right font-semibold w-28">
                    Total (₹)
                  </th>
                  <th className="px-2 py-2.5 w-9" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {reviewRows.map((row) => (
                  <tr
                    key={row.id}
                    className={row.selected ? 'hover:bg-slate-50/70' : 'bg-slate-50/60 opacity-70'}
                  >
                    <td className="px-3 py-2 text-center align-top pt-2.5">
                      <input
                        type="checkbox"
                        checked={row.selected}
                        onChange={(e) =>
                          updateRow(row.id, { selected: e.target.checked })
                        }
                        aria-label={`Include ${row.referenceNumber}`}
                        className="rounded border-slate-300 text-teal-700 focus:ring-teal-700 cursor-pointer"
                      />
                    </td>
                    <td className="px-2 py-2 align-top">
                      <select
                        value={row.documentType}
                        onChange={(e) =>
                          updateRow(row.id, {
                            documentType: e.target.value as SmartImportDocType,
                          })
                        }
                        className="w-full px-2 py-1 text-xs font-medium bg-white border border-slate-300 rounded cursor-pointer"
                      >
                        <option value="PURCHASE_INVOICE">Purchase ITC</option>
                        <option value="CHALLAN_CREDIT">Challan Credit</option>
                      </select>
                      <div className="text-[11px] text-slate-400 mt-1 truncate max-w-[130px]">
                        {row.sourceFile}
                      </div>
                    </td>
                    <td className="px-2 py-2 align-top">
                      <input
                        type="date"
                        value={row.date}
                        onChange={(e) =>
                          updateRow(row.id, { date: e.target.value })
                        }
                        className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded"
                      />
                    </td>
                    <td className="px-2 py-2 align-top">
                      <input
                        type="text"
                        value={row.referenceNumber}
                        onChange={(e) =>
                          updateRow(row.id, { referenceNumber: e.target.value })
                        }
                        className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded"
                      />
                    </td>
                    <td className="px-2 py-2 align-top space-y-1">
                      <input
                        type="text"
                        value={row.partyName}
                        onChange={(e) =>
                          updateRow(row.id, { partyName: e.target.value })
                        }
                        className="w-full px-2 py-1 text-xs font-medium bg-white border border-slate-300 rounded"
                      />
                      <div className="flex items-center gap-1.5">
                        {row.documentType === 'PURCHASE_INVOICE' && (
                          <input
                            type="text"
                            value={row.partyGstin}
                            onChange={(e) =>
                              updateRow(row.id, { partyGstin: e.target.value })
                            }
                            placeholder="15-char GSTIN"
                            className="w-36 px-2 py-0.5 text-[11px] font-mono uppercase bg-white border border-slate-200 rounded"
                          />
                        )}
                        <span className="text-[11px] text-slate-500 whitespace-nowrap">
                          {row.stateCode} · {row.stateName}
                        </span>
                      </div>
                      {row.flagReason && (
                        <div className="text-[11px] font-medium text-amber-700">
                          Flagged: {row.flagReason}
                        </div>
                      )}
                    </td>
                    <td className="px-2 py-2 align-top">
                      {row.documentType === 'CHALLAN_CREDIT' ? (
                        <div className="px-2 py-1 text-right font-mono text-slate-400">
                          —
                        </div>
                      ) : (
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={row.taxableValue}
                          onChange={(e) =>
                            updateRow(row.id, {
                              taxableValue: round2(Number(e.target.value) || 0),
                            })
                          }
                          className="w-full px-2 py-1 text-xs font-mono tabular-nums text-right bg-white border border-slate-300 rounded"
                        />
                      )}
                    </td>
                    <td className="px-2 py-2 align-top">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={row.igst}
                        onChange={(e) =>
                          updateRow(row.id, {
                            igst: round2(Number(e.target.value) || 0),
                          })
                        }
                        className="w-full px-2 py-1 text-xs font-mono tabular-nums text-right bg-white border border-slate-300 rounded"
                      />
                    </td>
                    <td className="px-2 py-2 align-top">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={row.cgst}
                        onChange={(e) =>
                          updateRow(row.id, {
                            cgst: round2(Number(e.target.value) || 0),
                          })
                        }
                        className="w-full px-2 py-1 text-xs font-mono tabular-nums text-right bg-white border border-slate-300 rounded"
                      />
                    </td>
                    <td className="px-2 py-2 align-top">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={row.sgst}
                        onChange={(e) =>
                          updateRow(row.id, {
                            sgst: round2(Number(e.target.value) || 0),
                          })
                        }
                        className="w-full px-2 py-1 text-xs font-mono tabular-nums text-right bg-white border border-slate-300 rounded"
                      />
                    </td>
                    <td className="px-2.5 py-2 text-right font-mono tabular-nums font-semibold text-slate-900 align-top pt-3 whitespace-nowrap">
                      {formatINR(row.totalAmount)}
                    </td>
                    <td className="px-2 py-2 text-center align-top pt-2">
                      <button
                        type="button"
                        onClick={() => removeRow(row.id)}
                        title="Remove row"
                        className="p-1 text-slate-400 hover:text-red-600 rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
