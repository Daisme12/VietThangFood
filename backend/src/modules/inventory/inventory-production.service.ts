import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OrderStatus, Prisma, StockMovementType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { PrismaTx, ZERO_DEC } from './inventory.types';

@Injectable()
export class InventoryProductionService {
  constructor(private readonly prisma: PrismaService) {}


  // ==========================================================================
  // PHIẾU SẢN XUẤT & XUẤT NGUYÊN LIỆU (production_receipts)
  // ==========================================================================

  async getProductionReceipts(query: {
    fromDate?: string;
    toDate?: string;
    keyword?: string;
  }) {
    const whereClause: Prisma.ProductionReceiptWhereInput = {
      isHidden: false,
    };

    if (query.fromDate || query.toDate) {
      whereClause.productionDate = {};
      if (query.fromDate) {
        whereClause.productionDate.gte = new Date(query.fromDate);
      }
      if (query.toDate) {
        whereClause.productionDate.lte = new Date(query.toDate);
      }
    }

    if (query.keyword && query.keyword.trim() !== '') {
      const kw = query.keyword.trim();
      whereClause.OR = [
        { receiptCode: { contains: kw } },
        { note: { contains: kw } },
        {
          items: {
            some: {
              product: {
                OR: [
                  { name: { contains: kw } },
                  { code: { contains: kw } },
                ],
              },
            },
          },
        },
      ];
    }

    const receipts = await this.prisma.productionReceipt.findMany({
      where: whereClause,
      include: {
        createdByUser: { select: { id: true, fullName: true } },
        items: {
          include: { product: true },
          orderBy: { id: 'asc' },
        },
      },
      orderBy: [{ productionDate: 'desc' }, { id: 'desc' }],
    });

    const receiptIds = receipts.map((r) => r.id);
    const outMovements =
      receiptIds.length > 0
        ? await this.prisma.stockMovement.findMany({
            where: {
              refTable: 'production_receipts',
              refId: { in: receiptIds },
              movementType: StockMovementType.production_out,
              materialId: { not: null },
            },
            include: { material: true },
            orderBy: { id: 'asc' },
          })
        : [];

    const matMapByReceipt = new Map<
      string,
      Array<{
        materialId: number;
        materialCode: string;
        materialName: string;
        unit: string;
        qty: string;
      }>
    >();
    for (const mv of outMovements) {
      if (!mv.refId || !mv.material) continue;
      const key = mv.refId.toString();
      const arr = matMapByReceipt.get(key) ?? [];
      const existing = arr.find((x) => x.materialId === mv.material!.id);
      if (existing) {
        existing.qty = new Prisma.Decimal(existing.qty)
          .add(mv.qty)
          .toFixed(3);
      } else {
        arr.push({
          materialId: mv.material.id,
          materialCode: mv.material.code,
          materialName: mv.material.name,
          unit: mv.material.unit,
          qty: mv.qty.toFixed(3),
        });
      }
      matMapByReceipt.set(key, arr);
    }

    return receipts.map((r) => {
      const totalQtyDec = r.items.reduce(
        (sum, it) => sum.add(it.qty),
        ZERO_DEC,
      );
      return {
        id: r.id.toString(),
        receiptCode: r.receiptCode,
        productionDate: r.productionDate.toISOString().slice(0, 10),
        note: r.note,
        createdBy: r.createdBy,
        createdByName: r.createdByUser.fullName,
        createdAt: r.createdAt.toISOString(),
        totalQty: totalQtyDec.toFixed(3),
        lineCount: r.items.length,
        lines: r.items.map((it) => ({
          id: it.id.toString(),
          productId: it.productId,
          productCode: it.product.code,
          productName: it.product.name,
          unit: it.product.unit,
          qty: it.qty.toFixed(3),
          note: it.note,
        })),
        materialDeductions: matMapByReceipt.get(r.id.toString()) ?? [],
      };
    });
  }

