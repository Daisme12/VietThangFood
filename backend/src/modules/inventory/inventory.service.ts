import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OrderStatus, Prisma, StockMovementType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  CreatePurchaseReceiptDto,
  InventoryReportQueryDto,
  InventoryTargetType,
  PurchaseFilterQueryDto,
  RecordWasteLossDto,
  SubmitDailyStocktakeDto,
} from './dto/inventory.dto';

type PrismaTx = Prisma.TransactionClient;

const ZERO_DEC = new Prisma.Decimal(0);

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

@Injectable()
export class InventoryService {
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
  // TRANG 11: DANH SÁCH HÀNG NHẬP & TẠO PHIẾU NHẬP (purchase_items)
  // ==========================================================================

  /**
   * Lấy danh sách phiếu nhập kho (gom nhóm theo receipt_code) kèm bộ lọc:
   * - Khoảng ngày (fromDate, toDate)
   * - Nhà cung cấp (supplierId)
   * - Nguyên liệu (materialId)
   * - Từ khóa mã phiếu / ghi chú (keyword)
   */
  async getPurchaseReceipts(
    query: PurchaseFilterQueryDto,
  ): Promise<PurchaseReceiptGroupView[]> {
    const whereClause: Prisma.PurchaseItemWhereInput = {
      isHidden: false,
    };

    if (query.fromDate || query.toDate) {
      whereClause.receiptDate = {};
      if (query.fromDate) {
        whereClause.receiptDate.gte = new Date(query.fromDate);
      }
      if (query.toDate) {
        whereClause.receiptDate.lte = new Date(query.toDate);
      }
    }

    if (query.supplierId) {
      whereClause.supplierId = query.supplierId;
    }

    if (query.materialId) {
      whereClause.materialId = query.materialId;
    }

    if (query.keyword && query.keyword.trim() !== '') {
      const kw = query.keyword.trim();
      whereClause.OR = [
        { receiptCode: { contains: kw } },
        { note: { contains: kw } },
        { supplier: { name: { contains: kw } } },
        { material: { name: { contains: kw } } },
      ];
    }

    const rows = await this.prisma.purchaseItem.findMany({
      where: whereClause,
      include: {
        supplier: true,
        material: true,
        createdByUser: {
          select: {
            id: true,
            fullName: true,
          },
        },
      },
      orderBy: [{ receiptDate: 'desc' }, { id: 'desc' }],
    });

    const groupedMap = new Map<
      string,
      {
        receiptCode: string;
        receiptDate: string;
        supplierId: number;
        supplierCode: string;
        supplierName: string;
        createdBy: number;
        createdByName: string;
        createdAt: string;
        totalAmountDec: Prisma.Decimal;
        lines: PurchaseReceiptLineView[];
      }
    >();

    for (const row of rows) {
      const dateStr = row.receiptDate.toISOString().slice(0, 10);
      const lineView: PurchaseReceiptLineView = {
        id: row.id.toString(),
        receiptCode: row.receiptCode,
        receiptDate: dateStr,
        materialId: row.materialId,
        materialCode: row.material.code,
        materialName: row.material.name,
        unit: row.material.unit,
        qty: row.qty.toFixed(3),
        unitPrice: row.unitPrice.toFixed(2),
        lineTotal: row.lineTotal.toFixed(2),
        note: row.note,
      };

      const existing = groupedMap.get(row.receiptCode);
      if (existing) {
        existing.totalAmountDec = existing.totalAmountDec.add(row.lineTotal);
        existing.lines.push(lineView);
      } else {
        groupedMap.set(row.receiptCode, {
          receiptCode: row.receiptCode,
          receiptDate: dateStr,
          supplierId: row.supplierId,
          supplierCode: row.supplier.code,
          supplierName: row.supplier.name,
          createdBy: row.createdBy,
          createdByName: row.createdByUser.fullName,
          createdAt: row.createdAt.toISOString(),
          totalAmountDec: row.lineTotal,
          lines: [lineView],
        });
      }
    }

    return Array.from(groupedMap.values()).map((group) => ({
      receiptCode: group.receiptCode,
      receiptDate: group.receiptDate,
      supplierId: group.supplierId,
      supplierCode: group.supplierCode,
      supplierName: group.supplierName,
      createdBy: group.createdBy,
      createdByName: group.createdByName,
      createdAt: group.createdAt,
      totalAmount: group.totalAmountDec.toFixed(2),
      lineCount: group.lines.length,
      lines: group.lines,
    }));
  }

