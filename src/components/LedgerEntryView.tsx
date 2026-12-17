import { Edit3, Loader2, Plus, Printer, Search, Sparkles, Trash2, Upload } from 'lucide-react';
import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  getArmsDefaultGstRateForHsn,
  getDefaultGstRateForHsn,
  getItemSuggestions,
  HsnMatchResult,
  matchHsnAndRateForItem,
} from '../data/hsnCatalog';
import {
  formatINR,
  getStateByCode,
  INDIAN_STATES,
  validateGstin,
} from '../data/indianStates';
import { ClearBillDataResult } from '../hooks/useFirestoreGstStore';
import {
  DEFAULT_GST_TAX_CONFIG,
  EntryCategory,
  GstChallanCredit,
  GstInvoice,
  GstRate,
  GstTaxConfig,
  InvoiceDocumentType,
  InvoiceTaxSlab,
  ShopClient,
} from '../types/gst';
import {
  calculateTaxSplit,
  computeBillGstTds,
  formatInvoiceRatesSummary,
  getInvoiceDocumentType,
  getInvoiceSign,
  getInvoiceTaxSlabs,
  GST_TDS_THRESHOLD,
  round2,
} from '../utils/gstCalculations';
import { parseClientOfflineJsonText } from '../utils/offlineExport';
import { FigureRoundOffControl } from './FigureRoundOffControl';
import { SmartUploadImportPanel } from './SmartUploadImportPanel';

interface LedgerEntryViewProps {
  shop: ShopClient | null;
  invoices: GstInvoice[];
  challans: GstChallanCredit[];
  gstTaxConfig?: GstTaxConfig;
  selectedMonth: string;
  onChangeMonth: (month: string) => void;
  onAddInvoice: (invoice: Omit<GstInvoice, 'id' | 'createdAt'>) => void;
  onAddInvoicesBulk: (invoices: Omit<GstInvoice, 'id' | 'createdAt'>[]) => void;
  onUpdateInvoice: (
    id: string,
    patch: Partial<Omit<GstInvoice, 'id' | 'createdAt'>>
  ) => void;
  onDeleteInvoice: (id: string) => void;
  onAddChallansBulk: (
    challans: Omit<GstChallanCredit, 'id' | 'createdAt'>[]
  ) => void;
  onDeleteChallan: (id: string) => void;
  onClearShopBills?: (shopId: string) => Promise<ClearBillDataResult>;
  onPreviewInvoice: (invoice: GstInvoice) => void;
  onGoToClients: () => void;
  hasMoreInvoices?: boolean;
  loadingMoreInvoices?: boolean;
  onLoadMoreInvoices?: () => Promise<number>;
  onLoadAllInvoices?: () => Promise<number>;
}

interface SlabDraftRow {
  id: string;
  gstRate: GstRate;
  hsnCode: string;
  description: string;
  taxableValueStr: string;
}

