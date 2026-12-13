import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { ChangeEvent, DragEvent, useMemo, useRef, useState } from 'react';
import {
  formatINR,
  getStateByCode,
  INDIAN_STATES,
  validateGstin,
} from '../data/indianStates';
import {
  AiExtractorModelOption,
  EntryCategory,
  GstChallanCredit,
  GstInvoice,
  GstRate,
  ShopClient,
  SmartImportDocType,
  SmartImportMode,
  SmartImportRow,
} from '../types/gst';
import { round2 } from '../utils/gstCalculations';
import {
  extractDocumentWithGemini,
  inferClosestGstRate,
  parseSpreadsheetImportFile,
} from '../utils/smartImportParser';
import { exportSamplePmt06Pdf } from '../utils/samplePmt06Pdf';

interface SmartUploadImportPanelProps {
  shop: ShopClient;
  selectedMonth: string;
  onSaveImported: (
    invoices: Omit<GstInvoice, 'id' | 'createdAt'>[],
    challans: Omit<GstChallanCredit, 'id' | 'createdAt'>[]
  ) => void;
}

const SPREADSHEET_EXTS = ['.xlsx', '.xls', '.csv'];
const AI_DOC_EXTS = ['.pdf', '.jpg', '.jpeg', '.png', '.webp'];

function getFileExtension(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx).toLowerCase() : '';
}

function getTypeBadgeMeta(docType: SmartImportDocType): {
  label: string;
  classes: string;
} {
  switch (docType) {
    case 'SALES_B2B':
      return {
        label: 'B2B',
        classes: 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800/80',
      };
    case 'SALES_B2C':
      return {
        label: 'B2C',
        classes: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800/80',
      };
    case 'CHALLAN_CREDIT':
      return {
        label: 'PMT-06',
        classes: 'bg-teal-50 dark:bg-teal-950/40 text-teal-800 dark:text-teal-300 border-teal-200 dark:border-teal-800/80',
      };
    case 'PURCHASE_INVOICE':
    default:
      return {
        label: 'Purchase',
        classes: 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/80',
      };
  }
}

const AI_MODEL_STORAGE_KEY = 'k9_ai_extractor_model';

function loadSavedAiModel(): AiExtractorModelOption {
  try {
    const saved = localStorage.getItem(AI_MODEL_STORAGE_KEY);
    if (
      saved === 'auto' ||
      saved === 'gemini-3.1-flash-lite' ||
      saved === 'gemini-4-hydrogen'
    ) {
      return saved;
    }
  } catch {
    // Ignore storage read failure
  }
  return 'auto';
}

