import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { OrderStatus, OrderType, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { InventoryService } from '../inventory/inventory.service';
import { CloudinaryService } from './cloudinary.service';
import {
  addDaysIso,
  getShipperProductFeesMap,
  getVnTodayIso,
  HUNDRED_DEC,
  normalizeSlipCode,
  resolveOrderShippingFee,
  ZERO_DEC,
} from './utils/order-helpers.util';

@Injectable()
export class OrderRolloverService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly inventoryService?: InventoryService,
    @Optional() private readonly cloudinaryService?: CloudinaryService,
  ) {}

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
      const norm = normalizeSlipCode(p.code);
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
      existingPxks.map((x) => normalizeSlipCode(x.code)).filter(Boolean),
    );
    // PXK tạo trực tiếp cùng ngày (không có parentOrderId và không khớp mã PGH nào) -> khớp theo locationId cùng ngày
    const pghNormCodeSet = new Set(
      validPghs.map((p) => normalizeSlipCode(p.code)).filter(Boolean),
    );
    const orphanSameDayLocationIds = new Set(
      existingPxks
        .filter((x) => {
          const sameDay = x.orderDate.toISOString().slice(0, 10) === targetIso;
          if (!sameDay) return false;
          if (x.parentOrderId) return false;
          const xNorm = normalizeSlipCode(x.code);
          return !pghNormCodeSet.has(xNorm);
        })
        .map((x) => x.locationId),
    );

    return validPghs.filter((p) => {
      if (fulfilledParentIds.has(p.id.toString())) return false;
      if (fulfilledCodes.has(p.code.trim().toUpperCase())) return false;
      const pNorm = normalizeSlipCode(p.code);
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
        : getVnTodayIso();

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
        : getVnTodayIso();
    const targetIso =
      targetDateIso && /^\d{4}-\d{2}-\d{2}$/.test(targetDateIso.trim())
        ? targetDateIso.trim()
        : addDaysIso(sourceIso, 1);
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

      // Chuẩn bị bảng quy đổi: nếu PGH cũ còn dính sản phẩm đã Ngừng (isHidden = true),
      // tự động đổi sang sản phẩm Đang dùng có cùng tên chuẩn hóa (giữ nguyên đơn giá cũ)
      const allItemProductIds = Array.from(
        new Set(unfulfilled.flatMap((p) => p.items.map((it) => it.productId))),
      );
      const hiddenToActiveProductId = new Map<number, number>();
      if (allItemProductIds.length > 0) {
        const hiddenProducts = await tx.product.findMany({
          where: { id: { in: allItemProductIds }, isHidden: true },
          select: { id: true, name: true },
        });
        if (hiddenProducts.length > 0) {
          const activeProducts = await tx.product.findMany({
            where: { isHidden: false },
            select: { id: true, name: true },
            orderBy: { id: 'asc' },
          });
          const normName = (s: string) =>
            (s || '').trim().toLowerCase().replace(/\s+/g, ' ');
          const activeByName = new Map<string, number>();
          for (const ap of activeProducts) {
            const k = normName(ap.name);
            if (k && !activeByName.has(k)) {
              activeByName.set(k, ap.id);
            }
          }
          for (const hp of hiddenProducts) {
            const replacementId = activeByName.get(normName(hp.name));
            if (replacementId && replacementId !== hp.id) {
              hiddenToActiveProductId.set(hp.id, replacementId);
            }
          }
        }
      }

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
        const itemUpdates: Array<{
          id: bigint;
          qtyOrdered?: Prisma.Decimal;
          productId?: number;
        }> = [];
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
          const remappedProductId = hiddenToActiveProductId.get(it.productId);
          const effectiveProductId = remappedProductId ?? it.productId;
          const needQtyUpdate =
            overrideVal !== undefined && finalQtyNum !== origQtyNum;
          if (needQtyUpdate || remappedProductId !== undefined) {
            itemUpdates.push({
              id: it.id,
              ...(needQtyUpdate ? { qtyOrdered: qtyDec } : {}),
              ...(remappedProductId !== undefined
                ? { productId: remappedProductId }
                : {}),
            });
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
            productId: effectiveProductId,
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
        if (hasQtyOverride && itemIdsToDelete.length > 0) {
          await tx.orderItem.deleteMany({
            where: { id: { in: itemIdsToDelete } },
          });
        }
        for (const upd of itemUpdates) {
          await tx.orderItem.update({
            where: { id: upd.id },
            data: {
              ...(upd.qtyOrdered !== undefined
                ? { qtyOrdered: upd.qtyOrdered }
                : {}),
              ...(upd.productId !== undefined
                ? { productId: upd.productId }
                : {}),
            },
          });
        }

        await tx.order.update({
          where: { id: pgh.id },
          data: {
            orderDate: targetDateObj,
            deliveryAt: targetDateObj,
            // Phiếu chưa tạo PXK khi chuyển sang ngày mới luôn đặt lại chưa duyệt giao
            isDeliveryApproved: false,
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
            : await resolveOrderShippingFee(tx, {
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
      const productFeesMap = await getShipperProductFeesMap(tx);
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
        const shipCalc = await resolveOrderShippingFee(tx, {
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
