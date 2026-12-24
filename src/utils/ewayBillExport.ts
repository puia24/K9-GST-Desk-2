import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatExactNumberIN, validateGstin } from '../data/indianStates';
import { resolveSupplierDetails } from '../data/supplierConfig';
import {
  EWAY_DOC_TYPE_OPTIONS,
  EWAY_SUB_SUPPLY_OPTIONS_INWARD,
  EWAY_SUB_SUPPLY_OPTIONS_OUTWARD,
  EWAY_TRANS_MODE_OPTIONS,
  EwayBillDraft,
  EwayValidationResult,
} from '../types/ewayBill';
import { GstInvoice, InvoiceLineItem, ShopClient } from '../types/gst';
import {
  getInvoiceTaxSlabs,
  round2,
} from './gstCalculations';

export const EWAY_THRESHOLD_AMOUNT = 50000;

export function extractPincodeFromText(text?: string): string {
  if (!text) return '';
  const match = /\b([1-9][0-9]{5})\b/.exec(text);
  return match ? match[1] : '';
}

export function normalizeVehicleNo(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 15);
}

export function normalizePincode(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 6);
}

export function formatDateToDdMmYyyy(isoDate: string): string {
  const parts = isoDate.trim().split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function mapUnitToEwayUqc(rawUnit?: string): string {
  const clean = (rawUnit ?? '').trim().toUpperCase();
  if (!clean) return 'NOS';

  const map: Record<string, string> = {
    NO: 'NOS',
    NOS: 'NOS',
    NUMBER: 'NOS',
    NUMBERS: 'NOS',
    UNIT: 'UNT',
    UNITS: 'UNT',
    UNT: 'UNT',
    PC: 'PCS',
    PCS: 'PCS',
    PIECE: 'PCS',
    PIECES: 'PCS',
    STRIP: 'PCS',
    STRIPS: 'PCS',
    TABLET: 'TBS',
    TABS: 'TBS',
    TBS: 'TBS',
    CAPSULE: 'PCS',
    VIAL: 'NOS',
    VIALS: 'NOS',
    SACHET: 'PAC',
    BOX: 'BOX',
    BOXES: 'BOX',
    PACK: 'PAC',
    PACKS: 'PAC',
    PKT: 'PAC',
    PACKET: 'PAC',
    PAC: 'PAC',
    BOTTLE: 'BTL',
    BOTTLES: 'BTL',
    BTL: 'BTL',
    JAR: 'CAN',
    TIN: 'CAN',
    CAN: 'CAN',
    CARTON: 'CTN',
    CTN: 'CTN',
    TUBE: 'TUB',
    TUB: 'TUB',
    BAG: 'BAG',
    BAGS: 'BAG',
    KG: 'KGS',
    KGS: 'KGS',
    GRAM: 'GMS',
    GM: 'GMS',
    GMS: 'GMS',
    LTR: 'LTR',
    L: 'LTR',
    LITRE: 'LTR',
    LITER: 'LTR',
    ML: 'MLT',
    MLT: 'MLT',
    MTR: 'MTR',
    METER: 'MTR',
    METRE: 'MTR',
    DOZ: 'DOZ',
    DOZEN: 'DOZ',
    SET: 'SET',
    SETS: 'SET',
    PAIR: 'PRS',
    PAIRS: 'PRS',
    PRS: 'PRS',
    ROLL: 'ROL',
    ROL: 'ROL',
    SQFT: 'SQF',
    SQF: 'SQF',
    SQM: 'SQM',
    LOT: 'OTH',
    OTH: 'OTH',
  };

  return map[clean] ?? 'OTH';
}

function getInvoiceItems(invoice: GstInvoice): InvoiceLineItem[] {
  if (invoice.lineItems && invoice.lineItems.length > 0) {
    return invoice.lineItems;
  }
  return getInvoiceTaxSlabs(invoice).map((slab, idx) => ({
    id: slab.id || `ewb-slab-${idx}`,
    description:
      slab.description || invoice.description || `Goods (${slab.gstRate}% GST)`,
    hsnSac: slab.hsnCode || invoice.hsnCode || '9997',
    quantity: slab.quantity && slab.quantity > 0 ? slab.quantity : 1,
    unit: slab.unit || 'NOS',
    ratePerUnit: slab.taxableValue,
    taxableValue: slab.taxableValue,
    gstRate: slab.gstRate,
  }));
}

function resolveParties(shop: ShopClient, invoice: GstInvoice, draft: EwayBillDraft) {
  const supplier = resolveSupplierDetails(shop);
  const isOutward = draft.supplyType === 'O';
  const cleanBuyerGstin = (invoice.partyGstin ?? '').trim().toUpperCase();
  const buyerGstinOrUrp =
    cleanBuyerGstin && validateGstin(cleanBuyerGstin) ? cleanBuyerGstin : 'URP';

  const buyerStateCodeNum = parseInt(invoice.partyStateCode || shop.stateCode, 10) || 15;
  const shopStateCodeNum = parseInt(supplier.stateCode || shop.stateCode, 10) || 15;

  if (isOutward) {
    return {
      userGstin: supplier.gstin.trim().toUpperCase(),
      fromGstin: supplier.gstin.trim().toUpperCase(),
      fromTrdName: supplier.shopName.trim(),
      fromStateCode: shopStateCodeNum,
      toGstin: buyerGstinOrUrp,
      toTrdName: invoice.partyName.trim() || 'Cash Buyer',
      toStateCode: buyerStateCodeNum,
    };
  }

  return {
    userGstin: supplier.gstin.trim().toUpperCase(),
    fromGstin: buyerGstinOrUrp,
    fromTrdName: invoice.partyName.trim() || 'Supplier',
    fromStateCode: buyerStateCodeNum,
    toGstin: supplier.gstin.trim().toUpperCase(),
    toTrdName: supplier.shopName.trim(),
    toStateCode: shopStateCodeNum,
  };
}

export function createDefaultEwayDraft(
  shop: ShopClient,
  invoice: GstInvoice,
  savedShopFromDefaults?: { fromAddr1?: string; fromPlace?: string; fromPincode?: string }
): EwayBillDraft {
  const supplier = resolveSupplierDetails(shop);
  const isPurchase = invoice.category === 'PURCHASE_B2B';
  const isCompositionSupply =
    shop.registrationType === 'COMPOSITION' && !isPurchase;

  const shopPincode =
    savedShopFromDefaults?.fromPincode || extractPincodeFromText(supplier.address);
  const shopAddr = savedShopFromDefaults?.fromAddr1 || supplier.address || '';
  const shopPlace =
    savedShopFromDefaults?.fromPlace ||
    supplier.address.split(',').slice(-2, -1)[0]?.trim() ||
    supplier.stateName ||
    '';

  const partyAddr = (invoice.partyAddress ?? '').trim();
  const partyPincode = extractPincodeFromText(partyAddr);
  const partyPlace =
    partyAddr.split(',').slice(-1)[0]?.replace(/\d{6}/g, '').trim() ||
    invoice.partyStateName ||
    '';

  return {
    invoiceId: invoice.id,
    supplyType: isPurchase ? 'I' : 'O',
    subSupplyType: 1,
    subSupplyDesc: '',
    docType: isCompositionSupply ? 'BIL' : 'INV',
    transactionType: 1,
    fromAddr1: isPurchase ? partyAddr : shopAddr,
    fromPlace: isPurchase ? partyPlace : shopPlace,
    fromPincode: isPurchase ? partyPincode : shopPincode,
    toAddr1: isPurchase ? shopAddr : partyAddr,
    toPlace: isPurchase ? shopPlace : partyPlace,
    toPincode: isPurchase ? shopPincode : partyPincode,
    transMode: '1',
    transDistance: '0',
    transporterName: '',
    transporterId: '',
    transDocNo: '',
    transDocDate: invoice.date || new Date().toISOString().slice(0, 10),
    vehicleNo: '',
    vehicleType: 'R',
    ewayBillNo: '',
    validUpto: '',
    updatedAt: new Date().toISOString(),
  };
}

export function validateEwayBillDraft(
  shop: ShopClient,
  invoice: GstInvoice,
  draft: EwayBillDraft
): EwayValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const supplier = resolveSupplierDetails(shop);

  if (!validateGstin(supplier.gstin)) {
    errors.push('Active shop GSTIN is missing or invalid (required as userGstin).');
  }
  if (!invoice.invoiceNo.trim()) {
    errors.push('Invoice / Document No. is empty.');
  }
  if (!/^\d{6}$/.test(draft.fromPincode.trim())) {
    errors.push('Enter a valid 6-digit From Pincode.');
  }
  if (!/^\d{6}$/.test(draft.toPincode.trim())) {
    errors.push('Enter a valid 6-digit To Pincode.');
  }
  if (!draft.fromPlace.trim()) {
    errors.push('Enter From Place (dispatch town / city).');
  }
  if (!draft.toPlace.trim()) {
    errors.push('Enter To Place (delivery town / city).');
  }

  const distanceNum = Number(draft.transDistance);
  if (!Number.isFinite(distanceNum) || distanceNum < 0 || distanceNum > 4000) {
    errors.push('Distance (km) must be between 0 and 4000.');
  }

  const cleanVeh = normalizeVehicleNo(draft.vehicleNo);
  const cleanTransId = draft.transporterId.trim().toUpperCase();

  if (draft.transMode === '1') {
    if (!cleanVeh && !cleanTransId) {
      errors.push(
        'For Road transport, enter either Vehicle No. (e.g. MZ01AB1234) or a 15-digit Transporter ID.'
      );
    }
    if (cleanVeh && cleanVeh.length < 6) {
      errors.push('Vehicle No. looks too short (example: MZ01AB1234).');
    }
  } else if (!draft.transDocNo.trim()) {
    errors.push(
      'For Rail / Air / Ship transport, Transporter Doc / LR / AWB No. is required.'
    );
  }

  if (cleanTransId && !validateGstin(cleanTransId)) {
    errors.push('Transporter ID must be a valid 15-character GSTIN / TRANSIN.');
  }

  const items = getInvoiceItems(invoice);
  if (items.length === 0) {
    errors.push('Selected invoice has no line items.');
  } else {
    const missingHsn = items.some(
      (item) => (item.hsnSac ?? '').replace(/\D/g, '').length < 2
    );
    if (missingHsn) {
      warnings.push(
        'Some items are missing a numeric HSN code — portal expects 4/6/8-digit numeric HSN.'
      );
    }
  }

  if (draft.subSupplyType === 8 && !draft.subSupplyDesc?.trim()) {
    errors.push('Enter Sub-Supply Description when Sub-Supply Type is "Others".');
  }

  if (invoice.totalAmount < EWAY_THRESHOLD_AMOUNT) {
    warnings.push(
      `Invoice total (₹${formatExactNumberIN(invoice.totalAmount)}) is below ₹50,000 — E-Way Bill is usually optional unless required by state rules.`
    );
  }

  if (distanceNum === 0) {
    warnings.push(
      'Distance is set to 0 km — ewaybillgst.gov.in will auto-calculate distance from the pincodes.'
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

export function buildEwayBillJsonPayload(
  shop: ShopClient,
  invoice: GstInvoice,
  draft: EwayBillDraft
) {
  const parties = resolveParties(shop, invoice, draft);
  const items = getInvoiceItems(invoice);
  const isInterState = parties.fromStateCode !== parties.toStateCode;
  const isCompositionSupply =
    shop.registrationType === 'COMPOSITION' && invoice.category !== 'PURCHASE_B2B';

  const taxSummary = isCompositionSupply
    ? { taxableValue: round2(invoice.taxableValue), cgst: 0, sgst: 0, igst: 0 }
    : {
        taxableValue: round2(invoice.taxableValue),
        cgst: round2(invoice.cgst),
        sgst: round2(invoice.sgst),
        igst: round2(invoice.igst),
      };

  const cleanItemList = items.map((item) => {
    const hsnDigits = (item.hsnSac ?? '').replace(/\D/g, '').slice(0, 8);
    const hsnCode = hsnDigits ? Number(hsnDigits) : 0;

    return {
      productName: (item.description.trim() || 'Goods').slice(0, 50),
      productDesc: (item.description.trim() || 'Goods').slice(0, 100),
      hsnCode,
      quantity: round2(item.quantity > 0 ? item.quantity : 1),
      qtyUnit: mapUnitToEwayUqc(item.unit),
      taxableAmount: round2(item.taxableValue),
      cgstRate: isCompositionSupply || isInterState ? 0 : round2(item.gstRate / 2),
      sgstRate: isCompositionSupply || isInterState ? 0 : round2(item.gstRate / 2),
      igstRate: isCompositionSupply || !isInterState ? 0 : round2(item.gstRate),
      cessRate: 0,
      cessNonadvol: 0,
    };
  });

  const invoiceSubtotal = round2(
    taxSummary.taxableValue +
      taxSummary.cgst +
      taxSummary.sgst +
      taxSummary.igst
  );
  const totInvValue = round2(
    isCompositionSupply ? taxSummary.taxableValue : invoice.totalAmount
  );
  const otherValue = round2(totInvValue - invoiceSubtotal);

  const cleanVeh = normalizeVehicleNo(draft.vehicleNo);
  const cleanTransId = draft.transporterId.trim().toUpperCase();
  const distanceNum = Math.max(0, Math.round(Number(draft.transDistance) || 0));

  return {
    version: '1.0.0524',
    billLists: [
      {
        userGstin: parties.userGstin,
        supplyType: draft.supplyType,
        subSupplyType: draft.subSupplyType,
        ...(draft.subSupplyType === 8 && draft.subSupplyDesc?.trim()
          ? { subSupplyDesc: draft.subSupplyDesc.trim().slice(0, 20) }
          : {}),
        docType: draft.docType,
        docNo: invoice.invoiceNo.trim().slice(0, 16),
        docDate: formatDateToDdMmYyyy(invoice.date),
        fromGstin: parties.fromGstin,
        fromTrdName: parties.fromTrdName.slice(0, 100),
        fromAddr1: draft.fromAddr1.trim().slice(0, 120),
        fromAddr2: '',
        fromPlace: draft.fromPlace.trim().slice(0, 50),
        fromPincode: Number(draft.fromPincode),
        fromStateCode: parties.fromStateCode,
        actualFromStateCode: parties.fromStateCode,
        toGstin: parties.toGstin,
        toTrdName: parties.toTrdName.slice(0, 100),
        toAddr1: draft.toAddr1.trim().slice(0, 120),
        toAddr2: '',
        toPlace: draft.toPlace.trim().slice(0, 50),
        toPincode: Number(draft.toPincode),
        toStateCode: parties.toStateCode,
        actualToStateCode: parties.toStateCode,
        transactionType: draft.transactionType,
        totalValue: taxSummary.taxableValue,
        cgstValue: taxSummary.cgst,
        sgstValue: taxSummary.sgst,
        igstValue: taxSummary.igst,
        cessValue: 0,
        cessNonAdvolValue: 0,
        otherValue,
        totInvValue,
        transMode: draft.transMode,
        transDistance: String(distanceNum),
        transporterName: draft.transporterName.trim().slice(0, 100),
        transporterId: cleanTransId,
        transDocNo: draft.transDocNo.trim().slice(0, 15),
        transDocDate: draft.transDocDate
          ? formatDateToDdMmYyyy(draft.transDocDate)
          : '',
        vehicleNo: cleanVeh,
        vehicleType: draft.vehicleType,
        itemList: cleanItemList,
      },
    ],
  };
}

function sanitizeFilePart(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'EWB';
}

export function downloadEwayBillJson(
  shop: ShopClient,
  invoice: GstInvoice,
  draft: EwayBillDraft
): void {
  const payload = buildEwayBillJsonPayload(shop, invoice, draft);
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `EWayBill_${sanitizeFilePart(invoice.invoiceNo)}_${sanitizeFilePart(invoice.date)}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportEwayBillSummaryPdf(
  shop: ShopClient,
  invoice: GstInvoice,
  draft: EwayBillDraft
): void {
  const parties = resolveParties(shop, invoice, draft);
  const items = getInvoiceItems(invoice);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 14;
  let y = 15;

  const subSupplyList =
    draft.supplyType === 'O'
      ? EWAY_SUB_SUPPLY_OPTIONS_OUTWARD
      : EWAY_SUB_SUPPLY_OPTIONS_INWARD;
  const subSupplyLabel =
    subSupplyList.find((o) => o.value === draft.subSupplyType)?.label ?? 'Supply';
  const docTypeLabel =
    EWAY_DOC_TYPE_OPTIONS.find((o) => o.value === draft.docType)?.label ?? draft.docType;
  const transModeLabel =
    EWAY_TRANS_MODE_OPTIONS.find((o) => o.value === draft.transMode)?.label ?? 'Road';

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text('E-WAY BILL PREPARATION SLIP', pageWidth / 2, y, { align: 'center' });
  y += 5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    'Prepared for upload on ewaybillgst.gov.in (Not an official generated E-Way Bill unless EWB No. is entered)',
    pageWidth / 2,
    y,
    { align: 'center' }
  );
  y += 5;

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 6;

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    styles: { fontSize: 8.8, cellPadding: 2.6, textColor: [15, 23, 42] },
    columnStyles: {
      0: { fontStyle: 'bold', fillColor: [241, 245, 249], cellWidth: 40 },
      1: { cellWidth: 51 },
      2: { fontStyle: 'bold', fillColor: [241, 245, 249], cellWidth: 40 },
      3: { cellWidth: 51 },
    },
    body: [
      ['E-Way Bill No.', draft.ewayBillNo.trim() || 'Pending (Portal)', 'Valid Upto', draft.validUpto.trim() || '-'],
      ['Document Type', docTypeLabel, 'Supply Type', `${draft.supplyType === 'O' ? 'Outward' : 'Inward'} · ${subSupplyLabel}`],
      ['Document No.', invoice.invoiceNo, 'Document Date', formatDateToDdMmYyyy(invoice.date)],
      ['From GSTIN', parties.fromGstin, 'To GSTIN', parties.toGstin],
      ['From Name', parties.fromTrdName, 'To Name', parties.toTrdName],
      ['From Place / PIN', `${draft.fromPlace} - ${draft.fromPincode}`, 'To Place / PIN', `${draft.toPlace} - ${draft.toPincode}`],
      ['From Address', draft.fromAddr1 || '-', 'To Address', draft.toAddr1 || '-'],
    ],
  });

  y =
    ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable
      ?.finalY ?? y + 50) + 6;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('Part-A · Goods / HSN Details', marginX, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 2.4, textColor: [15, 23, 42] },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255] },
    head: [['Sl.', 'Product / Description', 'HSN', 'Qty & UQC', 'Taxable (Rs.)', 'GST %']],
    body: items.map((item, idx) => [
      String(idx + 1),
      item.description.trim() || 'Goods',
      item.hsnSac || '-',
      `${item.quantity} ${mapUnitToEwayUqc(item.unit)}`,
      formatExactNumberIN(item.taxableValue),
      `${item.gstRate}%`,
    ]),
  });

  y =
    ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable
      ?.finalY ?? y + 30) + 6;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('Part-B · Transport Details & Summary', marginX, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    styles: { fontSize: 8.8, cellPadding: 2.6, textColor: [15, 23, 42] },
    columnStyles: {
      0: { fontStyle: 'bold', fillColor: [241, 245, 249], cellWidth: 42 },
      1: { cellWidth: 49 },
      2: { fontStyle: 'bold', fillColor: [241, 245, 249], cellWidth: 42 },
      3: { cellWidth: 49 },
    },
    body: [
      ['Transport Mode', transModeLabel, 'Distance (km)', draft.transDistance || '0'],
      ['Vehicle No.', normalizeVehicleNo(draft.vehicleNo) || '-', 'Vehicle Type', draft.vehicleType === 'O' ? 'ODC' : 'Regular'],
      ['Transporter ID', draft.transporterId.trim().toUpperCase() || '-', 'Transporter Name', draft.transporterName || '-'],
      ['Trans Doc / LR No.', draft.transDocNo || '-', 'Trans Doc Date', draft.transDocDate ? formatDateToDdMmYyyy(draft.transDocDate) : '-'],
      ['Taxable Value', `Rs. ${formatExactNumberIN(invoice.taxableValue)}`, 'CGST / SGST / IGST', `Rs. ${formatExactNumberIN(invoice.cgst + invoice.sgst + invoice.igst)}`],
      ['Total Invoice Value', `Rs. ${formatExactNumberIN(invoice.totalAmount)}`, 'JSON Schema', 'NIC v1.0.0524'],
    ],
  });

  doc.save(`EWayBill_Slip_${sanitizeFilePart(invoice.invoiceNo)}.pdf`);
}
