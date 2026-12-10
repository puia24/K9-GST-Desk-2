import * as XLSX from 'xlsx';
import { roundFigureValue } from '../data/indianStates';
import {
  ClientOfflineExportPayload,
  GstInvoice,
  ShopClient,
} from '../types/gst';
import { formatInvoiceRatesSummary } from './gstCalculations';

export function buildClientOfflinePayload(
  clientEmail: string,
  shop: ShopClient,
  invoices: GstInvoice[]
): ClientOfflineExportPayload {
  return {
    app: 'K9 GST Desk',
    kind: 'CLIENT_OFFLINE_INVOICES',
    version: 1,
    exportedAt: new Date().toISOString(),
    clientEmail,
    shop,
    invoices,
  };
}

export function downloadClientOfflineJson(
  clientEmail: string,
  shop: ShopClient,
  invoices: GstInvoice[]
): void {
  const payload = buildClientOfflinePayload(clientEmail, shop, invoices);
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const safeShop = shop.shopName
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  const stamp = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `K9_Client_Invoices_${safeShop || shop.id}_${stamp}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function downloadClientOfflineExcel(
  shop: ShopClient,
  invoices: GstInvoice[]
): void {
  const isArmsShop =
    shop.businessMode === 'ARMS_DEALER' ||
    invoices.some(
      (inv) =>
        Boolean(inv.armsBuyerDetails) ||
        inv.lineItems?.some((li) => Boolean(li.weaponSerialNo || li.boreCaliber))
    );

  const rows = invoices.map((inv) => {
    const baseRow: Record<string, string | number> = {
      Date: inv.date,
      'Invoice No': inv.invoiceNo,
      Category: inv.category,
      'Party / Customer Name': inv.partyName,
      'Party GSTIN': inv.partyGstin || 'Unregistered',
      'Place of Supply': `${inv.partyStateCode}-${inv.partyStateName}`,
      HSN: inv.hsnCode,
      Description: inv.description,
    };

    if (isArmsShop) {
      const bores = (inv.lineItems ?? [])
        .map((li) => li.boreCaliber)
        .filter(Boolean)
        .join(', ');
      const serials = (inv.lineItems ?? [])
        .map((li) => li.weaponSerialNo)
        .filter(Boolean)
        .join(', ');
      baseRow['Buyer Phone'] = inv.partyPhone ?? '';
      baseRow['Arms License No'] = inv.armsBuyerDetails?.armsLicenseNo ?? '';
      baseRow['Buyer UIN'] = inv.armsBuyerDetails?.uin ?? '';
      baseRow['License Valid Upto'] = inv.armsBuyerDetails?.licenseValidUpto ?? '';
      baseRow['ID Proof'] = inv.armsBuyerDetails?.idProofNumber
        ? `${inv.armsBuyerDetails.idProofType || 'ID'}: ${inv.armsBuyerDetails.idProofNumber}`
        : '';
      baseRow['NOC / Permit No'] = inv.armsBuyerDetails?.nocPermitNo ?? '';
      baseRow['Bore / Caliber'] = bores;
      baseRow['Weapon Serial Nos'] = serials;
    }

    return {
      ...baseRow,
      'Taxable Value': roundFigureValue(inv.taxableValue),
      'GST Rate': formatInvoiceRatesSummary(inv),
      CGST: roundFigureValue(inv.cgst),
      SGST: roundFigureValue(inv.sgst),
      IGST: roundFigureValue(inv.igst),
      'Total Tax': roundFigureValue(inv.totalTax),
      'Total Amount': roundFigureValue(inv.totalAmount),
      'Sync Status': inv.pendingOfflineSync ? 'Offline Pending' : 'Synced to Cloud',
    };
  });

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'Client Sales Invoices');
  const safeShop = shop.shopName
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  const stamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `K9_Client_Invoices_${safeShop || shop.id}_${stamp}.xlsx`);
}

export function parseClientOfflineJsonText(
  rawText: string
): ClientOfflineExportPayload | null {
  try {
    const parsed = JSON.parse(rawText) as Partial<ClientOfflineExportPayload>;
    if (
      !parsed ||
      parsed.app !== 'K9 GST Desk' ||
      parsed.kind !== 'CLIENT_OFFLINE_INVOICES' ||
      !parsed.shop ||
      !Array.isArray(parsed.invoices)
    ) {
      return null;
    }
    return parsed as ClientOfflineExportPayload;
  } catch {
    return null;
  }
}
