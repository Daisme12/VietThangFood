import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, StockMovementType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  CreatePurchaseReceiptDto,
  PurchaseFilterQueryDto,
} from './dto/inventory.dto';
import {
  PrismaTx,
  PurchaseReceiptGroupView,
  PurchaseReceiptLineView,
  ZERO_DEC,
} from './inventory.types';

@Injectable()
export class InventoryPurchaseService {
  constructor(private readonly prisma: PrismaService) {}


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
}
