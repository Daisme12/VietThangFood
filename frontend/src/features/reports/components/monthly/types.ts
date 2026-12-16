export interface ShipperTripDetail {
  id: string;
  code: string;
  dateStr: string;
  locationName: string;
  deliveredQty: number;
  feeType: 'fixed' | 'per_qty';
  unitRate: number;
  amount: number;
}

export interface ShipperProductSummary {
  key: string;
  sku: string;
  productName: string;
  unit: string;
  totalQty: number;
  unitFee: number;
  totalAmount: number;
}

export interface ShipperSalaryGroup {
  key: string;
  shipperName: string;
  feeType: 'fixed' | 'per_qty';
  unitFee: number;
  tripCount: number;
  totalQty: number;
  totalSalary: number;
  trips: ShipperTripDetail[];
  productBreakdown: ShipperProductSummary[];
}

export interface UnpaidCustomerSummary {
  customerId: number | null;
  customerName: string;
  locations: string[];
  orderCount: number;
  openingDebt: number;
  priorCarryDebt: number;
  baseDebt: number;
  totalBilled: number;
  totalPaid: number;
  totalUnpaid: number;
  orders: Array<{
    id: string;
    code: string;
    dateStr: string;
    isoDate: string;
    locationId: number | null;
    locationName: string;
    amount: number;
  }>;
}

export interface LocationBreakdownRow {
  locationId: number | null;
  locationName: string;
  orderCount: number;
  totalBilled: number;
  locationReceipts: number;
}

export interface CustomerLocationBreakdown {
  rows: LocationBreakdownRow[];
  totalBilledInRange: number;
  totalReceiptsInRange: number;
  generalReceiptsInRange: number;
}
