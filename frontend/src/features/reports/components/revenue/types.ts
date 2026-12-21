import { SharedApprovedOrderRecord } from '../../../../lib/kitchenProductionStore';

export type WeekTabKey =
  | 'w_minus_4'
  | 'w_minus_3'
  | 'w_minus_2'
  | 'w_minus_1'
  | 'w_current'
  | 'w_next';

export type PaymentStatus = 'paid' | 'partial' | 'unpaid';

export interface AggregatedProductLine {
  sku: string;
  name: string;
  category: string;
  unit: string;
  qtyDelivered: number;
  qtyReturned: number;
  netQty: number;
  avgPrice: number;
  minPrice: number;
  maxPrice: number;
  hasMultiplePrices: boolean;
  totalBeforeVat: number;
  vatRate: number;
  totalVat: number;
  totalAfterVat: number;
}

export interface DailyOrderGroup {
  dateStr: string;
  timestamp: number;
  orders: SharedApprovedOrderRecord[];
  products: AggregatedProductLine[];
  totalBeforeVat: number;
  totalVat: number;
  totalAfterVat: number;
  isAllPaid: boolean;
}

export interface LocationRevenueGroup {
  locationName: string;
  customerName: string;
  orders: SharedApprovedOrderRecord[];
  dailyGroups: DailyOrderGroup[];
  summaryProducts: AggregatedProductLine[];
  avgVatRate: number;
  totalBeforeVat: number;
  totalVat: number;
  totalAfterVat: number;
  paidAmount: number;
  unpaidAmount: number;
  priorDebtPaidExtra: number;
  paymentStatus: PaymentStatus;
  isAllPaid: boolean;
  notes: string;
}

export interface CustomerRevenueGroup {
  customerName: string;
  orders: SharedApprovedOrderRecord[];
  locationGroups: LocationRevenueGroup[];
  dailyGroups: DailyOrderGroup[];
  summaryProducts: AggregatedProductLine[];
  totalBeforeVat: number;
  totalVat: number;
  totalAfterVat: number;
  paidAmount: number;
  unpaidAmount: number;
  priorDebtPaidExtra: number;
  receiptCount: number;
  paymentStatus: PaymentStatus;
  isAllPaid: boolean;
}
