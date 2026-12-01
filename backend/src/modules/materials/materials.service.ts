import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  CreateMaterialDto,
  QueryMaterialsDto,
  UpdateMaterialDto,
} from './dto/materials.dto';

@Injectable()
export class MaterialsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Trang 19: Danh sách nguyên vật liệu kèm nhà cung cấp mặc định, min_stock và hỗ trợ Soft Delete.
   */
  async listMaterials(query: QueryMaterialsDto) {
    const materials = await this.prisma.material.findMany({
      where: {
        ...(query.includeHidden ? {} : { isHidden: false }),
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
        supplier: true,
      },
      orderBy: [{ isHidden: 'asc' }, { id: 'asc' }],
    });

    return materials.map((m) => ({
      id: m.id,
      code: m.code,
      name: m.name,
      unit: this.normalizeUnit(m.unit),
      unitPrice: m.unitPrice.toFixed(2),
      minStock: m.minStock.toFixed(3),
      currentStock: m.currentStock.toFixed(3),
      note: m.note,
      supplierId: m.supplierId,
      supplierName: m.supplier?.name ?? null,
      isHidden: m.isHidden,
    }));
  }

  private normalizeUnit(unit?: string | null): string {
    const trimmed = (unit ?? '').trim();
    if (!trimmed) return '';
    return trimmed.charAt(0).toUpperCase() + trimmed.slice(1).toLowerCase();
  }

  /**
   * Trang 19: Tạo mới nguyên vật liệu (số lượng Decimal(15,3) cho min_stock).
   */
  async createMaterial(dto: CreateMaterialDto) {
    const cleanCode = dto.code.trim();
    const existing = await this.prisma.material.findUnique({
      where: { code: cleanCode },
    });
    if (existing) {
      if (existing.isHidden) {
        // Nếu mã này thuộc NVL đã xóa mềm (ẩn) trước đó → khôi phục & cập nhật lại thông tin mới
        return this.prisma.material.update({
          where: { id: existing.id },
          data: {
            isHidden: false,
            name: dto.name.trim(),
            unit: this.normalizeUnit(dto.unit),
            unitPrice: new Prisma.Decimal(dto.unitPrice ?? 0).toDecimalPlaces(2),
            minStock: new Prisma.Decimal(dto.minStock).toDecimalPlaces(3),
            currentStock: new Prisma.Decimal(dto.currentStock ?? 0).toDecimalPlaces(3),
            note: dto.note?.trim() ?? null,
          },
        });
      }
      throw new BadRequestException(
        `Mã nguyên vật liệu '${cleanCode}' đã tồn tại (${existing.name}). Vui lòng chọn mã khác.`,
      );
    }

    const created = await this.prisma.material.create({
      data: {
        code: cleanCode,
        name: dto.name.trim(),
        unit: this.normalizeUnit(dto.unit),
        unitPrice: new Prisma.Decimal(dto.unitPrice ?? 0).toDecimalPlaces(2),
        minStock: new Prisma.Decimal(dto.minStock).toDecimalPlaces(3),
        currentStock: new Prisma.Decimal(dto.currentStock ?? 0).toDecimalPlaces(3),
        note: dto.note?.trim() ?? null,
        supplierId: dto.supplierId ?? null,
        isHidden: false,
      },
      include: {
        supplier: true,
      },
    });

    return {
      ...created,
      unitPrice: created.unitPrice.toFixed(2),
      minStock: created.minStock.toFixed(3),
      currentStock: created.currentStock.toFixed(3),
    };
  }

  /**
   * Trang 19: Cập nhật nguyên vật liệu hoặc Soft Delete (isHidden).
   */
  async updateMaterial(id: number, dto: UpdateMaterialDto) {
    const existing = await this.prisma.material.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Không tìm thấy nguyên vật liệu ID #${id}.`);
    }

    const updated = await this.prisma.material.update({
      where: { id },
      data: {
        ...(dto.code !== undefined ? { code: dto.code.trim() } : {}),
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.unit !== undefined ? { unit: this.normalizeUnit(dto.unit) } : {}),
        ...(dto.unitPrice !== undefined
          ? { unitPrice: new Prisma.Decimal(dto.unitPrice).toDecimalPlaces(2) }
          : {}),
        ...(dto.minStock !== undefined
          ? { minStock: new Prisma.Decimal(dto.minStock).toDecimalPlaces(3) }
          : {}),
        ...(dto.currentStock !== undefined
          ? { currentStock: new Prisma.Decimal(dto.currentStock).toDecimalPlaces(3) }
          : {}),
        ...(dto.note !== undefined ? { note: dto.note } : {}),
        ...(dto.supplierId !== undefined ? { supplierId: dto.supplierId } : {}),
        ...(dto.isHidden !== undefined ? { isHidden: dto.isHidden } : {}),
      },
      include: {
        supplier: true,
      },
    });

    return {
      ...updated,
      unitPrice: updated.unitPrice.toFixed(2),
      minStock: updated.minStock.toFixed(3),
      currentStock: updated.currentStock.toFixed(3),
    };
  }

  /**
   * Reset tồn kho của toàn bộ nguyên vật liệu về 0.
   */
  async resetAllStock() {
    const result = await this.prisma.material.updateMany({
      data: {
        currentStock: new Prisma.Decimal(0).toDecimalPlaces(3),
      },
    });
    return { updatedCount: result.count };
  }
}
