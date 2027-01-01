import { Injectable } from '@nestjs/common';
import { OrderStatus, Prisma, StockMovementType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  InventoryReportQueryDto,
  InventoryTargetType,
} from './dto/inventory.dto';
import {
  InventoryReportRow,
  PrismaTx,
  resolveSignedQty,
  ZERO_DEC,
} from './inventory.types';

@Injectable()
export class InventoryReportService {
  constructor(private readonly prisma: PrismaService) {}


  // ==========================================================================
  // DANH MỤC DÙNG CHUNG CHO FORM KHO (NCC, Nguyên vật liệu, Thành phẩm)
  // ==========================================================================

  async getInventoryCatalogs() {
    const [suppliers, materials, products] = await Promise.all([
      this.prisma.supplier.findMany({
        where: { isHidden: false },
        orderBy: { name: 'asc' },
      }),
      this.prisma.material.findMany({
        where: { isHidden: false },
        include: { supplier: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.product.findMany({
        where: { isHidden: false },
        include: { category: true },
        orderBy: { name: 'asc' },
      }),
    ]);

    return {
      suppliers: suppliers.map((s) => ({
        id: s.id,
        code: s.code,
        name: s.name,
        phone: s.phone,
      })),
      materials: materials.map((m) => ({
        id: m.id,
        code: m.code,
        name: m.name,
        unit: m.unit,
        minStock: m.minStock.toFixed(3),
        supplierId: m.supplierId,
        supplierName: m.supplier?.name ?? null,
      })),
      products: products.map((p) => ({
        id: p.id,
        code: p.code,
        name: p.name,
        unit: p.unit,
        packageSpec: p.packageSpec,
        safetyStock: p.safetyStock.toFixed(3),
        categoryName: p.category.name,
      })),
    };
  }


  // ==========================================================================
  // TRANG 14: BÁO CÁO TỒN KHO (Xây dựng 2 Tab: Thành phẩm & Nguyên vật liệu)
  // ==========================================================================

  /**
   * Tổng hợp biến động tồn kho trong khoảng ngày [fromDate, toDate]:
   * Các cột: Tồn đầu kỳ | Nhập | Sản xuất | Xuất giao | Hủy/Hao hụt | Điều chỉnh kiểm kê | Tồn cuối kỳ
   */
  async getInventoryMovementReport(query: InventoryReportQueryDto): Promise<{
    fromDate: string;
    toDate: string;
    products: InventoryReportRow[];
    materials: InventoryReportRow[];
  }> {
    const todayStr = new Date().toISOString().slice(0, 10);
    const firstDayOfMonthStr = `${todayStr.slice(0, 8)}01`;

    const fromDateStr = query.fromDate ?? firstDayOfMonthStr;
    const toDateStr = query.toDate ?? todayStr;

    const fromDateObj = new Date(`${fromDateStr}T00:00:00.000Z`);
    const toDateObj = new Date(`${toDateStr}T23:59:59.999Z`);

    const keywordFilter = query.keyword?.trim();

    const [
      products,
      materials,
      prodOpeningRows,
      prodPeriodRows,
      matOpeningRows,
      matPeriodRows,
      pxkPeriodItems,
      psxPeriodItems,
    ] = await Promise.all([
      this.prisma.product.findMany({
        where: {
          isHidden: false,
          ...(keywordFilter
            ? {
                OR: [
                  { code: { contains: keywordFilter } },
                  { name: { contains: keywordFilter } },
                ],
              }
            : {}),
        },
        orderBy: { code: 'asc' },
      }),
      this.prisma.material.findMany({
        where: {
          isHidden: false,
          ...(keywordFilter
            ? {
                OR: [
                  { code: { contains: keywordFilter } },
                  { name: { contains: keywordFilter } },
                ],
              }
            : {}),
        },
        orderBy: { code: 'asc' },
      }),
      // Biến động Thành phẩm trước kỳ (Tồn đầu kỳ)
      this.prisma.stockMovement.groupBy({
        by: ['productId', 'movementType'],
        where: {
          productId: { not: null },
          movementDate: { lt: fromDateObj },
        },
        _sum: { qty: true },
      }),
      // Biến động Thành phẩm trong kỳ [fromDate, toDate]
      this.prisma.stockMovement.groupBy({
        by: ['productId', 'movementType'],
        where: {
          productId: { not: null },
          movementDate: { gte: fromDateObj, lte: toDateObj },
        },
        _sum: { qty: true },
      }),
      // Biến động Nguyên vật liệu trước kỳ (Tồn đầu kỳ)
      this.prisma.stockMovement.groupBy({
        by: ['materialId', 'movementType'],
        where: {
          materialId: { not: null },
          movementDate: { lt: fromDateObj },
        },
        _sum: { qty: true },
      }),
      // Biến động Nguyên vật liệu trong kỳ [fromDate, toDate]
      this.prisma.stockMovement.groupBy({
        by: ['materialId', 'movementType'],
        where: {
          materialId: { not: null },
          movementDate: { gte: fromDateObj, lte: toDateObj },
        },
        _sum: { qty: true },
      }),
      // Tổng đã giao theo PXK trong kỳ
      this.prisma.orderItem.findMany({
        where: {
          order: {
            isHidden: false,
            kind: 'pxk',
            status: { not: OrderStatus.cancelled },
            orderDate: { gte: fromDateObj, lte: toDateObj },
          },
        },
        select: {
          productId: true,
          qtyOrdered: true,
          qtyReturned: true,
        },
      }),
      // Tổng đã sản xuất theo Phiếu Sản Xuất trong kỳ
      this.prisma.productionReceiptItem.findMany({
        where: {
          receipt: {
            isHidden: false,
            productionDate: { gte: fromDateObj, lte: toDateObj },
          },
        },
        select: {
          productId: true,
          qty: true,
        },
      }),
    ]);

    // 1. Tính Tồn đầu kỳ Thành phẩm
    const prodOpeningMap = new Map<number, Prisma.Decimal>();
    for (const row of prodOpeningRows) {
      if (row.productId === null) continue;
      const cur = prodOpeningMap.get(row.productId) ?? ZERO_DEC;
      const signed = resolveSignedQty(
        row.movementType,
        row._sum.qty ?? ZERO_DEC,
      );
      prodOpeningMap.set(row.productId, cur.add(signed));
    }

    // 2. Gom biến động trong kỳ của Thành phẩm
    const prodPeriodMap = new Map<
      number,
      {
        importQty: Prisma.Decimal;
        productionQty: Prisma.Decimal;
        exportDeliveryQty: Prisma.Decimal;
        wasteLossQty: Prisma.Decimal;
        adjustmentQty: Prisma.Decimal;
        netDelta: Prisma.Decimal;
      }
    >();

    for (const row of prodPeriodRows) {
      if (row.productId === null) continue;
      const rawQty = row._sum.qty ?? ZERO_DEC;
      const absQty = rawQty.abs();
      const signedQty = resolveSignedQty(row.movementType, rawQty);

      const entry = prodPeriodMap.get(row.productId) ?? {
        importQty: ZERO_DEC,
        productionQty: ZERO_DEC,
        exportDeliveryQty: ZERO_DEC,
        wasteLossQty: ZERO_DEC,
        adjustmentQty: ZERO_DEC,
        netDelta: ZERO_DEC,
      };

      switch (row.movementType) {
        case StockMovementType.import:
          entry.importQty = entry.importQty.add(absQty);
          break;
        case StockMovementType.production_in:
          entry.productionQty = entry.productionQty.add(absQty);
          break;
        case StockMovementType.production_out:
          entry.productionQty = entry.productionQty.sub(absQty);
          break;
        case StockMovementType.export_delivery:
          entry.exportDeliveryQty = entry.exportDeliveryQty.add(absQty);
          break;
        case StockMovementType.waste_loss:
          entry.wasteLossQty = entry.wasteLossQty.add(absQty);
          break;
        case StockMovementType.adjustment:
          entry.adjustmentQty = entry.adjustmentQty.add(rawQty);
          break;
      }

      entry.netDelta = entry.netDelta.add(signedQty);
      prodPeriodMap.set(row.productId, entry);
    }

    // 3. Tính Tồn đầu kỳ Nguyên vật liệu
    const matOpeningMap = new Map<number, Prisma.Decimal>();
    for (const row of matOpeningRows) {
      if (row.materialId === null) continue;
      const cur = matOpeningMap.get(row.materialId) ?? ZERO_DEC;
      const signed = resolveSignedQty(
        row.movementType,
        row._sum.qty ?? ZERO_DEC,
      );
      matOpeningMap.set(row.materialId, cur.add(signed));
    }

    // 4. Gom biến động trong kỳ của Nguyên vật liệu
    const matPeriodMap = new Map<
      number,
      {
        importQty: Prisma.Decimal;
        productionQty: Prisma.Decimal;
        exportDeliveryQty: Prisma.Decimal;
        wasteLossQty: Prisma.Decimal;
        adjustmentQty: Prisma.Decimal;
        netDelta: Prisma.Decimal;
      }
    >();

    for (const row of matPeriodRows) {
      if (row.materialId === null) continue;
      const rawQty = row._sum.qty ?? ZERO_DEC;
      const absQty = rawQty.abs();
      const signedQty = resolveSignedQty(row.movementType, rawQty);

      const entry = matPeriodMap.get(row.materialId) ?? {
        importQty: ZERO_DEC,
        productionQty: ZERO_DEC,
        exportDeliveryQty: ZERO_DEC,
        wasteLossQty: ZERO_DEC,
        adjustmentQty: ZERO_DEC,
        netDelta: ZERO_DEC,
      };

      switch (row.movementType) {
        case StockMovementType.import:
          entry.importQty = entry.importQty.add(absQty);
          break;
        case StockMovementType.production_out:
          entry.productionQty = entry.productionQty.add(absQty);
          break;
        case StockMovementType.production_in:
          entry.productionQty = entry.productionQty.add(absQty);
          break;
        case StockMovementType.export_delivery:
          entry.exportDeliveryQty = entry.exportDeliveryQty.add(absQty);
          break;
        case StockMovementType.waste_loss:
          entry.wasteLossQty = entry.wasteLossQty.add(absQty);
          break;
        case StockMovementType.adjustment:
          entry.adjustmentQty = entry.adjustmentQty.add(rawQty);
          break;
      }

      entry.netDelta = entry.netDelta.add(signedQty);
      matPeriodMap.set(row.materialId, entry);
    }

    const pxkByProdMap = new Map<number, Prisma.Decimal>();
    for (const it of pxkPeriodItems) {
      const net = Prisma.Decimal.max(ZERO_DEC, it.qtyOrdered.sub(it.qtyReturned));
      pxkByProdMap.set(it.productId, (pxkByProdMap.get(it.productId) ?? ZERO_DEC).add(net));
    }

    const psxByProdMap = new Map<number, Prisma.Decimal>();
    for (const it of psxPeriodItems) {
      psxByProdMap.set(it.productId, (psxByProdMap.get(it.productId) ?? ZERO_DEC).add(it.qty));
    }

    // Tham chiếu để tránh cảnh báo biến không dùng
    void prodOpeningMap;
    void matOpeningMap;

    const productReportRows: InventoryReportRow[] = products.map((p) => {
      const period = prodPeriodMap.get(p.id) ?? {
        importQty: ZERO_DEC,
        productionQty: ZERO_DEC,
        exportDeliveryQty: ZERO_DEC,
        wasteLossQty: ZERO_DEC,
        adjustmentQty: ZERO_DEC,
        netDelta: ZERO_DEC,
      };
      const producedInPeriod = psxByProdMap.get(p.id) ?? period.productionQty;
      const deliveredInPeriod = pxkByProdMap.get(p.id) ?? period.exportDeliveryQty;
      const closing = p.currentStock;
      // Đảm bảo phương trình: Tồn đầu + Đã SX - Đã giao PXK - Hao hụt + Điều chỉnh = Tồn cuối
      const opening = closing
        .sub(producedInPeriod)
        .add(deliveredInPeriod)
        .add(period.wasteLossQty)
        .sub(period.adjustmentQty);

      return {
        targetType: 'product',
        id: p.id,
        code: p.code,
        name: p.name,
        unit: p.unit,
        minStock: p.safetyStock.toFixed(3),
        openingStock: opening.toFixed(3),
        importQty: period.importQty.toFixed(3),
        productionQty: producedInPeriod.toFixed(3),
        exportDeliveryQty: deliveredInPeriod.toFixed(3),
        wasteLossQty: period.wasteLossQty.toFixed(3),
        adjustmentQty: period.adjustmentQty.toFixed(3),
        closingStock: closing.toFixed(3),
        isBelowMinStock: closing.lt(p.safetyStock),
      };
    });

    const materialReportRows: InventoryReportRow[] = materials.map((m) => {
      const period = matPeriodMap.get(m.id) ?? {
        importQty: ZERO_DEC,
        productionQty: ZERO_DEC,
        exportDeliveryQty: ZERO_DEC,
        wasteLossQty: ZERO_DEC,
        adjustmentQty: ZERO_DEC,
        netDelta: ZERO_DEC,
      };
      const closing = m.currentStock;
      // Đảm bảo phương trình: Tồn đầu + Nhập - Xuất SX - Hao hụt + Điều chỉnh = Tồn cuối
      const opening = closing.sub(period.netDelta);

      return {
        targetType: 'material',
        id: m.id,
        code: m.code,
        name: m.name,
        unit: m.unit,
        minStock: m.minStock.toFixed(3),
        openingStock: opening.toFixed(3),
        importQty: period.importQty.toFixed(3),
        productionQty: period.productionQty.toFixed(3),
        exportDeliveryQty: period.exportDeliveryQty.toFixed(3),
        wasteLossQty: period.wasteLossQty.toFixed(3),
        adjustmentQty: period.adjustmentQty.toFixed(3),
        closingStock: closing.toFixed(3),
        isBelowMinStock: closing.lt(m.minStock),
      };
    });

    return {
      fromDate: fromDateStr,
      toDate: toDateStr,
      products: productReportRows,
      materials: materialReportRows,
    };
  }

  /**
   * Ghi nhận hao hụt thành phẩm hoặc nguyên vật liệu và chốt / reset tồn về targetStock (VD: 0 hoặc số thực tế).
   */
  async reconcileProductStock(
    body: {
      targetType?: 'product' | 'material';
      productId?: number;
      materialId?: number;
      wasteQty?: number;
      targetStock: number;
      onlyNegative?: boolean;
      note?: string;
      movementDate?: string;
    },
    userId: number,
  ) {
    const isMaterial = body.targetType === 'material' || Boolean(body.materialId);
    const targetDec = new Prisma.Decimal(Number(body.targetStock) || 0).toDecimalPlaces(3);
    const hasExplicitWaste =
      body.wasteQty !== undefined &&
      body.wasteQty !== null &&
      !Number.isNaN(Number(body.wasteQty));
    const explicitWasteDec = hasExplicitWaste
      ? new Prisma.Decimal(Math.max(0, Number(body.wasteQty))).toDecimalPlaces(3)
      : null;
    const moveDate = body.movementDate
      ? new Date(`${body.movementDate.slice(0, 10)}T12:00:00.000Z`)
      : new Date();

    return this.prisma.$transaction(async (tx: PrismaTx) => {
      let updatedCount = 0;
      let wasteRecordedCount = 0;

      if (isMaterial) {
        const materials = await tx.material.findMany({
          where: {
            isHidden: false,
            ...(body.materialId ? { id: Number(body.materialId) } : {}),
          },
        });

        for (const m of materials) {
          if (body.onlyNegative && m.currentStock.gte(ZERO_DEC)) {
            continue;
          }
          const diff = m.currentStock.sub(targetDec);
          const wasteToRecord =
            body.materialId && explicitWasteDec !== null
              ? explicitWasteDec
              : diff.abs();

          if (wasteToRecord.eq(ZERO_DEC) && diff.eq(ZERO_DEC)) continue;

          if (wasteToRecord.gt(ZERO_DEC)) {
            await tx.stockMovement.create({
              data: {
                movementDate: moveDate,
                movementType: StockMovementType.waste_loss,
                productId: null,
                materialId: m.id,
                qty: wasteToRecord,
                refTable: 'reconcile_material_stock',
                refId: null,
                note:
                  body.note?.trim() ||
                  `Ghi nhận hao hụt NL (${wasteToRecord.toFixed(3)} ${m.unit}) & chốt tồn về ${targetDec.toFixed(0)}`,
                createdBy: userId,
              },
            });
            wasteRecordedCount++;
          }

          if (!diff.eq(ZERO_DEC)) {
            await tx.material.update({
              where: { id: m.id },
              data: { currentStock: targetDec },
            });
          }
          updatedCount++;
        }

        return {
          success: true,
          updatedCount,
          wasteRecordedCount,
          message:
            updatedCount > 0
              ? `Đã ghi nhận ${wasteRecordedCount} phiếu hao hụt nguyên vật liệu & chốt tồn về ${targetDec.toFixed(0)}!`
              : 'Tồn nguyên vật liệu đã khớp, không có mục âm nào cần chốt.',
        };
      }

      const products = await tx.product.findMany({
        where: {
          isHidden: false,
          ...(body.productId ? { id: Number(body.productId) } : {}),
        },
      });

      for (const p of products) {
        if (body.onlyNegative && p.currentStock.gte(ZERO_DEC)) {
          continue;
        }
        const diff = p.currentStock.sub(targetDec);
        const wasteToRecord =
          body.productId && explicitWasteDec !== null
            ? explicitWasteDec
            : diff.abs();

        if (wasteToRecord.eq(ZERO_DEC) && diff.eq(ZERO_DEC)) continue;

        if (wasteToRecord.gt(ZERO_DEC)) {
          await tx.stockMovement.create({
            data: {
              movementDate: moveDate,
              movementType: StockMovementType.waste_loss,
              productId: p.id,
              materialId: null,
              qty: wasteToRecord,
              refTable: 'reconcile_product_stock',
              refId: null,
              note:
                body.note?.trim() ||
                `Ghi nhận hao hụt (${wasteToRecord.toFixed(0)} ${p.unit}) & chốt tồn về ${targetDec.toFixed(0)}`,
              createdBy: userId,
            },
          });
          wasteRecordedCount++;
        }

        if (!diff.eq(ZERO_DEC)) {
          await tx.product.update({
            where: { id: p.id },
            data: { currentStock: targetDec },
          });
        }
        updatedCount++;
      }

      return {
        success: true,
        updatedCount,
        wasteRecordedCount,
        message:
          updatedCount > 0
            ? `Đã ghi nhận ${wasteRecordedCount} phiếu hao hụt & chốt tồn thành phẩm về ${targetDec.toFixed(0)}!`
            : 'Tồn thành phẩm đã khớp và không có số hao hụt nào cần ghi nhận.',
      };
    });
  }

  // ==========================================================================
  // TỔNG QUAN TỒN KHO TỨC THỜI (DÙNG CHO DASHBOARD KHO)
  // ==========================================================================

  async getOverview() {
    const [
      products,
      materials,
      reservedProductRows,
      activeApprovedItems,
    ] = await Promise.all([
      this.prisma.product.findMany({
        where: { isHidden: false },
        orderBy: { code: 'asc' },
      }),
      this.prisma.material.findMany({
        where: { isHidden: false },
        orderBy: { code: 'asc' },
      }),
      this.prisma.orderItem.groupBy({
        by: ['productId'],
        where: {
          order: {
            isHidden: false,
            status: {
              in: [
                OrderStatus.approved,
                OrderStatus.in_production,
                OrderStatus.ready,
              ],
            },
          },
        },
        _sum: { qtyFromStock: true },
      }),
      this.prisma.orderItem.findMany({
        where: {
          qtyToProduce: { gt: ZERO_DEC },
          order: {
            isHidden: false,
            status: OrderStatus.approved,
          },
        },
        select: {
          qtyToProduce: true,
          product: {
            select: {
              recipeItems: {
                select: {
                  materialId: true,
                  qty: true,
                },
              },
            },
          },
        },
      }),
    ]);

    const productReservedMap = new Map<number, Prisma.Decimal>();
    for (const row of reservedProductRows) {
      productReservedMap.set(
        row.productId,
        row._sum.qtyFromStock ?? ZERO_DEC,
      );
    }

    const materialReservedMap = new Map<number, Prisma.Decimal>();
    for (const item of activeApprovedItems) {
      for (const recipe of item.product.recipeItems) {
        const current = materialReservedMap.get(recipe.materialId) ?? ZERO_DEC;
        const needed = item.qtyToProduce
          .mul(recipe.qty)
          .toDecimalPlaces(3, Prisma.Decimal.ROUND_HALF_UP);
        materialReservedMap.set(recipe.materialId, current.add(needed));
      }
    }

    return {
      products: products.map((p) => {
        const physical = p.currentStock;
        const reserved = productReservedMap.get(p.id) ?? ZERO_DEC;
        const available = Prisma.Decimal.max(ZERO_DEC, physical.sub(reserved));

        return {
          productId: p.id,
          code: p.code,
          name: p.name,
          unit: p.unit,
          safetyStock: p.safetyStock.toFixed(3),
          physicalQty: physical.toFixed(3),
          reservedQty: reserved.toFixed(3),
          availableQty: available.toFixed(3),
          isBelowSafetyStock: available.lt(p.safetyStock),
        };
      }),
      materials: materials.map((m) => {
        const physical = m.currentStock;
        const reserved = materialReservedMap.get(m.id) ?? ZERO_DEC;
        const available = Prisma.Decimal.max(ZERO_DEC, physical.sub(reserved));

        return {
          materialId: m.id,
          code: m.code,
          name: m.name,
          unit: m.unit,
          minStock: m.minStock.toFixed(3),
          physicalQty: physical.toFixed(3),
          reservedQty: reserved.toFixed(3),
          availableQty: available.toFixed(3),
          isBelowMinStock: available.lt(m.minStock),
        };
      }),
    };
  }
}