  /**
   * Tạo phiếu nhập kho nguyên vật liệu trong Database Transaction (Serializable):
   * 1. Lưu từng dòng nguyên liệu vào bảng `purchase_items`.
   * 2. Tự động ghi 1 dòng tương ứng vào `stock_movements` (`movement_type = 'import'`, `ref_table = 'purchase_items'`, `ref_id = purchaseItem.id`) để tăng tồn kho nguyên liệu tức thì.
   */
  async createPurchaseReceipt(
    dto: CreatePurchaseReceiptDto,
    userId: number,
  ): Promise<PurchaseReceiptGroupView> {
    return this.prisma.$transaction(
      async (tx: PrismaTx): Promise<PurchaseReceiptGroupView> => {
        const supplier = await tx.supplier.findFirst({
          where: { id: dto.supplierId, isHidden: false },
        });

        if (!supplier) {
          throw new NotFoundException(
            `Không tìm thấy nhà cung cấp có ID #${dto.supplierId}.`,
          );
        }

        const materialIds = Array.from(
          new Set(dto.items.map((item) => item.materialId)),
        );
        const materials = await tx.material.findMany({
          where: { id: { in: materialIds }, isHidden: false },
        });

        if (materials.length !== materialIds.length) {
          throw new BadRequestException(
            'Một hoặc nhiều nguyên vật liệu trong phiếu nhập không tồn tại hoặc đã bị ẩn.',
          );
        }

        const materialMap = new Map(materials.map((m) => [m.id, m]));

        const receiptDateObj = new Date(dto.receiptDate);
        const compactDate = dto.receiptDate.replace(/-/g, '');
        const receiptCode =
          dto.receiptCode && dto.receiptCode.trim() !== ''
            ? dto.receiptCode.trim().toUpperCase()
            : `PN-${compactDate}-${Date.now().toString().slice(-4)}`;

        let totalReceiptAmount = ZERO_DEC;
        const createdLines: PurchaseReceiptLineView[] = [];

        for (const lineInput of dto.items) {
          const material = materialMap.get(lineInput.materialId)!;
          const qtyDec = new Prisma.Decimal(lineInput.qty).toDecimalPlaces(
            3,
            Prisma.Decimal.ROUND_HALF_UP,
          );
          const unitPriceDec = new Prisma.Decimal(
            lineInput.unitPrice,
          ).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

          if (qtyDec.lte(ZERO_DEC)) {
            throw new BadRequestException(
              `Số lượng nhập của nguyên liệu "${material.name}" phải lớn hơn 0.`,
            );
          }

          if (unitPriceDec.lt(ZERO_DEC)) {
            throw new BadRequestException(
              `Đơn giá nhập của nguyên liệu "${material.name}" không được âm.`,
            );
          }

          // Tự tính thành tiền chuẩn Decimal(15, 2)
          const lineTotalDec = qtyDec
            .mul(unitPriceDec)
            .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

          totalReceiptAmount = totalReceiptAmount.add(lineTotalDec);

          // Bước 1: Ghi nhận chi tiết vào bảng purchase_items
          const createdPurchaseItem = await tx.purchaseItem.create({
            data: {
              receiptCode,
              receiptDate: receiptDateObj,
              supplierId: supplier.id,
              materialId: material.id,
              qty: qtyDec,
              unitPrice: unitPriceDec,
              lineTotal: lineTotalDec,
              note: lineInput.note ?? dto.note ?? null,
              createdBy: userId,
            },
          });

          // Bước 2: Tự động ghi 1 dòng vào stock_movements (movement_type = 'import', ref_table = 'purchase_items')
          await tx.stockMovement.create({
            data: {
              movementDate: receiptDateObj,
              movementType: StockMovementType.import,
              productId: null,
              materialId: material.id,
              qty: qtyDec,
              refTable: 'purchase_items',
              refId: createdPurchaseItem.id,
              note: `Nhập kho theo phiếu ${receiptCode} - NCC: ${supplier.name}`,
              createdBy: userId,
            },
          });

          // Bước 3: Cộng trực tiếp vào tồn kho nguyên vật liệu (materials.current_stock)
          await tx.material.update({
            where: { id: material.id },
            data: { currentStock: { increment: qtyDec } },
          });

          createdLines.push({
            id: createdPurchaseItem.id.toString(),
            receiptCode,
            receiptDate: dto.receiptDate,
            materialId: material.id,
            materialCode: material.code,
            materialName: material.name,
            unit: material.unit,
            qty: qtyDec.toFixed(3),
            unitPrice: unitPriceDec.toFixed(2),
            lineTotal: lineTotalDec.toFixed(2),
            note: createdPurchaseItem.note,
          });
        }

        const creator = await tx.user.findUnique({
          where: { id: userId },
          select: { fullName: true },
        });

        return {
          receiptCode,
          receiptDate: dto.receiptDate,
          supplierId: supplier.id,
          supplierCode: supplier.code,
          supplierName: supplier.name,
          createdBy: userId,
          createdByName: creator?.fullName ?? 'Nhân viên kho',
          createdAt: new Date().toISOString(),
          totalAmount: totalReceiptAmount.toFixed(2),
          lineCount: createdLines.length,
          lines: createdLines,
        };
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      },
    );
  }