  async deleteProductionReceipt(code: string): Promise<boolean> {
    const targetCode = (code || '').trim();
    if (!targetCode) {
      throw new BadRequestException('Thiếu mã phiếu sản xuất cần xóa.');
    }

    await this.prisma.$transaction(async (tx: PrismaTx) => {
      const receipt = await tx.productionReceipt.findFirst({
        where: { receiptCode: targetCode, isHidden: false },
        include: { items: true },
      });
      if (!receipt) {
        throw new NotFoundException(
          `Không tìm thấy phiếu sản xuất "${targetCode}".`,
        );
      }

      // 1. Hoàn trả tồn thành phẩm đã cộng khi tạo phiếu
      for (const it of receipt.items) {
        await tx.product.update({
          where: { id: it.productId },
          data: { currentStock: { decrement: it.qty } },
        });
      }

      // 2. Hoàn trả tồn nguyên vật liệu đã trừ khi tạo phiếu
      const outMoves = await tx.stockMovement.findMany({
        where: {
          refTable: 'production_receipts',
          refId: receipt.id,
          movementType: StockMovementType.production_out,
          materialId: { not: null },
        },
      });
      for (const mv of outMoves) {
        if (mv.materialId) {
          await tx.material.update({
            where: { id: mv.materialId },
            data: { currentStock: { increment: mv.qty } },
          });
        }
      }

      // 3. Xóa stock_movements và ẩn phiếu sản xuất
      await tx.stockMovement.deleteMany({
        where: {
          refTable: 'production_receipts',
          refId: receipt.id,
        },
      });
      await tx.productionReceipt.update({
        where: { id: receipt.id },
        data: { isHidden: true },
      });
    });

    return true;
  }

  /**
   * Chỉnh sửa Phiếu Sản Xuất đã tạo (hoàn trả tồn cũ -> áp dụng số lượng & trừ NL theo BOM mới).
   */
  async updateProductionReceipt(
    code: string,
    body: {
      productionDate?: string;
      note?: string;
      items: Array<{ productId: number; qty: string | number; note?: string }>;
    },
    userId: number,
  ) {
    const targetCode = (code || '').trim();
    if (!targetCode) {
      throw new BadRequestException('Thiếu mã phiếu sản xuất cần cập nhật.');
    }

    const validItems = (Array.isArray(body.items) ? body.items : [])
      .map((it) => ({
        productId: Number(it.productId),
        qtyNum: Number(it.qty),
        note: it.note?.trim() || null,
      }))
      .filter((it) => it.productId > 0 && !Number.isNaN(it.qtyNum) && it.qtyNum > 0);

    if (validItems.length === 0) {
      throw new BadRequestException(
        'Phiếu sản xuất phải có ít nhất 1 thành phẩm có số lượng > 0.',
      );
    }

    return this.prisma.$transaction(async (tx: PrismaTx) => {
      const receipt = await tx.productionReceipt.findFirst({
        where: { receiptCode: targetCode, isHidden: false },
        include: { items: true },
      });
      if (!receipt) {
        throw new NotFoundException(
          `Không tìm thấy phiếu sản xuất "${targetCode}".`,
        );
      }

      // 1. Hoàn trả tồn thành phẩm cũ
      for (const it of receipt.items) {
        await tx.product.update({
          where: { id: it.productId },
          data: { currentStock: { decrement: it.qty } },
        });
      }

      // 2. Hoàn trả tồn nguyên vật liệu đã trừ
      const oldOutMoves = await tx.stockMovement.findMany({
        where: {
          refTable: 'production_receipts',
          refId: receipt.id,
          movementType: StockMovementType.production_out,
          materialId: { not: null },
        },
      });
      for (const mv of oldOutMoves) {
        if (mv.materialId) {
          await tx.material.update({
            where: { id: mv.materialId },
            data: { currentStock: { increment: mv.qty } },
          });
        }
      }

      // 3. Xóa stock_movements & items cũ
      await tx.stockMovement.deleteMany({
        where: {
          refTable: 'production_receipts',
          refId: receipt.id,
        },
      });
      await tx.productionReceiptItem.deleteMany({
        where: { receiptId: receipt.id },
      });

      const nextDate = body.productionDate
        ? new Date(body.productionDate)
        : receipt.productionDate;

      const nextNote =
        body.note !== undefined
          ? body.note?.trim()
            ? body.note.trim().startsWith('[Bếp đã chốt]')
              ? body.note.trim()
              : `[Bếp đã chốt] ${body.note.trim()}`
            : '[Bếp đã chốt]'
          : receipt.note?.startsWith('[Bếp đã chốt]')
            ? receipt.note
            : `[Bếp đã chốt] ${receipt.note || ''}`.trim();

      await tx.productionReceipt.update({
        where: { id: receipt.id },
        data: {
          productionDate: nextDate,
          note: nextNote,
          items: {
            create: validItems.map((it) => ({
              productId: it.productId,
              qty: new Prisma.Decimal(it.qtyNum).toDecimalPlaces(3),
              note: it.note,
            })),
          },
        },
      });

      const productIds = Array.from(new Set(validItems.map((i) => i.productId)));
      const products = await tx.product.findMany({
        where: { id: { in: productIds } },
        include: { recipeItems: true },
      });
      const productMap = new Map(products.map((p) => [p.id, p]));

      let totalQty = 0;
      for (const it of validItems) {
        const product = productMap.get(it.productId);
        if (!product) continue;
        const qtyDec = new Prisma.Decimal(it.qtyNum).toDecimalPlaces(3);

        await tx.product.update({
          where: { id: product.id },
          data: { currentStock: { increment: qtyDec } },
        });
        await tx.stockMovement.create({
          data: {
            movementDate: nextDate,
            movementType: StockMovementType.production_in,
            productId: product.id,
            materialId: null,
            qty: qtyDec,
            refTable: 'production_receipts',
            refId: receipt.id,
            note: it.note || body.note?.trim() || `Cập nhật phiếu sản xuất ${targetCode}`,
            createdBy: userId,
          },
        });

        for (const ri of product.recipeItems) {
          let consumedDec = ZERO_DEC;
          if (ri.qtyPerBatch.gt(ZERO_DEC) && product.batchSize > 0) {
            consumedDec = qtyDec
              .div(product.batchSize)
              .mul(ri.qtyPerBatch)
              .toDecimalPlaces(3, Prisma.Decimal.ROUND_HALF_UP);
          } else if (ri.qty.gt(ZERO_DEC)) {
            consumedDec = qtyDec
              .mul(ri.qty)
              .toDecimalPlaces(3, Prisma.Decimal.ROUND_HALF_UP);
          }
          if (consumedDec.gt(ZERO_DEC)) {
            await tx.material.update({
              where: { id: ri.materialId },
              data: { currentStock: { decrement: consumedDec } },
            });
            await tx.stockMovement.create({
              data: {
                movementDate: nextDate,
                movementType: StockMovementType.production_out,
                productId: null,
                materialId: ri.materialId,
                qty: consumedDec,
                refTable: 'production_receipts',
                refId: receipt.id,
                note: `Xuất NL cho ${product.code} (${qtyDec.toFixed(0)} ${product.unit}) - Phiếu ${targetCode}`,
                createdBy: userId,
              },
            });
          }
        }
        totalQty += it.qtyNum;
      }

      return {
        success: true,
        receiptCode: targetCode,
        totalQty,
        message: `Đã cập nhật Phiếu sản xuất ${targetCode} (${totalQty} SP)!`,
      };
    });
  }

