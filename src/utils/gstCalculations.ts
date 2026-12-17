import { validateGstin } from '../data/indianStates';
import {
  Cmp08Quarter,
  Cmp08Summary,
  Gstr1B2cRow,
  Gstr7BillRow,
  Gstr7DeducteeRow,
  Gstr7MonthlySummary,
  GstInvoice,
  GstRate,
  HsnSummaryRow,
  InvoiceDocumentType,
  InvoiceTaxSlab,
  MonthlyReturnsSummary,
  Rule88aSettlement,
  ShopClient,
  TaxBucket,
} from '../types/gst';

export const CLIENT_EDIT_WINDOW_MS = 24 * 60 * 60 * 1000;

export function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function getInvoiceDocumentType(
  inv?: Pick<GstInvoice, 'documentType'> | null
): InvoiceDocumentType {
  if (inv?.documentType === 'CREDIT_NOTE' || inv?.documentType === 'DEBIT_NOTE') {
    return inv.documentType;
  }
  return 'INVOICE';
}

export function getInvoiceSign(
  inv?: Pick<GstInvoice, 'documentType'> | null
): 1 | -1 {
  return getInvoiceDocumentType(inv) === 'CREDIT_NOTE' ? -1 : 1;
}

export function getClientEditWindowStatus(
  inv: Pick<
    GstInvoice,
    'source' | 'createdByUid' | 'createdAt' | 'pendingOfflineSync'
  >,
  currentUid?: string | null,
  nowMs: number = Date.now()
): {
  canModify: boolean;
  reason:
    | 'OFFLINE_PENDING'
    | 'WITHIN_WINDOW'
    | 'CONSULTANT_CREATED'
    | 'OTHER_USER'
    | 'EXPIRED';
  remainingMs: number;
  remainingLabel: string;
} {
  if (inv.pendingOfflineSync) {
    return {
      canModify: true,
      reason: 'OFFLINE_PENDING',
      remainingMs: CLIENT_EDIT_WINDOW_MS,
      remainingLabel: 'Offline draft (editable before sync)',
    };
  }
  if (inv.source !== 'CLIENT') {
    return {
      canModify: false,
      reason: 'CONSULTANT_CREATED',
      remainingMs: 0,
      remainingLabel: 'Locked (Consultant entry)',
    };
  }
  if (!currentUid || inv.createdByUid !== currentUid) {
    return {
      canModify: false,
      reason: 'OTHER_USER',
      remainingMs: 0,
      remainingLabel: 'Locked (Created by another user)',
    };
  }
  const createdMs = Date.parse(inv.createdAt);
  if (!Number.isFinite(createdMs)) {
    return {
      canModify: false,
      reason: 'EXPIRED',
      remainingMs: 0,
      remainingLabel: 'Edit window expired',
    };
  }
  const remainingMs = createdMs + CLIENT_EDIT_WINDOW_MS - nowMs;
  if (remainingMs <= 10000) {
    return {
      canModify: false,
      reason: 'EXPIRED',
      remainingMs: 0,
      remainingLabel: '24h edit window closed',
    };
  }
  const totalMinutes = Math.floor(remainingMs / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  const remainingLabel =
    hours >= 1 ? `${hours}h ${mins}m left to edit` : `${Math.max(1, mins)}m left to edit`;
  return {
    canModify: true,
    reason: 'WITHIN_WINDOW',
    remainingMs,
    remainingLabel,
  };
}

export function calculateTaxSplitByRegime(
  taxableValue: number,
  gstRate: GstRate,
  isInterState: boolean
): {
  isInterState: boolean;
  cgst: number;
  sgst: number;
  igst: number;
  totalTax: number;
  totalAmount: number;
} {
  const safeTaxable = Math.max(0, round2(Number(taxableValue) || 0));

  if (isInterState) {
    const igst = round2((safeTaxable * gstRate) / 100);
    return {
      isInterState: true,
      cgst: 0,
      sgst: 0,
      igst,
      totalTax: igst,
      totalAmount: round2(safeTaxable + igst),
    };
  }

  const halfRate = gstRate / 2;
  const cgst = round2((safeTaxable * halfRate) / 100);
  const sgst = round2((safeTaxable * halfRate) / 100);
  const totalTax = round2(cgst + sgst);

  return {
    isInterState: false,
    cgst,
    sgst,
    igst: 0,
    totalTax,
    totalAmount: round2(safeTaxable + totalTax),
  };
}

export function calculateTaxSplit(
  taxableValue: number,
  gstRate: GstRate,
  shopStateCode: string,
  partyStateCode: string
): {
  isInterState: boolean;
  cgst: number;
  sgst: number;
  igst: number;
  totalTax: number;
  totalAmount: number;
} {
  return calculateTaxSplitByRegime(
    taxableValue,
    gstRate,
    partyStateCode !== shopStateCode
  );
}

export function calculateLineItemFromMrp(
  qty: number,
  rateInclGst: number,
  gstRate: GstRate,
  isInterState: boolean,
  isComposition = false
): {
  gross: number;
  taxable: number;
  unitExGst: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalTax: number;
  totalAmount: number;
} {
  const safeQty = Math.max(0, Number(qty) || 0);
  const safeMrp = Math.max(0, Number(rateInclGst) || 0);
  const gross = round2(safeQty * safeMrp);

  if (isComposition || gstRate <= 0) {
    return {
      gross,
      taxable: gross,
      unitExGst: safeQty > 0 ? round2(gross / safeQty) : round2(safeMrp),
      cgst: 0,
      sgst: 0,
      igst: 0,
      totalTax: 0,
      totalAmount: gross,
    };
  }

  const taxable = round2(gross / (1 + gstRate / 100));
  const unitExGst =
    safeQty > 0
      ? round2(taxable / safeQty)
      : round2(safeMrp / (1 + gstRate / 100));
  const totalTax = round2(gross - taxable);

  if (isInterState) {
    return {
      gross,
      taxable,
      unitExGst,
      cgst: 0,
      sgst: 0,
      igst: totalTax,
      totalTax,
      totalAmount: gross,
    };
  }

  const cgst = round2(totalTax / 2);
  const sgst = round2(totalTax - cgst);
  return {
    gross,
    taxable,
    unitExGst,
    cgst,
    sgst,
    igst: 0,
    totalTax,
    totalAmount: gross,
  };
}

export function mapUnitToGstUqc(unit?: string, hsnCode?: string): string {
  const cleanHsn = (hsnCode ?? '').replace(/\D/g, '');
  const u = (unit ?? '').trim().toLowerCase();
  if (cleanHsn.startsWith('99') && (!u || u === 'nos' || u === 'service' || u === 'services')) {
    return 'NA';
  }
  if (!u || u === 'nos' || u === 'no' || u === 'unit' || u === 'units') return 'NOS';
  if (u === 'pc' || u === 'pcs' || u === 'piece' || u === 'pieces') return 'PCS';
  if (u === 'box' || u === 'boxes') return 'BOX';
  if (u === 'strip' || u === 'strips' || u === 'pack' || u === 'packs' || u === 'pkt' || u === 'sachet' || u === 'sachets') {
    return 'PAC';
  }
  if (u === 'bottle' || u === 'bottles' || u === 'btl') return 'BTL';
  if (u === 'tube' || u === 'tubes') return 'TUB';
  if (u === 'vial' || u === 'vials' || u === 'amp' || u === 'ampoule' || u === 'jar' || u === 'jars') {
    return 'NOS';
  }
  if (u === 'set' || u === 'sets') return 'SET';
  if (u === 'pair' || u === 'pairs') return 'PRS';
  if (u === 'kg' || u === 'kgs' || u === 'kilogram') return 'KGS';
  if (u === 'gm' || u === 'gms' || u === 'g' || u === 'gram' || u === 'grams') return 'GMS';
  if (u === 'ltr' || u === 'ltrs' || u === 'l' || u === 'litre' || u === 'litres') return 'LTR';
  if (u === 'ml') return 'MLT';
  if (u === 'mtr' || u === 'm' || u === 'meter' || u === 'meters') return 'MTR';
  if (u === 'bag' || u === 'bags') return 'BAG';
  if (u === 'roll' || u === 'rolls') return 'ROL';
  if (u === 'sqft' || u === 'sq.ft') return 'SQF';
  if (u === 'sqm' || u === 'sq.m') return 'SQM';
  if (/^[a-z]{2,3}$/i.test(u)) return u.toUpperCase();
  return 'OTH';
}

/**
 * Returns individual tax slab rows for an invoice.
 * Supports multi-slab ledger entries, line-item invoices, and legacy single-rate invoices.
 */
export function getInvoiceTaxSlabs(inv: GstInvoice): InvoiceTaxSlab[] {
  if (inv.taxSlabs && inv.taxSlabs.length > 0) {
    return inv.taxSlabs;
  }

  if (inv.lineItems && inv.lineItems.length > 0) {
    return inv.lineItems.map((item) => {
      const qty = Math.max(0, Number(item.quantity) || 0);
      const unit = item.unit || 'Nos';
      if (item.mrp !== undefined && item.mrp > 0 && item.gstRate > 0) {
        const mrpCalc = calculateLineItemFromMrp(
          item.quantity,
          item.mrp,
          item.gstRate,
          inv.isInterState,
          false
        );
        if (Math.abs(mrpCalc.taxable - round2(item.taxableValue)) <= 0.01) {
          return {
            id: item.id,
            gstRate: item.gstRate,
            hsnCode: item.hsnSac || inv.hsnCode || '9997',
            description: item.description,
            quantity: qty,
            unit,
            taxableValue: mrpCalc.taxable,
            cgst: mrpCalc.cgst,
            sgst: mrpCalc.sgst,
            igst: mrpCalc.igst,
            totalTax: mrpCalc.totalTax,
            totalAmount: mrpCalc.totalAmount,
          };
        }
      }

      const split = calculateTaxSplitByRegime(
        item.taxableValue,
        item.gstRate,
        inv.isInterState
      );
      return {
        id: item.id,
        gstRate: item.gstRate,
        hsnCode: item.hsnSac || inv.hsnCode || '9997',
        description: item.description,
        quantity: qty,
        unit,
        taxableValue: round2(item.taxableValue),
        cgst: split.cgst,
        sgst: split.sgst,
        igst: split.igst,
        totalTax: split.totalTax,
        totalAmount: split.totalAmount,
      };
    });
  }

  return [
    {
      id: `${inv.id}-default`,
      gstRate: inv.gstRate,
      hsnCode: inv.hsnCode || '9997',
      description: inv.description,
      quantity: 1,
      unit: (inv.hsnCode || '').startsWith('99') ? 'NA' : 'Nos',
      taxableValue: round2(inv.taxableValue),
      cgst: round2(inv.cgst),
      sgst: round2(inv.sgst),
      igst: round2(inv.igst),
      totalTax: round2(inv.totalTax),
      totalAmount: round2(inv.totalAmount),
    },
  ];
}

/**
 * Aggregates an invoice's tax slabs by GST rate (for GSTR-1 Table 4A and rate-wise tax summaries).
 */
export function getInvoiceRateBuckets(inv: GstInvoice): InvoiceTaxSlab[] {
  const slabs = getInvoiceTaxSlabs(inv);
  const byRate = new Map<GstRate, InvoiceTaxSlab>();

  for (const slab of slabs) {
    const existing = byRate.get(slab.gstRate);
    if (!existing) {
      byRate.set(slab.gstRate, { ...slab });
    } else {
      existing.taxableValue = round2(existing.taxableValue + slab.taxableValue);
      existing.cgst = round2(existing.cgst + slab.cgst);
      existing.sgst = round2(existing.sgst + slab.sgst);
      existing.igst = round2(existing.igst + slab.igst);
      existing.totalTax = round2(existing.totalTax + slab.totalTax);
      existing.totalAmount = round2(existing.totalAmount + slab.totalAmount);
      if (slab.hsnCode && !existing.hsnCode.includes(slab.hsnCode)) {
        existing.hsnCode = `${existing.hsnCode}, ${slab.hsnCode}`;
      }
    }
  }

  return Array.from(byRate.values()).sort((a, b) => a.gstRate - b.gstRate);
}

export function formatInvoiceRatesSummary(inv: GstInvoice): string {
  const buckets = getInvoiceRateBuckets(inv);
  if (buckets.length === 0) return `${inv.gstRate}%`;
  return buckets.map((b) => `${b.gstRate}%`).join(', ');
}

function emptyBucket(): TaxBucket {
  return {
    taxableValue: 0,
    igst: 0,
    cgst: 0,
    sgst: 0,
    totalTax: 0,
    totalAmount: 0,
  };
}

function sumInvoices(invoices: GstInvoice[]): TaxBucket {
  const acc = emptyBucket();
  for (const inv of invoices) {
    const sign = getInvoiceSign(inv);
    acc.taxableValue = round2(acc.taxableValue + sign * inv.taxableValue);
    acc.igst = round2(acc.igst + sign * inv.igst);
    acc.cgst = round2(acc.cgst + sign * inv.cgst);
    acc.sgst = round2(acc.sgst + sign * inv.sgst);
    acc.totalTax = round2(acc.totalTax + sign * inv.totalTax);
    acc.totalAmount = round2(acc.totalAmount + sign * inv.totalAmount);
  }
  return acc;
}

/**
 * Computes Indian GST Rule 88A Input Tax Credit Set-off + Mandatory Cash for RCM (Table 3.1(d)):
 * 1. Output tax (forward charge, 3.1(a)) can be paid via ITC per Rule 88A:
 *    - IGST ITC -> Output IGST -> Output CGST -> Output SGST
 *    - CGST ITC -> Output CGST -> Output IGST
 *    - SGST ITC -> Output SGST -> Output IGST
 * 2. Reverse Charge tax (3.1(d)) CANNOT be paid via ITC; it is added directly to netCashPayable.
 */
export function computeRule88aSettlement(
  output: TaxBucket,
  itc: TaxBucket,
  rcmOutput?: TaxBucket
): Rule88aSettlement {
  // Credit Notes can net output below 0 on edge months; ITC only offsets positive output liability
  let remOutIgst = round2(Math.max(0, output.igst));
  let remOutCgst = round2(Math.max(0, output.cgst));
  let remOutSgst = round2(Math.max(0, output.sgst));

  let remItcIgst = round2(Math.max(0, itc.igst));
  let remItcCgst = round2(Math.max(0, itc.cgst));
  let remItcSgst = round2(Math.max(0, itc.sgst));

  // Step 1: IGST credit -> IGST
  const paidIgstWithIgst = round2(Math.min(remOutIgst, remItcIgst));
  remOutIgst = round2(remOutIgst - paidIgstWithIgst);
  remItcIgst = round2(remItcIgst - paidIgstWithIgst);

  // Step 1b: Remaining IGST credit -> CGST
  const paidCgstWithIgst = round2(Math.min(remOutCgst, remItcIgst));
  remOutCgst = round2(remOutCgst - paidCgstWithIgst);
  remItcIgst = round2(remItcIgst - paidCgstWithIgst);

  // Step 1c: Remaining IGST credit -> SGST
  const paidSgstWithIgst = round2(Math.min(remOutSgst, remItcIgst));
  remOutSgst = round2(remOutSgst - paidSgstWithIgst);
  remItcIgst = round2(remItcIgst - paidSgstWithIgst);

  // Step 2: CGST credit -> CGST, then remaining IGST
  const paidCgstWithCgst = round2(Math.min(remOutCgst, remItcCgst));
  remOutCgst = round2(remOutCgst - paidCgstWithCgst);
  remItcCgst = round2(remItcCgst - paidCgstWithCgst);

  const paidIgstWithCgst = round2(Math.min(remOutIgst, remItcCgst));
  remOutIgst = round2(remOutIgst - paidIgstWithCgst);
  remItcCgst = round2(remItcCgst - paidIgstWithCgst);

  // Step 3: SGST credit -> SGST, then remaining IGST
  const paidSgstWithSgst = round2(Math.min(remOutSgst, remItcSgst));
  remOutSgst = round2(remOutSgst - paidSgstWithSgst);
  remItcSgst = round2(remItcSgst - paidSgstWithSgst);

  const paidIgstWithSgst = round2(Math.min(remOutIgst, remItcSgst));
  remOutIgst = round2(remOutIgst - paidIgstWithSgst);
  remItcSgst = round2(remItcSgst - paidIgstWithSgst);

  const paidIgstTotal = round2(
    paidIgstWithIgst + paidIgstWithCgst + paidIgstWithSgst
  );
  const paidCgstTotal = round2(paidCgstWithIgst + paidCgstWithCgst);
  const paidSgstTotal = round2(paidSgstWithIgst + paidSgstWithSgst);

  const rcmIgst = round2(Math.max(0, rcmOutput?.igst ?? 0));
  const rcmCgst = round2(Math.max(0, rcmOutput?.cgst ?? 0));
  const rcmSgst = round2(Math.max(0, rcmOutput?.sgst ?? 0));
  const rcmTotal = round2(rcmIgst + rcmCgst + rcmSgst);

  const totalCashIgst = round2(remOutIgst + rcmIgst);
  const totalCashCgst = round2(remOutCgst + rcmCgst);
  const totalCashSgst = round2(remOutSgst + rcmSgst);
  const totalCashAll = round2(totalCashIgst + totalCashCgst + totalCashSgst);

  return {
    outputIgst: round2(output.igst),
    outputCgst: round2(output.cgst),
    outputSgst: round2(output.sgst),
    outputTotal: round2(output.totalTax),
    itcIgst: round2(itc.igst),
    itcCgst: round2(itc.cgst),
    itcSgst: round2(itc.sgst),
    itcTotal: round2(itc.totalTax),
    paidIgstWithIgst,
    paidCgstWithIgst,
    paidSgstWithIgst,
    paidCgstWithCgst,
    paidIgstWithCgst,
    paidSgstWithSgst,
    paidIgstWithSgst,
    totalPaidThroughItc: {
      igst: paidIgstTotal,
      cgst: paidCgstTotal,
      sgst: paidSgstTotal,
      total: round2(paidIgstTotal + paidCgstTotal + paidSgstTotal),
    },
    regularNetCashPayable: {
      igst: remOutIgst,
      cgst: remOutCgst,
      sgst: remOutSgst,
      total: round2(remOutIgst + remOutCgst + remOutSgst),
    },
    rcmCashPayable: {
      igst: rcmIgst,
      cgst: rcmCgst,
      sgst: rcmSgst,
      total: rcmTotal,
    },
    netCashPayable: {
      igst: totalCashIgst,
      cgst: totalCashCgst,
      sgst: totalCashSgst,
      total: totalCashAll,
    },
    excessItcCarriedForward: {
      igst: remItcIgst,
      cgst: remItcCgst,
      sgst: remItcSgst,
      total: round2(remItcIgst + remItcCgst + remItcSgst),
    },
  };
}

export function computeReturnsForMonths(
  _shop: ShopClient,
  allShopInvoices: GstInvoice[],
  months: string[],
  periodKey: string
): MonthlyReturnsSummary {
  const monthSet = new Set(months);
  const monthInvoices = allShopInvoices
    .filter((inv) => monthSet.has(inv.date.slice(0, 7)))
    .sort((a, b) => a.date.localeCompare(b.date) || a.invoiceNo.localeCompare(b.invoiceNo));

  const salesB2B = monthInvoices.filter((i) => i.category === 'SALES_B2B');
  const salesB2C = monthInvoices.filter((i) => i.category === 'SALES_B2C');
  const purchasesB2B = monthInvoices.filter((i) => i.category === 'PURCHASE_B2B');

  // Split Regular Invoices vs Credit/Debit Notes for GSTR-1 Tables 4A, 5, 7, 9B
  const b2bInvoices = salesB2B.filter((i) => getInvoiceDocumentType(i) === 'INVOICE');
  const cdnrNotes = salesB2B.filter((i) => getInvoiceDocumentType(i) !== 'INVOICE');
  const b2bTotals = sumInvoices(b2bInvoices);
  const cdnrTotals = sumInvoices(cdnrNotes);

  // Table 5 B2CL (Invoices only): Inter-state B2C > 2,50,000
  const b2cLarge = salesB2C.filter(
    (i) =>
      getInvoiceDocumentType(i) === 'INVOICE' &&
      i.isInterState &&
      i.totalAmount > 250000
  );
  const b2cLargeTotals = sumInvoices(b2cLarge);

  // Table 9B CDNUR: Inter-state B2C Credit/Debit Notes > 2,50,000
  const cdnurNotes = salesB2C.filter(
    (i) =>
      getInvoiceDocumentType(i) !== 'INVOICE' &&
      i.isInterState &&
      i.totalAmount > 250000
  );
  const cdnurTotals = sumInvoices(cdnurNotes);

  // Table 7 B2CS: All remaining B2C (including small B2C Credit/Debit Notes netted by state & rate)
  const b2cOthers = salesB2C.filter((i) => !(i.isInterState && i.totalAmount > 250000));
  const b2cMap = new Map<string, Gstr1B2cRow>();
  const b2cSeenInvoiceIds = new Map<string, Set<string>>();

  for (const inv of b2cOthers) {
    const sign = getInvoiceSign(inv);
    const rateBuckets = getInvoiceRateBuckets(inv);
    for (const slab of rateBuckets) {
      const key = `${inv.partyStateCode}_${slab.gstRate}`;
      let seenSet = b2cSeenInvoiceIds.get(key);
      if (!seenSet) {
        seenSet = new Set<string>();
        b2cSeenInvoiceIds.set(key, seenSet);
      }
      const isNewInvForBucket = !seenSet.has(inv.id);
      seenSet.add(inv.id);

      const existing = b2cMap.get(key);
      if (!existing) {
        b2cMap.set(key, {
          stateCode: inv.partyStateCode,
          stateName: inv.partyStateName,
          supplyType: inv.isInterState ? 'Inter-State' : 'Intra-State',
          gstRate: slab.gstRate,
          taxableValue: round2(sign * slab.taxableValue),
          igst: round2(sign * slab.igst),
          cgst: round2(sign * slab.cgst),
          sgst: round2(sign * slab.sgst),
          totalTax: round2(sign * slab.totalTax),
          totalAmount: round2(sign * slab.totalAmount),
          invoiceCount: 1,
        });
      } else {
        existing.taxableValue = round2(existing.taxableValue + sign * slab.taxableValue);
        existing.igst = round2(existing.igst + sign * slab.igst);
        existing.cgst = round2(existing.cgst + sign * slab.cgst);
        existing.sgst = round2(existing.sgst + sign * slab.sgst);
        existing.totalTax = round2(existing.totalTax + sign * slab.totalTax);
        existing.totalAmount = round2(existing.totalAmount + sign * slab.totalAmount);
        if (isNewInvForBucket) {
          existing.invoiceCount += 1;
        }
      }
    }
  }

  const b2cOthersRows = Array.from(b2cMap.values()).sort(
    (a, b) => a.stateCode.localeCompare(b.stateCode) || a.gstRate - b.gstRate
  );
  const b2cTotals = sumInvoices(salesB2C);

  const allSales = [...salesB2B, ...salesB2C];
  const overallOutwardTotals = sumInvoices(allSales);

  // Table 12 HSN Summary (signed for CN/DN, slab-accurate + UQC & totalQty for Sales)
  const hsnMap = new Map<string, HsnSummaryRow>();
  for (const inv of allSales) {
    const sign = getInvoiceSign(inv);
    const slabs = getInvoiceTaxSlabs(inv);
    for (const slab of slabs) {
      const code = (slab.hsnCode || inv.hsnCode || '9997').trim();
      const uqc = mapUnitToGstUqc(slab.unit, code);
      const qty =
        typeof slab.quantity === 'number' && Number.isFinite(slab.quantity)
          ? Math.max(0, slab.quantity)
          : uqc === 'NA'
            ? 0
            : 1;
      const key = `${code}_${uqc}_${slab.gstRate}`;
      const existing = hsnMap.get(key);
      if (!existing) {
        hsnMap.set(key, {
          hsnCode: code,
          description: slab.description || inv.description || 'General Goods / Services',
          uqc,
          totalQty: round2(sign * qty),
          gstRate: slab.gstRate,
          taxableValue: round2(sign * slab.taxableValue),
          igst: round2(sign * slab.igst),
          cgst: round2(sign * slab.cgst),
          sgst: round2(sign * slab.sgst),
          totalTax: round2(sign * slab.totalTax),
          totalAmount: round2(sign * slab.totalAmount),
        });
      } else {
        existing.totalQty = round2(existing.totalQty + sign * qty);
        existing.taxableValue = round2(existing.taxableValue + sign * slab.taxableValue);
        existing.igst = round2(existing.igst + sign * slab.igst);
        existing.cgst = round2(existing.cgst + sign * slab.cgst);
        existing.sgst = round2(existing.sgst + sign * slab.sgst);
        existing.totalTax = round2(existing.totalTax + sign * slab.totalTax);
        existing.totalAmount = round2(existing.totalAmount + sign * slab.totalAmount);
      }
    }
  }
  const hsnRows = Array.from(hsnMap.values()).sort(
    (a, b) => a.hsnCode.localeCompare(b.hsnCode) || a.gstRate - b.gstRate
  );

  // GSTR-3B Table 3.2: Inter-state B2C supplies grouped by Place of Supply (signed)
  const t32Map = new Map<
    string,
    { stateCode: string; stateName: string; taxableValue: number; igst: number }
  >();
  for (const inv of salesB2C.filter((i) => i.isInterState)) {
    const sign = getInvoiceSign(inv);
    const existing = t32Map.get(inv.partyStateCode);
    if (!existing) {
      t32Map.set(inv.partyStateCode, {
        stateCode: inv.partyStateCode,
        stateName: inv.partyStateName,
        taxableValue: round2(sign * inv.taxableValue),
        igst: round2(sign * inv.igst),
      });
    } else {
      existing.taxableValue = round2(existing.taxableValue + sign * inv.taxableValue);
      existing.igst = round2(existing.igst + sign * inv.igst);
    }
  }

  // Forward-charge sales (Table 3.1(a)) vs Outward supplies where buyer pays RCM
  const regularSales = allSales.filter((i) => !i.isReverseCharge);
  const outwardRcmSales = allSales.filter((i) => Boolean(i.isReverseCharge));
  const table31a = sumInvoices(regularSales);
  const outwardRcm = sumInvoices(outwardRcmSales);

  // Inward Purchases under RCM (Table 3.1(d) tax payable in CASH + 4(A)(3) ITC eligible)
  const rcmPurchases = purchasesB2B.filter((i) => Boolean(i.isReverseCharge));
  const nonRcmPurchases = purchasesB2B.filter((i) => !i.isReverseCharge);
  const table31d = sumInvoices(rcmPurchases);
  const table4ItcRcm = table31d;
  const table4ItcOther = sumInvoices(nonRcmPurchases);
  const table4Itc = sumInvoices(purchasesB2B);

  const settlement = computeRule88aSettlement(table31a, table4Itc, table31d);

  return {
    month: periodKey,
    salesB2B,
    salesB2C,
    purchasesB2B,
    gstr1: {
      b2bInvoices,
      b2bTotals,
      b2cLarge,
      b2cLargeTotals,
      b2cOthersRows,
      b2cTotals,
      cdnrNotes,
      cdnrTotals,
      cdnurNotes,
      cdnurTotals,
      hsnRows,
      overallOutwardTotals,
    },
    gstr3b: {
      table31a,
      table31d,
      outwardRcm,
      table32Rows: Array.from(t32Map.values()).sort((a, b) =>
        a.stateCode.localeCompare(b.stateCode)
      ),
      table4Itc,
      table4ItcRcm,
      table4ItcOther,
      settlement,
    },
  };
}

export function computeMonthlyReturns(
  shop: ShopClient,
  allShopInvoices: GstInvoice[],
  month: string
): MonthlyReturnsSummary {
  return computeReturnsForMonths(shop, allShopInvoices, [month], month);
}

const MONTH_SHORT_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export interface QrmpMonthBreakdownRow {
  month: string;
  monthLabel: string;
  salesCount: number;
  purchaseCount: number;
  taxableSales: number;
  outputTax: number;
  eligibleItc: number;
  netCashPayable: number;
}

export interface QuarterlyRegularReturnsSummary {
  fiscalYearStart: number;
  fyLabel: string;
  quarter: Cmp08Quarter;
  quarterLabel: string;
  periodKey: string;
  months: string[];
  summary: MonthlyReturnsSummary;
  monthlyBreakdown: QrmpMonthBreakdownRow[];
}

export function computeQuarterlyRegularReturns(
  shop: ShopClient,
  allShopInvoices: GstInvoice[],
  fiscalYearStart: number,
  quarter: Cmp08Quarter
): QuarterlyRegularReturnsSummary {
  const { months, quarterLabel, fyLabel } = getQuarterMonths(
    fiscalYearStart,
    quarter
  );
  const periodKey = `${fiscalYearStart}-${quarter}`;
  const summary = computeReturnsForMonths(shop, allShopInvoices, months, periodKey);

  const monthlyBreakdown: QrmpMonthBreakdownRow[] = months.map((m) => {
    const mSum = computeMonthlyReturns(shop, allShopInvoices, m);
    const [yr, mo] = m.split('-');
    const mIdx = Math.max(0, Math.min(11, (Number(mo) || 1) - 1));
    return {
      month: m,
      monthLabel: `${MONTH_SHORT_NAMES[mIdx]} ${yr}`,
      salesCount: mSum.salesB2B.length + mSum.salesB2C.length,
      purchaseCount: mSum.purchasesB2B.length,
      taxableSales: mSum.gstr3b.table31a.taxableValue,
      outputTax: mSum.gstr3b.table31a.totalTax,
      eligibleItc: mSum.gstr3b.table4Itc.totalTax,
      netCashPayable: mSum.gstr3b.settlement.netCashPayable.total,
    };
  });

  return {
    fiscalYearStart,
    fyLabel,
    quarter,
    quarterLabel,
    periodKey,
    months,
    summary,
    monthlyBreakdown,
  };
}

export function getFiscalQuarterFromMonth(month: string): {
  fiscalYearStart: number;
  quarter: Cmp08Quarter;
} {
  const [yStr, mStr] = month.split('-');
  const year = Number(yStr) || new Date().getFullYear();
  const m = Number(mStr) || 1;

  if (m >= 4 && m <= 6) return { fiscalYearStart: year, quarter: 'Q1' };
  if (m >= 7 && m <= 9) return { fiscalYearStart: year, quarter: 'Q2' };
  if (m >= 10 && m <= 12) return { fiscalYearStart: year, quarter: 'Q3' };
  return { fiscalYearStart: year - 1, quarter: 'Q4' };
}

export function getQuarterMonths(
  fiscalYearStart: number,
  quarter: Cmp08Quarter
): { months: string[]; quarterLabel: string; fyLabel: string } {
  const fyNextShort = String((fiscalYearStart + 1) % 100).padStart(2, '0');
  const fyLabel = `FY ${fiscalYearStart}-${fyNextShort}`;

  if (quarter === 'Q1') {
    return {
      months: [`${fiscalYearStart}-04`, `${fiscalYearStart}-05`, `${fiscalYearStart}-06`],
      quarterLabel: `Q1 (Apr - Jun ${fiscalYearStart})`,
      fyLabel,
    };
  }
  if (quarter === 'Q2') {
    return {
      months: [`${fiscalYearStart}-07`, `${fiscalYearStart}-08`, `${fiscalYearStart}-09`],
      quarterLabel: `Q2 (Jul - Sep ${fiscalYearStart})`,
      fyLabel,
    };
  }
  if (quarter === 'Q3') {
    return {
      months: [`${fiscalYearStart}-10`, `${fiscalYearStart}-11`, `${fiscalYearStart}-12`],
      quarterLabel: `Q3 (Oct - Dec ${fiscalYearStart})`,
      fyLabel,
    };
  }
  const calYear = fiscalYearStart + 1;
  return {
    months: [`${calYear}-01`, `${calYear}-02`, `${calYear}-03`],
    quarterLabel: `Q4 (Jan - Mar ${calYear})`,
    fyLabel,
  };
}

export function computeQuarterlyCmp08(
  _shop: ShopClient,
  allShopInvoices: GstInvoice[],
  fiscalYearStart: number,
  quarter: Cmp08Quarter
): Cmp08Summary {
  const { months, quarterLabel, fyLabel } = getQuarterMonths(
    fiscalYearStart,
    quarter
  );
  const monthSet = new Set(months);

  const quarterInvoices = allShopInvoices
    .filter((inv) => monthSet.has(inv.date.slice(0, 7)))
    .sort((a, b) => a.date.localeCompare(b.date) || a.invoiceNo.localeCompare(b.invoiceNo));

  const salesInvoices = quarterInvoices.filter(
    (inv) => inv.category === 'SALES_B2B' || inv.category === 'SALES_B2C'
  );
  const purchaseInvoices = quarterInvoices.filter(
    (inv) => inv.category === 'PURCHASE_B2B'
  );

  const totalTurnover = round2(
    salesInvoices.reduce(
      (acc, inv) => acc + getInvoiceSign(inv) * inv.taxableValue,
      0
    )
  );
  const cgstPayable = round2(totalTurnover * 0.005); // 0.5% CGST
  const sgstPayable = round2(totalTurnover * 0.005); // 0.5% SGST
  const totalTaxPayable = round2(cgstPayable + sgstPayable); // 1% Total

  return {
    fiscalYearLabel: fyLabel,
    fiscalYearStart,
    quarter,
    quarterLabel,
    months,
    salesInvoices,
    purchaseInvoices,
    totalTurnover,
    itcEligible: 0,
    cgstPayable,
    sgstPayable,
    igstPayable: 0,
    totalTaxPayable,
  };
}

export const GST_TDS_THRESHOLD = 250000;

export function computeBillGstTds(
  shop: ShopClient,
  inv: GstInvoice
): Gstr7BillRow {
  const cleanGstin = inv.partyGstin.trim().toUpperCase();
  const isValidGstin = validateGstin(cleanGstin).valid;
  const sign = getInvoiceSign(inv);
  const rawTaxableValue = round2(Math.max(0, inv.taxableValue || 0));
  const taxableValue = round2(sign * rawTaxableValue);
  const autoAboveThreshold = rawTaxableValue > GST_TDS_THRESHOLD;

  const tdsEligible =
    inv.category === 'PURCHASE_B2B' &&
    isValidGstin &&
    (inv.tdsApplicable === true ||
      (inv.tdsApplicable !== false && autoAboveThreshold));

  if (!tdsEligible) {
    return {
      invoice: inv,
      isValidGstin,
      tdsEligible: false,
      autoAboveThreshold,
      taxableValue,
      igstTds: 0,
      cgstTds: 0,
      sgstTds: 0,
      totalTds: 0,
    };
  }

  const isInterStateSupply =
    Boolean(inv.isInterState) || inv.partyStateCode !== shop.stateCode;

  if (isInterStateSupply) {
    const igstTds = round2(taxableValue * 0.02);
    return {
      invoice: inv,
      isValidGstin,
      tdsEligible: true,
      autoAboveThreshold,
      taxableValue,
      igstTds,
      cgstTds: 0,
      sgstTds: 0,
      totalTds: igstTds,
    };
  }

  const cgstTds = round2(taxableValue * 0.01);
  const sgstTds = round2(taxableValue * 0.01);
  return {
    invoice: inv,
    isValidGstin,
    tdsEligible: true,
    autoAboveThreshold,
    taxableValue,
    igstTds: 0,
    cgstTds,
    sgstTds,
    totalTds: round2(cgstTds + sgstTds),
  };
}

export function computeMonthlyGstr7(
  shop: ShopClient,
  allShopInvoices: GstInvoice[],
  month: string
): Gstr7MonthlySummary {
  const allPurchases = allShopInvoices
    .filter(
      (inv) => inv.date.startsWith(month) && inv.category === 'PURCHASE_B2B'
    )
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) || a.invoiceNo.localeCompare(b.invoiceNo)
    );

  const billRows = allPurchases.map((inv) => computeBillGstTds(shop, inv));

  let totalPurchaseTaxable = 0;
  let totalPurchaseInvoiceAmount = 0;
  let eligibleTaxable = 0;
  let igstTds = 0;
  let cgstTds = 0;
  let sgstTds = 0;
  let eligibleCount = 0;
  let excludedCount = 0;

  const deducteeMap = new Map<string, Gstr7DeducteeRow>();

  for (const row of billRows) {
    const sign = getInvoiceSign(row.invoice);
    totalPurchaseTaxable = round2(totalPurchaseTaxable + row.taxableValue);
    totalPurchaseInvoiceAmount = round2(
      totalPurchaseInvoiceAmount + sign * row.invoice.totalAmount
    );

    if (!row.tdsEligible) {
      excludedCount += 1;
      continue;
    }

    eligibleCount += 1;
    eligibleTaxable = round2(eligibleTaxable + row.taxableValue);
    igstTds = round2(igstTds + row.igstTds);
    cgstTds = round2(cgstTds + row.cgstTds);
    sgstTds = round2(sgstTds + row.sgstTds);

    const gstinKey = row.invoice.partyGstin.trim().toUpperCase();
    const existing = deducteeMap.get(gstinKey);
    if (existing) {
      existing.billCount += 1;
      existing.taxableValue = round2(existing.taxableValue + row.taxableValue);
      existing.igstTds = round2(existing.igstTds + row.igstTds);
      existing.cgstTds = round2(existing.cgstTds + row.cgstTds);
      existing.sgstTds = round2(existing.sgstTds + row.sgstTds);
      existing.totalTds = round2(existing.totalTds + row.totalTds);
    } else {
      deducteeMap.set(gstinKey, {
        partyGstin: gstinKey,
        partyName: row.invoice.partyName,
        partyStateCode: row.invoice.partyStateCode,
        partyStateName: row.invoice.partyStateName,
        billCount: 1,
        taxableValue: row.taxableValue,
        igstTds: row.igstTds,
        cgstTds: row.cgstTds,
        sgstTds: row.sgstTds,
        totalTds: row.totalTds,
      });
    }
  }

  const totalTds = round2(igstTds + cgstTds + sgstTds);
  const deducteeRows = Array.from(deducteeMap.values()).sort((a, b) =>
    a.partyName.localeCompare(b.partyName)
  );

  return {
    month,
    allPurchases,
    billRows,
    eligibleCount,
    excludedCount,
    deducteeRows,
    totalPurchaseTaxable,
    totalPurchaseInvoiceAmount,
    eligibleTaxable,
    igstTds,
    cgstTds,
    sgstTds,
    totalTds,
    isNilReturn: eligibleCount === 0 || totalTds <= 0,
  };
}


