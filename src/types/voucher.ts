export interface VoucherItem {
  id: string;
  description: string;
  rate: number;
  quantity: number;
}

export interface VoucherRecord {
  id: string;
  date: string; // YYYY-MM-DD
  items: VoucherItem[];
  note: string;
  totalAmount: number;
  createdAt: string;
  updatedAt: string;
}