  /**
   * Đồng bộ lại toàn bộ Phiếu Bếp (PB-DDMMYY) từ PXK trong khoảng ngày [fromDate, toDate]
   * (dùng để khôi phục nếu xóa nhầm phiếu PB hoặc tính lại sau khi sửa công thức BOM).
   */
  async syncAutoProductionReceiptsInRange(
    fromDateStr?: string,
    toDateStr?: string,
    userId = 1,
  ) {
    const todayStr = new Date().toISOString().slice(0, 10);
    const fromStr = (fromDateStr || todayStr).slice(0, 10);
    const toStr = (toDateStr || fromStr).slice(0, 10);
    const start = new Date(`${fromStr}T00:00:00.000Z`);
    const end = new Date(`${toStr}T23:59:59.999Z`);

    const pxkOrders = await this.prisma.order.findMany({
      where: {
        isHidden: false,
        kind: 'pxk',
        status: { not: OrderStatus.cancelled },
        orderDate: { gte: start, lte: end },
      },
      select: { orderDate: true },
    });

    const uniqueDates = Array.from(
      new Set(pxkOrders.map((o) => o.orderDate.toISOString().slice(0, 10))),
    ).sort();

    for (const dStr of uniqueDates) {
      await this.syncAutoProductionReceiptForDate(
        new Date(`${dStr}T12:00:00.000Z`),
        userId,
        true,
      );
    }

    return {
      success: true,
      syncedDays: uniqueDates.length,
      dates: uniqueDates,
      message:
        uniqueDates.length > 0
          ? `Đã đồng bộ lại ${uniqueDates.length} phiếu bếp (PB) từ PXK thành công!`
          : 'Không có phiếu PXK nào trong khoảng ngày đang lọc để đồng bộ.',
    };
  }

