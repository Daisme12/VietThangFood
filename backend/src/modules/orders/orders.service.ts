import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  OrderStatus,
  OrderType,
  Prisma,
  ShortAction,
  StockMovementType,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { InventoryService } from '../inventory/inventory.service';
import { CloudinaryService } from './cloudinary.service';
import {
  CancelOrderDto,
  CreateOrderDto,
  DeliverOrderDto,
  QueryOrdersDto,
  UpdateOrderDto,
} from './dto/create-order.dto';

const ZERO_DEC = new Prisma.Decimal(0);
const HUNDRED_DEC = new Prisma.Decimal(100);

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly inventoryService?: InventoryService,
    @Optional() private readonly cloudinaryService?: CloudinaryService,
  ) {}

  /**
   * Trang 2: Danh sách đơn hàng toàn hệ thống với bộ lọc nâng cao.
   */
  async listOrders(query: QueryOrdersDto) {
    const orders = await this.prisma.order.findMany({
      where: {
        ...(query.includeHidden ? {} : { isHidden: false }),
        ...(query.status ? { status: query.status } : {}),
        ...(query.checkLevel ? { checkLevel: query.checkLevel } : {}),
        ...(query.customerId ? { customerId: query.customerId } : {}),
        ...(query.locationId ? { locationId: query.locationId } : {}),
        ...(query.fromDate || query.toDate
          ? {
              orderDate: {
                ...(query.fromDate ? { gte: new Date(query.fromDate) } : {}),
                ...(query.toDate ? { lte: new Date(query.toDate) } : {}),
              },
            }
          : {}),
        ...(query.search
          ? {
              OR: [
                { code: { contains: query.search.trim() } },
                { deliveryCode: { contains: query.search.trim() } },
                { customer: { name: { contains: query.search.trim() } } },
              ],
            }
          : {}),
      },
      include: {
        customer: true,
        location: true,
        parentOrder: {
          select: { id: true, code: true },
        },
        items: {
          include: {
            product: true,
          },
          orderBy: { id: 'asc' },
        },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });

    return orders.map((o) => ({
      id: o.id.toString(),
      code: o.code,
      kind: o.kind,
      orderType: o.orderType,
      parentOrderId: o.parentOrderId?.toString() ?? null,
      parentOrderCode: o.parentOrder?.code ?? null,
      customerId: o.customerId,
      customerCode: o.customer.code,
      customerName: o.customer.name,
      locationId: o.locationId,
      locationName: o.location.name,
      locationAddress: o.location.address,
      salesPerson: o.location.salesPerson ?? null,
      shipperId: o.shipperId ?? null,
      shipperName: o.shipperName,
      shipFeeType: o.shipFeeType ?? null,
      shippingFee: Number(o.shippingFee ?? 0).toFixed(2),
      isPaid: o.isPaid,
      orderDate: o.orderDate.toISOString().slice(0, 10),
      deliveryAt: o.deliveryAt.toISOString(),
      status: o.status,
      checkLevel: o.checkLevel,
      isLockedForEdit: o.status === OrderStatus.delivered,
      cancelReason: o.cancelReason,
      cancelledAt: o.cancelledAt?.toISOString() ?? null,
      deliveryCode: o.deliveryCode,
      deliveredAt: o.deliveredAt?.toISOString() ?? null,
      slipImageUrl: o.slipImageUrl ?? null,
      totalBeforeVat: o.totalBeforeVat.toFixed(2),
      totalVat: o.totalVat.toFixed(2),
      totalAmount: o.totalAmount.toFixed(2),
      note: o.note,
      isHidden: o.isHidden,
      items: o.items.map((item) => ({
        id: item.id.toString(),
        productId: item.productId,
        productCode: item.product.code,
        productName: item.product.name,
        unit: item.product.unit,
        qtyOrdered: item.qtyOrdered.toFixed(3),
        qtyReturned: item.qtyReturned.toFixed(3),
        qtyFromStock: item.qtyFromStock.toFixed(3),
        qtyToProduce: item.qtyToProduce.toFixed(3),
        qtyDelivered: item.qtyDelivered.toFixed(3),
        qtyShort: item.qtyShort.toFixed(3),
        shortAction: item.shortAction,
        shortCloseReason: item.shortCloseReason,
        unitPrice: item.unitPrice.toFixed(2),
        vatRate: item.vatRate.toFixed(2),
      })),
    }));
  }

  /**
   * Trang 2: Tạo đơn hàng mới (Standard Order) với tính toán chính xác tiền hàng & thuế VAT bằng Decimal(15,2)
   * và sinh mã tự động theo tiền tố cấu hình kèm ngày tháng & số thứ tự tăng dần (VD: DH-20261110-001).
   */
  async createOrder(dto: CreateOrderDto, userId: number) {
    return this.prisma.$transaction(async (tx) => {
      const location = await tx.customerLocation.findFirst({
        where: {
          id: dto.locationId,
          customerId: dto.customerId,
          isHidden: false,
        },
      });

      if (!location) {
        throw new BadRequestException(
          'Điểm giao hàng không tồn tại hoặc không thuộc khách hàng đã chọn.',
        );
      }

      const productIds = Array.from(
        new Set(dto.items.map((i) => i.productId)),
      );
      const products = await tx.product.findMany({
        where: {
          id: { in: productIds },
          isHidden: false,
        },
      });

      if (products.length !== productIds.length) {
        throw new BadRequestException(
          'Một hoặc nhiều sản phẩm trong đơn hàng không tồn tại hoặc đã ngừng kinh doanh.',
        );
      }

      const productMap = new Map(products.map((p) => [p.id, p]));

      // Tra cứu bảng giá theo khu vực của điểm giao hàng (chỉ áp dụng khi tạo đơn mới)
      const regionPriceMap = new Map<number, Prisma.Decimal>();
      if (location.regionId) {
        const regionPrices = await tx.productRegionPrice.findMany({
          where: {
            regionId: location.regionId,
            productId: { in: productIds },
          },
        });
        for (const rp of regionPrices) {
          regionPriceMap.set(rp.productId, rp.unitPrice);
        }
      }

      let totalBeforeVat = ZERO_DEC;
      let totalVat = ZERO_DEC;

      const orderItemsData = dto.items.map((item) => {
        const product = productMap.get(item.productId)!;
        const qtyOrdered = new Prisma.Decimal(item.qtyOrdered);
        if (qtyOrdered.lte(ZERO_DEC)) {
          throw new BadRequestException(
            `Số lượng đặt của sản phẩm ${product.name} phải lớn hơn 0.`,
          );
        }

        const qtyReturned = item.qtyReturned
          ? new Prisma.Decimal(
              Math.max(0, Number(item.qtyReturned) || 0),
            ).toDecimalPlaces(3)
          : ZERO_DEC;

        const effectiveUnitPrice =
          item.unitPrice !== undefined
            ? new Prisma.Decimal(item.unitPrice).toDecimalPlaces(2)
            : (regionPriceMap.get(product.id) ?? product.price);
        const effectiveVatRate = location.applyVat === false ? ZERO_DEC : product.vatRate;
        const billableQty = qtyOrdered.sub(qtyReturned);
        const lineBeforeVat = billableQty.mul(effectiveUnitPrice);
        const lineVat = lineBeforeVat.mul(effectiveVatRate).div(HUNDRED_DEC);

        totalBeforeVat = totalBeforeVat.add(lineBeforeVat);
        totalVat = totalVat.add(lineVat);

        return {
          productId: product.id,
          qtyOrdered: qtyOrdered.toDecimalPlaces(3),
          qtyReturned,
          unitPrice: effectiveUnitPrice,
          vatRate: effectiveVatRate,
          note: item.note ?? null,
        };
      });

      const roundedBeforeVat = totalBeforeVat.toDecimalPlaces(
        2,
        Prisma.Decimal.ROUND_HALF_UP,
      );
      const roundedVat = totalVat.toDecimalPlaces(
        2,
        Prisma.Decimal.ROUND_HALF_UP,
      );
      const totalAmount = roundedBeforeVat.add(roundedVat);

      const code = await this.generateNextOrderCode(tx, dto.orderDate);

      const resolvedShipperId = dto.shipperId ?? location.shipperId ?? null;
      let resolvedShipperName = dto.shipperName?.trim() || null;
      if (!resolvedShipperName && resolvedShipperId) {
        const shipperRow = await tx.shipper.findUnique({
          where: { id: resolvedShipperId },
        });
        if (shipperRow) {
          resolvedShipperName = shipperRow.vehicleType
            ? `${shipperRow.name} (${shipperRow.vehicleType})`
            : shipperRow.name;
        }
      }

      const created = await tx.order.create({
        data: {
          code,
          orderType: OrderType.standard,
          customerId: dto.customerId,
          locationId: dto.locationId,
          shipperId: resolvedShipperId,
          shipperName: resolvedShipperName,
          orderDate: new Date(dto.orderDate),
          deliveryAt: new Date(dto.deliveryAt),
          status: OrderStatus.pending,
          note: dto.note ?? null,
          totalBeforeVat: roundedBeforeVat,
          totalVat: roundedVat,
          totalAmount,
          createdBy: userId,
          items: {
            create: orderItemsData,
          },
        },
        include: {
          items: true,
        },
      });

      return {
        ...created,
        id: created.id.toString(),
        parentOrderId: created.parentOrderId?.toString() ?? null,
        items: created.items.map((i) => ({
          ...i,
          id: i.id.toString(),
          orderId: i.orderId.toString(),
          makeUpOrderId: i.makeUpOrderId?.toString() ?? null,
        })),
      };
    }).then(async (res) => {
      // Chỉ tự động tạo / cập nhật Phiếu Sản Xuất khi là PXK
      if (res.kind === 'pxk') {
        await this.inventoryService?.syncAutoProductionReceiptForDate(
          new Date(res.orderDate),
          userId,
        );
      }
      return res;
    });
  }

  /**
   * Đọc bảng giá ship theo từng sản phẩm của từng Shipper từ bảng settings (key: shipper_product_fees_v1).
   * Cấu trúc: { [shipperId]: { [productId]: unitFee } }
   */
  private async getShipperProductFeesMap(
    tx: Prisma.TransactionClient | PrismaService,
  ): Promise<Record<string, Record<string, number>>> {
    try {
      const row = await tx.setting.findUnique({
        where: { settingKey: 'shipper_product_fees_v1' },
      });
      if (!row?.settingValue) return {};
      const parsed = JSON.parse(row.settingValue);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  /**
   * Tính toán phí ship cho PXK theo 2 loại:
   * - fixed (Khoán): lấy fixedShipFee của Điểm giao hàng (mỗi PXK = 1 chuyến)
   * - per_qty (Theo số lượng từng sản phẩm): ∑ (SL giao của SP_i × Giá ship SP_i), fallback về unitFee mặc định của Shipper.
   *   LƯU Ý: Chỉ tính trên SL giao (qtyOrdered), KHÔNG tính hàng trả (qtyReturned).
   */
  private async resolveOrderShippingFee(
    tx: Prisma.TransactionClient,
    params: {
      shipperId?: number | null;
      shipperName?: string | null;
      locationId: number;
      totalDeliveredQty: number;
      items?: Array<{ productId: number; qtyDelivered: number }>;
      productFeesMap?: Record<string, Record<string, number>>;
    },
  ): Promise<{
    shipperId: number | null;
    shipperName: string | null;
    shipFeeType: 'fixed' | 'per_qty';
    shippingFee: Prisma.Decimal;
  }> {
    const location = await tx.customerLocation.findUnique({
      where: { id: params.locationId },
      include: { shipper: true },
    });

    let shipper =
      params.shipperId
        ? await tx.shipper.findUnique({ where: { id: params.shipperId } })
        : null;

    if (!shipper && params.shipperName?.trim()) {
      const cleanName = params.shipperName.trim();
      shipper = await tx.shipper.findFirst({
        where: { name: cleanName, isHidden: false },
      });
    }

    if (!shipper && !params.shipperName?.trim() && location?.shipper) {
      shipper = location.shipper;
    }

    const resolvedShipperId = shipper?.id ?? params.shipperId ?? null;
    const resolvedShipperName =
      params.shipperName?.trim() || shipper?.name || null;

    if (shipper?.feeType === 'per_qty') {
      const defaultUnitFee = Number(shipper.unitFee ?? 0);
      let rawFee = 0;

      if (params.items && params.items.length > 0) {
        const allFees =
          params.productFeesMap ?? (await this.getShipperProductFeesMap(tx));
        const shipperFees = allFees[String(shipper.id)] ?? {};
        for (const it of params.items) {
          const qty = Math.max(0, Number(it.qtyDelivered) || 0);
          if (qty <= 0) continue;
          const customRate = shipperFees[String(it.productId)];
          const rate =
            customRate !== undefined &&
            customRate !== null &&
            Number.isFinite(Number(customRate))
              ? Math.max(0, Number(customRate))
              : defaultUnitFee;
          rawFee += qty * rate;
        }
      } else {
        const qty = Math.max(0, Number(params.totalDeliveredQty) || 0);
        rawFee = defaultUnitFee * qty;
      }

      const fee = new Prisma.Decimal(rawFee).toDecimalPlaces(
        2,
        Prisma.Decimal.ROUND_HALF_UP,
      );
      return {
        shipperId: resolvedShipperId,
        shipperName: resolvedShipperName,
        shipFeeType: 'per_qty',
        shippingFee: fee,
      };
    }

    const fixedFee = new Prisma.Decimal(
      Number(location?.fixedShipFee ?? 0),
    ).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    return {
      shipperId: resolvedShipperId,
      shipperName: resolvedShipperName,
      shipFeeType: 'fixed',
      shippingFee: fixedFee,
    };
  }

  /**
   * Tạo Phiếu xuất kho (PXK) trực tiếp từ Phiếu giao hàng (PGH) và lưu vào DB.
   */
  async createPxkFromOrder(
    orderId: number,
    userId: number,
    requestedCode?: string,
    preventDuplicate = false,
  ) {
    const parentId = BigInt(orderId);
    return this.prisma.$transaction(async (tx) => {
      const parent = await tx.order.findFirst({
        where: { id: parentId, isHidden: false },
        include: { items: true },
      });

      if (!parent) {
        throw new NotFoundException(`Không tìm thấy đơn hàng #${orderId}.`);
      }

      if (preventDuplicate) {
        const existingPxk = await tx.order.findFirst({
          where: {
            kind: 'pxk',
            isHidden: false,
            status: { not: OrderStatus.cancelled },
            OR: [{ parentOrderId: parent.id }, { code: parent.code }],
          },
          include: { items: true },
        });
        if (existingPxk) {
          return {
            ...existingPxk,
            id: existingPxk.id.toString(),
            parentOrderId: existingPxk.parentOrderId?.toString() ?? null,
            alreadyExisted: true,
            items: existingPxk.items.map((i) => ({
              ...i,
              id: i.id.toString(),
              orderId: i.orderId.toString(),
              makeUpOrderId: i.makeUpOrderId?.toString() ?? null,
            })),
            _syncDate: existingPxk.orderDate,
            _syncUserId: existingPxk.createdBy,
          };
        }
      }

      const finalCode = requestedCode?.trim() || parent.code;
      // Chỉ tính tổng số lượng giao (qtyOrdered), KHÔNG trừ số lượng trả hàng
      const totalDeliveredQty = parent.items.reduce(
        (sum, it) => sum + Math.max(0, Number(it.qtyOrdered ?? 0)),
        0,
      );
      const shipCalc = await this.resolveOrderShippingFee(tx, {
        shipperId: parent.shipperId,
        shipperName: parent.shipperName,
        locationId: parent.locationId,
        totalDeliveredQty,
        items: parent.items.map((it) => ({
          productId: it.productId,
          qtyDelivered: Math.max(0, Number(it.qtyOrdered ?? 0)),
        })),
      });

      const created = await tx.order.create({
        data: {
          code: finalCode,
          kind: 'pxk',
          orderType: parent.orderType,
          parentOrderId: parent.id,
          customerId: parent.customerId,
          locationId: parent.locationId,
          shipperId: shipCalc.shipperId,
          shipperName: shipCalc.shipperName,
          shipFeeType: shipCalc.shipFeeType,
          shippingFee: shipCalc.shippingFee,
          orderDate: parent.orderDate,
          deliveryAt: parent.deliveryAt,
          status: OrderStatus.delivered,
          checkLevel: parent.checkLevel,
          note: parent.note || null,
          totalBeforeVat: parent.totalBeforeVat,
          totalVat: parent.totalVat,
          totalAmount: parent.totalAmount,
          createdBy: userId,
          items: {
            create: parent.items.map((it) => ({
              productId: it.productId,
              qtyOrdered: it.qtyOrdered,
              qtyReturned: it.qtyReturned,
              unitPrice: it.unitPrice,
              vatRate: it.vatRate,
              qtyFromStock: it.qtyOrdered,
              qtyToProduce: ZERO_DEC,
              qtyDelivered: it.qtyOrdered,
              qtyShort: ZERO_DEC,
              note: it.note,
            })),
          },
        },
        include: { items: true },
      });

      // Tự động trừ tồn kho thành phẩm theo số lượng PXK thực xuất
      for (const it of created.items) {
        const netQty = Prisma.Decimal.max(
          ZERO_DEC,
          it.qtyOrdered.sub(it.qtyReturned),
        );
        if (netQty.gt(ZERO_DEC)) {
          await tx.product.update({
            where: { id: it.productId },
            data: { currentStock: { decrement: netQty } },
          });
        }
      }

      return {
        ...created,
        id: created.id.toString(),
        parentOrderId: created.parentOrderId?.toString() ?? null,
        items: created.items.map((i) => ({
          ...i,
          id: i.id.toString(),
          orderId: i.orderId.toString(),
          makeUpOrderId: i.makeUpOrderId?.toString() ?? null,
        })),
      };
    }).then(async (res) => {
      // Chỉ tự động tạo / cập nhật Phiếu Sản Xuất khi là PXK
      if (res.kind === 'pxk') {
        await this.inventoryService?.syncAutoProductionReceiptForDate(
          new Date(res.orderDate),
          userId,
        );
      }
      return res;
    });
  }

  /**
   * Trang 2: Cập nhật đơn hàng.
   * Quy tắc bắt buộc (Mục 4.2): Đơn Đã giao (delivered) CẤM SỬA tuyệt đối.
   */
  async updateOrder(orderId: number, dto: UpdateOrderDto) {
    const orderBigIntId = BigInt(orderId);

    return this.prisma.$transaction(async (tx) => {
      const order = await tx.order.findFirst({
        where: { id: orderBigIntId, isHidden: false },
      });

      if (!order) {
        throw new NotFoundException(`Không tìm thấy đơn hàng #${orderId}.`);
      }

      let totalBeforeVat = order.totalBeforeVat;
      let totalVat = order.totalVat;
      let totalAmount = order.totalAmount;

      if (dto.items && dto.items.length > 0) {
        const productIds = Array.from(
          new Set(dto.items.map((i) => i.productId)),
        );
        const products = await tx.product.findMany({
          where: { id: { in: productIds } },
        });
        const productMap = new Map(products.map((p) => [p.id, p]));

        totalBeforeVat = ZERO_DEC;
        totalVat = ZERO_DEC;

        // Lưu lại đơn giá cũ của các món đã có trên hoá đơn cũ để không bị đổi giá khi sửa đơn cũ
        const existingItems = await tx.orderItem.findMany({
          where: { orderId: orderBigIntId },
        });
        const existingPriceMap = new Map(
          existingItems.map((ei) => [ei.productId, ei.unitPrice]),
        );

        // Nếu đang sửa PXK -> hoàn trả tồn thành phẩm của các dòng cũ trước khi trừ dòng mới
        if (order.kind === 'pxk') {
          for (const ei of existingItems) {
            const oldNetQty = Prisma.Decimal.max(
              ZERO_DEC,
              ei.qtyOrdered.sub(ei.qtyReturned),
            );
            if (oldNetQty.gt(ZERO_DEC)) {
              await tx.product.update({
                where: { id: ei.productId },
                data: { currentStock: { increment: oldNetQty } },
              });
            }
          }
        }

        await tx.orderItem.deleteMany({
          where: { orderId: orderBigIntId },
        });

        for (const item of dto.items) {
          const product = productMap.get(item.productId);
          if (!product) {
            throw new BadRequestException(
              `Không tìm thấy sản phẩm ID #${item.productId}.`,
            );
          }
          const qtyOrdered = new Prisma.Decimal(item.qtyOrdered).toDecimalPlaces(
            3,
          );
          const qtyReturned = item.qtyReturned
            ? new Prisma.Decimal(item.qtyReturned).toDecimalPlaces(3)
            : ZERO_DEC;
          const netQty = qtyOrdered.sub(qtyReturned);
          const resolvedUnitPrice =
            item.unitPrice !== undefined
              ? new Prisma.Decimal(item.unitPrice).toDecimalPlaces(2)
              : (existingPriceMap.get(product.id) ?? product.price);
          const resolvedVatRate =
            item.vatRate !== undefined
              ? new Prisma.Decimal(item.vatRate).toDecimalPlaces(2)
              : product.vatRate;
          const lineBefore = netQty.mul(resolvedUnitPrice);
          const lineVat = lineBefore.mul(resolvedVatRate).div(HUNDRED_DEC);
          totalBeforeVat = totalBeforeVat.add(lineBefore);
          totalVat = totalVat.add(lineVat);

          await tx.orderItem.create({
            data: {
              orderId: orderBigIntId,
              productId: product.id,
              qtyOrdered,
              qtyReturned,
              qtyDelivered:
                order.kind === 'pxk' || order.status === OrderStatus.delivered
                  ? netQty
                  : ZERO_DEC,
              unitPrice: resolvedUnitPrice,
              vatRate: resolvedVatRate,
              note: item.note ?? null,
            },
          });

          // Nếu đang sửa PXK -> trừ tồn thành phẩm theo số lượng mới
          if (order.kind === 'pxk' && netQty.gt(ZERO_DEC)) {
            await tx.product.update({
              where: { id: product.id },
              data: { currentStock: { decrement: netQty } },
            });
          }
        }

        totalBeforeVat = totalBeforeVat.toDecimalPlaces(
          2,
          Prisma.Decimal.ROUND_HALF_UP,
        );
        totalVat = totalVat.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
        totalAmount = totalBeforeVat.add(totalVat);
      }

      let pxkShipUpdate:
        | {
            shipperId?: number | null;
            shipperName?: string | null;
            shipFeeType: 'fixed' | 'per_qty';
            shippingFee: Prisma.Decimal;
          }
        | undefined;

      if (dto.shippingFee !== undefined) {
        pxkShipUpdate = {
          shipFeeType:
            order.shipFeeType === 'per_qty' ? 'per_qty' : 'fixed',
          shippingFee: new Prisma.Decimal(
            Math.max(0, Number(dto.shippingFee) || 0),
          ).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP),
        };
      } else if (
        dto.shipperId === null &&
        (dto.shipperName === null || dto.shipperName === '' || dto.shipperName === undefined)
      ) {
        // Người dùng chủ động gỡ Shipper về trống (không gắn ship) -> xóa ship & đặt tiền ship = 0
        pxkShipUpdate = {
          shipperId: null,
          shipperName: null,
          shipFeeType: 'fixed',
          shippingFee: ZERO_DEC,
        };
      } else if (
        order.kind === 'pxk' &&
        (dto.items !== undefined ||
          dto.locationId !== undefined ||
          dto.shipperId !== undefined ||
          dto.shipperName !== undefined)
      ) {
        const nextLocationId = dto.locationId ?? order.locationId;
        const nextShipperId =
          dto.shipperId !== undefined ? dto.shipperId : order.shipperId;
        const nextShipperName =
          dto.shipperName !== undefined ? dto.shipperName : order.shipperName;
        const nextItems = await tx.orderItem.findMany({
          where: { orderId: orderBigIntId },
          select: { productId: true, qtyOrdered: true },
        });
        const totalDeliveredQty = nextItems.reduce(
          (sum, it) => sum + Math.max(0, Number(it.qtyOrdered ?? 0)),
          0,
        );
        const shipCalc = await this.resolveOrderShippingFee(tx, {
          shipperId: nextShipperId,
          shipperName: nextShipperName,
          locationId: nextLocationId,
          totalDeliveredQty,
          items: nextItems.map((it) => ({
            productId: it.productId,
            qtyDelivered: Math.max(0, Number(it.qtyOrdered ?? 0)),
          })),
        });
        pxkShipUpdate = {
          shipperId: shipCalc.shipperId,
          shipperName: shipCalc.shipperName,
          shipFeeType: shipCalc.shipFeeType,
          shippingFee: shipCalc.shippingFee,
        };
      }

      const updated = await tx.order.update({
        where: { id: orderBigIntId },
        data: {
          ...(dto.customerId !== undefined
            ? { customerId: dto.customerId }
            : {}),
          ...(dto.locationId !== undefined
            ? { locationId: dto.locationId }
            : {}),
          ...(dto.shipperId !== undefined
            ? { shipperId: dto.shipperId }
            : {}),
          ...(dto.shipperName !== undefined
            ? { shipperName: dto.shipperName }
            : {}),
          ...(pxkShipUpdate ?? {}),
          ...(dto.orderDate !== undefined
            ? { orderDate: new Date(dto.orderDate) }
            : {}),
          ...(dto.deliveryAt !== undefined
            ? { deliveryAt: new Date(dto.deliveryAt) }
            : {}),
          ...(dto.note !== undefined ? { note: dto.note } : {}),
          ...(dto.isPaid !== undefined
            ? {
                isPaid: dto.isPaid,
                paidAt: dto.isPaid ? new Date() : null,
              }
            : {}),
          ...(dto.items
            ? {
                totalBeforeVat,
                totalVat,
                totalAmount,
              }
            : {}),
        },
      });

      // Nếu đổi ngày (orderDate) trên PXK hoặc PGH -> tự động đồng bộ ngày sang phiếu liên kết (PGH gốc <-> PXK con)
      let hasChildPxkSynced = false;
      if (
        dto.orderDate !== undefined &&
        order.orderDate.toISOString().slice(0, 10) !==
          updated.orderDate.toISOString().slice(0, 10)
      ) {
        const syncedDateData = {
          orderDate: updated.orderDate,
          ...(dto.deliveryAt !== undefined
            ? { deliveryAt: updated.deliveryAt }
            : {}),
        };
        if (updated.kind === 'pxk' && updated.parentOrderId) {
          await tx.order.updateMany({
            where: { id: updated.parentOrderId, isHidden: false },
            data: syncedDateData,
          });
        } else if (updated.kind !== 'pxk') {
          const childRes = await tx.order.updateMany({
            where: {
              parentOrderId: updated.id,
              kind: 'pxk',
              isHidden: false,
            },
            data: syncedDateData,
          });
          hasChildPxkSynced = childRes.count > 0;
        }
      }

      return {
        orderId: updated.id.toString(),
        code: updated.code,
        status: updated.status,
        totalAmount: updated.totalAmount.toFixed(2),
        message: `Đã cập nhật đơn hàng ${updated.code}.`,
        _syncPxkKind: hasChildPxkSynced ? 'pxk' : updated.kind,
        _syncOldDate: order.orderDate,
        _syncNewDate: updated.orderDate,
        _syncUserId: updated.createdBy,
      };
    }).then(async (res) => {
      if (res._syncPxkKind === 'pxk') {
        await this.inventoryService?.syncAutoProductionReceiptForDate(
          res._syncNewDate,
          res._syncUserId,
        );
        if (
          res._syncOldDate.toISOString().slice(0, 10) !==
          res._syncNewDate.toISOString().slice(0, 10)
        ) {
          await this.inventoryService?.syncAutoProductionReceiptForDate(
            res._syncOldDate,
            res._syncUserId,
          );
        }
      }
      return {
        orderId: res.orderId,
        code: res.code,
        status: res.status,
        totalAmount: res.totalAmount,
        message: res.message,
      };
    });
  }

  /**
   * Cập nhật trạng thái thanh toán công nợ (Đã thu / Chưa thu) cho đơn hàng và các đơn liên kết (PGH <-> PXK).
   */
  async setOrderPaid(orderId: number, isPaid: boolean) {
    const orderBigIntId = BigInt(orderId);
    const order = await this.prisma.order.findFirst({
      where: { id: orderBigIntId },
      select: { id: true, code: true, parentOrderId: true },
    });
    if (!order) {
      throw new NotFoundException(`Không tìm thấy đơn hàng #${orderId}.`);
    }

    const paidAt = isPaid ? new Date() : null;
    await this.prisma.order.updateMany({
      where: {
        OR: [
          { id: orderBigIntId },
          { parentOrderId: orderBigIntId },
          ...(order.parentOrderId ? [{ id: order.parentOrderId }] : []),
        ],
      },
      data: {
        isPaid,
        paidAt,
      },
    });

    return {
      id: order.id.toString(),
      code: order.code,
      isPaid,
      paidAt: paidAt ? paidAt.toISOString() : null,
    };
  }

  /**
   * Trang 2 & Trang 6: Hủy đơn hàng (Bắt buộc phải nhập lý do cancelReason, giải phóng tồn kho đang giữ).
   */
  async cancelOrder(orderId: number, dto: CancelOrderDto) {
    const orderBigIntId = BigInt(orderId);

    if (!dto.cancelReason || !dto.cancelReason.trim()) {
      throw new BadRequestException(
        'Bắt buộc phải nhập lý do hủy đơn hàng (cancelReason).',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const order = await tx.order.findFirst({
        where: { id: orderBigIntId, isHidden: false },
      });

      if (!order) {
        throw new NotFoundException(`Không tìm thấy đơn hàng #${orderId}.`);
      }

      if (order.status === OrderStatus.delivered) {
        throw new BadRequestException(
          `Đơn hàng ${order.code} đã xuất giao thành công nên không thể hủy.`,
        );
      }

      // Giải phóng lượng tồn kho đang giữ (qtyFromStock & qtyToProduce)
      await tx.orderItem.updateMany({
        where: { orderId: orderBigIntId },
        data: {
          qtyFromStock: ZERO_DEC,
          qtyToProduce: ZERO_DEC,
        },
      });

      const updated = await tx.order.update({
        where: { id: orderBigIntId },
        data: {
          status: OrderStatus.cancelled,
          cancelReason: dto.cancelReason.trim(),
          cancelledAt: new Date(),
        },
      });

      return {
        orderId: updated.id.toString(),
        orderCode: updated.code,
        status: updated.status,
        cancelReason: updated.cancelReason,
        cancelledAt: updated.cancelledAt?.toISOString() ?? null,
        message: `Đã hủy đơn hàng ${updated.code} và hoàn trả tồn kho giữ chỗ.`,
      };
    });
  }

  /**
   * Trang 6: Xem danh sách Đơn đã hủy.
   */
  async listCancelledOrders() {
    return this.listOrders({ status: OrderStatus.cancelled });
  }

  /**
   * Trang 6: Khôi phục đơn đã hủy về trạng thái Nháp (draft).
   */
  async restoreCancelledOrderToDraft(orderId: number) {
    const orderBigIntId = BigInt(orderId);

    return this.prisma.$transaction(async (tx) => {
      const order = await tx.order.findFirst({
        where: { id: orderBigIntId, isHidden: false },
      });

      if (!order) {
        throw new NotFoundException(`Không tìm thấy đơn hàng #${orderId}.`);
      }

      if (order.status !== OrderStatus.cancelled) {
        throw new BadRequestException(
          `Chỉ có thể khôi phục đơn ở trạng thái 'cancelled' (hiện tại: '${order.status}').`,
        );
      }

      const restored = await tx.order.update({
        where: { id: orderBigIntId },
        data: {
          status: OrderStatus.draft,
          cancelReason: null,
          cancelledAt: null,
          checkLevel: null,
        },
      });

      return {
        orderId: restored.id.toString(),
        orderCode: restored.code,
        status: restored.status,
        message: `Đã khôi phục đơn hàng ${restored.code} về trạng thái Nháp (draft).`,
      };
    });
  }

  /**
   * Ẩn / hiện đơn hàng (soft-delete qua cột is_hidden: 0 = hiện, 1 = ẩn) để tránh mất dữ liệu.
   */
  async setOrderHidden(orderId: number, isHidden = true) {
    const orderBigIntId = BigInt(orderId);
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.order.findUnique({
        where: { id: orderBigIntId },
        include: { items: true },
      });
      if (!existing) {
        throw new NotFoundException(`Không tìm thấy đơn hàng #${orderId}.`);
      }

      const updated = await tx.order.update({
        where: { id: orderBigIntId },
        data: { isHidden },
      });

      // Nếu ẩn/khôi phục PXK -> hoàn trả hoặc trừ lại tồn thành phẩm tương ứng
      if (existing.kind === 'pxk' && existing.isHidden !== isHidden) {
        for (const it of existing.items) {
          const netQty = Prisma.Decimal.max(
            ZERO_DEC,
            it.qtyOrdered.sub(it.qtyReturned),
          );
          if (netQty.gt(ZERO_DEC)) {
            await tx.product.update({
              where: { id: it.productId },
              data: {
                currentStock: isHidden
                  ? { increment: netQty }
                  : { decrement: netQty },
              },
            });
          }
        }
      }

      return {
        orderId: updated.id.toString(),
        orderCode: updated.code,
        isHidden: updated.isHidden,
        _syncPxkKind: existing.kind,
        _syncDate: existing.orderDate,
        _syncUserId: existing.createdBy,
      };
    }).then(async (res) => {
      if (res._syncPxkKind === 'pxk') {
        await this.inventoryService?.syncAutoProductionReceiptForDate(
          res._syncDate,
          res._syncUserId,
        );
      }
      return {
        orderId: res.orderId,
        orderCode: res.orderCode,
        isHidden: res.isHidden,
      };
    });
  }

  /**
   * Trang 4: Đơn hôm nay (Đi đơn) gom theo Khách hàng và Địa điểm + Dữ liệu in phiếu giao hàng (thuế, công ty, chữ ký).
   */
  async getTodayOrdersGroupedByCustomerAndLocation(dateStr?: string) {
    const targetDate = dateStr
      ? new Date(`${dateStr.slice(0, 10)}T00:00:00.000Z`)
      : new Date();
    const dayStart = new Date(
      Date.UTC(
        targetDate.getUTCFullYear(),
        targetDate.getUTCMonth(),
        targetDate.getUTCDate(),
        0,
        0,
        0,
      ),
    );
    const dayEnd = new Date(
      Date.UTC(
        targetDate.getUTCFullYear(),
        targetDate.getUTCMonth(),
        targetDate.getUTCDate(),
        23,
        59,
        59,
        999,
      ),
    );

    const [orders, settingsRows] = await Promise.all([
      this.prisma.order.findMany({
        where: {
          isHidden: false,
          deliveryAt: {
            gte: dayStart,
            lte: dayEnd,
          },
          status: {
            in: [
              OrderStatus.approved,
              OrderStatus.in_production,
              OrderStatus.ready,
              OrderStatus.delivered,
            ],
          },
        },
        include: {
          customer: true,
          location: true,
          items: {
            include: {
              product: true,
            },
          },
        },
        orderBy: [
          { customerId: 'asc' },
          { locationId: 'asc' },
          { deliveryAt: 'asc' },
        ],
      }),
      this.prisma.setting.findMany(),
    ]);

    const settingsMap = new Map(
      settingsRows.map((s) => [s.settingKey, s.settingValue]),
    );

    const groupedByCustomer = new Map<
      number,
      {
        customerId: number;
        customerCode: string;
        customerName: string;
        taxCode: string | null;
        locations: Map<
          number,
          {
            locationId: number;
            locationName: string;
            address: string;
            receiverName: string | null;
            receiverPhone: string | null;
            orders: Array<{
              orderId: string;
              orderCode: string;
              status: OrderStatus;
              deliveryAt: string;
              totalBeforeVat: string;
              totalVat: string;
              totalAmount: string;
              items: Array<{
                orderItemId: string;
                productCode: string;
                productName: string;
                unit: string;
                qtyOrdered: string;
                unitPrice: string;
                vatRate: string;
              }>;
            }>;
          }
        >;
      }
    >();

    for (const o of orders) {
      if (!groupedByCustomer.has(o.customerId)) {
        groupedByCustomer.set(o.customerId, {
          customerId: o.customerId,
          customerCode: o.customer.code,
          customerName: o.customer.name,
          taxCode: o.customer.taxCode,
          locations: new Map(),
        });
      }

      const custEntry = groupedByCustomer.get(o.customerId)!;
      if (!custEntry.locations.has(o.locationId)) {
        custEntry.locations.set(o.locationId, {
          locationId: o.locationId,
          locationName: o.location.name,
          address: o.location.address,
          receiverName: o.location.receiverName,
          receiverPhone: o.location.receiverPhone,
          orders: [],
        });
      }

      custEntry.locations.get(o.locationId)!.orders.push({
        orderId: o.id.toString(),
        orderCode: o.code,
        status: o.status,
        deliveryAt: o.deliveryAt.toISOString(),
        totalBeforeVat: o.totalBeforeVat.toFixed(2),
        totalVat: o.totalVat.toFixed(2),
        totalAmount: o.totalAmount.toFixed(2),
        items: o.items.map((item) => ({
          orderItemId: item.id.toString(),
          productCode: item.product.code,
          productName: item.product.name,
          unit: item.product.unit,
          qtyOrdered: item.qtyOrdered.toFixed(3),
          unitPrice: item.unitPrice.toFixed(2),
          vatRate: item.vatRate.toFixed(2),
        })),
      });
    }

    return {
      date: dayStart.toISOString().slice(0, 10),
      totalOrdersCount: orders.length,
      invoicePrintTemplate: {
        companyName:
          settingsMap.get('company_name') ??
          'CÔNG TY TNHH SẢN XUẤT & THỰC PHẨM VIỆT THẮNG',
        companyTaxCode: settingsMap.get('company_tax_code') ?? '0316889900',
        companyAddress:
          settingsMap.get('company_address') ??
          'KCN Tân Bình, Quận Tân Phú, TP. Hồ Chí Minh',
        companyPhone: settingsMap.get('company_phone') ?? '1900 6868',
        logoUrl:
          settingsMap.get('invoice_logo_url') ?? '/assets/logo-vietthang.png',
        footerText:
          settingsMap.get('invoice_footer') ??
          'Quý khách vui lòng kiểm đếm kỹ số lượng thực giao và ký xác nhận.',
        signatures: ['Người lập phiếu', 'Thủ kho / Giao nhận', 'Khách hàng nhận'],
      },
      customers: Array.from(groupedByCustomer.values()).map((c) => ({
        customerId: c.customerId,
        customerCode: c.customerCode,
        customerName: c.customerName,
        taxCode: c.taxCode,
        locations: Array.from(c.locations.values()),
      })),
    };
  }

  /**
   * Trang 5: Giao hàng (Deliver Order) trong Database Transaction (Quy tắc 3.2 & 6.3):
   * - Sinh mã phiếu xuất kho tự động theo tiền tố cấu hình (PXK-YYYYMMDD-XXX).
   * - Xuất kho thành phẩm thực tế (stock_movements: export_delivery).
   * - Tính tổng tiền, thuế VAT và công nợ khách hàng theo SỐ LƯỢNG THỰC GIAO (qty_delivered).
   * - Nếu thực_giao < đặt_hàng và chọn short_action = 'compensate', tự động sinh Đơn bù (order_type = 'compensation', parent_order_id = order.id).
   */
  async deliverOrder(orderId: number, dto: DeliverOrderDto, userId: number) {
    const orderBigIntId = BigInt(orderId);

    return this.prisma.$transaction(
      async (tx) => {
        const order = await tx.order.findFirst({
          where: { id: orderBigIntId, isHidden: false },
          include: { items: true },
        });

        if (!order) {
          throw new NotFoundException(`Không tìm thấy đơn hàng #${orderId}`);
        }

        if (
          order.status !== OrderStatus.ready &&
          order.status !== OrderStatus.approved
        ) {
          throw new BadRequestException(
            `Chỉ có thể xuất giao đơn hàng ở trạng thái 'ready' hoặc 'approved' (hiện tại: '${order.status}').`,
          );
        }

        const deliveryItemMap = new Map(
          dto.items.map((i) => [BigInt(i.orderItemId), i]),
        );

        const compensationItemsToCreate: Array<{
          sourceOrderItemId: bigint;
          productId: number;
          qtyShort: Prisma.Decimal;
          unitPrice: Prisma.Decimal;
          vatRate: Prisma.Decimal;
        }> = [];

        const now = new Date();
        const deliveryCode = await this.generateNextInvoiceCode(tx, now);

        let deliveredBeforeVat = ZERO_DEC;
        let deliveredVat = ZERO_DEC;

        for (const item of order.items) {
          const input = deliveryItemMap.get(item.id);
          if (!input) {
            throw new BadRequestException(
              `Thiếu thông tin giao hàng cho dòng sản phẩm ID #${item.id.toString()}.`,
            );
          }

          const qtyDelivered = new Prisma.Decimal(input.qtyDelivered);
          if (qtyDelivered.lt(ZERO_DEC) || qtyDelivered.gt(item.qtyOrdered)) {
            throw new BadRequestException(
              `Số lượng giao thực tế (${qtyDelivered.toFixed(3)}) không hợp lệ so với số lượng đặt (${item.qtyOrdered.toFixed(3)}).`,
            );
          }

          // Cộng dồn doanh thu & công nợ thực tế theo số lượng thực giao (qtyDelivered)
          const lineDeliveredBefore = qtyDelivered
            .mul(item.unitPrice)
            .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
          const lineDeliveredVat = lineDeliveredBefore
            .mul(item.vatRate)
            .div(HUNDRED_DEC)
            .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

          deliveredBeforeVat = deliveredBeforeVat.add(lineDeliveredBefore);
          deliveredVat = deliveredVat.add(lineDeliveredVat);

          const qtyShort = item.qtyOrdered.sub(qtyDelivered);
          let shortAction: ShortAction | null = null;

          if (qtyShort.gt(ZERO_DEC)) {
            if (!input.shortAction) {
              throw new BadRequestException(
                `Dòng sản phẩm #${item.id.toString()} giao thiếu ${qtyShort.toFixed(3)} nhưng chưa chọn hướng xử lý ('compensate' hoặc 'close').`,
              );
            }
            shortAction = input.shortAction;

            if (
              shortAction === ShortAction.close &&
              (!input.shortCloseReason || !input.shortCloseReason.trim())
            ) {
              throw new BadRequestException(
                `Bắt buộc nhập lý do đóng thiếu (shortCloseReason) khi chọn 'close'.`,
              );
            }

            if (shortAction === ShortAction.compensate) {
              compensationItemsToCreate.push({
                sourceOrderItemId: item.id,
                productId: item.productId,
                qtyShort,
                unitPrice: item.unitPrice,
                vatRate: item.vatRate,
              });
            }
          }

          await tx.orderItem.update({
            where: { id: item.id },
            data: {
              qtyDelivered,
              qtyShort,
              shortAction,
              shortCloseReason: input.shortCloseReason ?? null,
            },
          });

          // Ghi thẻ kho xuất giao hàng (export_delivery) nếu số lượng giao > 0
          if (qtyDelivered.gt(ZERO_DEC)) {
            await tx.stockMovement.create({
              data: {
                movementDate: now,
                movementType: StockMovementType.export_delivery,
                productId: item.productId,
                qty: qtyDelivered,
                refTable: 'orders',
                refId: order.id,
                note: `Xuất giao đơn hàng ${order.code} (${deliveryCode})`,
                createdBy: userId,
              },
            });
          }
        }

        // Nếu có mặt hàng chọn giao bù (compensate) -> Tự động tạo đơn bù (order_type = 'compensation')
        let compensationOrderId: bigint | null = null;
        let compensationOrderCode: string | null = null;

        if (compensationItemsToCreate.length > 0) {
          let compBeforeVat = ZERO_DEC;
          let compVat = ZERO_DEC;

          for (const ci of compensationItemsToCreate) {
            const lineBefore = ci.qtyShort.mul(ci.unitPrice);
            const lineVat = lineBefore.mul(ci.vatRate).div(HUNDRED_DEC);
            compBeforeVat = compBeforeVat.add(lineBefore);
            compVat = compVat.add(lineVat);
          }

          const roundedBefore = compBeforeVat.toDecimalPlaces(
            2,
            Prisma.Decimal.ROUND_HALF_UP,
          );
          const roundedVat = compVat.toDecimalPlaces(
            2,
            Prisma.Decimal.ROUND_HALF_UP,
          );

          compensationOrderCode = `${order.code}-BU`;
          const compDeliveryAt = dto.compensationDeliveryAt
            ? new Date(dto.compensationDeliveryAt)
            : new Date(now.getTime() + 24 * 60 * 60 * 1000);

          const compOrder = await tx.order.create({
            data: {
              code: compensationOrderCode,
              orderType: OrderType.compensation,
              parentOrderId: order.id,
              customerId: order.customerId,
              locationId: order.locationId,
              orderDate: now,
              deliveryAt: compDeliveryAt,
              status: OrderStatus.pending,
              note: `Đơn giao bù tự động từ đơn gốc ${order.code}`,
              totalBeforeVat: roundedBefore,
              totalVat: roundedVat,
              totalAmount: roundedBefore.add(roundedVat),
              createdBy: userId,
              items: {
                create: compensationItemsToCreate.map((ci) => ({
                  productId: ci.productId,
                  qtyOrdered: ci.qtyShort,
                  unitPrice: ci.unitPrice,
                  vatRate: ci.vatRate,
                  note: `Bù hàng thiếu từ đơn ${order.code}`,
                })),
              },
            },
          });

          compensationOrderId = compOrder.id;

          // Liên kết make_up_order_id trên các dòng order_items bị thiếu của đơn gốc
          for (const ci of compensationItemsToCreate) {
            await tx.orderItem.update({
              where: { id: ci.sourceOrderItemId },
              data: { makeUpOrderId: compOrder.id },
            });
          }
        }

        const finalBeforeVat = deliveredBeforeVat.toDecimalPlaces(
          2,
          Prisma.Decimal.ROUND_HALF_UP,
        );
        const finalVat = deliveredVat.toDecimalPlaces(
          2,
          Prisma.Decimal.ROUND_HALF_UP,
        );
        const finalTotalAmount = finalBeforeVat.add(finalVat);

        await tx.order.update({
          where: { id: order.id },
          data: {
            status: OrderStatus.delivered,
            deliveryCode,
            deliveredAt: now,
            totalBeforeVat: finalBeforeVat,
            totalVat: finalVat,
            totalAmount: finalTotalAmount,
          },
        });

        return {
          orderId: order.id.toString(),
          orderCode: order.code,
          status: OrderStatus.delivered,
          deliveryCode,
          deliveredAt: now.toISOString(),
          totalBeforeVat: finalBeforeVat.toFixed(2),
          totalVat: finalVat.toFixed(2),
          totalAmount: finalTotalAmount.toFixed(2),
          compensationOrderId: compensationOrderId?.toString() ?? null,
          compensationOrderCode,
          message: compensationOrderCode
            ? `Đã xuất giao đơn ${order.code} (${deliveryCode}) và tự động khởi tạo đơn bù ${compensationOrderCode}.`
            : `Đã xuất giao hoàn tất đơn hàng ${order.code} (${deliveryCode}).`,
        };
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      },
    );
  }

  /**
   * Sinh mã đơn hàng tự động đơn giản 4 chữ số tăng dần (VD: 0001, 0002, 0003...).
   */
  private async generateNextOrderCode(
    tx: Prisma.TransactionClient,
    _orderDateStr: string,
  ): Promise<string> {
    const existingOrders = await tx.order?.findMany?.({
      select: { code: true },
    });

    let maxSeq = 0;
    for (const row of existingOrders ?? []) {
      const baseCode = (row.code || '').split('-')[0].trim();
      if (/^\d+$/.test(baseCode)) {
        const num = parseInt(baseCode, 10);
        if (!Number.isNaN(num) && num > maxSeq) {
          maxSeq = num;
        }
      }
    }

    return String(maxSeq + 1).padStart(4, '0');
  }

  /**
   * Sinh mã phiếu xuất kho tự động gọn: Năm(2 số)Tháng(2 số) + STT tăng dần trong tháng (VD: PXK2611-0001).
   * Qua tháng mới tự động reset lại từ 0001.
   */
  private async generateNextInvoiceCode(
    tx: Prisma.TransactionClient,
    dateObj: Date,
  ): Promise<string> {
    const year2 = String(dateObj.getFullYear()).slice(-2);
    const month2 = String(dateObj.getMonth() + 1).padStart(2, '0');
    const ym = `${year2}${month2}`;

    const prefixRow = await tx.setting?.findUnique?.({
      where: { settingKey: 'invoice_prefix' },
    });
    const invoicePrefix = prefixRow?.settingValue?.trim() || 'PXK';
    const basePrefix = `${invoicePrefix}${ym}-`;

    const existingInvoices = await tx.order?.findMany?.({
      where: {
        deliveryCode: { startsWith: basePrefix },
      },
      select: { deliveryCode: true },
    });

    let maxSeq = 0;
    for (const row of existingInvoices ?? []) {
      if (!row.deliveryCode) continue;
      const suffix = row.deliveryCode.slice(basePrefix.length);
      const num = parseInt(suffix, 10);
      if (!Number.isNaN(num) && num > maxSeq) {
        maxSeq = num;
      }
    }

    const nextSeq = String(maxSeq + 1).padStart(4, '0');
    return `${basePrefix}${nextSeq}`;
  }

  private getVnTodayIso(): string {
    const vnNow = new Date(Date.now() + 7 * 60 * 60 * 1000);
    const yyyy = vnNow.getUTCFullYear();
    const mm = String(vnNow.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(vnNow.getUTCDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  private addDaysIso(isoDate: string, days: number): string {
    const [y, m, d] = isoDate.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + days));
    const yyyy = dt.getUTCFullYear();
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(dt.getUTCDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  /**
   * Chuẩn hóa mã phiếu để đối chiếu PGH ↔ PXK (bỏ tiền tố PXK-/PGH- và khoảng trắng).
   */
  private normalizeSlipCode(code?: string | null): string {
    return (code || '')
      .trim()
      .toUpperCase()
      .replace(/^(?:PXK|PGH)[-_]?/, '');
  }

  /**
   * Lọc chặt chẽ các PGH của 1 ngày thực sự CHƯA có PXK (dùng chung cho cả preview lẫn rollover):
   * - Loại bỏ PGH đã hủy, đã giao (delivered), hoặc mã bắt đầu bằng PXK.
   * - Kiểm tra PXK khớp theo: parentOrderId, mã gốc (kể cả có/không tiền tố PXK-),
   *   và PXK mồ côi cùng ngày + cùng địa điểm giao (parentOrderId = null).
   */
  private async findUnfulfilledPghsForDate(
    tx: Prisma.TransactionClient | PrismaService,
    targetIso: string,
    onlyOrderIds?: string[],
  ) {
    const dayStart = new Date(`${targetIso}T00:00:00.000Z`);
    const dayEnd = new Date(`${targetIso}T23:59:59.999Z`);

    const filteredBigIntIds =
      Array.isArray(onlyOrderIds) && onlyOrderIds.length > 0
        ? onlyOrderIds
            .map((id) => {
              try {
                return BigInt(String(id).trim());
              } catch {
                return null;
              }
            })
            .filter((v): v is bigint => v !== null)
        : null;

    const pghs = await tx.order.findMany({
      where: {
        kind: 'pgh',
        isHidden: false,
        status: { notIn: [OrderStatus.cancelled, OrderStatus.delivered] },
        orderDate: { gte: dayStart, lte: dayEnd },
        ...(filteredBigIntIds && filteredBigIntIds.length > 0
          ? { id: { in: filteredBigIntIds } }
          : {}),
      },
      include: {
        customer: { select: { id: true, name: true } },
        location: { select: { id: true, name: true } },
        items: true,
      },
      orderBy: [{ id: 'asc' }],
    });

    const validPghs = pghs.filter(
      (p) => !p.code.trim().toUpperCase().startsWith('PXK'),
    );
    if (validPghs.length === 0) return [];

    const pghIds = validPghs.map((p) => p.id);
    const pghCodes = validPghs.map((p) => p.code);
    const pghPrefixedCodes = validPghs.flatMap((p) => {
      const norm = this.normalizeSlipCode(p.code);
      return [norm, `PXK-${norm}`, `PXK${norm}`];
    });
    const allCandidateCodes = Array.from(new Set([...pghCodes, ...pghPrefixedCodes]));
    const pghLocationIds = Array.from(new Set(validPghs.map((p) => p.locationId)));

    const existingPxks = await tx.order.findMany({
      where: {
        isHidden: false,
        status: { not: OrderStatus.cancelled },
        AND: [
          { OR: [{ kind: 'pxk' }, { code: { startsWith: 'PXK' } }] },
          {
            OR: [
              { parentOrderId: { in: pghIds } },
              { code: { in: allCandidateCodes } },
              {
                orderDate: { gte: dayStart, lte: dayEnd },
                locationId: { in: pghLocationIds },
              },
            ],
          },
        ],
      },
      select: {
        parentOrderId: true,
        code: true,
        locationId: true,
        orderDate: true,
      },
    });

    const fulfilledParentIds = new Set(
      existingPxks
        .map((x) => x.parentOrderId?.toString())
        .filter(Boolean) as string[],
    );
    const fulfilledCodes = new Set(
      existingPxks.map((x) => x.code.trim().toUpperCase()),
    );
    const fulfilledNormCodes = new Set(
      existingPxks.map((x) => this.normalizeSlipCode(x.code)).filter(Boolean),
    );
    // PXK tạo trực tiếp cùng ngày (không có parentOrderId và không khớp mã PGH nào) -> khớp theo locationId cùng ngày
    const pghNormCodeSet = new Set(
      validPghs.map((p) => this.normalizeSlipCode(p.code)).filter(Boolean),
    );
    const orphanSameDayLocationIds = new Set(
      existingPxks
        .filter((x) => {
          const sameDay = x.orderDate.toISOString().slice(0, 10) === targetIso;
          if (!sameDay) return false;
          if (x.parentOrderId) return false;
          const xNorm = this.normalizeSlipCode(x.code);
          return !pghNormCodeSet.has(xNorm);
        })
        .map((x) => x.locationId),
    );

    return validPghs.filter((p) => {
      if (fulfilledParentIds.has(p.id.toString())) return false;
      if (fulfilledCodes.has(p.code.trim().toUpperCase())) return false;
      const pNorm = this.normalizeSlipCode(p.code);
      if (pNorm && fulfilledNormCodes.has(pNorm)) return false;
      if (orphanSameDayLocationIds.has(p.locationId)) return false;
      return true;
    });
  }

  /**
   * Lấy danh sách PGH của 1 ngày (mặc định: hôm nay giờ VN) đang hiển thị và CHƯA có PXK nào.
   */
  async getUnfulfilledPghForDate(sourceDateIso?: string) {
    const targetIso =
      sourceDateIso && /^\d{4}-\d{2}-\d{2}$/.test(sourceDateIso.trim())
        ? sourceDateIso.trim()
        : this.getVnTodayIso();

    const unfulfilled = await this.findUnfulfilledPghsForDate(
      this.prisma,
      targetIso,
    );

    return {
      sourceDate: targetIso,
      items: unfulfilled.map((p) => ({
        id: p.id.toString(),
        code: p.code,
        customerName: p.customer?.name ?? '',
        locationName: p.location?.name ?? '',
        totalQty: p.items.reduce(
          (sum, it) => sum + Math.max(0, Number(it.qtyOrdered ?? 0)),
          0,
        ),
        totalAmount: Number(p.totalAmount ?? 0),
        note: p.note ?? null,
      })),
    };
  }

  /**
   * Copy toàn bộ PGH chưa có PXK của 1 ngày (mặc định: hôm nay giờ VN) sang ngày hôm sau,
   * giữ nguyên toàn bộ ghi chú cũ (note), và tự động ẩn các PGH gốc của ngày hôm nay.
   */
  async rolloverUnfulfilledPghToNextDay(
    userId: number,
    sourceDateIso?: string,
    targetDateIso?: string,
    qtyOverrides?: Record<string, Record<string, number>>,
    orderIds?: string[],
  ) {
    const sourceIso =
      sourceDateIso && /^\d{4}-\d{2}-\d{2}$/.test(sourceDateIso.trim())
        ? sourceDateIso.trim()
        : this.getVnTodayIso();
    const targetIso =
      targetDateIso && /^\d{4}-\d{2}-\d{2}$/.test(targetDateIso.trim())
        ? targetDateIso.trim()
        : this.addDaysIso(sourceIso, 1);
    if (sourceIso === targetIso) {
      throw new BadRequestException(
        'Ngày chuyển và ngày copy sang không được trùng nhau.',
      );
    }
    const targetDateObj = new Date(`${targetIso}T00:00:00.000Z`);

    return this.prisma.$transaction(async (tx) => {
      const unfulfilled = await this.findUnfulfilledPghsForDate(
        tx,
        sourceIso,
        orderIds,
      );

      if (unfulfilled.length === 0) {
        return {
          sourceDate: sourceIso,
          targetDate: targetIso,
          movedCount: 0,
          movedOrders: [] as Array<{
            oldCode: string;
            newCode: string;
            locationName: string;
            totalQty: number;
          }>,
        };
      }

      const movedOrders: Array<{
        oldCode: string;
        newCode: string;
        locationName: string;
        totalQty: number;
      }> = [];

      for (const pgh of unfulfilled) {
        const orderOv = qtyOverrides?.[pgh.id.toString()];
        const clonedItems: Array<{
          productId: number;
          qtyOrdered: Prisma.Decimal;
          qtyReturned: Prisma.Decimal;
          unitPrice: Prisma.Decimal;
          vatRate: Prisma.Decimal;
          note: string | null;
        }> = [];

        let totalBeforeVat = ZERO_DEC;
        let totalVat = ZERO_DEC;
        let clonedTotalQty = 0;

        let hasQtyOverride = false;
        const itemUpdates: Array<{ id: bigint; qtyOrdered: Prisma.Decimal }> = [];
        const itemIdsToDelete: bigint[] = [];

        for (const it of pgh.items) {
          const overrideVal = orderOv?.[it.id.toString()];
          const origQtyNum = Math.max(0, Number(it.qtyOrdered ?? 0));
          const finalQtyNum =
            overrideVal !== undefined
              ? Math.max(0, Number(overrideVal) || 0)
              : origQtyNum;
          if (overrideVal !== undefined && finalQtyNum !== origQtyNum) {
            hasQtyOverride = true;
          }
          if (finalQtyNum <= 0) {
            itemIdsToDelete.push(it.id);
            continue;
          }

          const qtyDec = new Prisma.Decimal(finalQtyNum).toDecimalPlaces(3);
          if (overrideVal !== undefined && finalQtyNum !== origQtyNum) {
            itemUpdates.push({ id: it.id, qtyOrdered: qtyDec });
          }

          const rawReturnedNum = Math.max(0, Number(it.qtyReturned ?? 0));
          const qtyRetDec = new Prisma.Decimal(rawReturnedNum).toDecimalPlaces(3);
          const billableDec = qtyDec.sub(qtyRetDec);
          const lineBefore = billableDec.mul(it.unitPrice);
          const lineVat = lineBefore.mul(it.vatRate).div(HUNDRED_DEC);
          totalBeforeVat = totalBeforeVat.add(lineBefore);
          totalVat = totalVat.add(lineVat);
          clonedTotalQty += finalQtyNum;

          clonedItems.push({
            productId: it.productId,
            qtyOrdered: qtyDec,
            qtyReturned: qtyRetDec,
            unitPrice: it.unitPrice,
            vatRate: it.vatRate,
            note: it.note ?? null,
          });
        }

        if (clonedItems.length === 0) {
          continue;
        }

        totalBeforeVat = totalBeforeVat.toDecimalPlaces(
          2,
          Prisma.Decimal.ROUND_HALF_UP,
        );
        totalVat = totalVat.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
        const totalAmount = totalBeforeVat.add(totalVat);

        // Chuyển ngày trực tiếp trên chính PGH gốc để GIỮ NGUYÊN MÃ ĐƠN (không tạo bản ghi trùng mã)
        if (hasQtyOverride) {
          if (itemIdsToDelete.length > 0) {
            await tx.orderItem.deleteMany({
              where: { id: { in: itemIdsToDelete } },
            });
          }
          for (const upd of itemUpdates) {
            await tx.orderItem.update({
              where: { id: upd.id },
              data: { qtyOrdered: upd.qtyOrdered },
            });
          }
        }

        await tx.order.update({
          where: { id: pgh.id },
          data: {
            orderDate: targetDateObj,
            deliveryAt: targetDateObj,
            ...(hasQtyOverride
              ? {
                  totalBeforeVat,
                  totalVat,
                  totalAmount,
                }
              : {}),
          },
        });

        movedOrders.push({
          oldCode: pgh.code,
          newCode: pgh.code,
          locationName: pgh.location?.name ?? '',
          totalQty: clonedTotalQty,
        });
      }

      return {
        sourceDate: sourceIso,
        targetDate: targetIso,
        movedCount: movedOrders.length,
        movedOrders,
      };
    });
  }

  /**
   * Tạo hàng loạt PXK từ trang đối soát ảnh Phiếu Giao Hàng (có hỗ trợ sửa SL giao thực tế & SL trả, chống tạo trùng).
   */
  async createPxkBatchWithAdjustments(
    orders: Array<{
      orderId: number;
      note?: string;
      shipperId?: number;
      skipShippingFee?: boolean;
      slipImageBase64?: string;
      slipImageMimeType?: string;
      slipImageUrl?: string;
      items: Array<{
        productId: number;
        qtyDelivered: number;
        qtyReturned?: number;
      }>;
    }>,
    userId: number,
  ) {
    const createdCodes: string[] = [];
    const skipped: Array<{ orderId: number; reason: string }> = [];
    const datesToSync = new Map<string, Date>();
    let totalShippingFee = 0;

    for (const req of orders) {
      try {
        const parentId = BigInt(req.orderId);
        // Upload ảnh phiếu lên Cloudinary trước khi mở transaction (nếu có ảnh và PGH chưa có PXK)
        let resolvedSlipImageUrl: string | null =
          typeof req.slipImageUrl === 'string' && req.slipImageUrl.trim()
            ? req.slipImageUrl.trim()
            : null;
        if (!resolvedSlipImageUrl && req.slipImageBase64 && this.cloudinaryService) {
          const preCheckParent = await this.prisma.order.findFirst({
            where: { id: parentId, isHidden: false },
            select: { id: true, code: true },
          });
          if (preCheckParent) {
            const existingPre = await this.prisma.order.findFirst({
              where: {
                kind: 'pxk',
                isHidden: false,
                status: { not: OrderStatus.cancelled },
                OR: [{ parentOrderId: preCheckParent.id }, { code: preCheckParent.code }],
              },
              select: { id: true },
            });
            if (!existingPre) {
              const uploaded = await this.cloudinaryService.uploadPxkSlipImage(
                req.slipImageBase64,
                {
                  mimeType: req.slipImageMimeType,
                  orderCode: preCheckParent.code,
                },
              );
              if (uploaded?.secureUrl) {
                resolvedSlipImageUrl = uploaded.secureUrl;
              }
            }
          }
        }

        const result = await this.prisma.$transaction(async (tx) => {
          const parent = await tx.order.findFirst({
            where: { id: parentId, isHidden: false },
            include: { items: true },
          });
          if (!parent) {
            return { skippedReason: `Không tìm thấy PGH #${req.orderId}` };
          }

          // Chống tạo trùng 2 PXK cho cùng 1 PGH
          const existingPxk = await tx.order.findFirst({
            where: {
              kind: 'pxk',
              isHidden: false,
              status: { not: OrderStatus.cancelled },
              OR: [{ parentOrderId: parent.id }, { code: parent.code }],
            },
            select: { id: true, code: true },
          });
          if (existingPxk) {
            return {
              skippedReason: `PGH #${parent.code} đã có PXK (#${existingPxk.code})`,
            };
          }

          const parentItemMap = new Map(
            parent.items.map((it) => [it.productId, it]),
          );
          let totalBeforeVat = ZERO_DEC;
          let totalVat = ZERO_DEC;
          let totalDeliveredQty = 0;

          const pxkItemsData: Array<{
            productId: number;
            qtyOrdered: Prisma.Decimal;
            qtyReturned: Prisma.Decimal;
            unitPrice: Prisma.Decimal;
            vatRate: Prisma.Decimal;
            qtyFromStock: Prisma.Decimal;
            qtyToProduce: Prisma.Decimal;
            qtyDelivered: Prisma.Decimal;
            qtyShort: Prisma.Decimal;
            note: string | null;
          }> = [];

          for (const itReq of req.items) {
            const baseItem = parentItemMap.get(itReq.productId);
            if (!baseItem) continue;
            const qtyOrdered = new Prisma.Decimal(
              Math.max(0, Number(itReq.qtyDelivered) || 0),
            ).toDecimalPlaces(3);
            const qtyReturned =
              itReq.qtyReturned !== undefined && itReq.qtyReturned !== null
                ? new Prisma.Decimal(
                    Math.max(0, Number(itReq.qtyReturned) || 0),
                  ).toDecimalPlaces(3)
                : new Prisma.Decimal(
                    Math.max(0, Number(baseItem.qtyReturned ?? 0)),
                  ).toDecimalPlaces(3);
            const netQty = qtyOrdered.sub(qtyReturned);
            const lineBefore = netQty.mul(baseItem.unitPrice);
            const lineVat = lineBefore.mul(baseItem.vatRate).div(HUNDRED_DEC);

            totalBeforeVat = totalBeforeVat.add(lineBefore);
            totalVat = totalVat.add(lineVat);
            totalDeliveredQty += Number(qtyOrdered);

            pxkItemsData.push({
              productId: baseItem.productId,
              qtyOrdered,
              qtyReturned,
              unitPrice: baseItem.unitPrice,
              vatRate: baseItem.vatRate,
              qtyFromStock: qtyOrdered,
              qtyToProduce: ZERO_DEC,
              qtyDelivered: netQty,
              qtyShort: Prisma.Decimal.max(
                ZERO_DEC,
                baseItem.qtyOrdered.sub(qtyOrdered),
              ),
              note: baseItem.note ?? null,
            });
          }

          if (pxkItemsData.length === 0) {
            return { skippedReason: `PGH #${parent.code} không có dòng sản phẩm hợp lệ` };
          }

          totalBeforeVat = totalBeforeVat.toDecimalPlaces(
            2,
            Prisma.Decimal.ROUND_HALF_UP,
          );
          totalVat = totalVat.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
          const totalAmount = totalBeforeVat.add(totalVat);

          const overrideShipperId =
            !req.skipShippingFee &&
            req.shipperId &&
            Number.isFinite(Number(req.shipperId))
              ? Number(req.shipperId)
              : null;
          const shipCalc = req.skipShippingFee
            ? {
                shipperId: null,
                shipperName: null,
                shipFeeType: 'fixed' as const,
                shippingFee: ZERO_DEC,
              }
            : await this.resolveOrderShippingFee(tx, {
                shipperId: overrideShipperId ?? parent.shipperId,
                shipperName: overrideShipperId ? null : parent.shipperName,
                locationId: parent.locationId,
                totalDeliveredQty,
                items: pxkItemsData.map((it) => ({
                  productId: it.productId,
                  qtyDelivered: Math.max(0, Number(it.qtyOrdered ?? 0)),
                })),
              });

          const created = await tx.order.create({
            data: {
              code: parent.code,
              kind: 'pxk',
              orderType: parent.orderType,
              parentOrderId: parent.id,
              customerId: parent.customerId,
              locationId: parent.locationId,
              shipperId: shipCalc.shipperId,
              shipperName: shipCalc.shipperName,
              shipFeeType: shipCalc.shipFeeType,
              shippingFee: shipCalc.shippingFee,
              orderDate: parent.orderDate,
              deliveryAt: parent.deliveryAt,
              status: OrderStatus.delivered,
              checkLevel: parent.checkLevel,
              slipImageUrl: resolvedSlipImageUrl,
              note: req.note !== undefined ? req.note : parent.note || null,
              totalBeforeVat,
              totalVat,
              totalAmount,
              createdBy: userId,
              items: {
                create: pxkItemsData,
              },
            },
            include: { items: true },
          });

          // Nếu PXK được gán shipper mới (VD từ Nhóm Tele Ship), đồng bộ luôn lên PGH gốc
          if (
            overrideShipperId &&
            (parent.shipperId !== shipCalc.shipperId ||
              parent.shipperName !== shipCalc.shipperName)
          ) {
            await tx.order.update({
              where: { id: parent.id },
              data: {
                shipperId: shipCalc.shipperId,
                shipperName: shipCalc.shipperName,
              },
            });
          }

          for (const it of created.items) {
            const netQty = Prisma.Decimal.max(
              ZERO_DEC,
              it.qtyOrdered.sub(it.qtyReturned),
            );
            if (netQty.gt(ZERO_DEC)) {
              await tx.product.update({
                where: { id: it.productId },
                data: { currentStock: { decrement: netQty } },
              });
            }
          }

          return {
            createdCode: created.code,
            orderDate: created.orderDate,
            shippingFee: Number(shipCalc.shippingFee ?? 0),
          };
        });

        if ('skippedReason' in result && result.skippedReason) {
          skipped.push({ orderId: req.orderId, reason: result.skippedReason });
        } else if ('createdCode' in result && result.createdCode) {
          createdCodes.push(result.createdCode);
          totalShippingFee += Number(result.shippingFee ?? 0);
          datesToSync.set(
            result.orderDate.toISOString().slice(0, 10),
            result.orderDate,
          );
        }
      } catch (err: any) {
        skipped.push({
          orderId: req.orderId,
          reason: err?.message || 'Lỗi tạo PXK',
        });
      }
    }

    for (const d of datesToSync.values()) {
      await this.inventoryService?.syncAutoProductionReceiptForDate(d, userId);
    }

    return {
      createdCount: createdCodes.length,
      createdCodes,
      totalShippingFee,
      skipped,
    };
  }

  /**
   * Tính lại tiền ship cho toàn bộ PXK trong 1 tháng theo bảng giá ship hiện tại
   * (áp dụng cả Khoán theo điểm lẫn Theo SL từng sản phẩm; bỏ qua PXK không gắn ship).
   */
  async recalculateMonthShippingFees(year: number, month: number) {
    if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
      throw new BadRequestException('Tháng/năm không hợp lệ.');
    }
    const startUtc = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0));
    const endUtc = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));

    return this.prisma.$transaction(async (tx) => {
      const productFeesMap = await this.getShipperProductFeesMap(tx);
      const pxks = await tx.order.findMany({
        where: {
          kind: 'pxk',
          isHidden: false,
          status: { not: OrderStatus.cancelled },
          orderDate: { gte: startUtc, lte: endUtc },
        },
        include: { items: { select: { productId: true, qtyOrdered: true } } },
      });

      let updatedCount = 0;
      let totalShippingFee = 0;

      for (const pxk of pxks) {
        // Bỏ qua PXK Admin tự giao (không có shipperId và không có shipperName)
        if (!pxk.shipperId && !(pxk.shipperName || '').trim()) {
          continue;
        }
        const totalDeliveredQty = pxk.items.reduce(
          (sum, it) => sum + Math.max(0, Number(it.qtyOrdered ?? 0)),
          0,
        );
        const shipCalc = await this.resolveOrderShippingFee(tx, {
          shipperId: pxk.shipperId,
          shipperName: pxk.shipperName,
          locationId: pxk.locationId,
          totalDeliveredQty,
          items: pxk.items.map((it) => ({
            productId: it.productId,
            qtyDelivered: Math.max(0, Number(it.qtyOrdered ?? 0)),
          })),
          productFeesMap,
        });

        await tx.order.update({
          where: { id: pxk.id },
          data: {
            shipperId: shipCalc.shipperId,
            shipperName: shipCalc.shipperName,
            shipFeeType: shipCalc.shipFeeType,
            shippingFee: shipCalc.shippingFee,
          },
        });
        updatedCount += 1;
        totalShippingFee += Number(shipCalc.shippingFee ?? 0);
      }

      return {
        year,
        month,
        updatedCount,
        totalShippingFee: Math.round(totalShippingFee),
      };
    });
  }

  /**
   * Upload ảnh phiếu giao hàng / PXK lên Cloudinary và lưu URL vào đơn hàng.
   */
  async uploadOrderSlipImage(
    orderId: number,
    imageBase64: string,
    mimeType?: string,
  ) {
    if (!this.cloudinaryService) {
      throw new BadRequestException(
        'Cloudinary chưa được cấu hình trên server.',
      );
    }
    const cleanBase64 = (imageBase64 || '').trim();
    if (!cleanBase64) {
      throw new BadRequestException('Vui lòng chọn ảnh phiếu để tải lên.');
    }

    const orderBigIntId = BigInt(orderId);
    const order = await this.prisma.order.findFirst({
      where: { id: orderBigIntId, isHidden: false },
      select: { id: true, code: true },
    });
    if (!order) {
      throw new NotFoundException(`Không tìm thấy phiếu #${orderId}.`);
    }

    const uploaded = await this.cloudinaryService.uploadPxkSlipImage(
      cleanBase64,
      {
        mimeType: mimeType || 'image/jpeg',
        orderCode: order.code,
      },
    );
    if (!uploaded?.secureUrl) {
      throw new BadRequestException(
        'Không tải được ảnh lên Cloudinary. Vui lòng kiểm tra cấu hình CLOUDINARY trên server.',
      );
    }

    await this.prisma.order.update({
      where: { id: order.id },
      data: { slipImageUrl: uploaded.secureUrl },
    });

    return {
      id: order.id.toString(),
      code: order.code,
      slipImageUrl: uploaded.secureUrl,
    };
  }
}