export function SmartUploadImportPanel({
  shop,
  selectedMonth,
  onSaveImported,
}: SmartUploadImportPanelProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [importMode, setImportMode] = useState<SmartImportMode>('PURCHASE');
  const [selectedAiModel, setSelectedAiModel] =
    useState<AiExtractorModelOption>(loadSavedAiModel);
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingLabel, setProcessingLabel] = useState('');
  const [reviewRows, setReviewRows] = useState<SmartImportRow[]>([]);
  const [uploadError, setUploadError] = useState('');
  const [failedFiles, setFailedFiles] = useState<File[]>([]);
  const [saveNotice, setSaveNotice] = useState('');

  const handleModelChange = (model: AiExtractorModelOption) => {
    setSelectedAiModel(model);
    try {
      localStorage.setItem(AI_MODEL_STORAGE_KEY, model);
    } catch {
      // Ignore storage write failure
    }
  };

  const defaultDate = `${selectedMonth}-15`;

  const processFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setUploadError('');
    setFailedFiles([]);
    setSaveNotice('');
    setIsProcessing(true);

    const newRows: SmartImportRow[] = [];
    const errors: string[] = [];
    const failed: File[] = [];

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
            defaultDate,
            importMode
          );
          newRows.push(...parsed);
        } else if (
          AI_DOC_EXTS.includes(ext) ||
          file.type === 'application/pdf' ||
          file.type.startsWith('image/')
        ) {
          const aiRows = await extractDocumentWithGemini(
            file,
            shop,
            defaultDate,
            importMode,
            selectedAiModel
          );
          newRows.push(...aiRows);
        } else {
          errors.push(
            `Unsupported file "${file.name}". Allowed: .xlsx, .xls, .csv, .pdf, .jpg, .png.`
          );
        }
      } catch (err: unknown) {
        const msg =
          err instanceof Error ? err.message : `Could not parse "${file.name}".`;
        errors.push(msg);
        failed.push(file);
      }
    }

    if (newRows.length > 0) {
      setReviewRows((prev) => [...prev, ...newRows]);
    }
    if (errors.length > 0) {
      setUploadError(errors.join(' | '));
      setFailedFiles(failed);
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
        const next: SmartImportRow = { ...row, ...patch };
        let stateChanged = false;

        if (patch.documentType === 'SALES_B2C') {
          next.partyGstin = '';
        }

        if (patch.partyGstin !== undefined) {
          const clean = patch.partyGstin
            .toUpperCase()
            .replace(/[^A-Z0-9]/g, '')
            .slice(0, 15);
          next.partyGstin = clean;

          if (clean.length >= 2) {
            const matched = getStateByCode(clean.slice(0, 2));
            if (matched && matched.code !== next.stateCode) {
              next.stateCode = matched.code;
              next.stateName = matched.name;
              stateChanged = true;
            }
          }

          if (next.documentType === 'SALES_B2B' || next.documentType === 'SALES_B2C') {
            if (!clean) {
              next.documentType = 'SALES_B2C';
            } else if (validateGstin(clean).valid && clean !== shop.gstin.toUpperCase()) {
              next.documentType = 'SALES_B2B';
              next.flagReason = undefined;
            }
          }
        }

        if (patch.stateCode !== undefined) {
          const matchedState = getStateByCode(patch.stateCode);
          if (matchedState) {
            next.stateCode = matchedState.code;
            next.stateName = matchedState.name;
            stateChanged = true;
          }
        }

        // Re-split tax into CGST+SGST (intra-state) or IGST (inter-state) when Place of Supply changes
        if (stateChanged && next.documentType !== 'CHALLAN_CREDIT') {
          const totalTax = round2(next.igst + next.cgst + next.sgst);
          const isNowInter = next.stateCode !== shop.stateCode;
          if (!isNowInter) {
            next.igst = 0;
            next.cgst = round2(totalTax / 2);
            next.sgst = round2(totalTax - next.cgst);
          } else {
            next.igst = totalTax;
            next.cgst = 0;
            next.sgst = 0;
          }
          if (next.taxSlabs && next.taxSlabs.length > 0) {
            next.taxSlabs = next.taxSlabs.map((slab) => {
              const sTax = round2(slab.igst + slab.cgst + slab.sgst);
              if (isNowInter) {
                return { ...slab, igst: sTax, cgst: 0, sgst: 0 };
              }
              const sCgst = round2(sTax / 2);
              return { ...slab, igst: 0, cgst: sCgst, sgst: round2(sTax - sCgst) };
            });
          }
        }

        const editedAmountsDirectly =
          patch.taxableValue !== undefined ||
          patch.cgst !== undefined ||
          patch.sgst !== undefined ||
          patch.igst !== undefined;
        if (editedAmountsDirectly && next.taxSlabs && next.taxSlabs.length > 1) {
          next.taxSlabs = undefined;
        }

        const taxSum = round2(next.igst + next.cgst + next.sgst);
        if (next.documentType === 'CHALLAN_CREDIT') {
          next.taxableValue = 0;
          next.gstRate = 0;
          next.totalAmount = taxSum;
        } else {
          next.totalAmount = round2(next.taxableValue + taxSum);
          if (!next.taxSlabs || next.taxSlabs.length <= 1) {
            next.gstRate = inferClosestGstRate(next.taxableValue, taxSum);
          }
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
    let salesB2bCount = 0;
    let salesB2cCount = 0;
    let salesTotal = 0;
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
      } else if (row.documentType === 'SALES_B2B') {
        salesB2bCount += 1;
        salesTotal = round2(salesTotal + row.totalAmount);
      } else if (row.documentType === 'SALES_B2C') {
        salesB2cCount += 1;
        salesTotal = round2(salesTotal + row.totalAmount);
      } else {
        purchaseCount += 1;
        purchaseItc = round2(purchaseItc + taxSum);
      }
    }

    return {
      selectedCount,
      salesB2bCount,
      salesB2cCount,
      salesCount: salesB2bCount + salesB2cCount,
      salesTotal,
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

    const invoicesToSave: Omit<GstInvoice, 'id' | 'createdAt'>[] = [];
    const challansToSave: Omit<GstChallanCredit, 'id' | 'createdAt'>[] = [];

    for (const row of selectedRows) {
      const igst = round2(row.igst);
      const cgst = round2(row.cgst);
      const sgst = round2(row.sgst);
      const totalTax = round2(igst + cgst + sgst);

      if (row.documentType === 'CHALLAN_CREDIT') {
        challansToSave.push({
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

        const category: EntryCategory =
          row.documentType === 'SALES_B2B'
            ? 'SALES_B2B'
            : row.documentType === 'SALES_B2C'
              ? 'SALES_B2C'
              : 'PURCHASE_B2B';

        const defaultDesc =
          category === 'SALES_B2B'
            ? 'Imported Sales B2B Invoice'
            : category === 'SALES_B2C'
              ? 'Imported Sales B2C Supply'
              : 'Imported Purchase ITC';

        invoicesToSave.push({
          shopId: shop.id,
          category,
          invoiceNo:
            row.referenceNumber ||
            (category === 'PURCHASE_B2B' ? 'PUR-IMP' : 'SAL-IMP'),
          date: row.date,
          partyName:
            row.partyName ||
            (category === 'SALES_B2C'
              ? 'Walk-in Retail Customer'
              : category === 'SALES_B2B'
                ? 'Registered Customer'
                : 'Registered Supplier'),
          partyGstin: category === 'SALES_B2C' ? '' : row.partyGstin,
          partyStateCode: row.stateCode,
          partyStateName: row.stateName,
          hsnCode: row.hsnCode || '9997',
          description: row.description || defaultDesc,
          taxableValue,
          gstRate,
          isInterState,
          cgst,
          sgst,
          igst,
          totalTax,
          totalAmount,
          taxSlabs:
            row.taxSlabs && row.taxSlabs.length > 0
              ? row.taxSlabs
              : [
                  {
                    id: `slab-${row.id}`,
                    gstRate,
                    hsnCode: row.hsnCode || '9997',
                    description: row.description || defaultDesc,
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

    onSaveImported(invoicesToSave, challansToSave);
    setReviewRows((prev) => prev.filter((r) => !r.selected));

    const parts: string[] = [];
    if (summary.salesB2bCount > 0) {
      parts.push(
        `${summary.salesB2bCount} Sales B2B ${summary.salesB2bCount === 1 ? 'invoice' : 'invoices'}`
      );
    }
    if (summary.salesB2cCount > 0) {
      parts.push(
        `${summary.salesB2cCount} Sales B2C ${summary.salesB2cCount === 1 ? 'bill' : 'bills'}`
      );
    }
    if (summary.purchaseCount > 0) {
      parts.push(
        `${summary.purchaseCount} Purchase ITC ${summary.purchaseCount === 1 ? 'bill' : 'bills'} (${formatINR(summary.purchaseItc)} ITC)`
      );
    }
    if (summary.challanCount > 0) {
      parts.push(
        `${summary.challanCount} PMT-06 Challan ${summary.challanCount === 1 ? 'credit' : 'credits'} (${formatINR(summary.challanTotal)} Cash)`
      );
    }
    setSaveNotice(`Saved ${parts.join(', ')} to ${shop.shopName} ledger.`);
  };

  const saveButtonLabel = useMemo(() => {
    if (
      summary.salesCount > 0 &&
      summary.purchaseCount === 0 &&
      summary.challanCount === 0
    ) {
      return `Save All Sales to Ledger (${summary.selectedCount})`;
    }
    if (summary.salesCount > 0) {
      return `Save All Sales & Purchases (${summary.selectedCount})`;
    }
    return `Save All to Ledger (${summary.selectedCount})`;
  }, [summary]);

  return (
    <section className="k9-surface p-5 sm:p-6 space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Smart File Upload (Excel / CSV / PDF / Image)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {importMode === 'SALES'
              ? `Auto-tags Sales B2B (with valid 15-char GSTIN) vs Sales B2C (empty/N/A/Unregistered) and splits CGST+SGST (${shop.stateCode}-${shop.stateName}) vs IGST.`
              : importMode === 'PURCHASE'
                ? 'Drop GSTR-2B Excel/CSV exports, GST Challan PDFs (PMT-06), or Purchase Invoice photos to auto-import ITC and Cash Ledger credits.'
                : 'Automatically detects Sales (B2B & B2C), Purchase ITC bills, and PMT-06 Cash Ledger challans from your uploaded files.'}
          </p>
        </div>

        {/* Transaction Type Toggle & AI Model Selector */}
        <div className="flex flex-col items-start lg:items-end gap-2 max-w-full">
          <div
            role="group"
            aria-label="Transaction import mode"
            className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-800/80 rounded-lg max-w-full"
          >
            <button
              type="button"
              onClick={() => setImportMode('PURCHASE')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                importMode === 'PURCHASE'
                  ? 'bg-slate-900 dark:bg-teal-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Upload Purchase Bills (ITC)
            </button>
            <button
              type="button"
              onClick={() => setImportMode('SALES')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                importMode === 'SALES'
                  ? 'bg-teal-700 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Upload Sales Bills (Outward B2B &amp; B2C)
            </button>
            <button
              type="button"
              onClick={() => setImportMode('AUTO')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                importMode === 'AUTO'
                  ? 'bg-white dark:bg-slate-800/90 text-slate-900 dark:text-slate-100 shadow-xs border border-slate-200 dark:border-slate-800'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Auto-Detect
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 max-w-full">
            {importMode !== 'SALES' && (
              <button
                type="button"
                onClick={() => exportSamplePmt06Pdf(shop, selectedMonth)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800/80 rounded-md hover:bg-teal-100 dark:hover:bg-teal-900/50 transition-colors whitespace-nowrap cursor-pointer"
                title="Download a dummy Form GST PMT-06 Challan PDF to test Smart File Upload & QRMP Cash Ledger"
              >
                <Download className="w-3.5 h-3.5" />
                Sample PMT-06 (Test PDF)
              </button>
            )}
            <label
              htmlFor="ai-scan-model-select"
              className="text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap"
            >
              AI Model:
            </label>
            <select
              id="ai-scan-model-select"
              value={selectedAiModel}
              onChange={(e) =>
                handleModelChange(e.target.value as AiExtractorModelOption)
              }
              disabled={isProcessing}
              className="max-w-full px-2.5 py-1.5 text-xs font-medium bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700 cursor-pointer disabled:opacity-50"
            >
              <option value="auto">Auto (Smart Fallback)</option>
              <option value="gemini-3.1-flash-lite">
                Gemini 3.1 Flash Lite (Fast · Higher Quota)
              </option>
              <option value="gemini-4-hydrogen">
                Gemini 4 Hydrogen (High Precision)
              </option>
            </select>
          </div>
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
        className={`border border-dashed rounded-xl px-5 py-6 text-center transition-all duration-150 cursor-pointer ${
          isDragging
            ? 'border-teal-700 bg-teal-50/50 dark:bg-teal-950/40'
            : importMode === 'SALES'
              ? 'border-teal-300 dark:border-teal-700 bg-teal-50/25 dark:bg-teal-950/25 hover:border-teal-500 hover:bg-teal-50/45 dark:hover:bg-teal-950/45'
              : 'border-slate-300 dark:border-slate-700 bg-slate-50/75 dark:bg-slate-800/60 hover:border-slate-400 dark:hover:border-slate-500 hover:bg-slate-100/60 dark:hover:bg-slate-800/70'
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
            <Loader2 className="w-6 h-6 text-teal-700 dark:text-teal-400 animate-spin" />
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              {processingLabel || 'Extracting document details...'}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Detecting B2B / B2C classification, Place of Supply, and CGST / SGST / IGST split
            </div>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <div className="w-10 h-10 rounded-lg bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-800 flex items-center justify-center text-teal-700 dark:text-teal-400 shrink-0">
              <Upload className="w-5 h-5" />
            </div>
            <div className="text-left">
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {importMode === 'SALES'
                  ? 'Drop Sales Register Excel/CSV, GSTR-1 Sheets, or Sales Invoice PDFs/Photos'
                  : importMode === 'PURCHASE'
                    ? 'Drop GSTR-2B Excel/CSV, Purchase Bills, or PMT-06 Challan PDFs'
                    : 'Drag and drop Sales or Purchase GST files here, or click to browse'}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="inline-flex items-center gap-1">
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                  {importMode === 'SALES'
                    ? 'Excel / CSV (Sales Registers & GSTR-1 Sheets)'
                    : 'Excel / CSV (GSTR-2B, GSTR-1 & Tally/POS Sheets)'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <FileText className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                  {importMode === 'SALES'
                    ? 'PDF / Photo (B2B & B2C Sales Bills via Gemini AI)'
                    : 'PDF / Photo (Invoices & PMT-06 via Gemini AI)'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="text-slate-400">.xlsx · .xls · .csv · .pdf · .jpg · .png</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {uploadError && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 text-xs font-medium text-red-700 dark:text-rose-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/80 rounded-md px-3.5 py-2.5">
          <div className="flex items-start gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="break-words min-w-0">{uploadError}</span>
          </div>
          {failedFiles.length > 0 && (
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => void processFiles(failedFiles)}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-800 dark:text-rose-200 bg-white dark:bg-slate-800/90 border border-red-300 dark:border-red-700/80 rounded hover:bg-red-100/60 dark:hover:bg-red-900/45 shrink-0 self-start sm:self-center cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry {failedFiles.length > 1 ? `(${failedFiles.length})` : ''}
            </button>
          )}
        </div>
      )}

      {saveNotice && (
        <div className="flex items-start gap-2 text-xs font-medium text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/80 rounded-md px-3.5 py-2.5">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{saveNotice}</span>
        </div>
      )}

      {/* One-Click Preview & Verification Table */}
      {reviewRows.length > 0 && (
        <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Preview &amp; Verification Table ({summary.selectedCount} of{' '}
                {reviewRows.length} selected)
              </h3>
              <div className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 font-mono tabular-nums flex flex-wrap items-center gap-x-3 gap-y-0.5">
                {summary.salesCount > 0 && (
                  <span>
                    Sales: {summary.salesB2bCount} B2B · {summary.salesB2cCount} B2C (
                    {formatINR(summary.salesTotal)})
                  </span>
                )}
                {summary.purchaseCount > 0 && (
                  <span>
                    Purchase ITC: {formatINR(summary.purchaseItc)} ({summary.purchaseCount}{' '}
                    bills)
                  </span>
                )}
                {summary.challanCount > 0 && (
                  <span>
                    Challan Cash: {formatINR(summary.challanTotal)} ({summary.challanCount}{' '}
                    challans)
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setReviewRows([])}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800/50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Clear Preview
              </button>
              <button
                type="button"
                disabled={summary.selectedCount === 0}
                onClick={handleSaveAll}
                className="px-4 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {saveButtonLabel}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-white dark:bg-slate-800/90 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-3 py-2.5 text-center w-9">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={toggleAll}
                      aria-label="Select all extracted rows"
                      className="rounded border-slate-300 dark:border-slate-700 text-teal-700 dark:text-teal-400 focus:ring-teal-700 cursor-pointer"
                    />
                  </th>
                  <th className="px-2.5 py-2.5 text-left font-semibold w-40">
                    Classification
                  </th>
                  <th className="px-2.5 py-2.5 text-left font-semibold w-32">
                    Invoice No
                  </th>
                  <th className="px-2.5 py-2.5 text-left font-semibold w-32">
                    Date
                  </th>
                  <th className="px-2.5 py-2.5 text-left font-semibold min-w-[230px]">
                    Customer / Party, GSTIN &amp; Place of Supply
                  </th>
                  <th className="px-2.5 py-2.5 text-right font-semibold w-28">
                    Taxable (₹)
                  </th>
                  <th className="px-2.5 py-2.5 text-right font-semibold w-24">
                    CGST (₹)
                  </th>
                  <th className="px-2.5 py-2.5 text-right font-semibold w-24">
                    SGST (₹)
                  </th>
                  <th className="px-2.5 py-2.5 text-right font-semibold w-24">
                    IGST (₹)
                  </th>
                  <th className="px-2.5 py-2.5 text-right font-semibold w-28">
                    Total Value
                  </th>
                  <th className="px-2 py-2.5 w-9" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 bg-white dark:bg-slate-800/90">
                {reviewRows.map((row) => {
                  const badge = getTypeBadgeMeta(row.documentType);
                  const isInter = row.stateCode !== shop.stateCode;
                  return (
                    <tr
                      key={row.id}
                      className={
                        row.selected ? 'hover:bg-slate-50/70 dark:hover:bg-slate-800/50' : 'bg-slate-50/60 dark:bg-slate-800/50 opacity-70'
                      }
                    >
                      <td className="px-3 py-2 text-center align-top pt-2.5">
                        <input
                          type="checkbox"
                          checked={row.selected}
                          onChange={(e) =>
                            updateRow(row.id, { selected: e.target.checked })
                          }
                          aria-label={`Include ${row.referenceNumber}`}
                          className="rounded border-slate-300 dark:border-slate-700 text-teal-700 dark:text-teal-400 focus:ring-teal-700 cursor-pointer"
                        />
                      </td>
                      <td className="px-2 py-2 align-top space-y-1.5">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`inline-flex items-center px-1.5 py-0.5 text-[11px] font-bold border rounded ${badge.classes}`}
                          >
                            {badge.label}
                          </span>
                          <select
                            aria-label={`Classification for ${row.referenceNumber}`}
                            value={row.documentType}
                            onChange={(e) =>
                              updateRow(row.id, {
                                documentType: e.target.value as SmartImportDocType,
                              })
                            }
                            className="w-full px-1.5 py-1 text-xs font-medium bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded cursor-pointer"
                          >
                            <option value="SALES_B2B">Sales (B2B)</option>
                            <option value="SALES_B2C">Sales (B2C)</option>
                            <option value="PURCHASE_INVOICE">Purchase ITC</option>
                            <option value="CHALLAN_CREDIT">Challan Credit</option>
                          </select>
                        </div>
                        <div className="text-[11px] text-slate-400 truncate max-w-[150px]">
                          {row.sourceFile}
                        </div>
                      </td>
                      <td className="px-2 py-2 align-top">
                        <input
                          type="text"
                          value={row.referenceNumber}
                          onChange={(e) =>
                            updateRow(row.id, { referenceNumber: e.target.value })
                          }
                          className="w-full px-2 py-1 text-xs font-mono bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded"
                        />
                      </td>
                      <td className="px-2 py-2 align-top">
                        <input
                          type="date"
                          value={row.date}
                          onChange={(e) =>
                            updateRow(row.id, { date: e.target.value })
                          }
                          className="w-full px-2 py-1 text-xs font-mono bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded"
                        />
                      </td>
                      <td className="px-2 py-2 align-top space-y-1">
                        <input
                          type="text"
                          value={row.partyName}
                          onChange={(e) =>
                            updateRow(row.id, { partyName: e.target.value })
                          }
                          placeholder="Customer / Party Name"
                          className="w-full px-2 py-1 text-xs font-medium bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded"
                        />
                        <div className="flex flex-wrap items-center gap-1.5">
                          {row.documentType !== 'CHALLAN_CREDIT' && (
                            <input
                              type="text"
                              value={row.partyGstin}
                              onChange={(e) =>
                                updateRow(row.id, { partyGstin: e.target.value })
                              }
                              placeholder={
                                row.documentType === 'SALES_B2C'
                                  ? 'Unregistered (B2C)'
                                  : '15-char GSTIN'
                              }
                              className="w-36 px-2 py-0.5 text-[11px] font-mono uppercase bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-800 rounded"
                            />
                          )}
                          {row.documentType !== 'CHALLAN_CREDIT' && (
                            <select
                              aria-label={`Place of supply for ${row.referenceNumber}`}
                              value={row.stateCode}
                              onChange={(e) =>
                                updateRow(row.id, { stateCode: e.target.value })
                              }
                              className="px-1.5 py-0.5 text-[11px] bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-800 rounded text-slate-700 dark:text-slate-300 cursor-pointer"
                            >
                              {INDIAN_STATES.map((st) => (
                                <option key={st.code} value={st.code}>
                                  {st.code}-{st.name}
                                </option>
                              ))}
                            </select>
                          )}
                          <span
                            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                              isInter
                                ? 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            {row.documentType === 'CHALLAN_CREDIT'
                              ? 'Cash'
                              : isInter
                                ? 'Inter (IGST)'
                                : 'Intra (CGST+SGST)'}
                          </span>
                        </div>
                        {row.taxSlabs && row.taxSlabs.length > 1 && (
                          <div className="text-[11px] font-mono text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/40 border border-teal-200/80 dark:border-teal-800/80 rounded px-2 py-0.5">
                            Slabs:{' '}
                            {row.taxSlabs
                              .map((s) => `${s.gstRate}% (${formatINR(s.taxableValue)})`)
                              .join(' · ')}
                          </div>
                        )}
                        {row.flagReason && (
                          <div className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                            Note: {row.flagReason}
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
                            className="w-full px-2 py-1 text-xs font-mono tabular-nums text-right bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded"
                          />
                        )}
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
                          className="w-full px-2 py-1 text-xs font-mono tabular-nums text-right bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded"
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
                          className="w-full px-2 py-1 text-xs font-mono tabular-nums text-right bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded"
                        />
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
                          className="w-full px-2 py-1 text-xs font-mono tabular-nums text-right bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded"
                        />
                      </td>
                      <td className="px-2.5 py-2 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 align-top pt-3 whitespace-nowrap">
                        {formatINR(row.totalAmount)}
                      </td>
                      <td className="px-2 py-2 text-center align-top pt-2">
                        <button
                          type="button"
                          onClick={() => removeRow(row.id)}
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
    </section>
  );
}
