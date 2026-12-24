export type EwaySupplyType = 'O' | 'I'; // O = Outward, I = Inward

export type EwayDocType = 'INV' | 'BIL' | 'CHL' | 'OTH';

export type EwayTransportMode = '1' | '2' | '3' | '4'; // 1=Road, 2=Rail, 3=Air, 4=Ship

export type EwayVehicleType = 'R' | 'O'; // R=Regular, O=ODC

export type EwayTransactionType = 1 | 2 | 3 | 4;
// 1=Regular, 2=Bill To-Ship To, 3=Bill From-Dispatch From, 4=Combination

export interface EwayBillDraft {
  invoiceId: string;
  supplyType: EwaySupplyType;
  subSupplyType: number;
  subSupplyDesc?: string;
  docType: EwayDocType;
  transactionType: EwayTransactionType;
  fromAddr1: string;
  fromPlace: string;
  fromPincode: string;
  toAddr1: string;
  toPlace: string;
  toPincode: string;
  transMode: EwayTransportMode;
  transDistance: string; // "0" lets portal auto-calculate from pincodes
  transporterName: string;
  transporterId: string;
  transDocNo: string;
  transDocDate: string; // YYYY-MM-DD
  vehicleNo: string;
  vehicleType: EwayVehicleType;
  // Optional post-generation tracking fields
  ewayBillNo: string;
  validUpto: string;
  updatedAt: string;
}

export interface EwayValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

export const EWAY_SUB_SUPPLY_OPTIONS_OUTWARD: { value: number; label: string }[] = [
  { value: 1, label: 'Supply' },
  { value: 3, label: 'Export' },
  { value: 4, label: 'Job Work' },
  { value: 5, label: 'For Own Use' },
  { value: 9, label: 'SKD / CKD / Lots' },
  { value: 10, label: 'Line Sales' },
  { value: 11, label: 'Recipient Not Known' },
  { value: 12, label: 'Exhibition or Fairs' },
  { value: 8, label: 'Others' },
];

export const EWAY_SUB_SUPPLY_OPTIONS_INWARD: { value: number; label: string }[] = [
  { value: 1, label: 'Supply' },
  { value: 2, label: 'Import' },
  { value: 5, label: 'For Own Use' },
  { value: 6, label: 'Job Work Returns' },
  { value: 7, label: 'Sales Return' },
  { value: 9, label: 'SKD / CKD / Lots' },
  { value: 12, label: 'Exhibition or Fairs' },
  { value: 8, label: 'Others' },
];

export const EWAY_TRANS_MODE_OPTIONS: { value: EwayTransportMode; label: string }[] = [
  { value: '1', label: 'Road' },
  { value: '2', label: 'Rail' },
  { value: '3', label: 'Air' },
  { value: '4', label: 'Ship' },
];

export const EWAY_DOC_TYPE_OPTIONS: { value: EwayDocType; label: string }[] = [
  { value: 'INV', label: 'Tax Invoice (INV)' },
  { value: 'BIL', label: 'Bill of Supply (BIL)' },
  { value: 'CHL', label: 'Delivery Challan (CHL)' },
  { value: 'OTH', label: 'Others (OTH)' },
];

export const EWAY_TRANSACTION_TYPE_OPTIONS: {
  value: EwayTransactionType;
  label: string;
}[] = [
  { value: 1, label: 'Regular' },
  { value: 2, label: 'Bill To - Ship To' },
  { value: 3, label: 'Bill From - Dispatch From' },
  { value: 4, label: 'Combination of 2 and 3' },
];
