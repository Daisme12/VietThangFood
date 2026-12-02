import { OrderStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

const ZERO_DEC = new Prisma.Decimal(0);
const HUNDRED_DEC = new Prisma.Decimal(100);

/**
 * Tự động đồng bộ lại % VAT (order_items.vat_rate) và tổng tiền (total_vat, total_amount)
 * cho các đơn CHƯA THU TIỀN (isPaid = false, chưa ẩn, chưa hủy) theo data thực tế:
 * - Nếu Điểm giao hàng tắt VAT (applyVat = false) -> 0%
 * - Nếu Điểm giao hàng bật VAT (applyVat = true) -> lấy product.vatRate hiện tại
 * Các đơn ĐÃ THU TIỀN (isPaid = true) được giữ nguyên tuyệt đối để không lệch công nợ đã chốt.
 */
export async function syncUnpaidOrdersVat(
  prisma: PrismaService,
  filter?: { productId?: number; locationId?: number },
): Promise<{ updatedOrders: number; updatedItems: number }> {
  const orders = await prisma.order.findMany({
    where: {
      isHidden: false,
      isPaid: false,
      status: { not: OrderStatus.cancelled },
      ...(filter?.locationId ? { locationId: filter.locationId } : {}),
      ...(filter?.productId
        ? { items: { some: { productId: filter.productId } } }
        : {}),
    },
    include: {
      location: { select: { id: true, applyVat: true } },
      items: {
        include: {
          product: { select: { id: true, vatRate: true } },
        },
      },
    },
  });

  let updatedOrders = 0;
  let updatedItems = 0;

  for (const order of orders) {
    const applyVat = order.location?.applyVat !== false;
    let totalBeforeVat = ZERO_DEC;
    let totalVat = ZERO_DEC;
    const itemUpdates: Array<{ id: bigint; vatRate: Prisma.Decimal }> = [];

    for (const item of order.items) {
      const targetVatRate = applyVat
        ? new Prisma.Decimal(item.product?.vatRate ?? 0).toDecimalPlaces(2)
        : ZERO_DEC;

      if (!item.vatRate.equals(targetVatRate)) {
        itemUpdates.push({ id: item.id, vatRate: targetVatRate });
      }

      const netQty = Prisma.Decimal.max(
        ZERO_DEC,
        item.qtyOrdered.sub(item.qtyReturned),
      );
      const lineBefore = netQty.mul(item.unitPrice);
      const lineVat = lineBefore.mul(targetVatRate).div(HUNDRED_DEC);
      totalBeforeVat = totalBeforeVat.add(lineBefore);
      totalVat = totalVat.add(lineVat);
    }

    totalBeforeVat = totalBeforeVat.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    totalVat = totalVat.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    const totalAmount = totalBeforeVat.add(totalVat);

    const totalsChanged =
      !order.totalVat.equals(totalVat) ||
      !order.totalAmount.equals(totalAmount);

    if (itemUpdates.length === 0 && !totalsChanged) {
      continue;
    }

    await prisma.$transaction(async (tx) => {
      for (const u of itemUpdates) {
        await tx.orderItem.update({
          where: { id: u.id },
          data: { vatRate: u.vatRate },
        });
      }
      await tx.order.update({
        where: { id: order.id },
        data: {
          totalBeforeVat,
          totalVat,
          totalAmount,
        },
      });
    });

    updatedOrders += 1;
    updatedItems += itemUpdates.length;
  }

  return { updatedOrders, updatedItems };
}
