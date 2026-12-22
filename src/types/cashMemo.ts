export interface CashMemoDealerDetails {
  name: string;
  tagline?: string;
  address: string;
  phone: string;
  email?: string;
}

export interface CashMemoCustomerDetails {
  name: string;
  address: string;
  phone: string;
}

export interface CashMemoItem {
  id: string;
  description: string;
  rate: number;
  quantity: number;
}

export interface CashMemoRecord {
  id: string;
  memoNo: string;
  date: string; // YYYY-MM-DD
  dealer: CashMemoDealerDetails;
  customer: CashMemoCustomerDetails;
  items: CashMemoItem[];
  note: string;
  totalAmount: number;
  createdAt: string;
  updatedAt: string;
}