  /**
   * Tự động tạo hoặc cập nhật Phiếu Sản Xuất trong ngày theo tổng sản lượng PXK của ngày đó,
   * đồng thời trừ/hoàn tồn nguyên vật liệu theo BOM tương ứng.
   */
  async syncAutoProductionReceiptForDate(
    dateObj: Date,
    userId: number,
    forceOverwrite = false,
  ) {
    const dateStr = dateObj.toISOString().slice(0, 10);
    const [yyyy, mm, dd] = dateStr.split('-');
    const suffix = `${dd}${mm}${yyyy.slice(-2)}`;
    const receiptCode = `PB-${suffix}`;
    const legacyCodes = [`PSX-PXK-${suffix}`];
    const startOfDay = new Date(`${dateStr}T00:00:00.000Z`);
    const endOfDay = new Date(`${dateStr}T23:59:59.999Z`);

    await this.prisma.$transaction(async (tx: PrismaTx) => {
      // 1. Gom tổng sản lượng PXK đang hoạt động trong ngày
      const pxkItems = await tx.orderItem.findMany({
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
      });

      const qtyByProduct = new Map<number, Prisma.Decimal>();
      for (const it of pxkItems) {
        const net = Prisma.Decimal.max(ZERO_DEC, it.qtyOrdered.sub(it.qtyReturned));
        if (net.gt(ZERO_DEC)) {
          const cur = qtyByProduct.get(it.productId) ?? ZERO_DEC;
          qtyByProduct.set(it.productId, cur.add(net));
        }
      }

      // 2. Dọn mọi phiếu mã cũ trùng ngày (PSX-DDMMYY / PSX-PXK-DDMMYY) nếu còn sót để mỗi ngày chỉ có 1 phiếu PB-DDMMYY
      const legacyReceipts = await tx.productionReceipt.findMany({
        where: { receiptCode: { in: legacyCodes }, isHidden: false },
        include: { items: true },
      });
      for (const leg of legacyReceipts) {
        for (const oldItem of leg.items) {
          await tx.product.update({
            where: { id: oldItem.productId },
            data: { currentStock: { decrement: oldItem.qty } },
          });
        }
        const legOutMoves = await tx.stockMovement.findMany({
          where: {
            refTable: 'production_receipts',
            refId: leg.id,
            movementType: StockMovementType.production_out,
            materialId: { not: null },
          },
        });
        for (const mv of legOutMoves) {
          if (mv.materialId) {
            await tx.material.update({
              where: { id: mv.materialId },
              data: { currentStock: { increment: mv.qty } },
            });
          }
        }
        await tx.stockMovement.deleteMany({
          where: { refTable: 'production_receipts', refId: leg.id },
        });
        await tx.productionReceipt.update({
          where: { id: leg.id },
          data: { isHidden: true },
        });
      }

      // Kiểm tra xem phiếu PB-DDMMYY của ngày đó đã tồn tại chưa
      const existing = await tx.productionReceipt.findUnique({
        where: { receiptCode },
        include: { items: true },
      });

      // Nếu bếp đã chốt tổng sản xuất cuối ngày thủ công -> giữ nguyên số bếp đã chốt, trừ khi người dùng bấm Đồng bộ lại thủ công
      if (
        !forceOverwrite &&
        existing &&
        !existing.isHidden &&
        (existing.note || '').includes('[Bếp đã chốt]')
      ) {
        return;
      }

      if (existing) {
        // Hoàn trả tồn thành phẩm cũ nếu phiếu đang active
        if (!existing.isHidden) {
          for (const oldItem of existing.items) {
            await tx.product.update({
              where: { id: oldItem.productId },
              data: { currentStock: { decrement: oldItem.qty } },
            });
          }
        }
        const oldOutMoves = await tx.stockMovement.findMany({
          where: {
            refTable: 'production_receipts',
            refId: existing.id,
            movementType: StockMovementType.production_out,
            materialId: { not: null },
          },
        });
        for (const mv of oldOutMoves) {
          if (mv.materialId) {
            await tx.material.update({
              where: { id: mv.materialId },
              data: { currentStock: { increment: mv.qty } },
            });
          }
        }
        await tx.stockMovement.deleteMany({
          where: {
            refTable: 'production_receipts',
            refId: existing.id,
          },
        });
        await tx.productionReceiptItem.deleteMany({
          where: { receiptId: existing.id },
        });
      }

      // Nếu không còn PXK nào trong ngày -> ẩn phiếu tự động
      if (qtyByProduct.size === 0) {
        if (existing && !existing.isHidden) {
          await tx.productionReceipt.update({
            where: { id: existing.id },
            data: { isHidden: true },
          });
        }
        return;
      }

      // 3. Tạo hoặc cập nhật phiếu PSX tự động theo PXK
      const itemsToCreate = Array.from(qtyByProduct.entries()).map(
        ([productId, qty]) => ({
          productId,
          qty: qty.toDecimalPlaces(3),
          note: `Tổng PXK ngày ${dd}/${mm}/${yyyy}`,
        }),
      );

      const receipt = existing
        ? await tx.productionReceipt.update({
            where: { id: existing.id },
            data: {
              isHidden: false,
              productionDate: startOfDay,
              note: `Tự động tổng hợp theo PXK ngày ${dd}/${mm}/${yyyy}`,
              items: { create: itemsToCreate },
            },
          })
        : await tx.productionReceipt.create({
            data: {
              receiptCode,
              productionDate: startOfDay,
              note: `Tự động tổng hợp theo PXK ngày ${dd}/${mm}/${yyyy}`,
              createdBy: userId,
              items: { create: itemsToCreate },
            },
          });

      // 4. Cộng bù tồn thành phẩm & trừ tồn nguyên vật liệu theo BOM cho tổng sản lượng PXK ngày đó
      const productIds = Array.from(qtyByProduct.keys());
      const products = await tx.product.findMany({
        where: { id: { in: productIds } },
        include: { recipeItems: true },
      });

      for (const product of products) {
        const qtyDec = qtyByProduct.get(product.id) ?? ZERO_DEC;
        if (qtyDec.lte(ZERO_DEC)) continue;

        await tx.product.update({
          where: { id: product.id },
          data: { currentStock: { increment: qtyDec } },
        });
        await tx.stockMovement.create({
          data: {
            movementDate: startOfDay,
            movementType: StockMovementType.production_in,
            productId: product.id,
            materialId: null,
            qty: qtyDec,
            refTable: 'production_receipts',
            refId: receipt.id,
            note: `Tự động nhập thành phẩm theo PXK (${receiptCode})`,
            createdBy: userId,
          },
        });

        for (const ri of product.recipeItems) {
          let consumedDec = ZERO_DEC;
          if (ri.qtyPerBatch.gt(ZERO_DEC) && product.batchSize > 0) {
            consumedDec = qtyDec
              .div(product.batchSize)
              .mul(ri.qtyPerBatch)
              .toDecimalPlaces(3, Prisma.Decimal.ROUND_HALF_UP);
          } else if (ri.qty.gt(ZERO_DEC)) {
            consumedDec = qtyDec
              .mul(ri.qty)
              .toDecimalPlaces(3, Prisma.Decimal.ROUND_HALF_UP);
          }
          if (consumedDec.gt(ZERO_DEC)) {
            await tx.material.update({
              where: { id: ri.materialId },
              data: { currentStock: { decrement: consumedDec } },
            });
            await tx.stockMovement.create({
              data: {
                movementDate: startOfDay,
                movementType: StockMovementType.production_out,
                productId: null,
                materialId: ri.materialId,
                qty: consumedDec,
                refTable: 'production_receipts',
                refId: receipt.id,
                note: `Tự động xuất NL theo PXK (${product.code}: ${qtyDec.toFixed(0)} ${product.unit}) - ${receiptCode}`,
                createdBy: userId,
              },
            });
          }
        }
      }
    });
  }

