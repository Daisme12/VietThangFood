import {
  ApproveOrderResponse,
  BulkApproveGreenYellowResponse,
  PendingOrderForApproval,
} from '../features/orders/types/order-approval.types';
import {
  CreatePurchaseReceiptPayload,
  DailyStocktakeSheetData,
  InventoryCatalogsData,
  InventoryMovementReportData,
  InventoryOverviewData,
  PurchaseReceiptGroup,
  RecordWasteLossPayload,
  RecordWasteLossResponse,
  SubmitDailyStocktakePayload,
  SubmitDailyStocktakeResponse,
  WasteLossLogItem,
} from '../features/inventory/types/inventory.types';
import {
  CustomerDebtReportResponse,
  ReportFilterCatalogs,
  RevenueBreakdownRow,
  RevenueDimension,
  RevenueReportResponse,
} from '../features/reports/types/reports.types';
import {
  MASTER_KEYS,
  MasterCategory,
  MasterCustomer,
  MasterLocation,
  MasterMaterial,
  MasterProduct,
  MasterSupplier,
  readMasterList,
} from './masterDataStore';

const state: {
  orders: PendingOrderForApproval[];
  purchases: PurchaseReceiptGroup[];
  wasteLogs: WasteLossLogItem[];
  materialPhysicalStock: Record<number, number>;
  productPhysicalStock: Record<number, number>;
  materialAdjustments: Record<number, number>;
  productAdjustments: Record<number, number>;
} = {
  orders: [],
  purchases: [],
  wasteLogs: [],
  materialPhysicalStock: {},
  productPhysicalStock: {},
  materialAdjustments: {},
  productAdjustments: {},
};

function toNumericId(rawId: string, fallbackIndex: number): number {
  const num = Number(rawId);
  if (!Number.isNaN(num) && num > 0) return num;
  let hash = 0;
  for (let i = 0; i < rawId.length; i++) {
    hash = (hash * 31 + rawId.charCodeAt(i)) % 1000000;
  }
  return hash > 0 ? hash : fallbackIndex + 1;
}

function getDynamicCatalogs(): InventoryCatalogsData {
  const suppliers = readMasterList<MasterSupplier>(MASTER_KEYS.suppliers);
  const materials = readMasterList<MasterMaterial>(MASTER_KEYS.materials);
  const products = readMasterList<MasterProduct>(MASTER_KEYS.products);
  const categories = readMasterList<MasterCategory>(MASTER_KEYS.categories);

  const supMap = new Map(suppliers.map((s, idx) => [s.id, { numId: toNumericId(s.id, idx), name: s.name }]));
  const catMap = new Map(categories.map((c) => [c.id, c.name]));

  return {
    suppliers: suppliers.map((s, idx) => ({
      id: toNumericId(s.id, idx),
      code: s.code,
      name: s.name,
      phone: s.phone || null,
    })),
    materials: materials.map((m, idx) => {
      const sup = supMap.get(m.supplierId);
      return {
        id: toNumericId(m.id, idx),
        code: m.code,
        name: m.name,
        unit: m.unit,
        minStock: Number(m.minStock ?? 0).toFixed(3),
        supplierId: sup?.numId ?? null,
        supplierName: sup?.name ?? null,
      };
    }),
    products: products.map((p, idx) => ({
      id: toNumericId(p.id, idx + 100),
      code: p.code,
      name: p.name,
      unit: p.unit,
      packageSpec: null,
      safetyStock: Number(p.safetyStock ?? 0).toFixed(3),
      categoryName: catMap.get(p.categoryId) ?? '',
    })),
  };
}

