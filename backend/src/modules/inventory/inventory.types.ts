import { Prisma, StockMovementType } from '@prisma/client';

export type PrismaTx = Prisma.TransactionClient;

export const ZERO_DEC = new Prisma.Decimal(0);

export interface PurchaseReceiptLineView {
  id: string;
  receiptCode: string;
  receiptDate: string;
  materialId: number;
  materialCode: string;
  materialName: string;
  unit: string;
  qty: string;
  unitPrice: string;
  lineTotal: string;
  note: string | null;
}

export interface PurchaseReceiptGroupView {
  receiptCode: string;
  receiptDate: string;
  supplierId: number;
  supplierCode: string;
  supplierName: string;
  createdBy: number;
  createdByName: string;
  createdAt: string;
  totalAmount: string;
  lineCount: number;
  lines: PurchaseReceiptLineView[];
}

export interface StocktakeSheetRow {
  targetType: 'product' | 'material';
  targetId: number;
  code: string;
  name: string;
  unit: string;
  categoryOrSupplierName: string;
  minOrSafetyStock: string;
  systemStock: string;
  yesterdayStock?: string;
  todayProducedQty?: string;
  todayPxkQty?: string;
  instantStock?: string;
}

export interface InventoryReportRow {
  targetType: 'product' | 'material';
  id: number;
  code: string;
  name: string;
  unit: string;
  minStock: string;
  openingStock: string;
  importQty: string;
  productionQty: string;
  exportDeliveryQty: string;
  wasteLossQty: string;
  adjustmentQty: string;
  closingStock: string;
  isBelowMinStock: boolean;
}

export function resolveSignedQty(
  movementType: StockMovementType,
  rawQty: Prisma.Decimal,
): Prisma.Decimal {
  switch (movementType) {
    case StockMovementType.import:
    case StockMovementType.production_in:
      return rawQty.abs();
    case StockMovementType.production_out:
    case StockMovementType.export_delivery:
    case StockMovementType.waste_loss:
      return rawQty.abs().neg();
    case StockMovementType.adjustment:
      return rawQty;
  }
}
