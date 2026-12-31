import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { syncUnpaidOrdersVat } from '../../common/utils/sync-orders-vat.util';
import {
  CreateCustomerDto,
  CreateCustomerLocationDto,
  QueryCustomersDto,
  UpdateCustomerDto,
  UpdateCustomerLocationDto,
} from './dto/customers.dto';

@Injectable()
export class CustomersService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Trang 17: Danh sách khách hàng kèm các địa điểm giao hàng (1 - N).
   * Tuân thủ Quy tắc 6.1 (Soft Delete: hỗ trợ ẩn và hiện cả mục đã ẩn).
   */
  async listCustomers(query: QueryCustomersDto) {
    const customers = await this.prisma.customer.findMany({
      where: {
        ...(query.includeHidden ? {} : { isHidden: false }),
        ...(query.search
          ? {
              OR: [
                { code: { contains: query.search.trim() } },
                { name: { contains: query.search.trim() } },
                { taxCode: { contains: query.search.trim() } },
              ],
            }
          : {}),
      },
      include: {
        locations: {
          where: query.includeHidden ? {} : { isHidden: false },
          orderBy: [{ isHidden: 'asc' }, { id: 'asc' }],
        },
        customerProducts: {
          select: { productId: true },
        },
      },
      orderBy: [{ isHidden: 'asc' }, { id: 'desc' }],
    });

    return customers.map(({ customerProducts, ...c }) => ({
      ...c,
      allowedProductIds: customerProducts.map((cp) => cp.productId),
      createdAt: c.createdAt.toISOString(),
    }));
  }

  /**
   * Trang 17: Tạo mới khách hàng và danh sách địa điểm giao hàng ban đầu.
   */
  async createCustomer(dto: CreateCustomerDto) {
    const existing = await this.prisma.customer.findUnique({
      where: { code: dto.code.trim() },
    });
    if (existing) {
      throw new BadRequestException(
        `Mã khách hàng '${dto.code}' đã tồn tại trong hệ thống.`,
      );
    }

    const created = await this.prisma.customer.create({
      data: {
        code: dto.code.trim(),
        name: dto.name.trim(),
        taxCode: dto.taxCode?.trim() ?? null,
        phone: dto.phone?.trim() ?? null,
        address: dto.address?.trim() ?? null,
        representative: dto.representative?.trim() ?? null,
        openingDebt:
          dto.openingDebt !== undefined && Number.isFinite(Number(dto.openingDebt))
            ? Number(dto.openingDebt)
            : 0,
        note: dto.note?.trim() ?? null,
        isHidden: false,
        ...(dto.locations && dto.locations.length > 0
          ? {
              locations: {
                create: dto.locations.map((loc) => ({
                  name: loc.name.trim(),
                  address: (loc.address ?? '').trim(),
                  receiverName: loc.receiverName?.trim() ?? null,
                  receiverPhone: loc.receiverPhone?.trim() ?? null,
                  isHidden: false,
                })),
              },
            }
          : {}),
      },
      include: {
        locations: true,
      },
    });

    return {
      ...created,
      allowedProductIds: [] as number[],
      createdAt: created.createdAt.toISOString(),
    };
  }

  /**
   * Trang 17: Cập nhật khách hàng hoặc Soft Delete (isHidden = true / false).
   */
  async updateCustomer(customerId: number, dto: UpdateCustomerDto) {
    const customer = await this.prisma.customer.findUnique({
      where: { id: customerId },
    });
    if (!customer) {
      throw new NotFoundException(
        `Không tìm thấy khách hàng ID #${customerId}.`,
      );
    }

    const updated = await this.prisma.customer.update({
      where: { id: customerId },
      data: {
        ...(dto.code !== undefined ? { code: dto.code.trim() } : {}),
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.taxCode !== undefined ? { taxCode: dto.taxCode } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
        ...(dto.address !== undefined ? { address: dto.address?.trim() || null } : {}),
        ...(dto.representative !== undefined
          ? { representative: dto.representative?.trim() || null }
          : {}),
        ...(dto.openingDebt !== undefined && Number.isFinite(Number(dto.openingDebt))
          ? { openingDebt: Number(dto.openingDebt) }
          : {}),
        ...(dto.note !== undefined ? { note: dto.note } : {}),
        ...(dto.isHidden !== undefined ? { isHidden: dto.isHidden } : {}),
      },
      include: {
        locations: true,
      },
    });

    return {
      ...updated,
      createdAt: updated.createdAt.toISOString(),
    };
  }

  /**
   * Trang 17: Thêm địa điểm giao hàng mới cho khách hàng (Quan hệ 1 - N).
   */
  async addCustomerLocation(
    customerId: number,
    dto: CreateCustomerLocationDto,
  ) {
    const customer = await this.prisma.customer.findUnique({
      where: { id: customerId },
    });
    if (!customer) {
      throw new NotFoundException(
        `Không tìm thấy khách hàng ID #${customerId}.`,
      );
    }

    return this.prisma.customerLocation.create({
      data: {
        customerId,
        code: dto.code?.trim() ?? null,
        name: dto.name.trim(),
        warehouseName: dto.warehouseName?.trim() || null,
        address: (dto.address ?? '').trim(),
        receiverName: dto.receiverName?.trim() ?? null,
        receiverPhone: dto.receiverPhone?.trim() ?? null,
        salesPerson: dto.salesPerson?.trim() ?? null,
        regionId: dto.regionId ?? null,
        shipperId: dto.shipperId ?? null,
        printCopies: dto.printCopies ?? 2,
        applyVat: dto.applyVat ?? true,
        showPriceOnSlip: dto.showPriceOnSlip ?? false,
        fixedShipFee: dto.fixedShipFee ?? 0,
        isHidden: false,
      },
    });
  }

  /**
   * Trang 17: Cập nhật hoặc Ẩn/Hiện (Soft Delete) địa điểm giao hàng.
   */
  async updateCustomerLocation(
    locationId: number,
    dto: UpdateCustomerLocationDto,
  ) {
    const location = await this.prisma.customerLocation.findUnique({
      where: { id: locationId },
    });
    if (!location) {
      throw new NotFoundException(
        `Không tìm thấy địa điểm giao hàng ID #${locationId}.`,
      );
    }

    if (dto.customerId !== undefined && dto.customerId !== location.customerId) {
      const targetCustomer = await this.prisma.customer.findUnique({
        where: { id: dto.customerId },
        select: { id: true },
      });
      if (!targetCustomer) {
        throw new NotFoundException(
          `Không tìm thấy khách hàng ID #${dto.customerId}.`,
        );
      }
    }

    const updated = await this.prisma.customerLocation.update({
      where: { id: locationId },
      data: {
        ...(dto.customerId !== undefined ? { customerId: dto.customerId } : {}),
        ...(dto.code !== undefined ? { code: dto.code?.trim() || null } : {}),
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.warehouseName !== undefined
          ? { warehouseName: dto.warehouseName?.trim() || null }
          : {}),
        ...(dto.address !== undefined ? { address: dto.address.trim() } : {}),
        ...(dto.receiverName !== undefined
          ? { receiverName: dto.receiverName }
          : {}),
        ...(dto.receiverPhone !== undefined
          ? { receiverPhone: dto.receiverPhone }
          : {}),
        ...(dto.salesPerson !== undefined
          ? { salesPerson: dto.salesPerson?.trim() || null }
          : {}),
        ...(dto.regionId !== undefined ? { regionId: dto.regionId } : {}),
        ...(dto.shipperId !== undefined ? { shipperId: dto.shipperId } : {}),
        ...(dto.printCopies !== undefined
          ? { printCopies: dto.printCopies }
          : {}),
        ...(dto.applyVat !== undefined ? { applyVat: dto.applyVat } : {}),
        ...(dto.showPriceOnSlip !== undefined
          ? { showPriceOnSlip: dto.showPriceOnSlip }
          : {}),
        ...(dto.fixedShipFee !== undefined
          ? { fixedShipFee: Math.max(0, Number(dto.fixedShipFee) || 0) }
          : {}),
        ...(dto.isHidden !== undefined ? { isHidden: dto.isHidden } : {}),
      },
    });

    // Tự động đồng bộ lại VAT cho tất cả đơn chưa thu của điểm giao hàng này (chỉ khi applyVat thực sự thay đổi)
    if (dto.applyVat !== undefined && dto.applyVat !== location.applyVat) {
      await syncUnpaidOrdersVat(this.prisma, { locationId });
    }

    return updated;
  }

  /**
   * Đồng bộ lại customer_id cho toàn bộ đơn hàng (PGH/PXK), phiếu thu công nợ
   * và nguồn Zalo theo đúng khách hàng hiện tại của từng điểm giao hàng.
   */
  async syncOrdersAndDebtCustomersByLocations() {
    const [updatedOrders, updatedDebtReceipts, updatedZaloSources] =
      await this.prisma.$transaction(async (tx) => {
        const ordersCount = await tx.$executeRaw`
          UPDATE orders o
          INNER JOIN customer_locations l ON o.location_id = l.id
          SET o.customer_id = l.customer_id
          WHERE o.customer_id <> l.customer_id
        `;

        const receiptsCount = await tx.$executeRaw`
          UPDATE debt_receipts d
          INNER JOIN customer_locations l ON d.location_id = l.id
          SET d.customer_id = l.customer_id
          WHERE d.location_id IS NOT NULL
            AND d.customer_id <> l.customer_id
        `;

        const zaloCount = await tx.$executeRaw`
          UPDATE zalo_sources z
          INNER JOIN customer_locations l ON z.location_id = l.id
          SET z.customer_id = l.customer_id
          WHERE z.location_id IS NOT NULL
            AND z.customer_id <> l.customer_id
        `;

        return [
          Number(ordersCount) || 0,
          Number(receiptsCount) || 0,
          Number(zaloCount) || 0,
        ];
      });

    return {
      updatedOrders,
      updatedDebtReceipts,
      updatedZaloSources,
    };
  }

  async listRegions() {
    return this.prisma.region.findMany({
      orderBy: [{ isHidden: 'asc' }, { id: 'asc' }],
    });
  }

  async createRegion(body: {
    code: string;
    name: string;
    description?: string;
    note?: string;
  }) {
    return this.prisma.region.create({
      data: {
        code: body.code.trim(),
        name: body.name.trim(),
        description: body.description?.trim() ?? null,
        note: body.note?.trim() ?? null,
        isHidden: false,
      },
    });
  }

  async updateRegion(
    id: number,
    body: {
      code?: string;
      name?: string;
      description?: string;
      note?: string;
      isHidden?: boolean;
    },
  ) {
    return this.prisma.region.update({
      where: { id },
      data: {
        ...(body.code !== undefined ? { code: body.code.trim() } : {}),
        ...(body.name !== undefined ? { name: body.name.trim() } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.note !== undefined ? { note: body.note } : {}),
        ...(body.isHidden !== undefined ? { isHidden: body.isHidden } : {}),
      },
    });
  }

  async listAllRegionPrices() {
    const rows = await this.prisma.productRegionPrice.findMany({
      orderBy: [{ regionId: 'asc' }, { productId: 'asc' }],
    });
    return rows.map((r) => ({
      id: r.id,
      productId: r.productId,
      regionId: r.regionId,
      unitPrice: Number(r.unitPrice),
      updatedAt: r.updatedAt.toISOString(),
    }));
  }

  async getRegionPriceTable(regionId: number) {
    const region = await this.prisma.region.findUnique({
      where: { id: regionId },
    });
    if (!region) {
      throw new NotFoundException(`Không tìm thấy khu vực ID #${regionId}.`);
    }

    const [products, regionPrices] = await Promise.all([
      this.prisma.product.findMany({
        where: { isHidden: false },
        include: { category: true },
        orderBy: [{ categoryId: 'asc' }, { id: 'asc' }],
      }),
      this.prisma.productRegionPrice.findMany({
        where: { regionId },
      }),
    ]);

    const priceMap = new Map(
      regionPrices.map((rp) => [rp.productId, Number(rp.unitPrice)]),
    );

    return {
      region,
      products: products.map((p) => {
        const defaultPrice = Number(p.price);
        const customPrice = priceMap.has(p.id) ? priceMap.get(p.id)! : null;
        return {
          productId: p.id,
          code: p.code,
          name: p.name,
          categoryId: p.categoryId,
          categoryName: p.category?.name ?? 'Sản phẩm',
          unit: p.unit,
          defaultPrice,
          regionPrice: customPrice,
          effectivePrice: customPrice !== null ? customPrice : defaultPrice,
        };
      }),
    };
  }

  async saveRegionPriceTable(
    regionId: number,
    items: Array<{ productId: number; unitPrice: number | string | null }>,
  ) {
    const region = await this.prisma.region.findUnique({
      where: { id: regionId },
    });
    if (!region) {
      throw new NotFoundException(`Không tìm thấy khu vực ID #${regionId}.`);
    }

    await this.prisma.$transaction(async (tx) => {
      for (const item of items) {
        const productId = Number(item.productId);
        if (!productId || Number.isNaN(productId)) continue;

        if (
          item.unitPrice === null ||
          item.unitPrice === undefined ||
          String(item.unitPrice).trim() === ''
        ) {
          await tx.productRegionPrice.deleteMany({
            where: { regionId, productId },
          });
        } else {
          const numPrice = Number(item.unitPrice);
          if (Number.isNaN(numPrice) || numPrice < 0) continue;
          await tx.productRegionPrice.upsert({
            where: {
              productId_regionId: {
                productId,
                regionId,
              },
            },
            create: {
              productId,
              regionId,
              unitPrice: numPrice,
            },
            update: {
              unitPrice: numPrice,
            },
          });
        }
      }
    });

    return this.getRegionPriceTable(regionId);
  }

  async listShippers() {
    return this.prisma.shipper.findMany({
      orderBy: [{ isHidden: 'asc' }, { id: 'asc' }],
    });
  }

  async createShipper(body: {
    code: string;
    name: string;
    phone?: string;
    vehicleType?: string;
    feeType?: string;
    unitFee?: number;
    note?: string;
  }) {
    const normalizedFeeType = body.feeType === 'per_qty' ? 'per_qty' : 'fixed';
    return this.prisma.shipper.create({
      data: {
        code: body.code.trim(),
        name: body.name.trim(),
        phone: body.phone?.trim() ?? null,
        vehicleType: body.vehicleType?.trim() ?? null,
        feeType: normalizedFeeType,
        unitFee: Math.max(0, Number(body.unitFee) || 0),
        note: body.note?.trim() ?? null,
        isHidden: false,
      },
    });
  }

  async updateShipper(
    id: number,
    body: {
      code?: string;
      name?: string;
      phone?: string;
      vehicleType?: string;
      feeType?: string;
      unitFee?: number;
      note?: string;
      isHidden?: boolean;
    },
  ) {
    const existing = await this.prisma.shipper.findUnique({ where: { id } });
    const nextName = body.name !== undefined ? body.name.trim() : undefined;

    const updated = await this.prisma.shipper.update({
      where: { id },
      data: {
        ...(body.code !== undefined ? { code: body.code.trim() } : {}),
        ...(nextName !== undefined ? { name: nextName } : {}),
        ...(body.phone !== undefined ? { phone: body.phone } : {}),
        ...(body.vehicleType !== undefined ? { vehicleType: body.vehicleType } : {}),
        ...(body.feeType !== undefined
          ? { feeType: body.feeType === 'per_qty' ? 'per_qty' : 'fixed' }
          : {}),
        ...(body.unitFee !== undefined
          ? { unitFee: Math.max(0, Number(body.unitFee) || 0) }
          : {}),
        ...(body.note !== undefined ? { note: body.note } : {}),
        ...(body.isHidden !== undefined ? { isHidden: body.isHidden } : {}),
      },
    });

    // Đồng bộ tên mới sang toàn bộ đơn hàng (PGH/PXK) & bản đồ Telegram Shipper
    if (existing && nextName && nextName !== existing.name) {
      await this.prisma.order.updateMany({
        where: {
          OR: [{ shipperId: id }, { shipperName: existing.name }],
        },
        data: {
          shipperId: id,
          shipperName: nextName,
        },
      });

      try {
        const tgRow = await this.prisma.setting.findUnique({
          where: { settingKey: 'telegram_shipper_map_v1' },
        });
        if (tgRow?.settingValue) {
          const parsed = JSON.parse(tgRow.settingValue) as Record<
            string,
            { shipperId?: number; shipperName?: string; [k: string]: unknown }
          >;
          let changed = false;
          for (const entry of Object.values(parsed)) {
            if (
              entry &&
              (Number(entry.shipperId) === id ||
                (entry.shipperName || '').trim().toLowerCase() ===
                  existing.name.trim().toLowerCase())
            ) {
              entry.shipperId = id;
              entry.shipperName = nextName;
              changed = true;
            }
          }
          if (changed) {
            await this.prisma.setting.update({
              where: { settingKey: 'telegram_shipper_map_v1' },
              data: { settingValue: JSON.stringify(parsed) },
            });
          }
        }
      } catch {
        // Bỏ qua nếu setting telegram chưa tồn tại hoặc không phải JSON
      }
    }

    return updated;
  }

  /**
   * Lấy danh sách ID sản phẩm khách hàng được cấu hình sử dụng (bảng customer_products).
   */
  async getCustomerProducts(customerId: number) {
    const customer = await this.prisma.customer.findUnique({
      where: { id: customerId },
      select: { id: true, code: true, name: true },
    });
    if (!customer) {
      throw new NotFoundException(`Không tìm thấy khách hàng ID #${customerId}.`);
    }

    const rows = await this.prisma.customerProduct.findMany({
      where: { customerId },
      select: { productId: true },
      orderBy: { productId: 'asc' },
    });

    return {
      customerId: customer.id,
      customerCode: customer.code,
      customerName: customer.name,
      productIds: rows.map((r) => r.productId),
    };
  }

  /**
   * Lưu danh sách sản phẩm sử dụng của 1 khách hàng (thay thế nguyên bộ trong transaction).
   * Mảng rỗng = không giới hạn (cho phép dùng tất cả sản phẩm).
   */
  async saveCustomerProducts(customerId: number, productIds: number[]) {
    const customer = await this.prisma.customer.findUnique({
      where: { id: customerId },
      select: { id: true, name: true },
    });
    if (!customer) {
      throw new NotFoundException(`Không tìm thấy khách hàng ID #${customerId}.`);
    }

    const normalizedIds = Array.from(
      new Set(
        (Array.isArray(productIds) ? productIds : [])
          .map((id) => Number(id))
          .filter((id) => Number.isInteger(id) && id > 0),
      ),
    );

    const validProducts =
      normalizedIds.length > 0
        ? await this.prisma.product.findMany({
            where: { id: { in: normalizedIds } },
            select: { id: true },
          })
        : [];
    const validIds = validProducts.map((p) => p.id);

    await this.prisma.$transaction(async (tx) => {
      await tx.customerProduct.deleteMany({
        where: { customerId },
      });
      if (validIds.length > 0) {
        await tx.customerProduct.createMany({
          data: validIds.map((productId) => ({
            customerId,
            productId,
          })),
          skipDuplicates: true,
        });
      }
    });

    return {
      customerId,
      customerName: customer.name,
      productIds: validIds.sort((a, b) => a - b),
      count: validIds.length,
    };
  }

  /**
   * Gợi ý nhanh: lấy tất cả productId mà khách hàng đã từng đặt trong lịch sử đơn hàng.
   */
  async getCustomerPurchasedProductIds(customerId: number) {
    const customer = await this.prisma.customer.findUnique({
      where: { id: customerId },
      select: { id: true, name: true },
    });
    if (!customer) {
      throw new NotFoundException(`Không tìm thấy khách hàng ID #${customerId}.`);
    }

    const items = await this.prisma.orderItem.findMany({
      where: {
        order: {
          customerId,
          isHidden: false,
          status: { not: 'cancelled' },
        },
        product: {
          isHidden: false,
        },
      },
      select: { productId: true },
      distinct: ['productId'],
    });

    const productIds = items.map((it) => it.productId).sort((a, b) => a - b);
    return {
      customerId,
      customerName: customer.name,
      productIds,
      count: productIds.length,
    };
  }
}