  async updatePurchaseReceipt(
    code: string,
    dto: CreatePurchaseReceiptDto,
    userId: number,
  ): Promise<PurchaseReceiptGroupView> {
    const targetCode = (code || dto.receiptCode || '').trim();
    if (!targetCode) {
      throw new BadRequestException('Thiếu mã phiếu nhập kho cần cập nhật.');
    }

    await this.prisma.$transaction(async (tx: PrismaTx) => {
      const existingItems = await tx.purchaseItem.findMany({
        where: { receiptCode: targetCode, isHidden: false },
        select: { id: true, materialId: true, qty: true },
      });
      if (existingItems.length > 0) {
        for (const item of existingItems) {
          await tx.material.update({
            where: { id: item.materialId },
            data: { currentStock: { decrement: item.qty } },
          });
        }
        const ids = existingItems.map((i) => i.id);
        await tx.stockMovement.deleteMany({
          where: {
            refTable: 'purchase_items',
            refId: { in: ids },
          },
        });
        await tx.purchaseItem.deleteMany({
          where: { id: { in: ids } },
        });
      }
    });

    return this.createPurchaseReceipt(
      {
        ...dto,
        receiptCode: dto.receiptCode?.trim() || targetCode,
      },
      userId,
    );
  }

  async deletePurchaseReceipt(code: string): Promise<boolean> {
    const targetCode = (code || '').trim();
    if (!targetCode) {
      throw new BadRequestException('Thiếu mã phiếu nhập kho cần xóa.');
    }

    await this.prisma.$transaction(async (tx: PrismaTx) => {
      const existingItems = await tx.purchaseItem.findMany({
        where: { receiptCode: targetCode, isHidden: false },
        select: { id: true, materialId: true, qty: true },
      });
      if (existingItems.length > 0) {
        for (const item of existingItems) {
          await tx.material.update({
            where: { id: item.materialId },
            data: { currentStock: { decrement: item.qty } },
          });
        }
        const ids = existingItems.map((i) => i.id);
        await tx.stockMovement.deleteMany({
          where: {
            refTable: 'purchase_items',
            refId: { in: ids },
          },
        });
        await tx.purchaseItem.updateMany({
          where: { id: { in: ids } },
          data: { isHidden: true },
        });
      }
    });

    return true;
  }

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
      const signed = this.resolveSignedQty(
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
      const signedQty = this.resolveSignedQty(row.movementType, rawQty);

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
      const signed = this.resolveSignedQty(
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
      const signedQty = this.resolveSignedQty(row.movementType, rawQty);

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

  private resolveSignedQty(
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
}
