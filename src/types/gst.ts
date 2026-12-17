export interface IndianState {
  code: string;
  name: string;
}

export type GstRate = number;

export const DEFAULT_GST_RATES: number[] = [0, 5, 12, 18, 28, 40];

export type EntryCategory = 'SALES_B2B' | 'SALES_B2C' | 'PURCHASE_B2B';

export type InvoiceDocumentType = 'INVOICE' | 'CREDIT_NOTE' | 'DEBIT_NOTE';

export type GstRegistrationType = 'REGULAR' | 'COMPOSITION' | 'GOVT_TDS';

export type BusinessMode = 'GENERAL' | 'ARMS_DEALER' | 'PHARMACY';

export interface ShopClient {
  id: string;
  shopName: string;
  gstin: string;
  ownerName: string;
  stateCode: string;
  stateName: string;
  address: string;
  phone: string;
  monthlyFee: number;
  registrationType: GstRegistrationType;
  businessMode?: BusinessMode;
  armsLicenseNumber?: string;
  ndalAlisDealerId?: string;
  drugLicenseNumber?: string;
  gstPortalUsername?: string;
  gstPortalPassword?: string;
  createdAt: string;
}

export interface PharmacyStockItem {
  id: string;
  shopId: string;
  itemName: string;
  batchNo: string;
  expiryDate: string; // YYYY-MM (normalized) or MM/YYYY / date text
  hsnSac: string;
  gstRate: GstRate;
  unit: string;
  rateInclGst: number;
  stockQty: number;
  reorderLevel?: number;
  updatedByUid: string;
  createdAt: string;
  updatedAt: string;
}

export type Cmp08Quarter = 'Q1' | 'Q2' | 'Q3' | 'Q4';

export interface Cmp08Summary {
  fiscalYearLabel: string;
  fiscalYearStart: number;
  quarter: Cmp08Quarter;
  quarterLabel: string;
  months: string[];
  salesInvoices: GstInvoice[];
  purchaseInvoices: GstInvoice[];
  totalTurnover: number;
  itcEligible: number;
  cgstPayable: number;
  sgstPayable: number;
  igstPayable: number;
  totalTaxPayable: number;
}

export interface Gstr7BillRow {
  invoice: GstInvoice;
  isValidGstin: boolean;
  tdsEligible: boolean;
  autoAboveThreshold: boolean;
  taxableValue: number;
  igstTds: number;
  cgstTds: number;
  sgstTds: number;
  totalTds: number;
}

export interface Gstr7DeducteeRow {
  partyGstin: string;
  partyName: string;
  partyStateCode: string;
  partyStateName: string;
  billCount: number;
  taxableValue: number;
  igstTds: number;
  cgstTds: number;
  sgstTds: number;
  totalTds: number;
}

export interface Gstr7MonthlySummary {
  month: string;
  allPurchases: GstInvoice[];
  billRows: Gstr7BillRow[];
  eligibleCount: number;
  excludedCount: number;
  deducteeRows: Gstr7DeducteeRow[];
  totalPurchaseTaxable: number;
  totalPurchaseInvoiceAmount: number;
  eligibleTaxable: number;
  igstTds: number;
  cgstTds: number;
  sgstTds: number;
  totalTds: number;
  isNilReturn: boolean;
}

export interface FirmSettings {
  firmName: string;
  address: string;
  phone: string;
  upiId: string;
  qrCodeDataUrl: string;
}

export interface HsnRateOverride {
  hsnSac: string;
  gstRate: number;
  note?: string;
  updatedAt: string;
}

export interface GstTaxConfig {
  activeRates: number[];
  hsnOverrides: HsnRateOverride[];
  updatedAt?: string;
}

export const DEFAULT_GST_TAX_CONFIG: GstTaxConfig = {
  activeRates: [...DEFAULT_GST_RATES],
  hsnOverrides: [],
};