  async submitDailyProduction(
    body: {
      receiptCode?: string;
      productionDate: string;
      note?: string;
      items: Array<{ productId: number; qty: string | number; note?: string }>;
    },
    userId: number,
  ) {
    const dateObj = body.productionDate
      ? new Date(body.productionDate)
      : new Date();
    const rawItems = Array.isArray(body.items) ? body.items : [];
    const validItems = rawItems
      .map((it) => ({
        productId: Number(it.productId),
        qtyNum: Number(it.qty),
        note: it.note?.trim() || null,
      }))
      .filter((it) => it.productId > 0 && !Number.isNaN(it.qtyNum) && it.qtyNum > 0);

    if (validItems.length === 0) {
      throw new BadRequestException(
        'Vui lòng nhập ít nhất 1 sản phẩm có số lượng sản xuất > 0.',
      );
    }

    return this.prisma.$transaction(async (tx: PrismaTx) => {
      // Sinh mã Phiếu Sản Xuất (PSX-DDMMYY, tách riêng hoàn toàn với Phiếu Bếp PB-DDMMYY)
      const dateIso = dateObj.toISOString().slice(0, 10);
      const [yyyy, mm, dd] = dateIso.split('-');
      const baseCode = `PSX-${dd}${mm}${yyyy.slice(-2)}`;
      let receiptCode = body.receiptCode?.trim().toUpperCase() || baseCode;

      if (!body.receiptCode?.trim()) {
        const sameDayPsx = await tx.productionReceipt.findMany({
          where: {
            receiptCode: { startsWith: baseCode },
          },
          select: { receiptCode: true },
        });
        if (sameDayPsx.length > 0) {
          const used = new Set(sameDayPsx.map((r) => r.receiptCode));
          let seq = 2;
          while (used.has(`${baseCode}-${seq}`)) {
            seq++;
          }
          receiptCode = `${baseCode}-${seq}`;
        }
      }

      const productIds = Array.from(new Set(validItems.map((i) => i.productId)));
      const products = await tx.product.findMany({
        where: { id: { in: productIds } },
        include: { recipeItems: true },
      });
      const productMap = new Map(products.map((p) => [p.id, p]));

      const finalizedNote =
        body.note?.trim() || `Phiếu sản xuất cuối ngày ${dd}/${mm}/${yyyy}`;

      const receipt = await tx.productionReceipt.create({
        data: {
          receiptCode,
          productionDate: dateObj,
          note: finalizedNote,
          createdBy: userId,
          items: {
            create: validItems.map((it) => ({
              productId: it.productId,
              qty: new Prisma.Decimal(it.qtyNum).toDecimalPlaces(3),
              note: it.note,
            })),
          },
        },
      });

      let updatedCount = 0;
      let totalQty = 0;
      let materialDeductionCount = 0;

      for (const it of validItems) {
        const product = productMap.get(it.productId);
        if (!product) continue;

        const qtyDec = new Prisma.Decimal(it.qtyNum).toDecimalPlaces(3);

        // 1. Cộng tồn thành phẩm
        await tx.product.update({
          where: { id: product.id },
          data: { currentStock: { increment: qtyDec } },
        });

        await tx.stockMovement.create({
          data: {
            movementDate: dateObj,
            movementType: StockMovementType.production_in,
            productId: product.id,
            materialId: null,
            qty: qtyDec,
            refTable: 'production_receipts',
            refId: receipt.id,
            note:
              it.note ||
              body.note?.trim() ||
              `Nhập thành phẩm theo phiếu sản xuất ${receiptCode}`,
            createdBy: userId,
          },
        });

        // 2. Tự động trừ tồn nguyên vật liệu theo BOM (công thức 1 mẻ)
        for (const ri of product.recipeItems) {
          let consumedDec = ZERO_DEC;
          if (ri.qtyPerBatch.gt(ZERO_DEC) && product.batchSize > 0) {
            consumedDec = qtyDec
              .div(product.batchSize)
              .mul(ri.qtyPerBatch)
              .toDecimalPlaces(3, Prisma.Decimal.ROUND_HALF_UP);
          } else if (ri.qty.gt(ZERO_DEC)) {
            consumedDec = qtyDec
              .mul(ri.qty)
              .toDecimalPlaces(3, Prisma.Decimal.ROUND_HALF_UP);
          }

          if (consumedDec.gt(ZERO_DEC)) {
            await tx.material.update({
              where: { id: ri.materialId },
              data: { currentStock: { decrement: consumedDec } },
            });

            await tx.stockMovement.create({
              data: {
                movementDate: dateObj,
                movementType: StockMovementType.production_out,
                productId: null,
                materialId: ri.materialId,
                qty: consumedDec,
                refTable: 'production_receipts',
                refId: receipt.id,
                note: `Xuất NL cho ${product.code} (${qtyDec.toFixed(0)} ${product.unit}) - Phiếu ${receiptCode}`,
                createdBy: userId,
              },
            });
            materialDeductionCount++;
          }
        }

        updatedCount++;
        totalQty += it.qtyNum;
      }

      return {
        success: true,
        receiptCode,
        receiptId: receipt.id.toString(),
        updatedCount,
        totalQty,
        materialDeductionCount,
        message: `Đã tạo Phiếu sản xuất ${receiptCode} (+${totalQty} SP, trừ ${materialDeductionCount} lượt nguyên liệu)`,
      };
    });
  }
}
