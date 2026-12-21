import { getSystemToday } from '../../../../lib/formatters';
import { SharedApprovedOrderRecord } from '../../../../lib/kitchenProductionStore';
import { AggregatedProductLine } from './types';

// Tính ngày Thứ 2 và Chủ Nhật theo độ lệch tuần (0 = tuần này, -1 = tuần trước...)
export function getWeekRangeByOffset(weekOffset: number): { from: Date; to: Date } {
  const base = getSystemToday();
  const dayOfWeek = base.getDay(); // 0 (CN) -> 6 (T7)
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const monday = new Date(
    base.getFullYear(),
    base.getMonth(),
    base.getDate() + diffToMonday + weekOffset * 7,
    0,
    0,
    0,
  );
  const sunday = new Date(
    monday.getFullYear(),
    monday.getMonth(),
    monday.getDate() + 6,
    23,
    59,
    59,
  );
  return { from: monday, to: sunday };
}

// Gộp danh sách sản phẩm từ nhiều đơn hàng và tính GIÁ BÁN TRUNG BÌNH nếu các điểm có giá khác nhau
export function aggregateProductsWithAveragePrice(
  orders: SharedApprovedOrderRecord[],
): AggregatedProductLine[] {
  const map = new Map<
    string,
    {
      sku: string;
      name: string;
      category: string;
      unit: string;
      qtyDelivered: number;
      qtyReturned: number;
      totalBeforeVat: number;
      totalVat: number;
      vatRateSum: number;
      count: number;
      minPrice: number;
      maxPrice: number;
    }
  >();

  orders.forEach((ord) => {
    (ord.items || []).forEach((it) => {
      const key = it.sku || it.name;
      const qtyDel = Number(it.quantity) || 0;
      const qtyRet = Number(it.returnedQty) || 0;
      const net = qtyDel - qtyRet;
      const unitPrice = Number(it.price) || 0;
      const vatRate = Number(it.vatRate) || 0;
      const lineBefore = net * unitPrice;
      const lineVat = Math.round((lineBefore * vatRate) / 100);

      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          sku: it.sku || '',
          name: it.name,
          category: it.category || 'CHẾ BIẾN',
          unit: it.unit || 'Chai',
          qtyDelivered: qtyDel,
          qtyReturned: qtyRet,
          totalBeforeVat: lineBefore,
          totalVat: lineVat,
          vatRateSum: vatRate,
          count: 1,
          minPrice: unitPrice,
          maxPrice: unitPrice,
        });
      } else {
        existing.qtyDelivered += qtyDel;
        existing.qtyReturned += qtyRet;
        existing.totalBeforeVat += lineBefore;
        existing.totalVat += lineVat;
        existing.vatRateSum += vatRate;
        existing.count += 1;
        if (unitPrice > 0) {
          existing.minPrice = Math.min(existing.minPrice, unitPrice);
          existing.maxPrice = Math.max(existing.maxPrice, unitPrice);
        }
      }
    });
  });

  const list: AggregatedProductLine[] = Array.from(map.values()).map((g) => {
    const netQty = g.qtyDelivered - g.qtyReturned;
    const avgPrice = netQty !== 0 ? Math.round(g.totalBeforeVat / netQty) : g.maxPrice;
    const avgVatRate =
      g.totalBeforeVat !== 0
        ? Math.round((g.totalVat / g.totalBeforeVat) * 100)
        : Math.round(g.vatRateSum / Math.max(1, g.count));

    return {
      sku: g.sku,
      name: g.name,
      category: g.category || 'CHẾ BIẾN',
      unit: g.unit,
      qtyDelivered: g.qtyDelivered,
      qtyReturned: g.qtyReturned,
      netQty,
      avgPrice,
      minPrice: g.minPrice,
      maxPrice: g.maxPrice,
      hasMultiplePrices: g.minPrice !== g.maxPrice,
      totalBeforeVat: g.totalBeforeVat,
      vatRate: avgVatRate,
      totalVat: g.totalVat,
      totalAfterVat: g.totalBeforeVat + g.totalVat,
    };
  });

  return list.sort((a, b) => {
    const catCmp = a.category.localeCompare(b.category, 'vi');
    if (catCmp !== 0) return catCmp;
    return a.name.localeCompare(b.name, 'vi');
  });
}