export type FilingStatus = 'Pending' | 'Filed';
export type FeePaymentStatus = 'Paid' | 'Unpaid';
export type PortalFilingStage = 'PENDING' | 'GSTR1_FILED' | 'GSTR3B_PAID_FILED';

export interface ClientMonthlyFeeRecord {
  id: string;
  shopId: string;
  month: string; // YYYY-MM or YYYY-Q#
  gstr1Status: FilingStatus;
  gstr3bStatus: FilingStatus;
  portalStage?: PortalFilingStage;
  arn?: string;
  feeAmount?: number;
  paymentStatus: FeePaymentStatus;
  paidDate?: string;
  tdsCgst?: number;
  tdsSgst?: number;
}

export interface InvoiceLineItem {
  id: string;
  description: string;
  hsnSac: string;
  quantity: number;
  unit: string;
  mrp?: number;
  ratePerUnit: number;
  taxableValue: number;
  gstRate: GstRate;
  boreCaliber?: string;
  weaponSerialNo?: string;
  batchNo?: string;
  expiryDate?: string;
  stockId?: string;
}

export interface ArmsBuyerDetails {
  armsLicenseNo?: string;
  uin?: string;
  licenseValidUpto?: string;
  idProofType?: string;
  idProofNumber?: string;
  nocPermitNo?: string;
}

export interface InvoiceTaxSlab {
  id: string;
  gstRate: GstRate;
  hsnCode: string;
  description?: string;
  quantity?: number;
  unit?: string;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalTax: number;
  totalAmount: number;
}

export interface ShopClientGrant {
  id: string;
  shopId: string;
  shopName: string;
  email: string;
  active: boolean;
  grantedBy: string;
  createdAt: string;
  updatedAt: string;
}

export type AccessRequestStatus = 'PENDING' | 'APPROVED' | 'DISMISSED';