function createEmptySlabRow(gstRate: GstRate = 18): SlabDraftRow {
  return {
    id: `slab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    gstRate,
    hsnCode: '',
    description: '',
    taxableValueStr: '',
  };
}

export function LedgerEntryView({
  shop,
  invoices,
  challans,
  gstTaxConfig = DEFAULT_GST_TAX_CONFIG,
  selectedMonth,
  onChangeMonth,
  onAddInvoice,
  onAddInvoicesBulk,
  onUpdateInvoice,
  onDeleteInvoice,
  onAddChallansBulk,
  onDeleteChallan,
  onClearShopBills,
  onPreviewInvoice,
  onGoToClients,
  hasMoreInvoices = false,
  loadingMoreInvoices = false,
  onLoadMoreInvoices,
  onLoadAllInvoices,
}: LedgerEntryViewProps) {
  const activeRates = useMemo(
    () =>
      gstTaxConfig.activeRates.length > 0
        ? gstTaxConfig.activeRates
        : DEFAULT_GST_TAX_CONFIG.activeRates,
    [gstTaxConfig.activeRates]
  );
  const hsnOverrides = gstTaxConfig.hsnOverrides;
  const isComposition = shop?.registrationType === 'COMPOSITION';
  const isGovtTds = shop?.registrationType === 'GOVT_TDS';
  const [editingId, setEditingId] = useState<string | null>(null);
  const [category, setCategory] = useState<EntryCategory>(
    isGovtTds ? 'PURCHASE_B2B' : isComposition ? 'SALES_B2C' : 'SALES_B2B'
  );
  const [documentType, setDocumentType] = useState<InvoiceDocumentType>('INVOICE');
  const [originalInvoiceNo, setOriginalInvoiceNo] = useState('');
  const [originalInvoiceDate, setOriginalInvoiceDate] = useState('');
  const [noteReason, setNoteReason] = useState('');
  const [isReverseCharge, setIsReverseCharge] = useState(false);
  const [tdsOverride, setTdsOverride] = useState<boolean | undefined>(undefined);
  const [invoiceNo, setInvoiceNo] = useState('');
  const [date, setDate] = useState(`${selectedMonth}-15`);
  const [partyName, setPartyName] = useState('');
  const [partyGstin, setPartyGstin] = useState('');
  const [partyStateCode, setPartyStateCode] = useState(shop?.stateCode ?? '15');
  const [description, setDescription] = useState('');
  const [slabRows, setSlabRows] = useState<SlabDraftRow[]>([
    createEmptySlabRow(isComposition ? 0 : 18),
  ]);
  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');

  useEffect(() => {
    if (isGovtTds && !editingId) {
      setCategory('PURCHASE_B2B');
    }
  }, [isGovtTds, editingId]);

  // Table Filters
  const [filterCategory, setFilterCategory] = useState<'ALL' | EntryCategory>('ALL');
  const [periodScope, setPeriodScope] = useState<'MONTH' | 'ALL'>('MONTH');
  const [searchQuery, setSearchQuery] = useState('');
  const clientJsonInputRef = useRef<HTMLInputElement | null>(null);
  const [clientImportMsg, setClientImportMsg] = useState('');
  const [confirmClearShopBills, setConfirmClearShopBills] = useState(false);
  const [clearingShopBills, setClearingShopBills] = useState(false);
  const [clearShopBillsMsg, setClearShopBillsMsg] = useState('');
  const [clearShopBillsError, setClearShopBillsError] = useState('');
  const [focusedSlabId, setFocusedSlabId] = useState<string | null>(null);
  const [autoMatchedSlabId, setAutoMatchedSlabId] = useState<string | null>(null);
  const manualOverridesRef = useRef<
    Record<string, { hsn?: boolean; rate?: boolean }>
  >({});

  const shopStateCode = shop?.stateCode ?? '15';
  const isArmsDealer = shop?.businessMode === 'ARMS_DEALER';
  const isCompositionSale = isComposition && category !== 'PURCHASE_B2B';
  const isInterState = partyStateCode !== shopStateCode;

  const allShopInvoices = useMemo(
    () => (shop ? invoices.filter((inv) => inv.shopId === shop.id) : []),
    [invoices, shop]
  );

  const computedSlabs = useMemo<InvoiceTaxSlab[]>(() => {
    return slabRows.map((row) => {
      const taxableVal = Math.max(0, round2(parseFloat(row.taxableValueStr) || 0));
      const effectiveRate: GstRate = isCompositionSale ? 0 : row.gstRate;
      const split = calculateTaxSplit(
        taxableVal,
        effectiveRate,
        shopStateCode,
        partyStateCode
      );
      return {
        id: row.id,
        gstRate: effectiveRate,
        hsnCode: row.hsnCode.trim() || '9997',
        description: row.description.trim() || undefined,
        taxableValue: taxableVal,
        cgst: split.cgst,
        sgst: split.sgst,
        igst: split.igst,
        totalTax: split.totalTax,
        totalAmount: split.totalAmount,
      };
    });
  }, [slabRows, isCompositionSale, shopStateCode, partyStateCode]);

  const taxPreview = useMemo(() => {
    let taxableValue = 0;
    let cgst = 0;
    let sgst = 0;
    let igst = 0;
    let totalTax = 0;
    let totalAmount = 0;

    for (const s of computedSlabs) {
      taxableValue = round2(taxableValue + s.taxableValue);
      cgst = round2(cgst + s.cgst);
      sgst = round2(sgst + s.sgst);
      igst = round2(igst + s.igst);
      totalTax = round2(totalTax + s.totalTax);
      totalAmount = round2(totalAmount + s.totalAmount);
    }

    return {
      isInterState,
      taxableValue,
      cgst,
      sgst,
      igst,
      totalTax,
      totalAmount,
    };
  }, [computedSlabs, isInterState]);

  const effectiveFormTdsApplicable =
    tdsOverride !== undefined
      ? tdsOverride
      : taxPreview.taxableValue > GST_TDS_THRESHOLD;

  const formTdsPreview = useMemo(() => {
    if (!isGovtTds || category !== 'PURCHASE_B2B' || !effectiveFormTdsApplicable) {
      return { cgst: 0, sgst: 0, igst: 0, total: 0 };
    }
    const base = taxPreview.taxableValue;
    if (taxPreview.isInterState) {
      const igst = round2(base * 0.02);
      return { cgst: 0, sgst: 0, igst, total: igst };
    }
    const cgst = round2(base * 0.01);
    const sgst = round2(base * 0.01);
    return { cgst, sgst, igst: 0, total: round2(cgst + sgst) };
  }, [isGovtTds, category, effectiveFormTdsApplicable, taxPreview.taxableValue, taxPreview.isInterState]);

  const gstinValidation = useMemo(() => {
    if (!partyGstin.trim()) return null;
    return validateGstin(partyGstin);
  }, [partyGstin]);

  const handleGstinChange = (val: string) => {
    const upper = val.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 15);
    setPartyGstin(upper);
    if (upper.length >= 2) {
      const code = upper.slice(0, 2);
      const matched = getStateByCode(code);
      if (matched) {
        setPartyStateCode(matched.code);
      }
    }
  };

  const updateSlabRow = (
    id: string,
    patch: Partial<SlabDraftRow>,
    isManualField = true
  ) => {
    const effectivePatch: Partial<SlabDraftRow> = { ...patch };
    if (isManualField) {
      const current = manualOverridesRef.current[id] ?? {};
      if (effectivePatch.hsnCode !== undefined) {
        current.hsn = Boolean(effectivePatch.hsnCode.trim());
        if (!isCompositionSale && effectivePatch.gstRate === undefined) {
          const armsRate = getArmsDefaultGstRateForHsn(
            effectivePatch.hsnCode,
            hsnOverrides
          );
          if (armsRate !== null) {
            effectivePatch.gstRate = armsRate;
            current.rate = false;
          } else if (!current.rate) {
            const catalogRate = getDefaultGstRateForHsn(
              effectivePatch.hsnCode,
              hsnOverrides
            );
            if (catalogRate !== null) {
              effectivePatch.gstRate = catalogRate;
            }
          }
        }
      }
      if (effectivePatch.gstRate !== undefined) {
        current.rate = true;
      }
      manualOverridesRef.current[id] = current;
    }
    setSlabRows((prev) =>
      prev.map((row) => (row.id === id ? { ...row, ...effectivePatch } : row))
    );
  };

  const handleSlabDescriptionChange = (id: string, value: string) => {
    const overrides = manualOverridesRef.current[id] ?? {};
    const match = matchHsnAndRateForItem(
      value,
      allShopInvoices,
      isArmsDealer,
      hsnOverrides
    );
    const patch: Partial<SlabDraftRow> = { description: value };

    if (match) {
      if (!overrides.hsn) {
        patch.hsnCode = match.hsnSac;
      }
      if (!overrides.rate && !isCompositionSale) {
        patch.gstRate = match.gstRate;
      }
      setAutoMatchedSlabId(id);
    } else if (autoMatchedSlabId === id) {
      setAutoMatchedSlabId(null);
    }

    updateSlabRow(id, patch, false);
  };

  const applySuggestionToSlab = (id: string, suggestion: HsnMatchResult) => {
    manualOverridesRef.current[id] = {};
    updateSlabRow(
      id,
      {
        description: suggestion.matchedLabel,
        hsnCode: suggestion.hsnSac,
        ...(isCompositionSale ? {} : { gstRate: suggestion.gstRate }),
      },
      false
    );
    setAutoMatchedSlabId(id);
  };

  const activeFocusedSlab = useMemo(
    () => slabRows.find((r) => r.id === focusedSlabId) ?? null,
    [slabRows, focusedSlabId]
  );

  const activeSlabSuggestions = useMemo(() => {
    if (!activeFocusedSlab) return [];
    return getItemSuggestions(
      activeFocusedSlab.description,
      allShopInvoices,
      8,
      isArmsDealer,
      hsnOverrides
    );
  }, [activeFocusedSlab, allShopInvoices, isArmsDealer, hsnOverrides]);

  const addSlabRow = () => {
    const usedRates = new Set(slabRows.map((r) => r.gstRate));
    const nextSuggestedRate =
      activeRates.find((r) => r !== 0 && !usedRates.has(r)) ??
      activeRates.find((r) => r > 0) ??
      18;
    setSlabRows((prev) => [
      ...prev,
      createEmptySlabRow(isCompositionSale ? 0 : nextSuggestedRate),
    ]);
  };

  const removeSlabRow = (id: string) => {
    if (slabRows.length <= 1) return;
    delete manualOverridesRef.current[id];
    setSlabRows((prev) => prev.filter((row) => row.id !== id));
  };

  const resetForm = (nextCategory: EntryCategory = category) => {
    const resolvedCategory = isGovtTds ? 'PURCHASE_B2B' : nextCategory;
    const nextIsCompSale = isComposition && resolvedCategory !== 'PURCHASE_B2B';
    setEditingId(null);
    setCategory(resolvedCategory);
    setDocumentType('INVOICE');
    setOriginalInvoiceNo('');
    setOriginalInvoiceDate('');
    setNoteReason('');
    setIsReverseCharge(false);
    setTdsOverride(undefined);
    setInvoiceNo('');
    setDate(`${selectedMonth}-15`);
    setPartyName('');
    setPartyGstin('');
    setPartyStateCode(shopStateCode);
    setDescription('');
    setSlabRows([createEmptySlabRow(nextIsCompSale ? 0 : 18)]);
    manualOverridesRef.current = {};
    setFocusedSlabId(null);
    setAutoMatchedSlabId(null);
    setFormError('');
  };

  const startEdit = (inv: GstInvoice) => {
    setEditingId(inv.id);
    setCategory(inv.category);
    setDocumentType(getInvoiceDocumentType(inv));
    setOriginalInvoiceNo(inv.originalInvoiceNo ?? '');
    setOriginalInvoiceDate(inv.originalInvoiceDate ?? '');
    setNoteReason(inv.noteReason ?? '');
    setIsReverseCharge(Boolean(inv.isReverseCharge));
    setTdsOverride(inv.tdsApplicable);
    setInvoiceNo(inv.invoiceNo);
    setDate(inv.date);
    setPartyName(inv.partyName);
    setPartyGstin(inv.partyGstin);
    setPartyStateCode(inv.partyStateCode);
    setDescription(inv.description);
    const existingSlabs = getInvoiceTaxSlabs(inv);
    manualOverridesRef.current = {};
    const hydratedSlabs = existingSlabs.map((slab, idx) => {
      const id = slab.id || `edit-${idx}-${Date.now()}`;
      manualOverridesRef.current[id] = {
        hsn: Boolean(slab.hsnCode),
        rate: true,
      };
      return {
        id,
        gstRate: slab.gstRate,
        hsnCode: slab.hsnCode || '',
        description: slab.description || '',
        taxableValueStr: String(slab.taxableValue),
      };
    });
    setSlabRows(hydratedSlabs);
    setAutoMatchedSlabId(null);
    setFormError('');
    setFormSuccess('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!shop) return;
    setFormError('');
    setFormSuccess('');

    const cleanInvNo = invoiceNo.trim();
    if (!cleanInvNo) {
      setFormError(
        documentType === 'CREDIT_NOTE'
          ? 'Please enter a Credit Note Number.'
          : documentType === 'DEBIT_NOTE'
            ? 'Please enter a Debit Note Number.'
            : 'Please enter an Invoice Number.'
      );
      return;
    }
    if (!date) {
      setFormError('Please select a Document Date.');
      return;
    }
    const cleanOrigDate = originalInvoiceDate.trim();
    if (
      documentType !== 'INVOICE' &&
      cleanOrigDate &&
      !/^\d{4}-\d{2}-\d{2}$/.test(cleanOrigDate)
    ) {
      setFormError('Original Invoice Date must be a valid YYYY-MM-DD date.');
      return;
    }

    const upperInvNo = cleanInvNo.toUpperCase();
    if (category === 'PURCHASE_B2B') {
      const cleanSupplierGstin = partyGstin.trim().toUpperCase();
      const dupPurchase = invoices.find(
        (inv) =>
          inv.id !== editingId &&
          inv.shopId === shop.id &&
          inv.category === 'PURCHASE_B2B' &&
          getInvoiceDocumentType(inv) === documentType &&
          inv.invoiceNo.trim().toUpperCase() === upperInvNo &&
          inv.partyGstin.trim().toUpperCase() === cleanSupplierGstin
      );
      if (dupPurchase) {
        setFormError(
          `Duplicate Purchase ${documentType === 'INVOICE' ? 'Invoice' : documentType === 'CREDIT_NOTE' ? 'Credit Note' : 'Debit Note'} "${cleanInvNo}" from supplier ${cleanSupplierGstin || dupPurchase.partyName} is already saved.`
        );
        return;
      }
    } else {
      const dupSales = invoices.find(
        (inv) =>
          inv.id !== editingId &&
          inv.shopId === shop.id &&
          inv.category !== 'PURCHASE_B2B' &&
          getInvoiceDocumentType(inv) === documentType &&
          inv.invoiceNo.trim().toUpperCase() === upperInvNo
      );
      if (dupSales) {
        setFormError(
          `Duplicate Sales ${documentType === 'INVOICE' ? 'Invoice No' : documentType === 'CREDIT_NOTE' ? 'Credit Note No' : 'Debit Note No'} "${cleanInvNo}" is already saved for ${shop.shopName}. Please use a new number.`
        );
        return;
      }
    }

    const isB2B = category === 'SALES_B2B' || category === 'PURCHASE_B2B';
    if (isB2B) {
      const check = validateGstin(partyGstin);
      if (!check.valid) {
        setFormError(check.error || 'Valid 15-character Party GSTIN is required for B2B.');
        return;
      }
    }

    const hasInvalidSlab = computedSlabs.some((s) => s.taxableValue <= 0);
    if (computedSlabs.length === 0 || taxPreview.taxableValue <= 0 || hasInvalidSlab) {
      setFormError(
        'Each tax slab row must have a Taxable Value greater than ₹0 (remove unused rows).'
      );
      return;
    }

    const stateObj = getStateByCode(partyStateCode) ?? {
      code: shop.stateCode,
      name: shop.stateName,
    };

    const uniqueHsns = Array.from(
      new Set(computedSlabs.map((s) => s.hsnCode).filter(Boolean))
    );
    const slabDescriptions = Array.from(
      new Set(
        computedSlabs
          .map((s) => s.description)
          .filter((d): d is string => Boolean(d && d.trim()))
      )
    );
    const finalDescription =
      description.trim() ||
      (slabDescriptions.length > 0
        ? slabDescriptions.join(', ')
        : isCompositionSale
          ? 'Supply of Goods / Services'
          : 'Taxable Goods / Services');

    const normalizedSlabs: InvoiceTaxSlab[] = computedSlabs.map((s) => ({
      ...s,
      description: s.description || finalDescription,
    }));

    const cleanOrigNo = originalInvoiceNo.trim();
    const cleanNoteReason = noteReason.trim();
    const payload: Omit<GstInvoice, 'id' | 'createdAt'> = {
      shopId: shop.id,
      category,
      documentType,
      ...(documentType !== 'INVOICE' && cleanOrigNo
        ? { originalInvoiceNo: cleanOrigNo }
        : {}),
      ...(documentType !== 'INVOICE' && /^\d{4}-\d{2}-\d{2}$/.test(cleanOrigDate)
        ? { originalInvoiceDate: cleanOrigDate }
        : {}),
      ...(documentType !== 'INVOICE' && cleanNoteReason
        ? { noteReason: cleanNoteReason }
        : {}),
      isReverseCharge: !isCompositionSale && isReverseCharge,
      invoiceNo: cleanInvNo,
      date,
      partyName:
        partyName.trim() ||
        (category === 'SALES_B2C' ? 'Walk-in Retail Customer' : 'Registered Party'),
      partyGstin: category === 'SALES_B2C' ? '' : partyGstin.trim().toUpperCase(),
      partyStateCode: stateObj.code,
      partyStateName: stateObj.name,
      hsnCode: uniqueHsns.join(', ') || '9997',
      description: finalDescription,
      taxableValue: taxPreview.taxableValue,
      gstRate: normalizedSlabs[0].gstRate,
      isInterState: taxPreview.isInterState,
      cgst: taxPreview.cgst,
      sgst: taxPreview.sgst,
      igst: taxPreview.igst,
      totalTax: taxPreview.totalTax,
      totalAmount: taxPreview.totalAmount,
      taxSlabs: normalizedSlabs,
      ...(isGovtTds && category === 'PURCHASE_B2B'
        ? { tdsApplicable: effectiveFormTdsApplicable }
        : typeof tdsOverride === 'boolean'
          ? { tdsApplicable: tdsOverride }
          : {}),
    };

    const docLabel =
      documentType === 'CREDIT_NOTE'
        ? 'Credit Note'
        : documentType === 'DEBIT_NOTE'
          ? 'Debit Note'
          : 'invoice';

    if (editingId) {
      onUpdateInvoice(editingId, payload);
      setFormSuccess(`Updated ${docLabel} ${cleanInvNo}.`);
      resetForm(category);
    } else {
      onAddInvoice(payload);
      setFormSuccess(`Saved ${docLabel} ${cleanInvNo} to ${shop.shopName} ledger.`);
      // Keep selected month synced if user entered an invoice in a different month
      const entryMonth = date.slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(entryMonth) && entryMonth !== selectedMonth) {
        onChangeMonth(entryMonth);
      }
      resetForm(category);
    }
  };

  const shopInvoices = useMemo(() => {
    if (!shop) return [];
    const q = searchQuery.trim().toLowerCase();
    return invoices
      .filter((inv) => inv.shopId === shop.id)
      .filter((inv) =>
        periodScope === 'MONTH' ? inv.date.startsWith(selectedMonth) : true
      )
      .filter((inv) =>
        filterCategory === 'ALL' ? true : inv.category === filterCategory
      )
      .filter((inv) => {
        if (!q) return true;
        return (
          inv.invoiceNo.toLowerCase().includes(q) ||
          inv.partyName.toLowerCase().includes(q) ||
          inv.partyGstin.toLowerCase().includes(q) ||
          inv.description.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [shop, invoices, periodScope, selectedMonth, filterCategory, searchQuery]);

  const shopChallans = useMemo(() => {
    if (!shop) return [];
    const q = searchQuery.trim().toLowerCase();
    return challans
      .filter((ch) => ch.shopId === shop.id)
      .filter((ch) =>
        periodScope === 'MONTH' ? ch.date.startsWith(selectedMonth) : true
      )
      .filter((ch) => {
        if (!q) return true;
        return (
          ch.challanNo.toLowerCase().includes(q) ||
          ch.partyOrBank.toLowerCase().includes(q) ||
          (ch.notes ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [shop, challans, periodScope, selectedMonth, searchQuery]);

  const ledgerBalances = useMemo(() => {
    if (!shop) {
      return {
        purchaseItc: 0,
        cashCredit: 0,
        outputTax: 0,
        govtTdsPurchasesTaxable: 0,
        govtTdsPayable: 0,
      };
    }
    let purchaseItc = 0;
    let outputTax = 0;
    let govtTdsPurchasesTaxable = 0;
    let govtTdsPayable = 0;
    for (const inv of invoices) {
      if (inv.shopId !== shop.id || !inv.date.startsWith(selectedMonth)) continue;
      const sign = getInvoiceSign(inv);
      if (inv.category === 'PURCHASE_B2B') {
        purchaseItc = round2(purchaseItc + sign * inv.totalTax);
        if (isGovtTds) {
          govtTdsPurchasesTaxable = round2(
            govtTdsPurchasesTaxable + sign * inv.taxableValue
          );
          govtTdsPayable = round2(
            govtTdsPayable + sign * computeBillGstTds(shop, inv).totalTds
          );
        }
      } else if (!inv.isReverseCharge) {
        outputTax = round2(outputTax + sign * inv.totalTax);
      }
    }
    let cashCredit = 0;
    for (const ch of challans) {
      if (ch.shopId !== shop.id || !ch.date.startsWith(selectedMonth)) continue;
      cashCredit = round2(cashCredit + ch.totalAmount);
    }
    return {
      purchaseItc,
      cashCredit,
      outputTax,
      govtTdsPurchasesTaxable,
      govtTdsPayable,
    };
  }, [shop, invoices, challans, selectedMonth, isGovtTds]);

  if (!shop) {
    return (
      <div className="bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-800 rounded-lg p-10 text-center max-w-xl mx-auto mt-10">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          No Client Shop Selected
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-2">
          Add a client shop first before recording Purchase or Sales invoices.
        </p>
        <button
          type="button"
          onClick={onGoToClients}
          className="mt-5 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 dark:bg-teal-600 rounded-md hover:bg-slate-800 dark:hover:bg-teal-500 cursor-pointer"
        >
          Go to Client Shops
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {isGovtTds
              ? 'Contractor & Purchase Bills Entry (GSTR-7)'
              : 'Purchase & Sales Entry'}
          </h1>
          <div className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            {shop.shopName} · <span className="font-mono">{shop.gstin}</span> ·{' '}
            {shop.stateName} (Code {shop.stateCode}) ·{' '}
            {isComposition
              ? 'Composition Scheme (1%)'
              : isGovtTds
                ? 'Govt Dept / DDO (GSTR-7 TDS · 2%)'
                : 'Regular GST'}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          <div className="flex items-center gap-2 bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md px-3 py-1.5">
            <label
              htmlFor="ledger-month-picker"
              className="text-xs font-medium text-slate-500 dark:text-slate-400"
            >
              Period
            </label>
            <input
              id="ledger-month-picker"
              type="month"
              value={selectedMonth}
              onChange={(e) => {
                if (e.target.value) {
                  onChangeMonth(e.target.value);
                  if (!editingId) setDate(`${e.target.value}-15`);
                }
              }}
              className="text-xs font-mono font-medium text-slate-900 dark:text-slate-100 bg-transparent focus:outline-none cursor-pointer"
            />
          </div>
          <FigureRoundOffControl id="ledger-round-off-select" />
          {onClearShopBills &&
            (invoices.some((i) => i.shopId === shop.id) ||
              challans.some((c) => c.shopId === shop.id)) &&
            (confirmClearShopBills ? (
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={clearingShopBills}
                  onClick={async () => {
                    setClearingShopBills(true);
                    setClearShopBillsMsg('');
                    setClearShopBillsError('');
                    try {
                      const res = await onClearShopBills(shop.id);
                      setClearShopBillsMsg(
                        `Cleared ${res.invoicesDeleted} bill(s) and ${res.challansDeleted} challan(s) for ${shop.shopName}.`
                      );
                      setConfirmClearShopBills(false);
                    } catch (err) {
                      setClearShopBillsError(
                        err instanceof Error
                          ? err.message
                          : 'Could not clear shop bills.'
                      );
                    } finally {
                      setClearingShopBills(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-red-700 rounded-md hover:bg-red-800 disabled:opacity-60 cursor-pointer"
                >
                  {clearingShopBills ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="w-3.5 h-3.5" />
                  )}
                  {clearingShopBills ? 'Clearing...' : 'Confirm Clear Shop Bills'}
                </button>
                <button
                  type="button"
                  disabled={clearingShopBills}
                  onClick={() => setConfirmClearShopBills(false)}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setClearShopBillsMsg('');
                  setClearShopBillsError('');
                  setConfirmClearShopBills(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50/70 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-md hover:bg-rose-100/80 dark:hover:bg-rose-950/60 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear Shop Bills
              </button>
            ))}
        </div>
      </div>

      {clearShopBillsError && (
        <div className="text-xs font-medium text-red-700 dark:text-rose-300 bg-red-50 dark:bg-rose-950/40 border border-red-200 dark:border-red-800 rounded-md px-4 py-2.5">
          {clearShopBillsError}
        </div>
      )}

      {clearShopBillsMsg && (
        <div className="text-xs font-medium text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-md px-4 py-2.5">
          {clearShopBillsMsg}
        </div>
      )}

      {/* Period ITC & Cash Ledger Live Balance Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="k9-surface px-5 py-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {isGovtTds
              ? `Contractor / Purchase Value (${selectedMonth})`
              : `Purchase ITC Credit (${selectedMonth})`}
          </div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums tracking-tight text-emerald-700 dark:text-emerald-400">
            {isGovtTds
              ? `${formatINR(ledgerBalances.govtTdsPurchasesTaxable)} (0 ITC)`
              : isComposition
                ? `${formatINR(0)} (Not Eligible)`
                : formatINR(ledgerBalances.purchaseItc)}
          </div>
        </div>
        <div className="k9-surface px-5 py-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Electronic Cash Ledger / PMT-06 ({selectedMonth})
          </div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums tracking-tight text-teal-800 dark:text-teal-300">
            {formatINR(ledgerBalances.cashCredit)}
          </div>
        </div>
        <div className="k9-surface px-5 py-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {isGovtTds
              ? `Est. 2% GST TDS Payable (${selectedMonth})`
              : `Sales Output Tax (${selectedMonth})`}
          </div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums tracking-tight text-slate-900 dark:text-slate-100">
            {isGovtTds
              ? formatINR(ledgerBalances.govtTdsPayable)
              : formatINR(ledgerBalances.outputTax)}
          </div>
        </div>
      </div>

      {/* Smart File Upload (Excel / CSV / PDF / Image) */}
      <SmartUploadImportPanel
        shop={shop}
        selectedMonth={selectedMonth}
        activeRates={activeRates}
        onSaveImported={(purchaseInvoices, importedChallans) => {
          if (purchaseInvoices.length > 0) {
            onAddInvoicesBulk(purchaseInvoices);
          }
          if (importedChallans.length > 0) {
            onAddChallansBulk(importedChallans);
          }
        }}
      />

      {/* Invoice Entry Form */}
      <form
        onSubmit={handleSubmit}
        className="k9-surface p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {editingId
                ? 'Edit Entry'
                : isGovtTds
                  ? 'Record Contractor / Purchase Bill (GSTR-7)'
                  : isCompositionSale
                    ? 'Record Bill of Supply (Composition Sales)'
                    : 'Record New GST Invoice'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isGovtTds
                ? 'Govt Dept / DDO (Section 51) — Purchase bills only; 2% GST TDS is computed on taxable value for contracts > ₹2,50,000'
                : isComposition
                  ? 'Composition Taxable Person — Sales collect 0% GST (Bill of Supply); 1% tax is computed quarterly on CMP-08'
                  : `Auto-calculates CGST + SGST for ${shop.stateName} (Code ${shop.stateCode}) or IGST for outside ${shop.stateName}`}
            </p>
          </div>

          {/* Entry Category Segmented Selector */}
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {(isGovtTds
              ? ([
                  { id: 'PURCHASE_B2B', label: 'Contractor / Purchase (B2B)' },
                ] as const)
              : isComposition
                ? ([
                    { id: 'SALES_B2C', label: 'Sales (Bill of Supply)' },
                    { id: 'PURCHASE_B2B', label: 'Purchase (Inward)' },
                  ] as const)
                : ([
                    { id: 'SALES_B2B', label: 'Sales (B2B)' },
                    { id: 'SALES_B2C', label: 'Sales (B2C)' },
                    { id: 'PURCHASE_B2B', label: 'Purchase (B2B)' },
                  ] as const)
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setCategory(opt.id);
                  if (opt.id === 'SALES_B2C') setPartyGstin('');
                  if (isComposition && opt.id !== 'PURCHASE_B2B') {
                    setIsReverseCharge(false);
                  }
                  setFormError('');
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  category === opt.id
                    ? 'bg-slate-900 dark:bg-teal-600 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Document Type (Tax Invoice / Credit Note / Debit Note) & RCM Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg bg-slate-50/90 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Document Type:
            </span>
            <div className="inline-flex items-center gap-1 p-0.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md">
              {(
                [
                  { id: 'INVOICE', label: 'Tax Invoice' },
                  { id: 'CREDIT_NOTE', label: 'Credit Note (9B)' },
                  { id: 'DEBIT_NOTE', label: 'Debit Note (9B)' },
                ] as const
              ).map((docOpt) => (
                <button
                  key={docOpt.id}
                  type="button"
                  onClick={() => {
                    setDocumentType(docOpt.id);
                    setFormError('');
                  }}
                  className={`px-2.5 py-1 text-xs font-semibold rounded transition-colors cursor-pointer ${
                    documentType === docOpt.id
                      ? docOpt.id === 'CREDIT_NOTE'
                        ? 'bg-rose-700 text-white'
                        : docOpt.id === 'DEBIT_NOTE'
                          ? 'bg-sky-700 text-white'
                          : 'bg-slate-900 dark:bg-teal-600 text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {docOpt.label}
                </button>
              ))}
            </div>
          </div>

          {!isCompositionSale && (
            <label className="inline-flex items-center gap-2 text-xs text-slate-800 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={isReverseCharge}
                onChange={(e) => setIsReverseCharge(e.target.checked)}
                className="rounded border-slate-400 text-amber-700 focus:ring-amber-600"
              />
              <span className="font-semibold">Reverse Charge (RCM)</span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {category === 'PURCHASE_B2B'
                  ? '— Cash tax in 3.1(d) + ITC in 4(A)(3)'
                  : '— Recipient pays tax (GSTR-1 Y)'}
              </span>
            </label>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              {documentType === 'CREDIT_NOTE'
                ? 'Credit Note No *'
                : documentType === 'DEBIT_NOTE'
                  ? 'Debit Note No *'
                  : 'Invoice No *'}
            </label>
            <input
              type="text"
              value={invoiceNo}
              onChange={(e) => setInvoiceNo(e.target.value)}
              placeholder={
                documentType === 'CREDIT_NOTE'
                  ? 'e.g. CN/26-27/001'
                  : documentType === 'DEBIT_NOTE'
                    ? 'e.g. DN/26-27/001'
                    : category === 'PURCHASE_B2B'
                      ? 'e.g. SUP/26-27/104'
                      : 'e.g. INV/26-27/105'
              }
              className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Invoice Date *
            </label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              {category === 'PURCHASE_B2B'
                ? 'Supplier Name'
                : category === 'SALES_B2B'
                  ? 'Buyer / Business Name'
                  : 'Customer / Counter Label'}
            </label>
            <input
              type="text"
              value={partyName}
              onChange={(e) => setPartyName(e.target.value)}
              placeholder={
                category === 'SALES_B2C'
                  ? 'Walk-in Retail Customer'
                  : 'e.g. Aizawl Traders Pvt Ltd'
              }
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Party GSTIN {category === 'SALES_B2C' ? '(Not Required for B2C)' : '*'}
            </label>
            <input
              type="text"
              value={partyGstin}
              disabled={category === 'SALES_B2C'}
              onChange={(e) => handleGstinChange(e.target.value)}
              placeholder={
                category === 'SALES_B2C' ? 'Unregistered (B2C)' : '15-char GSTIN e.g. 15...'
              }
              className={`w-full px-3 py-2 text-sm font-mono uppercase border rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700 ${
                category === 'SALES_B2C'
                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-400 border-slate-200 dark:border-slate-800 cursor-not-allowed'
                  : 'bg-white dark:bg-slate-800/90 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100'
              }`}
            />
            {category !== 'SALES_B2C' && gstinValidation && !gstinValidation.valid && (
              <p className="mt-1 text-xs text-red-600 dark:text-rose-400">{gstinValidation.error}</p>
            )}
            {category !== 'SALES_B2C' && gstinValidation?.valid && (
              <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-400">
                Valid GSTIN · {gstinValidation.stateCode} ({gstinValidation.stateName})
              </p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Place of Supply / Party State *
            </label>
            <select
              value={partyStateCode}
              onChange={(e) => setPartyStateCode(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700 cursor-pointer"
            >
              {INDIAN_STATES.map((st) => (
                <option key={st.code} value={st.code}>
                  {st.code} — {st.name}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-1 lg:col-span-3">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Invoice Description / Remarks (Optional)
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Mixed Hardware, Electrical & Plumbing Supplies"
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
          </div>
        </div>

        {documentType !== 'INVOICE' && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-3.5 rounded-lg border border-rose-200/80 dark:border-rose-800/60 bg-rose-50/40 dark:bg-rose-950/20">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Original Invoice No (GSTR-1 9B)
              </label>
              <input
                type="text"
                maxLength={80}
                value={originalInvoiceNo}
                onChange={(e) => setOriginalInvoiceNo(e.target.value)}
                placeholder="e.g. INV/26-27/012"
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Original Invoice Date
              </label>
              <input
                type="date"
                value={originalInvoiceDate}
                onChange={(e) => setOriginalInvoiceDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Reason for {documentType === 'CREDIT_NOTE' ? 'Credit Note' : 'Debit Note'}
              </label>
              <input
                type="text"
                maxLength={160}
                value={noteReason}
                onChange={(e) => setNoteReason(e.target.value)}
                placeholder="e.g. Sales Return / Price Difference / Post-Sale Discount"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
            </div>
          </div>
        )}

        {documentType !== 'INVOICE' && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-3.5 rounded-lg border border-rose-200/80 dark:border-rose-800/60 bg-rose-50/40 dark:bg-rose-950/20">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Original Invoice No (GSTR-1 9B)
              </label>
              <input
                type="text"
                maxLength={80}
                value={originalInvoiceNo}
                onChange={(e) => setOriginalInvoiceNo(e.target.value)}
                placeholder="e.g. INV/26-27/012"
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Original Invoice Date
              </label>
              <input
                type="date"
                value={originalInvoiceDate}
                onChange={(e) => setOriginalInvoiceDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Reason for {documentType === 'CREDIT_NOTE' ? 'Credit Note' : 'Debit Note'}
              </label>
              <input
                type="text"
                maxLength={160}
                value={noteReason}
                onChange={(e) => setNoteReason(e.target.value)}
                placeholder="e.g. Sales Return / Price Difference / Post-Sale Discount"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
            </div>
          </div>
        )}

        {/* Multi-Rate Tax Slab Breakdown */}
        <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {isCompositionSale
                  ? 'Bill of Supply Items Breakdown'
                  : 'Multi-Rate GST Breakdown (Tax Slabs)'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {isCompositionSale
                  ? 'Add line items — typing Item Particulars auto-fills HSN / SAC'
                  : 'Add one row per GST slab (0%, 5%, 12%, 18%, 28%, 40%) — typing Item Particulars auto-fills HSN/SAC & GST %'}
              </p>
            </div>
            <button
              type="button"
              onClick={addSlabRow}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-800 dark:text-teal-300 bg-white dark:bg-slate-800/90 border border-teal-300 dark:border-teal-700 rounded-md hover:bg-teal-50 dark:hover:bg-teal-950/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              {isCompositionSale ? 'Add Item Row' : 'Add Tax Slab'}
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-white dark:bg-slate-800/90 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-3 py-2 text-center font-semibold w-10">#</th>
                  {!isCompositionSale && (
                    <th className="px-3 py-2 text-left font-semibold w-32">
                      GST Rate (%) *
                    </th>
                  )}
                  <th className="px-3 py-2 text-left font-semibold w-32">
                    HSN / SAC
                  </th>
                  <th className="px-3 py-2 text-left font-semibold min-w-[200px]">
                    Item / Slab Particulars{' '}
                    <span className="font-normal text-teal-700 dark:text-teal-400">
                      (Auto-fills HSN &amp; GST %)
                    </span>
                  </th>
                  <th className="px-3 py-2 text-right font-semibold w-36">
                    {isCompositionSale ? 'Amount (₹) *' : 'Taxable Value (₹) *'}
                  </th>
                  {!isCompositionSale && (
                    <>
                      {isInterState ? (
                        <th className="px-3 py-2 text-right font-semibold w-28">
                          IGST
                        </th>
                      ) : (
                        <>
                          <th className="px-3 py-2 text-right font-semibold w-24">
                            CGST
                          </th>
                          <th className="px-3 py-2 text-right font-semibold w-24">
                            SGST
                          </th>
                        </>
                      )}
                      <th className="px-3 py-2 text-right font-semibold w-28">
                        Row Total
                      </th>
                    </>
                  )}
                  <th className="px-2 py-2 w-10" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 bg-white dark:bg-slate-800/90">
                {slabRows.map((row, idx) => {
                  const calc = computedSlabs[idx];
                  return (
                    <tr key={row.id}>
                      <td className="px-3 py-2 text-center font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {idx + 1}
                      </td>
                      {!isCompositionSale && (
                        <td className="px-2 py-2">
                          <select
                            aria-label={`GST Rate for slab ${idx + 1}`}
                            value={row.gstRate}
                            onChange={(e) =>
                              updateSlabRow(row.id, {
                                gstRate: Number(e.target.value),
                              })
                            }
                            className="w-full px-2.5 py-1.5 text-xs font-mono font-semibold text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700 cursor-pointer"
                          >
                            {(activeRates.includes(row.gstRate)
                              ? activeRates
                              : [...activeRates, row.gstRate].sort((a, b) => a - b)
                            ).map((rate) => (
                              <option key={rate} value={rate}>
                                {rate}% GST
                              </option>
                            ))}
                          </select>
                        </td>
                      )}
                      <td className="px-2 py-2">
                        <div className="relative flex items-center">
                          <input
                            type="text"
                            value={row.hsnCode}
                            onChange={(e) =>
                              updateSlabRow(row.id, { hsnCode: e.target.value })
                            }
                            placeholder="Auto"
                            className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                          />
                          {autoMatchedSlabId === row.id && row.hsnCode && (
                            <span
                              title="Auto-filled from particulars"
                              className="ml-1 text-[10px] font-semibold text-teal-700 dark:text-teal-400 bg-teal-50 dark:bg-teal-950/40 px-1 rounded shrink-0"
                            >
                              Auto
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-2 py-2">
                        <input
                          type="text"
                          value={row.description}
                          onFocus={() => setFocusedSlabId(row.id)}
                          onBlur={() =>
                            window.setTimeout(() => {
                              setFocusedSlabId((curr) =>
                                curr === row.id ? null : curr
                              );
                            }, 160)
                          }
                          onChange={(e) =>
                            handleSlabDescriptionChange(row.id, e.target.value)
                          }
                          placeholder={
                            isArmsDealer
                              ? 'e.g. Revolver, 12 Bore Rifle, Ammunition...'
                              : 'e.g. Paint, Cement, Medicines, Cigarettes...'
                          }
                          className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          aria-label={`Taxable value for slab ${idx + 1}`}
                          value={row.taxableValueStr}
                          onChange={(e) =>
                            updateSlabRow(row.id, {
                              taxableValueStr: e.target.value,
                            })
                          }
                          placeholder="0.00"
                          className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums text-right bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                        />
                      </td>
                      {!isCompositionSale && calc && (
                        <>
                          {isInterState ? (
                            <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                              {formatINR(calc.igst)}
                            </td>
                          ) : (
                            <>
                              <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                {formatINR(calc.cgst)}
                              </td>
                              <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                {formatINR(calc.sgst)}
                              </td>
                            </>
                          )}
                          <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                            {formatINR(calc.totalAmount)}
                          </td>
                        </>
                      )}
                      <td className="px-2 py-2 text-center">
                        <button
                          type="button"
                          disabled={slabRows.length <= 1}
                          title="Remove Tax Slab"
                          onClick={() => removeSlabRow(row.id)}
                          className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-rose-400 disabled:opacity-30 disabled:cursor-not-allowed rounded cursor-pointer"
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

          {activeFocusedSlab && activeSlabSuggestions.length > 0 && (
            <div className="bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-800 px-4 py-2.5 space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                <span>
                  HSN/SAC &amp; GST Suggestions (click to fill row):
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {activeSlabSuggestions.map((sug) => (
                  <button
                    key={`${sug.matchedLabel}-${sug.hsnSac}-${sug.gstRate}`}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      applySuggestionToSlab(activeFocusedSlab.id, sug);
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-800 rounded hover:border-teal-600 hover:bg-teal-50/50 dark:hover:bg-teal-950/45 text-slate-800 dark:text-slate-200 transition-colors cursor-pointer"
                  >
                    <span className="font-medium">{sug.matchedLabel}</span>
                    <span className="font-mono text-[11px] text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/40 px-1 rounded">
                      {sug.hsnSac}
                    </span>
                    {!isCompositionSale && (
                      <span className="font-mono text-[11px] text-slate-600 dark:text-slate-400">
                        {sug.gstRate}%
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Live GST Auto-Calculation Strip */}
        <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-md px-4 py-3 flex flex-wrap items-center justify-between gap-4">
          {isCompositionSale ? (
            <>
              <div className="text-xs text-slate-700 dark:text-slate-300">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  Bill of Supply (Composition Scheme)
                </span>
                <span className="mx-2 text-slate-400">·</span>
                <span>
                  Composition Taxable Person, not eligible to collect tax on supplies
                </span>
              </div>
              <div className="text-xs font-mono tabular-nums">
                <span className="text-slate-500 dark:text-slate-400">Total Bill Value: </span>
                <span className="text-sm font-bold text-teal-800 dark:text-teal-300">
                  {formatINR(taxPreview.totalAmount)}
                </span>
              </div>
            </>
          ) : (
            <>
              <div className="text-xs text-slate-600 dark:text-slate-400">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {taxPreview.isInterState
                    ? `Inter-State Supply (Outside ${shop.stateName})`
                    : `Intra-State Supply (Within ${shop.stateName} · Code ${shop.stateCode})`}
                </span>
                <span className="mx-2 text-slate-400">·</span>
                <span>
                  {computedSlabs.length}{' '}
                  {computedSlabs.length === 1 ? 'Tax Slab' : 'Tax Slabs'} ·{' '}
                  {taxPreview.isInterState ? 'IGST applied' : 'CGST + SGST applied'}
                </span>
                {isComposition && category === 'PURCHASE_B2B' && (
                  <span className="ml-2 text-amber-700 dark:text-amber-400 font-medium">
                    · Note: No ITC eligible under Composition Scheme
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-5 text-xs font-mono tabular-nums">
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Taxable: </span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {formatINR(taxPreview.taxableValue)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">CGST: </span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {formatINR(taxPreview.cgst)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">SGST: </span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {formatINR(taxPreview.sgst)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">IGST: </span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {formatINR(taxPreview.igst)}
                  </span>
                </div>
                <div className="pl-3 border-l border-slate-300 dark:border-slate-700">
                  <span className="text-slate-500 dark:text-slate-400">
                    {documentType === 'CREDIT_NOTE'
                      ? 'Credit Note Total (-): '
                      : documentType === 'DEBIT_NOTE'
                        ? 'Debit Note Total (+): '
                        : 'Grand Invoice Total: '}
                  </span>
                  <span
                    className={`text-sm font-bold ${
                      documentType === 'CREDIT_NOTE'
                        ? 'text-rose-700 dark:text-rose-400'
                        : 'text-teal-800 dark:text-teal-300'
                    }`}
                  >
                    {documentType === 'CREDIT_NOTE' ? '-' : ''}
                    {formatINR(taxPreview.totalAmount)}
                  </span>
                </div>
              </div>
            </>
          )}
        </div>

        {isGovtTds && category === 'PURCHASE_B2B' && (
          <div className="bg-sky-50/70 dark:bg-sky-950/35 border border-sky-200 dark:border-sky-800/80 rounded-md px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2.5 text-xs text-sky-950 dark:text-sky-100 cursor-pointer">
              <input
                type="checkbox"
                checked={effectiveFormTdsApplicable}
                onChange={(e) => setTdsOverride(e.target.checked)}
                className="rounded border-sky-400 text-sky-700 focus:ring-sky-600"
              />
              <span>
                <strong className="font-semibold">
                  Deduct 2% GST TDS u/s 51 (GSTR-7)
                </strong>{' '}
                <span className="text-sky-800 dark:text-sky-300">
                  — Auto-enabled when taxable value &gt; ₹2,50,000; tick manually for part-bills under a ₹2.5L+ contract.
                </span>
              </span>
            </label>
            <div className="text-xs font-mono tabular-nums font-semibold text-sky-900 dark:text-sky-200">
              {effectiveFormTdsApplicable
                ? taxPreview.isInterState
                  ? `2% IGST TDS: ${formatINR(formTdsPreview.total)}`
                  : `2% TDS: ${formatINR(formTdsPreview.total)} (1% CGST ${formatINR(formTdsPreview.cgst)} + 1% SGST ${formatINR(formTdsPreview.sgst)})`
                : 'No GST TDS (Below ₹2,50,000 / Exempt)'}
            </div>
          </div>
        )}

        {formError && (
          <div className="text-xs font-medium text-red-700 dark:text-rose-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/80 rounded-md px-3.5 py-2.5">
            {formError}
          </div>
        )}
        {formSuccess && (
          <div className="text-xs font-medium text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/80 rounded-md px-3.5 py-2.5">
            {formSuccess}
          </div>
        )}

        <div className="flex items-center justify-end gap-3">
          {editingId && (
            <button
              type="button"
              onClick={() => resetForm()}
              className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
            >
              Cancel Edit
            </button>
          )}
          <button
            type="submit"
            className="px-5 py-2.5 text-xs font-semibold text-white bg-slate-900 dark:bg-teal-600 rounded-md hover:bg-slate-800 dark:hover:bg-teal-500 transition-colors cursor-pointer"
          >
            {editingId ? 'Update Invoice' : 'Save Invoice to Ledger'}
          </button>
        </div>
      </form>

      {/* Recorded Invoices Ledger Table */}
      <section className="k9-surface overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
              {(
                [
                  { id: 'ALL', label: 'All' },
                  { id: 'SALES_B2B', label: 'Sales B2B' },
                  { id: 'SALES_B2C', label: 'Sales B2C' },
                  { id: 'PURCHASE_B2B', label: 'Purchase B2B' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterCategory(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                    filterCategory === tab.id
                      ? 'bg-white dark:bg-slate-800/90 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
              <button
                type="button"
                onClick={() => setPeriodScope('MONTH')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                  periodScope === 'MONTH'
                    ? 'bg-white dark:bg-slate-800/90 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {selectedMonth}
              </button>
              <button
                type="button"
                onClick={() => setPeriodScope('ALL')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                  periodScope === 'ALL'
                    ? 'bg-white dark:bg-slate-800/90 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                All Months
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
            <input
              ref={clientJsonInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={async (e: ChangeEvent<HTMLInputElement>) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file || !shop) return;
                const text = await file.text();
                const parsed = parseClientOfflineJsonText(text);
                if (!parsed) {
                  setClientImportMsg('Invalid client offline JSON export file.');
                  return;
                }
                const existingKeys = new Set(
                  invoices
                    .filter((i) => i.shopId === shop.id)
                    .map((i) => `${i.invoiceNo.trim().toLowerCase()}__${i.date}`)
                );
                const toImport = parsed.invoices
                  .filter(
                    (inv) =>
                      inv.category !== 'PURCHASE_B2B' &&
                      !existingKeys.has(
                        `${inv.invoiceNo.trim().toLowerCase()}__${inv.date}`
                      )
                  )
                  .map(
                    ({
                      id: _id,
                      createdAt: _createdAt,
                      pendingOfflineSync: _pending,
                      ...rest
                    }) => ({
                      ...rest,
                      shopId: shop.id,
                      source: 'CLIENT' as const,
                      createdByEmail: parsed.clientEmail || rest.createdByEmail,
                    })
                  );
                if (toImport.length === 0) {
                  setClientImportMsg(
                    `All invoices from ${file.name} are already in ${shop.shopName} ledger.`
                  );
                  return;
                }
                onAddInvoicesBulk(toImport);
                setClientImportMsg(
                  `Imported ${toImport.length} offline client ${
                    toImport.length === 1 ? 'invoice' : 'invoices'
                  } into ${shop.shopName}.`
                );
              }}
            />
            <button
              type="button"
              onClick={() => clientJsonInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800/80 rounded-md hover:bg-teal-100 dark:hover:bg-teal-900/50 whitespace-nowrap cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Import Client Offline JSON
            </button>
            <div className="relative flex-1 lg:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search invoice, party, GSTIN..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800/60 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
            </div>
          </div>
        </div>
        {clientImportMsg && (
          <div className="px-5 py-2.5 bg-teal-50/70 dark:bg-teal-950/45 border-b border-teal-200 dark:border-teal-800/80 text-xs font-medium text-teal-900 dark:text-teal-200">
            {clientImportMsg}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-4 py-2.5 text-left font-semibold">Date</th>
                <th className="px-4 py-2.5 text-left font-semibold">Type</th>
                <th className="px-4 py-2.5 text-left font-semibold">Invoice No</th>
                <th className="px-4 py-2.5 text-left font-semibold">Party &amp; GSTIN</th>
                <th className="px-4 py-2.5 text-left font-semibold">State</th>
                <th className="px-4 py-2.5 text-right font-semibold">Taxable</th>
                <th className="px-4 py-2.5 text-right font-semibold">Rate</th>
                <th className="px-4 py-2.5 text-right font-semibold">CGST</th>
                <th className="px-4 py-2.5 text-right font-semibold">SGST</th>
                <th className="px-4 py-2.5 text-right font-semibold">IGST</th>
                <th className="px-4 py-2.5 text-right font-semibold">Total</th>
                <th className="px-4 py-2.5 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {shopInvoices.length === 0 ? (
                <tr>
                  <td colSpan={12} className="px-4 py-8 text-center text-slate-500 dark:text-slate-400">
                    No matching invoices found. Use the form above to record a Purchase or
                    Sales invoice.
                  </td>
                </tr>
              ) : (
                shopInvoices.map((inv) => {
                  const typeLabel =
                    inv.category === 'PURCHASE_B2B'
                      ? 'Purchase B2B'
                      : inv.category === 'SALES_B2B'
                        ? 'Sales B2B'
                        : 'Sales B2C';
                  const typeTone =
                    inv.category === 'PURCHASE_B2B'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-900 dark:text-slate-100';

                  const billTds =
                    isGovtTds && inv.category === 'PURCHASE_B2B'
                      ? computeBillGstTds(shop, inv)
                      : null;

                  const docType = getInvoiceDocumentType(inv);
                  const sign = getInvoiceSign(inv);
                  const signPrefix = sign < 0 ? '-' : '';
                  const amtTone = sign < 0 ? 'text-rose-700 dark:text-rose-400' : '';

                  return (
                    <tr key={inv.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                      <td className="px-4 py-2.5 font-mono tabular-nums whitespace-nowrap">
                        {inv.date}
                      </td>
                      <td className={`px-4 py-2.5 font-semibold whitespace-nowrap ${typeTone}`}>
                        <div className="flex flex-wrap items-center gap-1">
                          <span>{isGovtTds && inv.category === 'PURCHASE_B2B' ? 'Contractor Bill' : typeLabel}</span>
                          {docType === 'CREDIT_NOTE' && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                              CR NOTE
                            </span>
                          )}
                          {docType === 'DEBIT_NOTE' && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
                              DR NOTE
                            </span>
                          )}
                          {inv.isReverseCharge && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                              RCM
                            </span>
                          )}
                        </div>
                        {billTds && (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateInvoice(inv.id, {
                                tdsApplicable: !billTds.tdsEligible,
                              })
                            }
                            title="Click to toggle 2% GST TDS eligibility for GSTR-7"
                            className={`mt-1 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold border cursor-pointer ${
                              billTds.tdsEligible
                                ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-800 dark:text-sky-300 border-sky-200 dark:border-sky-800'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            {billTds.tdsEligible
                              ? `2% TDS: ${signPrefix}${formatINR(billTds.totalTds)}`
                              : 'No TDS (< ₹2.5L)'}
                          </button>
                        )}
                      </td>
                      <td className="px-4 py-2.5 font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        <div>{inv.invoiceNo}</div>
                        {inv.originalInvoiceNo && (
                          <div className="text-[10px] font-sans text-slate-500 dark:text-slate-400">
                            Orig: {inv.originalInvoiceNo}
                            {inv.originalInvoiceDate ? ` (${inv.originalInvoiceDate})` : ''}
                          </div>
                        )}
                        {inv.source === 'CLIENT' && (
                          <div className="text-[10px] font-sans font-medium text-teal-700 dark:text-teal-400">
                            Via Client{inv.createdByEmail ? ` · ${inv.createdByEmail}` : ''}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-slate-900 dark:text-slate-100">{inv.partyName}</div>
                        <div className="font-mono text-slate-500 dark:text-slate-400">
                          {inv.partyGstin || 'Unregistered'}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        {inv.partyStateCode}-{inv.partyStateName}
                      </td>
                      <td className={`px-4 py-2.5 text-right font-mono tabular-nums ${amtTone}`}>
                        {signPrefix}{formatINR(inv.taxableValue)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatInvoiceRatesSummary(inv)}
                      </td>
                      <td className={`px-4 py-2.5 text-right font-mono tabular-nums ${amtTone}`}>
                        {signPrefix}{formatINR(inv.cgst)}
                      </td>
                      <td className={`px-4 py-2.5 text-right font-mono tabular-nums ${amtTone}`}>
                        {signPrefix}{formatINR(inv.sgst)}
                      </td>
                      <td className={`px-4 py-2.5 text-right font-mono tabular-nums ${amtTone}`}>
                        {signPrefix}{formatINR(inv.igst)}
                      </td>
                      <td className={`px-4 py-2.5 text-right font-mono tabular-nums font-semibold ${sign < 0 ? 'text-rose-700 dark:text-rose-400' : 'text-slate-900 dark:text-slate-100'}`}>
                        {signPrefix}{formatINR(inv.totalAmount)}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            title="Print / Download Tax Invoice"
                            onClick={() => onPreviewInvoice(inv)}
                            className="p-1.5 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Edit Invoice"
                            onClick={() => startEdit(inv)}
                            className="p-1.5 text-slate-600 dark:text-slate-400 hover:text-teal-700 dark:hover:text-teal-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Delete Invoice"
                            onClick={() => onDeleteInvoice(inv.id)}
                            className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-rose-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        {hasMoreInvoices && (onLoadMoreInvoices || onLoadAllInvoices) && (
          <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-amber-50/60 dark:bg-amber-950/30 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
            <span className="text-amber-950 dark:text-amber-100">
              Showing latest {invoices.length} cloud invoices. Earlier bills are available in cloud history.
            </span>
            <div className="flex items-center gap-2 shrink-0">
              {onLoadMoreInvoices && (
                <button
                  type="button"
                  disabled={loadingMoreInvoices}
                  onClick={() => void onLoadMoreInvoices()}
                  className="px-3 py-1.5 font-medium text-amber-900 dark:text-amber-100 bg-white dark:bg-slate-800 border border-amber-300 dark:border-amber-700 rounded-md hover:bg-amber-100/70 dark:hover:bg-slate-700 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  {loadingMoreInvoices ? 'Loading...' : 'Load Older (+500)'}
                </button>
              )}
              {onLoadAllInvoices && (
                <button
                  type="button"
                  disabled={loadingMoreInvoices}
                  onClick={() => void onLoadAllInvoices()}
                  className="px-3 py-1.5 font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-md disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  Load All History
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Electronic Cash Ledger (PMT-06 Challan Credits) */}
      <section className="k9-surface overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Electronic Cash Ledger Credits (PMT-06 Challans)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Tax deposits imported from PMT-06 PDFs or spreadsheets for{' '}
              {periodScope === 'MONTH' ? selectedMonth : 'all periods'}
            </p>
          </div>
          <span className="text-xs font-mono text-slate-600 dark:text-slate-400">
            {shopChallans.length} {shopChallans.length === 1 ? 'Challan' : 'Challans'}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-4 py-2.5 text-left font-semibold">Date</th>
                <th className="px-4 py-2.5 text-left font-semibold">CPIN / Challan No</th>
                <th className="px-4 py-2.5 text-left font-semibold">Payment Details</th>
                <th className="px-4 py-2.5 text-right font-semibold">IGST Cash</th>
                <th className="px-4 py-2.5 text-right font-semibold">CGST Cash</th>
                <th className="px-4 py-2.5 text-right font-semibold">SGST Cash</th>
                <th className="px-4 py-2.5 text-right font-semibold">Total Credit</th>
                <th className="px-4 py-2.5 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {shopChallans.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-6 text-center text-slate-500 dark:text-slate-400">
                    No PMT-06 Challan credits recorded yet. Upload a PMT-06 PDF or image above to credit the Electronic Cash Ledger.
                  </td>
                </tr>
              ) : (
                shopChallans.map((ch) => (
                  <tr key={ch.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                    <td className="px-4 py-2.5 font-mono tabular-nums whitespace-nowrap">
                      {ch.date}
                    </td>
                    <td className="px-4 py-2.5 font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {ch.challanNo}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{ch.partyOrBank}</div>
                      {ch.notes && <div className="text-slate-500 dark:text-slate-400">{ch.notes}</div>}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                      {formatINR(ch.igst)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                      {formatINR(ch.cgst)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                      {formatINR(ch.sgst)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-teal-800 dark:text-teal-300">
                      {formatINR(ch.totalAmount)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        title="Delete Challan Credit"
                        onClick={() => onDeleteChallan(ch.id)}
                        className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-rose-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
