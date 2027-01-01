import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OrderStatus, Prisma, StockMovementType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  InventoryTargetType,
  RecordWasteLossDto,
  SubmitDailyStocktakeDto,
} from './dto/inventory.dto';
import { InventoryProductionService } from './inventory-production.service';
import { PrismaTx, StocktakeSheetRow, ZERO_DEC } from './inventory.types';

@Injectable()
export class InventoryStocktakeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly productionService: InventoryProductionService,
  ) {}


  // ==========================================================================
  // TRANG 12: KIỂM KÊ CUỐI NGÀY (stock_movements: adjustment)
  // ==========================================================================

  /**
   * Lấy bảng tồn kho hệ thống tính đến ngày kiểm kê để người dùng nhập "Tồn thực tế".
   */
  async getDailyStocktakeSheet(
    stocktakeDateStr?: string,
  ): Promise<{
    stocktakeDate: string;
    products: StocktakeSheetRow[];
    materials: StocktakeSheetRow[];
  }> {
    const targetDateStr =
      stocktakeDateStr ?? new Date().toISOString().slice(0, 10);
    const startOfDay = new Date(`${targetDateStr}T00:00:00.000Z`);
    const endOfDay = new Date(`${targetDateStr}T23:59:59.999Z`);

    const [products, materials, todayPsxItems, todayPxkItems] =
      await Promise.all([
        this.prisma.product.findMany({
          where: { isHidden: false },
          include: { category: true },
          orderBy: { code: 'asc' },
        }),
        this.prisma.material.findMany({
          where: { isHidden: false },
          include: { supplier: true },
          orderBy: { code: 'asc' },
        }),
        this.prisma.productionReceiptItem.findMany({
          where: {
            receipt: {
              isHidden: false,
              productionDate: { gte: startOfDay, lte: endOfDay },
            },
          },
          select: {
            productId: true,
            qty: true,
          },
        }),
        this.prisma.orderItem.findMany({
          where: {
            order: {
              isHidden: false,
              kind: 'pxk',
              status: { not: OrderStatus.cancelled },
              orderDate: { gte: startOfDay, lte: endOfDay },
            },
          },
          select: {
            productId: true,
            qtyOrdered: true,
            qtyReturned: true,
          },
        }),
      ]);

    const producedTodayMap = new Map<number, Prisma.Decimal>();
    for (const row of todayPsxItems) {
      const cur = producedTodayMap.get(row.productId) ?? ZERO_DEC;
      producedTodayMap.set(row.productId, cur.add(row.qty));
    }

    const pxkTodayMap = new Map<number, Prisma.Decimal>();
    for (const it of todayPxkItems) {
      const net = Prisma.Decimal.max(ZERO_DEC, it.qtyOrdered.sub(it.qtyReturned));
      const cur = pxkTodayMap.get(it.productId) ?? ZERO_DEC;
      pxkTodayMap.set(it.productId, cur.add(net));
    }

    return {
      stocktakeDate: targetDateStr,
      products: products.map((p) => {
        const producedToday = producedTodayMap.get(p.id) ?? ZERO_DEC;
        const pxkToday = pxkTodayMap.get(p.id) ?? ZERO_DEC;
        // Tồn hôm qua = Tồn hiện tại - Đã SX hôm nay + Đã giao PXK hôm nay
        const yesterdayDec = p.currentStock.sub(producedToday).add(pxkToday);
        const endOfDayDec = yesterdayDec.add(producedToday).sub(pxkToday);
        return {
          targetType: 'product',
          targetId: p.id,
          code: p.code,
          name: p.name,
          unit: p.unit,
          categoryOrSupplierName: p.category.name,
          minOrSafetyStock: p.safetyStock.toFixed(3),
          systemStock: p.currentStock.toFixed(3),
          yesterdayStock: yesterdayDec.toFixed(3),
          todayProducedQty: producedToday.toFixed(3),
          todayPxkQty: pxkToday.toFixed(3),
          instantStock: endOfDayDec.toFixed(3),
        };
      }),
      materials: materials.map((m) => ({
        targetType: 'material',
        targetId: m.id,
        code: m.code,
        name: m.name,
        unit: m.unit,
        categoryOrSupplierName: m.supplier?.name ?? 'Chưa gán NCC',
        minOrSafetyStock: m.minStock.toFixed(3),
        systemStock: m.currentStock.toFixed(3),
      })),
    };
  }

  /**
   * Lưu phiếu kiểm kê cuối ngày trong Database Transaction (Serializable):
   * - Tính lại tồn hệ thống của từng mặt hàng tại thời điểm chốt.
   * - Tính chênh lệch: diffQty = actualStock - systemStock.
   * - Nếu diffQty != 0 -> ghi nhận vào `stock_movements` (`movement_type = 'adjustment'`, `qty = diffQty`)
   *   để chốt tồn thực tế làm mốc tồn đầu ngày hôm sau.
   */
  async submitDailyStocktake(dto: SubmitDailyStocktakeDto, userId: number) {
    const movementDateObj = new Date(dto.stocktakeDate);
    const endOfDay = new Date(`${dto.stocktakeDate}T23:59:59.999Z`);

    return this.prisma.$transaction(
      async (tx: PrismaTx) => {
        const adjustmentsCreated: Array<{
          movementId: string;
          targetType: InventoryTargetType;
          targetId: number;
          systemStock: string;
          actualStock: string;
          diffQty: string;
        }> = [];

        for (const item of dto.items) {
          const actualDec = new Prisma.Decimal(item.actualStock).toDecimalPlaces(
            3,
            Prisma.Decimal.ROUND_HALF_UP,
          );

          if (actualDec.lt(ZERO_DEC)) {
            throw new BadRequestException(
              `Tồn thực tế của mặt hàng #${item.targetId} không được nhỏ hơn 0.`,
            );
          }

          // Lấy tồn hệ thống hiện tại từ cột currentStock
          let systemDec = ZERO_DEC;
          if (item.targetType === InventoryTargetType.product) {
            const prod = await tx.product.findUnique({
              where: { id: item.targetId },
              select: { currentStock: true },
            });
            systemDec = prod?.currentStock ?? ZERO_DEC;
          } else {
            const mat = await tx.material.findUnique({
              where: { id: item.targetId },
              select: { currentStock: true },
            });
            systemDec = mat?.currentStock ?? ZERO_DEC;
          }

          const diffDec = actualDec.sub(systemDec);

          // Chỉ ghi nhận stock_movements & cập nhật currentStock khi có chênh lệch
          if (!diffDec.eq(ZERO_DEC)) {
            if (item.targetType === InventoryTargetType.product) {
              await tx.product.update({
                where: { id: item.targetId },
                data: { currentStock: actualDec },
              });
            } else {
              await tx.material.update({
                where: { id: item.targetId },
                data: { currentStock: actualDec },
              });
            }
            const noteText =
              item.note?.trim() ||
              dto.generalNote?.trim() ||
              `Kiểm kê cuối ngày ${dto.stocktakeDate} (Tồn HT: ${systemDec.toFixed(3)} -> Thực tế: ${actualDec.toFixed(3)})`;

            const createdMovement = await tx.stockMovement.create({
              data: {
                movementDate: movementDateObj,
                movementType: StockMovementType.adjustment,
                productId:
                  item.targetType === InventoryTargetType.product
                    ? item.targetId
                    : null,
                materialId:
                  item.targetType === InventoryTargetType.material
                    ? item.targetId
                    : null,
                qty: diffDec,
                refTable: 'daily_stocktake',
                refId: null,
                note: noteText,
                createdBy: userId,
              },
            });

            adjustmentsCreated.push({
              movementId: createdMovement.id.toString(),
              targetType: item.targetType,
              targetId: item.targetId,
              systemStock: systemDec.toFixed(3),
              actualStock: actualDec.toFixed(3),
              diffQty: diffDec.toFixed(3),
            });
          }
        }

        return {
          stocktakeDate: dto.stocktakeDate,
          totalCheckedItems: dto.items.length,
          adjustedCount: adjustmentsCreated.length,
          adjustments: adjustmentsCreated,
          message:
            adjustmentsCreated.length > 0
              ? `Đã chốt kiểm kê ngày ${dto.stocktakeDate}: Ghi nhận ${adjustmentsCreated.length} bút toán điều chỉnh chênh lệch vào thẻ kho.`
              : `Đã chốt kiểm kê ngày ${dto.stocktakeDate}: Tồn thực tế khớp 100% với tồn hệ thống (0 chênh lệch).`,
        };
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      },
    );
  }

  // ==========================================================================
  // TRANG 13: HỦY VÀ HAO HỤT (stock_movements: waste_loss)
  // ==========================================================================

  /**
   * Danh sách lịch sử hủy hàng & hao hụt.
   */
  async getWasteLossHistory(fromDate?: string, toDate?: string) {
    const whereClause: Prisma.StockMovementWhereInput = {
      movementType: StockMovementType.waste_loss,
    };

    if (fromDate || toDate) {
      whereClause.movementDate = {};
      if (fromDate) {
        whereClause.movementDate.gte = new Date(`${fromDate.slice(0, 10)}T00:00:00.000Z`);
      }
      if (toDate) {
        whereClause.movementDate.lte = new Date(`${toDate.slice(0, 10)}T23:59:59.999Z`);
      }
    }

    const logs = await this.prisma.stockMovement.findMany({
      where: whereClause,
      include: {
        product: true,
        material: true,
        createdByUser: {
          select: { fullName: true },
        },
      },
      orderBy: [{ movementDate: 'desc' }, { id: 'desc' }],
      take: 200,
    });

    return logs.map((row) => {
      const isProduct = row.productId !== null && row.product !== null;
      return {
        id: row.id.toString(),
        movementDate: row.movementDate.toISOString().slice(0, 10),
        targetType: isProduct ? ('product' as const) : ('material' as const),
        targetId: isProduct ? row.productId! : row.materialId!,
        code: isProduct ? row.product!.code : (row.material?.code ?? ''),
        name: isProduct ? row.product!.name : (row.material?.name ?? ''),
        unit: isProduct ? row.product!.unit : (row.material?.unit ?? ''),
        qty: row.qty.abs().toFixed(3),
        reason: row.note ?? '',
        createdByName: row.createdByUser.fullName,
        createdAt: row.createdAt.toISOString(),
      };
    });
  }

  /**
   * Ghi nhận hủy / hao hụt cho Thành phẩm hoặc Nguyên vật liệu trong Database Transaction:
   * - Ghi vào `stock_movements` (`movement_type = 'waste_loss'`) để trừ tồn kho ngay lập tức.
   */
  async recordWasteLoss(dto: RecordWasteLossDto, userId: number) {
    const qtyDec = new Prisma.Decimal(dto.qty).toDecimalPlaces(
      3,
      Prisma.Decimal.ROUND_HALF_UP,
    );

    if (qtyDec.lte(ZERO_DEC)) {
      throw new BadRequestException(
        'Số lượng hủy / hao hụt phải lớn hơn 0.',
      );
    }

    return this.prisma.$transaction(
      async (tx: PrismaTx) => {
        let itemName = '';
        let itemCode = '';
        let itemUnit = '';
        let currentStock = ZERO_DEC;

        if (dto.targetType === InventoryTargetType.product) {
          const product = await tx.product.findFirst({
            where: { id: dto.targetId, isHidden: false },
          });
          if (!product) {
            throw new NotFoundException(
              `Không tìm thấy thành phẩm #${dto.targetId}.`,
            );
          }
          itemName = product.name;
          itemCode = product.code;
          itemUnit = product.unit;
          currentStock = product.currentStock;
        } else {
          const material = await tx.material.findFirst({
            where: { id: dto.targetId, isHidden: false },
          });
          if (!material) {
            throw new NotFoundException(
              `Không tìm thấy nguyên vật liệu #${dto.targetId}.`,
            );
          }
          itemName = material.name;
          itemCode = material.code;
          itemUnit = material.unit;
          currentStock = material.currentStock;
        }

        if (currentStock.lt(qtyDec)) {
          throw new BadRequestException(
            `Số lượng hủy (${qtyDec.toFixed(3)} ${itemUnit}) vượt quá tồn kho hiện tại của "${itemName}" (${currentStock.toFixed(3)} ${itemUnit}).`,
          );
        }

        if (dto.targetType === InventoryTargetType.product) {
          await tx.product.update({
            where: { id: dto.targetId },
            data: { currentStock: { decrement: qtyDec } },
          });
        } else {
          await tx.material.update({
            where: { id: dto.targetId },
            data: { currentStock: { decrement: qtyDec } },
          });
        }

        const created = await tx.stockMovement.create({
          data: {
            movementDate: new Date(dto.movementDate),
            movementType: StockMovementType.waste_loss,
            productId:
              dto.targetType === InventoryTargetType.product
                ? dto.targetId
                : null,
            materialId:
              dto.targetType === InventoryTargetType.material
                ? dto.targetId
                : null,
            qty: qtyDec,
            refTable: 'waste_loss',
            refId: null,
            note: dto.reason.trim(),
            createdBy: userId,
          },
        });

        const remainingStock = currentStock.sub(qtyDec);

        return {
          id: created.id.toString(),
          movementDate: dto.movementDate,
          targetType: dto.targetType,
          targetId: dto.targetId,
          code: itemCode,
          name: itemName,
          unit: itemUnit,
          qty: qtyDec.toFixed(3),
          remainingStock: remainingStock.toFixed(3),
          reason: dto.reason.trim(),
          message: `Đã ghi nhận hủy/hao hụt ${qtyDec.toFixed(3)} ${itemUnit} "${itemName}". Tồn kho còn lại: ${remainingStock.toFixed(3)} ${itemUnit}.`,
        };
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      },
    );
  }
}