export interface ClientAccessRequest {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  shopNote: string;
  status: AccessRequestStatus;
  assignedShopId?: string;
  assignedShopName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ClientOfflineExportPayload {
  app: 'K9 GST Desk';
  kind: 'CLIENT_OFFLINE_INVOICES';
  version: number;
  exportedAt: string;
  clientEmail: string;
  shop: ShopClient;
  invoices: GstInvoice[];
}

export interface GstInvoice {
  id: string;
  shopId: string;
  category: EntryCategory;
  documentType?: InvoiceDocumentType;
  originalInvoiceNo?: string;
  originalInvoiceDate?: string; // YYYY-MM-DD
  noteReason?: string;
  isReverseCharge?: boolean;
  invoiceNo: string;
  date: string; // YYYY-MM-DD
  partyName: string;
  partyGstin: string;
  partyAddress?: string;
  partyPhone?: string;
  partyStateCode: string;
  partyStateName: string;
  hsnCode: string;
  description: string;
  taxableValue: number;
  gstRate: GstRate;
  isInterState: boolean;
  cgst: number;
  sgst: number;
  igst: number;
  totalTax: number;
  totalAmount: number;
  taxSlabs?: InvoiceTaxSlab[];
  lineItems?: InvoiceLineItem[];
  armsBuyerDetails?: ArmsBuyerDetails;
  notes?: string;
  tdsApplicable?: boolean;
  source?: 'CONSULTANT' | 'CLIENT';
  createdByUid?: string;
  createdByEmail?: string;
  pendingOfflineSync?: boolean;
  createdAt: string;
}

export interface GstChallanCredit {
  id: string;
  shopId: string;
  challanNo: string;
  date: string; // YYYY-MM-DD
  partyOrBank: string;
  igst: number;
  cgst: number;
  sgst: number;
  totalAmount: number;
  notes?: string;
  createdAt: string;
}

export type SmartImportMode = 'PURCHASE' | 'SALES' | 'AUTO';

export type AiExtractorModelOption =
  | 'auto'
  | 'gemini-3.1-flash-lite'
  | 'gemini-4-hydrogen';

export type SmartImportDocType =
  | 'PURCHASE_INVOICE'
  | 'CHALLAN_CREDIT'
  | 'SALES_B2B'
  | 'SALES_B2C';

export interface SmartImportRow {
  id: string;
  sourceFile: string;
  sourceKind: 'EXCEL_CSV' | 'AI_PDF_IMAGE';
  selected: boolean;
  documentType: SmartImportDocType;
  referenceNumber: string;
  date: string; // YYYY-MM-DD
  partyName: string;
  partyGstin: string;
  stateCode: string;
  stateName: string;
  hsnCode: string;
  description: string;
  taxableValue: number;
  gstRate: GstRate;
  igst: number;
  cgst: number;
  sgst: number;
  totalAmount: number;
  taxSlabs?: InvoiceTaxSlab[];
  flagReason?: string;
}

export interface TaxBucket {
  taxableValue: number;
  igst: number;
  cgst: number;
  sgst: number;
  totalTax: number;
  totalAmount: number;
}

export interface Gstr1B2cRow {
  stateCode: string;
  stateName: string;
  supplyType: 'Intra-State' | 'Inter-State';
  gstRate: GstRate;
  taxableValue: number;
  igst: number;
  cgst: number;
  sgst: number;
  totalTax: number;
  totalAmount: number;
  invoiceCount: number;
}

export interface HsnSummaryRow {
  hsnCode: string;
  description: string;
  uqc: string;
  totalQty: number;
  gstRate: GstRate;
  taxableValue: number;
  igst: number;
  cgst: number;
  sgst: number;
  totalTax: number;
  totalAmount: number;
}

export interface Rule88aSettlement {
  outputIgst: number;
  outputCgst: number;
  outputSgst: number;
  outputTotal: number;
  itcIgst: number;
  itcCgst: number;
  itcSgst: number;
  itcTotal: number;
  paidIgstWithIgst: number;
  paidCgstWithIgst: number;
  paidSgstWithIgst: number;
  paidCgstWithCgst: number;
  paidIgstWithCgst: number;
  paidSgstWithSgst: number;
  paidIgstWithSgst: number;
  totalPaidThroughItc: {
    igst: number;
    cgst: number;
    sgst: number;
    total: number;
  };
  netCashPayable: {
    igst: number;
    cgst: number;
    sgst: number;
    total: number;
  };
  regularNetCashPayable: {
    igst: number;
    cgst: number;
    sgst: number;
    total: number;
  };
  rcmCashPayable: {
    igst: number;
    cgst: number;
    sgst: number;
    total: number;
  };
  excessItcCarriedForward: {
    igst: number;
    cgst: number;
    sgst: number;
    total: number;
  };
}

export interface MonthlyReturnsSummary {
  month: string;
  salesB2B: GstInvoice[];
  salesB2C: GstInvoice[];
  purchasesB2B: GstInvoice[];
  gstr1: {
    b2bInvoices: GstInvoice[];
    b2bTotals: TaxBucket;
    b2cLarge: GstInvoice[];
    b2cLargeTotals: TaxBucket;
    b2cOthersRows: Gstr1B2cRow[];
    b2cTotals: TaxBucket;
    cdnrNotes: GstInvoice[];
    cdnrTotals: TaxBucket;
    cdnurNotes: GstInvoice[];
    cdnurTotals: TaxBucket;
    hsnRows: HsnSummaryRow[];
    overallOutwardTotals: TaxBucket;
  };
  gstr3b: {
    table31a: TaxBucket;
    table31d: TaxBucket;
    outwardRcm: TaxBucket;
    table32Rows: {
      stateCode: string;
      stateName: string;
      taxableValue: number;
      igst: number;
    }[];
    table4Itc: TaxBucket;
    table4ItcRcm: TaxBucket;
    table4ItcOther: TaxBucket;
    settlement: Rule88aSettlement;
  };
}

export interface TaxDeskBackupPayload {
  app: 'K9 GST Desk' | 'TaxDesk GST';
  version: number;
  exportedAt: string;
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