export const mockErpStore = {
  getPendingOrders(): PendingOrderForApproval[] {
    return [...state.orders];
  },

  approveSingleOrder(orderId: number): ApproveOrderResponse {
    const idx = state.orders.findIndex((o) => Number(o.id) === orderId);
    const target = state.orders[idx];
    if (idx !== -1) {
      state.orders.splice(idx, 1);
    }
    return {
      orderId: String(orderId),
      orderCode: target?.code ?? `DH-${orderId}`,
      previousStatus: target?.status ?? 'pending',
      status: 'approved',
      checkLevel: target?.checkLevel ?? 'green',
      approvedBy: 1,
      evaluatedAt: new Date().toISOString(),
      itemAllocations: [],
      materialShortages: [],
      message: 'Đã duyệt đơn hàng thành công.',
    };
  },

  approveBulkGreenYellow(orderIds: number[]): BulkApproveGreenYellowResponse {
    const approvedOrders: ApproveOrderResponse[] = [];
    for (const id of orderIds) {
      approvedOrders.push(this.approveSingleOrder(id));
    }
    return { approvedOrders, blockedOrders: [] };
  },

  getCatalogs(): InventoryCatalogsData {
    return getDynamicCatalogs();
  },

  getOverview(): InventoryOverviewData {
    const catalogs = getDynamicCatalogs();
    return {
      products: catalogs.products.map((p) => {
        const physical = state.productPhysicalStock[p.id] ?? 0;
        const reserved = 0;
        const available = Math.max(0, physical - reserved);
        return {
          productId: p.id,
          code: p.code,
          name: p.name,
          unit: p.unit,
          safetyStock: p.safetyStock,
          physicalQty: physical.toFixed(3),
          reservedQty: reserved.toFixed(3),
          availableQty: available.toFixed(3),
          isBelowSafetyStock: available < Number(p.safetyStock),
        };
      }),
      materials: catalogs.materials.map((m) => {
        const physical = state.materialPhysicalStock[m.id] ?? 0;
        const reserved = 0;
        const available = Math.max(0, physical - reserved);
        return {
          materialId: m.id,
          code: m.code,
          name: m.name,
          unit: m.unit,
          minStock: m.minStock,
          physicalQty: physical.toFixed(3),
          reservedQty: reserved.toFixed(3),
          availableQty: available.toFixed(3),
          isBelowMinStock: available < Number(m.minStock),
        };
      }),
    };
  },

  getPurchases(): PurchaseReceiptGroup[] {
    return [...state.purchases];
  },

  createPurchase(payload: CreatePurchaseReceiptPayload): PurchaseReceiptGroup {
    const catalogs = getDynamicCatalogs();
    const supplier = catalogs.suppliers.find((s) => s.id === payload.supplierId) ?? {
      id: payload.supplierId,
      code: '',
      name: '',
      phone: null,
    };
    const code =
      payload.receiptCode?.trim() ||
      `PN-${payload.receiptDate.replace(/-/g, '')}-${String(state.purchases.length + 1).padStart(2, '0')}`;

    let total = 0;
    const lines = payload.items.map((item, idx) => {
      const mat = catalogs.materials.find((m) => m.id === item.materialId) ?? {
        id: item.materialId,
        code: '',
        name: '',
        unit: '',
      };
      const qtyNum = Number(item.qty) || 0;
      const priceNum = Number(item.unitPrice) || 0;
      const vatRateNum = Number((item as any).vatRate) || 0;
      const lineTotal = qtyNum * priceNum * (1 + vatRateNum / 100);
      total += lineTotal;

      state.materialPhysicalStock[mat.id] =
        (state.materialPhysicalStock[mat.id] ?? 0) + qtyNum;

      return {
        id: `${Date.now()}-${idx}`,
        receiptCode: code,
        receiptDate: payload.receiptDate,
        materialId: mat.id,
        materialCode: mat.code,
        materialName: mat.name,
        unit: mat.unit,
        qty: qtyNum.toFixed(3),
        unitPrice: priceNum.toFixed(2),
        vatRate: String(vatRateNum),
        lineTotal: lineTotal.toFixed(2),
        note: item.note ?? payload.note ?? null,
      };
    });

    const createdGroup: PurchaseReceiptGroup = {
      receiptCode: code,
      receiptDate: payload.receiptDate,
      supplierId: supplier.id,
      supplierCode: supplier.code,
      supplierName: supplier.name,
      createdBy: 1,
      createdByName: '',
      createdAt: new Date().toISOString(),
      totalAmount: total.toFixed(2),
      lineCount: lines.length,
      lines,
    };

    state.purchases.unshift(createdGroup);
    return createdGroup;
  },

  deletePurchase(receiptCode: string): boolean {
    const idx = state.purchases.findIndex((p) => p.receiptCode === receiptCode);
    if (idx !== -1) {
      state.purchases.splice(idx, 1);
      return true;
    }
    return false;
  },

  updatePurchase(receiptCode: string, payload: CreatePurchaseReceiptPayload): PurchaseReceiptGroup {
    const catalogs = getDynamicCatalogs();
    const idx = state.purchases.findIndex((p) => p.receiptCode === receiptCode);
    const supplier = catalogs.suppliers.find((s) => s.id === payload.supplierId) ?? {
      id: payload.supplierId,
      code: '',
      name: '',
      phone: null,
    };

    let total = 0;
    const lines = payload.items.map((item, lineIdx) => {
      const mat = catalogs.materials.find((m) => m.id === item.materialId) ?? {
        id: item.materialId,
        code: '',
        name: '',
        unit: '',
      };
      const qtyNum = Number(item.qty) || 0;
      const priceNum = Number(item.unitPrice) || 0;
      const vatRateNum = Number((item as any).vatRate) || 0;
      const lineTotal = qtyNum * priceNum * (1 + vatRateNum / 100);
      total += lineTotal;

      return {
        id: `${Date.now()}-${lineIdx}`,
        receiptCode,
        receiptDate: payload.receiptDate,
        materialId: mat.id,
        materialCode: mat.code,
        materialName: mat.name,
        unit: mat.unit,
        qty: qtyNum.toFixed(3),
        unitPrice: priceNum.toFixed(2),
        vatRate: String(vatRateNum),
        lineTotal: lineTotal.toFixed(2),
        note: item.note ?? payload.note ?? null,
      };
    });

    const updated: PurchaseReceiptGroup = {
      ...(state.purchases[idx] || {}),
      receiptCode,
      receiptDate: payload.receiptDate,
      supplierId: supplier.id,
      supplierCode: supplier.code,
      supplierName: supplier.name,
      createdBy: 1,
      createdByName: '',
      createdAt: state.purchases[idx]?.createdAt || new Date().toISOString(),
      totalAmount: total.toFixed(2),
      lineCount: lines.length,
      lines,
    };

    if (idx !== -1) {
      state.purchases[idx] = updated;
    } else {
      state.purchases.unshift(updated);
    }
    return updated;
  },

  getStocktakeSheet(date?: string): DailyStocktakeSheetData {
    const catalogs = getDynamicCatalogs();
    const stocktakeDate = date || new Date().toISOString().slice(0, 10);
    return {
      stocktakeDate,
      products: catalogs.products.map((p) => ({
        targetType: 'product',
        targetId: p.id,
        code: p.code,
        name: p.name,
        unit: p.unit,
        categoryOrSupplierName: p.categoryName,
        minOrSafetyStock: p.safetyStock,
        systemStock: (state.productPhysicalStock[p.id] ?? 0).toFixed(3),
      })),
      materials: catalogs.materials.map((m) => ({
        targetType: 'material',
        targetId: m.id,
        code: m.code,
        name: m.name,
        unit: m.unit,
        categoryOrSupplierName: m.supplierName ?? '',
        minOrSafetyStock: m.minStock,
        systemStock: (state.materialPhysicalStock[m.id] ?? 0).toFixed(3),
      })),
    };
  },

  submitStocktake(payload: SubmitDailyStocktakePayload): SubmitDailyStocktakeResponse {
    const adjustments: SubmitDailyStocktakeResponse['adjustments'] = [];

    for (const item of payload.items) {
      const actualNum = Number(item.actualStock) || 0;
      if (item.targetType === 'product') {
        const sysNum = state.productPhysicalStock[item.targetId] ?? 0;
        const diff = actualNum - sysNum;
        if (Math.abs(diff) >= 0.001) {
          state.productPhysicalStock[item.targetId] = actualNum;
          state.productAdjustments[item.targetId] =
            (state.productAdjustments[item.targetId] ?? 0) + diff;
          adjustments.push({
            movementId: String(Date.now() + item.targetId),
            targetType: 'product',
            targetId: item.targetId,
            systemStock: sysNum.toFixed(3),
            actualStock: actualNum.toFixed(3),
            diffQty: diff.toFixed(3),
          });
        }
      } else {
        const sysNum = state.materialPhysicalStock[item.targetId] ?? 0;
        const diff = actualNum - sysNum;
        if (Math.abs(diff) >= 0.001) {
          state.materialPhysicalStock[item.targetId] = actualNum;
          state.materialAdjustments[item.targetId] =
            (state.materialAdjustments[item.targetId] ?? 0) + diff;
          adjustments.push({
            movementId: String(Date.now() + item.targetId),
            targetType: 'material',
            targetId: item.targetId,
            systemStock: sysNum.toFixed(3),
            actualStock: actualNum.toFixed(3),
            diffQty: diff.toFixed(3),
          });
        }
      }
    }

    return {
      stocktakeDate: payload.stocktakeDate,
      totalCheckedItems: payload.items.length,
      adjustedCount: adjustments.length,
      adjustments,
      message: `Đã chốt kiểm kê ngày ${payload.stocktakeDate}.`,
    };
  },

  submitDailyProduction(payload: {
    productionDate: string;
    note?: string;
    items: Array<{ productId: number; qty: string | number; note?: string }>;
  }) {
    let updatedCount = 0;
    let totalQty = 0;
    for (const item of payload.items) {
      const q = Number(item.qty) || 0;
      if (q > 0) {
        state.productPhysicalStock[item.productId] =
          (state.productPhysicalStock[item.productId] ?? 0) + q;
        updatedCount++;
        totalQty += q;
      }
    }
    return {
      success: true,
      updatedCount,
      totalQty,
      message: `Đã lưu tổng sản xuất ngày ${payload.productionDate}.`,
    };
  },

  getWasteLossHistory(): WasteLossLogItem[] {
    return [...state.wasteLogs];
  },

  recordWasteLoss(payload: RecordWasteLossPayload): RecordWasteLossResponse {
    const catalogs = getDynamicCatalogs();
    const qtyNum = Number(payload.qty) || 0;
    if (payload.targetType === 'product') {
      const prod = catalogs.products.find((p) => p.id === payload.targetId) ?? {
        id: payload.targetId,
        code: '',
        name: '',
        unit: '',
      };
      const cur = state.productPhysicalStock[prod.id] ?? 0;
      const next = Math.max(0, cur - qtyNum);
      state.productPhysicalStock[prod.id] = next;

      const logItem: WasteLossLogItem = {
        id: String(Date.now()),
        movementDate: payload.movementDate,
        targetType: 'product',
        targetId: prod.id,
        code: prod.code,
        name: prod.name,
        unit: prod.unit,
        qty: qtyNum.toFixed(3),
        reason: payload.reason,
        createdByName: '',
        createdAt: new Date().toISOString(),
      };
      state.wasteLogs.unshift(logItem);

      return {
        id: logItem.id,
        movementDate: payload.movementDate,
        targetType: 'product',
        targetId: prod.id,
        code: prod.code,
        name: prod.name,
        unit: prod.unit,
        qty: qtyNum.toFixed(3),
        remainingStock: next.toFixed(3),
        reason: payload.reason,
        message: 'Đã ghi nhận hủy/hao hụt.',
      };
    }

    const mat = catalogs.materials.find((m) => m.id === payload.targetId) ?? {
      id: payload.targetId,
      code: '',
      name: '',
      unit: '',
    };
    const cur = state.materialPhysicalStock[mat.id] ?? 0;
    const next = Math.max(0, cur - qtyNum);
    state.materialPhysicalStock[mat.id] = next;

    const logItem: WasteLossLogItem = {
      id: String(Date.now()),
      movementDate: payload.movementDate,
      targetType: 'material',
      targetId: mat.id,
      code: mat.code,
      name: mat.name,
      unit: mat.unit,
      qty: qtyNum.toFixed(3),
      reason: payload.reason,
      createdByName: '',
      createdAt: new Date().toISOString(),
    };
    state.wasteLogs.unshift(logItem);

    return {
      id: logItem.id,
      movementDate: payload.movementDate,
      targetType: 'material',
      targetId: mat.id,
      code: mat.code,
      name: mat.name,
      unit: mat.unit,
      qty: qtyNum.toFixed(3),
      remainingStock: next.toFixed(3),
      reason: payload.reason,
      message: 'Đã ghi nhận hủy/hao hụt.',
    };
  },

  getInventoryReport(): InventoryMovementReportData {
    const catalogs = getDynamicCatalogs();
    const today = new Date().toISOString().slice(0, 10);
    return {
      fromDate: `${today.slice(0, 8)}01`,
      toDate: today,
      products: catalogs.products.map((p) => {
        const closing = state.productPhysicalStock[p.id] ?? 0;
        const adj = state.productAdjustments[p.id] ?? 0;
        return {
          targetType: 'product',
          id: p.id,
          code: p.code,
          name: p.name,
          unit: p.unit,
          minStock: p.safetyStock,
          openingStock: '0.000',
          importQty: '0.000',
          productionQty: '0.000',
          exportDeliveryQty: '0.000',
          wasteLossQty: '0.000',
          adjustmentQty: adj.toFixed(3),
          closingStock: closing.toFixed(3),
          isBelowMinStock: closing < Number(p.safetyStock),
        };
      }),
      materials: catalogs.materials.map((m) => {
        const closing = state.materialPhysicalStock[m.id] ?? 0;
        const adj = state.materialAdjustments[m.id] ?? 0;
        return {
          targetType: 'material',
          id: m.id,
          code: m.code,
          name: m.name,
          unit: m.unit,
          minStock: m.minStock,
          openingStock: '0.000',
          importQty: '0.000',
          productionQty: '0.000',
          exportDeliveryQty: '0.000',
          wasteLossQty: '0.000',
          adjustmentQty: adj.toFixed(3),
          closingStock: closing.toFixed(3),
          isBelowMinStock: closing < Number(m.minStock),
        };
      }),
    };
  },

  getReportCatalogs(): ReportFilterCatalogs {
    const customers = readMasterList<MasterCustomer>(MASTER_KEYS.customers);
    const locations = readMasterList<MasterLocation>(MASTER_KEYS.locations);
    const categories = readMasterList<MasterCategory>(MASTER_KEYS.categories);

    return {
      customers: customers.map((c, idx) => ({
        id: toNumericId(c.id, idx),
        code: c.code,
        name: c.name,
        taxCode: c.taxCode || null,
        phone: c.phone || null,
      })),
      locations: locations.map((l, idx) => {
        const custIdx = customers.findIndex((c) => c.id === l.customerId);
        return {
          id: toNumericId(l.id, idx),
          customerId: custIdx >= 0 ? toNumericId(customers[custIdx].id, custIdx) : 0,
          customerCode: customers[custIdx]?.code ?? '',
          customerName: customers[custIdx]?.name ?? '',
          name: l.name,
          address: l.address,
          receiverName: l.contactName || null,
          receiverPhone: l.phone || null,
        };
      }),
      categories: categories.map((cat, idx) => ({
        id: toNumericId(cat.id, idx),
        name: cat.name,
        sortOrder: idx + 1,
      })),
      companyInfo: {
        companyName: '',
        companyAddress: '',
        companyPhone: '',
        companyTaxCode: '',
        invoiceFooter: '',
      },
    };
  },

  getRevenueReport(dimension: RevenueDimension = 'customer'): RevenueReportResponse {
    const emptyByDimension: Record<RevenueDimension, RevenueBreakdownRow[]> = {
      customer: [],
      location: [],
      product: [],
      category: [],
    };
    const today = new Date().toISOString().slice(0, 10);
    return {
      period: {
        fromDate: `${today.slice(0, 8)}01`,
        toDate: today,
        month: today.slice(0, 7),
      },
      activeDimension: dimension,
      summary: {
        totalDeliveredOrders: 0,
        totalQtyOrdered: '0.000',
        totalQtyDelivered: '0.000',
        totalBeforeVat: '0.00',
        totalVat: '0.00',
        totalAmount: '0.00',
        fulfillmentRatePercent: '0.0',
      },
      rows: [],
      byDimension: emptyByDimension,
      dailySeries: [],
    };
  },

  getCustomerDebtReport(
    groupBy: 'customer' | 'location' = 'location',
  ): CustomerDebtReportResponse {
    const today = new Date().toISOString().slice(0, 10);
    return {
      period: {
        fromDate: `${today.slice(0, 8)}01`,
        toDate: today,
        month: today.slice(0, 7),
      },
      groupBy,
      sortOrder: 'desc',
      companyInfo: {
        companyName: '',
        companyAddress: '',
        companyPhone: '',
        companyTaxCode: '',
        invoiceFooter: '',
      },
      summary: {
        totalVouchers: 0,
        totalCustomers: 0,
        totalLocations: 0,
        totalQtyOrdered: '0.000',
        totalQtyDelivered: '0.000',
        grandTotalBeforeVat: '0.00',
        grandTotalVat: '0.00',
        grandTotalAmount: '0.00',
      },
      groups: [],
      customerGroups: [],
      locationGroups: [],
    };
  },
};
