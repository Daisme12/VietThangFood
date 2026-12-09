import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { syncUnpaidOrdersVat } from '../../common/utils/sync-orders-vat.util';
import {
  BulkUpdateSafetyStockDto,
  CreateProductDto,
  QueryProductsDto,
  UpdateProductDto,
} from './dto/products.dto';

@Injectable()
export class ProductsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Trang 18 & Trang 10: Danh sách thành phẩm kèm danh mục và định mức an toàn.
   * Hỗ trợ Soft Delete (isHidden).
   */
  async listProducts(query: QueryProductsDto) {
    const products = await this.prisma.product.findMany({
      where: {
        ...(query.includeHidden ? {} : { isHidden: false }),
        ...(query.categoryId ? { categoryId: query.categoryId } : {}),
        ...(query.search
          ? {
              OR: [
                { code: { contains: query.search.trim() } },
                { name: { contains: query.search.trim() } },
              ],
            }
          : {}),
      },
      include: {
        category: true,
        _count: {
          select: { recipeItems: true },
        },
      },
      orderBy: [{ isHidden: 'asc' }, { id: 'asc' }],
    });

    return products.map((p) => ({
      id: p.id,
      categoryId: p.categoryId,
      categoryName: p.category?.name ?? '—',
      code: p.code,
      name: p.name,
      packageSpec: p.packageSpec,
      unit: this.normalizeUnit(p.unit),
      costPrice: p.costPrice.toFixed(2),
      price: p.price.toFixed(2),
      vatRate: p.vatRate.toFixed(2),
      batchSize: p.batchSize,
      safetyStock: p.safetyStock.toFixed(3),
      productionQuota: p.productionQuota.toFixed(3),
      currentStock: p.currentStock.toFixed(3),
      note: p.note,
      isHidden: p.isHidden,
      createdAt: p.createdAt.toISOString(),
      recipeCount: p._count.recipeItems,
    }));
  }

  private normalizeUnit(unit?: string | null): string {
    const trimmed = (unit ?? '').trim();
    if (!trimmed) return '';
    return trimmed.charAt(0).toUpperCase() + trimmed.slice(1).toLowerCase();
  }

  /**
   * Trang 18: Tạo mới sản phẩm (VAT mặc định 8%, Decimal(15,2) cho giá, batchSize mặc định 50).
   */
  async createProduct(dto: CreateProductDto) {
    const existing = await this.prisma.product.findUnique({
      where: { code: dto.code.trim() },
    });
    if (existing) {
      throw new BadRequestException(
        `Mã SKU '${dto.code}' đã tồn tại trong hệ thống.`,
      );
    }

    const created = await this.prisma.product.create({
      data: {
        categoryId: dto.categoryId,
        code: dto.code.trim(),
        name: dto.name.trim(),
        packageSpec: dto.packageSpec?.trim() ?? null,
        unit: this.normalizeUnit(dto.unit),
        costPrice: new Prisma.Decimal(dto.costPrice ?? 0).toDecimalPlaces(2),
        price: new Prisma.Decimal(dto.price).toDecimalPlaces(2),
        vatRate: new Prisma.Decimal(dto.vatRate ?? 0).toDecimalPlaces(2),
        batchSize: dto.batchSize ?? 50,
        safetyStock: new Prisma.Decimal(dto.safetyStock ?? 0).toDecimalPlaces(3),
        productionQuota: new Prisma.Decimal(dto.productionQuota ?? 0).toDecimalPlaces(3),
        currentStock: new Prisma.Decimal(dto.currentStock ?? 0).toDecimalPlaces(3),
        note: dto.note?.trim() ?? null,
        isHidden: false,
      },
      include: {
        category: true,
      },
    });

    return {
      ...created,
      costPrice: created.costPrice.toFixed(2),
      price: created.price.toFixed(2),
      vatRate: created.vatRate.toFixed(2),
      safetyStock: created.safetyStock.toFixed(3),
      productionQuota: created.productionQuota.toFixed(3),
      currentStock: created.currentStock.toFixed(3),
      createdAt: created.createdAt.toISOString(),
    };
  }

  /**
   * Trang 18: Cập nhật sản phẩm hoặc Soft Delete (isHidden).
   */
  async updateProduct(id: number, dto: UpdateProductDto) {
    const existing = await this.prisma.product.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Không tìm thấy sản phẩm ID #${id}.`);
    }

    const updated = await this.prisma.product.update({
      where: { id },
      data: {
        ...(dto.categoryId !== undefined ? { categoryId: dto.categoryId } : {}),
        ...(dto.code !== undefined ? { code: dto.code.trim() } : {}),
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.packageSpec !== undefined
          ? { packageSpec: dto.packageSpec?.trim() || null }
          : {}),
        ...(dto.unit !== undefined ? { unit: this.normalizeUnit(dto.unit) } : {}),
        ...(dto.costPrice !== undefined
          ? { costPrice: new Prisma.Decimal(dto.costPrice).toDecimalPlaces(2) }
          : {}),
        ...(dto.price !== undefined
          ? { price: new Prisma.Decimal(dto.price).toDecimalPlaces(2) }
          : {}),
        ...(dto.batchSize !== undefined ? { batchSize: dto.batchSize } : {}),
        ...(dto.note !== undefined ? { note: dto.note } : {}),
        ...(dto.vatRate !== undefined
          ? { vatRate: new Prisma.Decimal(dto.vatRate).toDecimalPlaces(2) }
          : {}),
        ...(dto.safetyStock !== undefined
          ? {
              safetyStock: new Prisma.Decimal(dto.safetyStock).toDecimalPlaces(
                3,
              ),
            }
          : {}),
        ...(dto.productionQuota !== undefined
          ? {
              productionQuota: new Prisma.Decimal(
                dto.productionQuota,
              ).toDecimalPlaces(3),
            }
          : {}),
        ...(dto.currentStock !== undefined
          ? {
              currentStock: new Prisma.Decimal(
                dto.currentStock,
              ).toDecimalPlaces(3),
            }
          : {}),
        ...(dto.isHidden !== undefined ? { isHidden: dto.isHidden } : {}),
      },
    });

    // Nếu giá bán mặc định mới trùng với giá đã sửa theo khu vực -> tự động gỡ bản ghi giá riêng trùng đó để đồng bộ về Mặc định
    if (dto.price !== undefined) {
      await this.prisma.productRegionPrice.deleteMany({
        where: {
          productId: id,
          unitPrice: updated.price,
        },
      });
    }

    // Tự động đồng bộ lại % VAT của các đơn chưa thu tiền chứa sản phẩm này
    if (dto.vatRate !== undefined) {
      await syncUnpaidOrdersVat(this.prisma, { productId: id });
    }

    return {
      ...updated,
      costPrice: updated.costPrice.toFixed(2),
      price: updated.price.toFixed(2),
      vatRate: updated.vatRate.toFixed(2),
      safetyStock: updated.safetyStock.toFixed(3),
      productionQuota: updated.productionQuota.toFixed(3),
      currentStock: updated.currentStock.toFixed(3),
      createdAt: updated.createdAt.toISOString(),
    };
  }

  /**
   * Trang 10: Cài đặt hàng loạt Định mức an toàn (safety_stock) cho từng thành phẩm.
   */
  async bulkUpdateSafetyStock(dto: BulkUpdateSafetyStockDto) {
    return this.prisma.$transaction(async (tx) => {
      for (const item of dto.items) {
        await tx.product.update({
          where: { id: item.productId },
          data: {
            safetyStock: new Prisma.Decimal(item.safetyStock).toDecimalPlaces(
              3,
            ),
          },
        });
      }

      return {
        updatedCount: dto.items.length,
        message: `Đã cập nhật định mức an toàn (safety_stock) cho ${dto.items.length} thành phẩm.`,
      };
    });
  }
}
