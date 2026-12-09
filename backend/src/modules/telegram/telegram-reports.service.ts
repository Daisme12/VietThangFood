import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import {
  escapeHtml,
  formatUtcDisplay,
  formatVnd,
  ParsedDateTarget,
} from './utils/telegram-format.util';

export interface CustomerDebtItem {
  customerId: number;
  customerName: string;
  openingDebt: number;
  pxkTotal: number;
  paidTotal: number;
  remainingDebt: number;
}

@Injectable()
export class TelegramReportsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Nguồn chân lý duy nhất cho công thức Công nợ khách hàng:
   * remainingDebt = openingDebt + sum(PXK hiệu lực) - sum(Phiếu thu nợ).
   */
  async computeCustomerDebts(options?: {
    customerSearch?: string;
    onlyPositive?: boolean;
  }): Promise<{
    items: CustomerDebtItem[];
    totalRemaining: number;
    debtorCount: number;
  }> {
    const search = (options?.customerSearch || '').trim();
    const [customers, pxkGroups, receiptGroups] = await Promise.all([
      this.prisma.customer.findMany({
        where: {
          isHidden: false,
          ...(search ? { name: { contains: search } } : {}),
        },
        select: { id: true, name: true, openingDebt: true },
      }),
      this.prisma.order.groupBy({
        by: ['customerId'],
        where: {
          kind: 'pxk',
          isHidden: false,
          status: { not: 'cancelled' },
        },
        _sum: { totalAmount: true },
      }),
      this.prisma.debtReceipt.groupBy({
        by: ['customerId'],
        where: { isHidden: false },
        _sum: { amount: true },
      }),
    ]);

    const pxkByCus = new Map<number, number>();
    for (const r of pxkGroups) {
      pxkByCus.set(r.customerId, Number(r._sum.totalAmount ?? 0));
    }
    const paidByCus = new Map<number, number>();
    for (const r of receiptGroups) {
      paidByCus.set(r.customerId, Number(r._sum.amount ?? 0));
    }

    const allItems: CustomerDebtItem[] = customers.map((c) => {
      const openingDebt = Number(c.openingDebt ?? 0);
      const pxkTotal = pxkByCus.get(c.id) || 0;
      const paidTotal = paidByCus.get(c.id) || 0;
      const remainingDebt = Math.round(openingDebt + pxkTotal - paidTotal);
      return {
        customerId: c.id,
        customerName: c.name,
        openingDebt: Math.round(openingDebt),
        pxkTotal: Math.round(pxkTotal),
        paidTotal: Math.round(paidTotal),
        remainingDebt,
      };
    });

    const positiveItems = allItems
      .filter((it) => it.remainingDebt > 0)
      .sort((a, b) => b.remainingDebt - a.remainingDebt);

    const totalRemaining = positiveItems.reduce((s, it) => s + it.remainingDebt, 0);

    return {
      items: options?.onlyPositive === false ? allItems : positiveItems,
      totalRemaining: Math.round(totalRemaining),
      debtorCount: positiveItems.length,
    };
  }

  /**
   * Tính nhanh tổng công nợ hiện tại của 1 khách hàng (dùng cho màn xác nhận Phiếu thu).
   */
  async computeSingleCustomerDebt(customerId: number, openingDebt: number): Promise<number> {
    const [pxkAgg, receiptAgg] = await Promise.all([
      this.prisma.order.aggregate({
        where: {
          customerId,
          kind: 'pxk',
          isHidden: false,
          status: { not: 'cancelled' },
        },
        _sum: { totalAmount: true },
      }),
      this.prisma.debtReceipt.aggregate({
        where: { customerId, isHidden: false },
        _sum: { amount: true },
      }),
    ]);
    return Math.round(
      Number(openingDebt ?? 0) +
        Number(pxkAgg._sum.totalAmount ?? 0) -
        Number(receiptAgg._sum.amount ?? 0),
    );
  }

  async buildReportByCommand(cmd: string, target: ParsedDateTarget): Promise<string> {
    switch (cmd) {
      case 'donhang':
        return this.buildOrdersReport(target);
      case 'doanhthu':
        return this.buildRevenueReport(target);
      case 'sanxuat':
        return this.buildProductionReport(target);
      case 'mesx':
        return this.buildBatchReport(target);
      case 'congno':
        return this.buildDebtReport(target);
      case 'ship':
        return this.buildShipperReport(target);
      case 'nhapkho':
        return this.buildPurchaseReport(target);
      case 'baocao':
      default:
        return this.buildFullSummaryReport(target);
    }
  }

  /**
   * Lấy danh sách đơn hàng theo ngày hoặc khoảng ngày và áp dụng quy tắc chống trùng PGH + PXK cho sản xuất.
   */
  private async getDayOrdersData(target: ParsedDateTarget) {
    const start = new Date(`${target.fromIso}T00:00:00.000Z`);
    const end = new Date(`${target.toIso}T23:59:59.999Z`);

    const orders = await this.prisma.order.findMany({
      where: {
        isHidden: false,
        status: { not: 'cancelled' },
        orderDate: { gte: start, lte: end },
      },
      include: {
        customer: { select: { name: true } },
        location: { select: { name: true, address: true } },
        items: {
          include: {
            product: { select: { code: true, name: true, unit: true } },
          },
        },
      },
      orderBy: { id: 'asc' },
    });

    const pghOrders = orders.filter(
      (o) => o.kind !== 'pxk' && !o.code.startsWith('PXK'),
    );
    const pxkOrders = orders.filter(
      (o) => o.kind === 'pxk' || o.code.startsWith('PXK'),
    );

    // Quy tắc ưu tiên PXK: nếu 1 PGH đã có PXK con thì tính theo PXK, ngược lại tính PGH
    const parentIdsWithPxk = new Set(
      pxkOrders
        .map((o) => (o.parentOrderId ? String(o.parentOrderId) : null))
        .filter(Boolean),
    );
    const effectiveOrders = orders.filter((o) => {
      const isPxk = o.kind === 'pxk' || o.code.startsWith('PXK');
      if (isPxk) return true;
      return !parentIdsWithPxk.has(String(o.id));
    });

    // Tổng hợp sản lượng theo sản phẩm
    const prodMap = new Map<
      string,
      { sku: string; name: string; unit: string; qty: number }
    >();
    for (const o of effectiveOrders) {
      for (const it of o.items) {
        // Bếp vẫn phải nấu đủ tổng SL giao đi (bao gồm cả chai bù đổi date 1-1)
        const ordered = Math.max(0, Number(it.qtyOrdered ?? 0));
        if (ordered <= 0) continue;
        const sku = it.product?.code || String(it.productId);
        const existing = prodMap.get(sku);
        if (existing) {
          existing.qty += ordered;
        } else {
          prodMap.set(sku, {
            sku,
            name: it.product?.name || sku,
            unit: it.product?.unit || 'SP',
            qty: ordered,
          });
        }
      }
    }

    return {
      orders,
      pghOrders,
      pxkOrders,
      effectiveOrders,
      productionItems: Array.from(prodMap.values()).sort((a, b) => b.qty - a.qty),
    };
  }

  /**
   * Lịch giao hàng dành riêng cho Nhóm Ship (chỉ hiện tổng đơn, tổng SL chai & các điểm giao — KHÔNG hiện tiền hàng/doanh thu).
   */
  async buildShipOrdersScheduleReport(target: ParsedDateTarget): Promise<string> {
    const { effectiveOrders } = await this.getDayOrdersData(target);

    if (effectiveOrders.length === 0) {
      return `🚚 <b>LỊCH GIAO HÀNG ${target.label} (${target.displayDate})</b>\nChưa có đơn hàng nào.`;
    }

    let totalBottles = 0;
    const byLocation = new Map<
      string,
      {
        locationName: string;
        customerName: string;
        address: string;
        orderCount: number;
        bottles: number;
        shippers: Set<string>;
        allPxk: boolean;
      }
    >();

    for (const o of effectiveOrders) {
      const locName = o.location?.name || 'Chưa rõ địa điểm';
      const custName = o.customer?.name || '';
      const addr = (o.location?.address || '').trim();
      const bottles = o.items.reduce(
        (s, it) => s + Math.max(0, Number(it.qtyOrdered ?? 0)),
        0,
      );
      totalBottles += bottles;
      const isPxk = o.kind === 'pxk' || o.code.startsWith('PXK');
      const key = `${locName}__${custName}`;
      const existing = byLocation.get(key);
      if (existing) {
        existing.orderCount += 1;
        existing.bottles += bottles;
        if (o.shipperName) existing.shippers.add(o.shipperName);
        if (!isPxk) existing.allPxk = false;
      } else {
        const shippers = new Set<string>();
        if (o.shipperName) shippers.add(o.shipperName);
        byLocation.set(key, {
          locationName: locName,
          customerName: custName,
          address: addr,
          orderCount: 1,
          bottles,
          shippers,
          allPxk: isPxk,
        });
      }
    }

    const locList = Array.from(byLocation.values()).sort(
      (a, b) => b.bottles - a.bottles,
    );

    const lines: string[] = [
      `🚚 <b>LỊCH GIAO HÀNG ${target.label} (${target.displayDate})</b>`,
      `• Tổng đơn hàng: <b>${effectiveOrders.length} đơn</b> (${locList.length} điểm giao)`,
      `• Tổng số lượng giao: <b>${Math.round(totalBottles).toLocaleString('vi-VN')} chai</b>`,
      '',
      `<b>📍 Danh sách điểm giao:</b>`,
    ];

    locList.slice(0, 40).forEach((loc, idx) => {
      const statusIcon = loc.allPxk ? '✅' : '📦';
      const qtyStr = `${Math.round(loc.bottles).toLocaleString('vi-VN')} chai`;
      const shipTag =
        loc.shippers.size > 0
          ? ` • <i>Ship: ${escapeHtml(Array.from(loc.shippers).join(', '))}</i>`
          : '';
      const orderTag = loc.orderCount > 1 ? ` (${loc.orderCount} đơn)` : '';
      lines.push(
        `${idx + 1}. ${statusIcon} <b>${escapeHtml(loc.locationName)}</b>${orderTag} — <b>${qtyStr}</b>${shipTag}`,
      );
      if (loc.address) {
        lines.push(`    ↳ <i>${escapeHtml(loc.address)}</i>`);
      }
    });

    if (locList.length > 40) {
      lines.push(`... và ${locList.length - 40} điểm giao khác.`);
    }

    return lines.join('\n');
  }

  async buildOrdersReport(target: ParsedDateTarget): Promise<string> {
    const { orders, pghOrders, pxkOrders } = await this.getDayOrdersData(target);

    if (orders.length === 0) {
      return `📦 <b>ĐƠN HÀNG ${target.label} (${target.displayDate})</b>\nChưa có đơn hàng nào.`;
    }

    const byLocation = new Map<
      string,
      { locationName: string; customerName: string; codes: string[]; total: number }
    >();
    for (const o of orders) {
      const locName = o.location?.name || 'Chưa rõ địa điểm';
      const custName = o.customer?.name || '';
      const key = `${locName}__${custName}`;
      const existing = byLocation.get(key);
      if (existing) {
        existing.codes.push(o.code);
        existing.total += Number(o.totalAmount ?? 0);
      } else {
        byLocation.set(key, {
          locationName: locName,
          customerName: custName,
          codes: [o.code],
          total: Number(o.totalAmount ?? 0),
        });
      }
    }

    const lines: string[] = [
      `📦 <b>TỔNG ĐƠN HÀNG ${target.label} (${target.displayDate})</b>`,
      `• Tổng cộng: <b>${orders.length} phiếu</b> (PGH: ${pghOrders.length} | PXK: ${pxkOrders.length})`,
      `• Số địa điểm giao: <b>${byLocation.size} điểm</b>`,
      '',
      '<b>📍 Chi tiết địa điểm:</b>',
    ];

    let idx = 1;
    for (const loc of byLocation.values()) {
      lines.push(
        `${idx}. <b>${escapeHtml(loc.locationName)}</b> (${loc.codes.join(', ')}) — ${formatVnd(loc.total)}`,
      );
      idx++;
    }

    return lines.join('\n');
  }

  async buildRevenueReport(target: ParsedDateTarget): Promise<string> {
    const { pghOrders, pxkOrders, effectiveOrders } = await this.getDayOrdersData(target);

    const pghRevenue = pghOrders.reduce((s, o) => s + Number(o.totalAmount ?? 0), 0);
    const pxkRevenue = pxkOrders.reduce((s, o) => s + Number(o.totalAmount ?? 0), 0);
    const effectiveRevenue = effectiveOrders.reduce(
      (s, o) => s + Number(o.totalAmount ?? 0),
      0,
    );

    const [yyyy, mm] = target.isoDate.split('-');
    const monthStart = new Date(`${yyyy}-${mm}-01T00:00:00.000Z`);
    const nextMonthDate = new Date(Date.UTC(Number(yyyy), Number(mm), 1));
    const monthOrders = await this.prisma.order.findMany({
      where: {
        isHidden: false,
        status: { not: 'cancelled' },
        orderDate: { gte: monthStart, lt: nextMonthDate },
      },
      select: {
        id: true,
        code: true,
        kind: true,
        parentOrderId: true,
        totalAmount: true,
        isPaid: true,
      },
    });

    const monthPxk = monthOrders.filter(
      (o) => o.kind === 'pxk' || o.code.startsWith('PXK'),
    );
    const monthParentWithPxk = new Set(
      monthPxk
        .map((o) => (o.parentOrderId ? String(o.parentOrderId) : null))
        .filter(Boolean),
    );
    const monthEffective = monthOrders.filter((o) => {
      const isPxk = o.kind === 'pxk' || o.code.startsWith('PXK');
      return isPxk || !monthParentWithPxk.has(String(o.id));
    });
    const monthRevenue = monthEffective.reduce(
      (s, o) => s + Number(o.totalAmount ?? 0),
      0,
    );
    const monthPxkRevenue = monthPxk.reduce(
      (s, o) => s + Number(o.totalAmount ?? 0),
      0,
    );
    const monthPaidRevenue = monthPxk
      .filter((o) => o.isPaid)
      .reduce((s, o) => s + Number(o.totalAmount ?? 0), 0);

    return [
      `💰 <b>TỔNG DOANH THU ${target.label} (${target.displayDate})</b>`,
      `• Doanh thu hiệu lực (chống trùng PGH/PXK): <b>${formatVnd(effectiveRevenue)}</b>`,
      `• Doanh thu PXK (thực xuất): <b>${formatVnd(pxkRevenue)}</b> (${pxkOrders.length} phiếu)`,
      `• Dự kiến PGH: <b>${formatVnd(pghRevenue)}</b> (${pghOrders.length} phiếu)`,
      '',
      `📅 <b>LŨY KẾ THÁNG ${mm}/${yyyy}</b>`,
      `• Tổng doanh thu tháng: <b>${formatVnd(monthRevenue)}</b>`,
      `• Thực xuất PXK tháng: <b>${formatVnd(monthPxkRevenue)}</b> (Đã thu: ${formatVnd(monthPaidRevenue)})`,
    ].join('\n');
  }

  async buildProductionReport(target: ParsedDateTarget): Promise<string> {
    const { productionItems } = await this.getDayOrdersData(target);

    if (productionItems.length === 0) {
      return `<b>TỔNG LƯỢNG SẢN XUẤT ${target.label} (${target.displayDate})</b>\nKhông có món cần sản xuất.`;
    }

    const totalQty = productionItems.reduce((s, p) => s + p.qty, 0);
    const lines: string[] = [
      `<b>TỔNG LƯỢNG SẢN XUẤT ${target.label} (${target.displayDate})</b>`,
      `• Tổng số món: <b>${productionItems.length} món</b>`,
      `• Tổng số lượng đơn cần giao: <b>${totalQty.toLocaleString('vi-VN')} SP</b>`,
      '',
    ];

    productionItems.forEach((p, idx) => {
      lines.push(
        `${idx + 1}. ${escapeHtml(p.name)} — <b>${p.qty.toLocaleString('vi-VN')} ${escapeHtml(p.unit)}</b>`,
      );
    });

    return lines.join('\n');
  }

  async buildBatchReport(target: ParsedDateTarget): Promise<string> {
    const { productionItems } = await this.getDayOrdersData(target);

    const settingKey = `kitchen_batch_plan_${target.planDateKey.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
    const planRow = await this.prisma.setting.findUnique({
      where: { settingKey },
    });

    let overrides: Record<string, number> = {};
    let hiddenSkus: string[] = [];
    let addedItems: Array<{ sku: string; name: string; unit?: string }> = [];

    if (planRow?.settingValue) {
      try {
        const parsed = JSON.parse(planRow.settingValue);
        overrides = parsed?.overrides ?? {};
        hiddenSkus = Array.isArray(parsed?.hiddenSkus) ? parsed.hiddenSkus : [];
        addedItems = Array.isArray(parsed?.addedItems) ? parsed.addedItems : [];
      } catch {
        // ignore
      }
    }

    const hiddenSet = new Set(hiddenSkus);
    const merged: Array<{ sku: string; name: string; unit: string; qty: number }> =
      productionItems.filter((p) => !hiddenSet.has(p.sku));

    const existingSkus = new Set(merged.map((m) => m.sku));
    for (const extra of addedItems) {
      if (!hiddenSet.has(extra.sku) && !existingSkus.has(extra.sku)) {
        merged.push({
          sku: extra.sku,
          name: extra.name,
          unit: extra.unit || 'Chai',
          qty: 0,
        });
      }
    }

    if (merged.length === 0) {
      return `🥣 <b>TỔNG SỐ MẺ SẢN XUẤT ${target.label} (${target.displayDate})</b>\nKhông có mẻ sản xuất nào.`;
    }

    const batchSize = 50;
    let totalBatches = 0;
    let totalProduced = 0;

    const itemLines = merged.map((m, idx) => {
      const suggested = m.qty > 0 ? Math.ceil(m.qty / batchSize / 0.5) * 0.5 : 0;
      const batches =
        overrides[m.sku] !== undefined ? Number(overrides[m.sku]) : suggested;
      const produced = Math.round(batches * batchSize);
      totalBatches = Number((totalBatches + batches).toFixed(2));
      totalProduced += produced;
      return `${idx + 1}. ${escapeHtml(m.name)}: <b>${batches.toLocaleString('vi-VN')} mẻ</b> (${produced.toLocaleString('vi-VN')} ${escapeHtml(m.unit)})`;
    });

    return [
      `🥣 <b>TỔNG SỐ MẺ SẢN XUẤT ${target.label} (${target.displayDate})</b>`,
      `• Số món: <b>${merged.length} món</b>`,
      `• Tổng số mẻ nấu: <b>${totalBatches.toLocaleString('vi-VN')} MẺ</b>`,
      `• Tổng thực nấu ra lò: <b>${totalProduced.toLocaleString('vi-VN')} SP</b>`,
      '',
      ...itemLines,
    ].join('\n');
  }

  async buildFullSummaryReport(target: ParsedDateTarget): Promise<string> {
    const [ordersPart, revenuePart, prodPart, batchPart] = await Promise.all([
      this.buildOrdersReport(target),
      this.buildRevenueReport(target),
      this.buildProductionReport(target),
      this.buildBatchReport(target),
    ]);

    return [
      `📊 <b>BÁO CÁO NHANH VIETTHANGFOOD ERP</b>`,
      '━━━━━━━━━━━━━━━━━━━━',
      ordersPart,
      '━━━━━━━━━━━━━━━━━━━━',
      revenuePart,
      '━━━━━━━━━━━━━━━━━━━━',
      prodPart,
      '━━━━━━━━━━━━━━━━━━━━',
      batchPart,
    ].join('\n\n');
  }

  async buildShipperReport(target: ParsedDateTarget): Promise<string> {
    const { orders } = await this.getDayOrdersData(target);
    if (orders.length === 0) {
      return `<b>PHÂN CÔNG SHIP ${target.label} (${target.displayDate})</b>\nChưa có đơn hàng nào.`;
    }

    const byShipper = new Map<string, { count: number; locations: Set<string>; total: number }>();
    for (const o of orders) {
      const ship = (o.shipperName || '').trim() || 'Chưa phân công Ship';
      const loc = o.location?.name || 'Chưa rõ địa điểm';
      const existing = byShipper.get(ship);
      if (existing) {
        existing.count += 1;
        existing.locations.add(loc);
        existing.total += Number(o.totalAmount ?? 0);
      } else {
        byShipper.set(ship, {
          count: 1,
          locations: new Set([loc]),
          total: Number(o.totalAmount ?? 0),
        });
      }
    }

    const lines: string[] = [
      `<b>PHÂN CÔNG GIAO HÀNG ${target.label} (${target.displayDate})</b>`,
      `• Tổng số Shipper: <b>${byShipper.size}</b> | Tổng phiếu: <b>${orders.length}</b>`,
      '',
    ];
    let idx = 1;
    for (const [shipName, info] of byShipper.entries()) {
      lines.push(
        `${idx}. <b>${escapeHtml(shipName)}</b> — ${info.count} phiếu (${info.locations.size} điểm): ${escapeHtml(Array.from(info.locations).join(', '))}`,
      );
      idx++;
    }
    return lines.join('\n');
  }

  async buildDebtReport(target?: ParsedDateTarget): Promise<string> {
    const dateFilter = target?.hasExplicitRange
      ? {
          orderDate: {
            gte: new Date(`${target.fromIso}T00:00:00.000Z`),
            lte: new Date(`${target.toIso}T23:59:59.999Z`),
          },
        }
      : {};

    const allPxk = await this.prisma.order.findMany({
      where: {
        isHidden: false,
        status: { not: 'cancelled' },
        OR: [{ kind: 'pxk' }, { code: { startsWith: 'PXK' } }],
        ...dateFilter,
      },
      include: {
        customer: { select: { name: true } },
        location: { select: { name: true } },
      },
      orderBy: { orderDate: 'desc' },
    });

    const unpaidPxk = allPxk.filter((o) => !o.isPaid);
    const paidPxk = allPxk.filter((o) => o.isPaid);
    const totalAll = allPxk.reduce((s, o) => s + Number(o.totalAmount ?? 0), 0);
    const totalPaid = paidPxk.reduce((s, o) => s + Number(o.totalAmount ?? 0), 0);
    const totalDebt = unpaidPxk.reduce((s, o) => s + Number(o.totalAmount ?? 0), 0);
    let titleSuffix = ' (TẤT CẢ)';
    if (target?.hasExplicitRange) {
      titleSuffix = ` ${target.label} (${target.displayDate})`;
    } else if (allPxk.length > 0) {
      const dates = allPxk
        .map((o) => new Date(o.orderDate))
        .sort((a, b) => a.getTime() - b.getTime());
      const minD = formatUtcDisplay(dates[0]);
      const maxD = formatUtcDisplay(dates[dates.length - 1]);
      titleSuffix = minD === maxD ? ` (${minD})` : ` (${minD} - ${maxD})`;
    }

    if (unpaidPxk.length === 0) {
      return [
        `<b>CÔNG NỢ KHÁCH HÀNG (PXK)${titleSuffix}</b>`,
        `• Tổng PXK: <b>${formatVnd(totalAll)}</b> (${allPxk.length} phiếu)`,
        `• Đã thu: <b>${formatVnd(totalPaid)}</b> (${paidPxk.length} phiếu)`,
        `• Chưa thu: <b>0 đ</b>`,
      ].join('\n');
    }

    const byLocation = new Map<string, { count: number; amount: number }>();
    for (const o of unpaidPxk) {
      const label = o.location?.name || o.customer?.name || 'Khách lẻ';
      const cur = byLocation.get(label);
      if (cur) {
        cur.count += 1;
        cur.amount += Number(o.totalAmount ?? 0);
      } else {
        byLocation.set(label, { count: 1, amount: Number(o.totalAmount ?? 0) });
      }
    }

    const sorted = Array.from(byLocation.entries()).sort((a, b) => b[1].amount - a[1].amount);
    const lines: string[] = [
      `<b>CÔNG NỢ KHÁCH HÀNG (PXK)${titleSuffix}</b>`,
      `• Tổng PXK: <b>${formatVnd(totalAll)}</b> (${allPxk.length} phiếu)`,
      `• Đã thu: <b>${formatVnd(totalPaid)}</b> (${paidPxk.length} phiếu)`,
      `• Chưa thu: <b>${formatVnd(totalDebt)}</b> (${unpaidPxk.length} phiếu / ${sorted.length} điểm)`,
      '',
      '<b>Chi tiết điểm chưa thu:</b>',
    ];
    sorted.slice(0, 15).forEach(([loc, info], idx) => {
      lines.push(
        `${idx + 1}. <b>${escapeHtml(loc)}</b> (${info.count} phiếu) — <b>${formatVnd(info.amount)}</b>`,
      );
    });
    if (sorted.length > 15) {
      lines.push(`... và ${sorted.length - 15} điểm khác.`);
    }
    return lines.join('\n');
  }

  async buildPurchaseReport(target: ParsedDateTarget): Promise<string> {
    const start = new Date(`${target.fromIso}T00:00:00.000Z`);
    const end = new Date(`${target.toIso}T23:59:59.999Z`);
    const [yyyy, mm] = target.isoDate.split('-');
    const monthStart = new Date(`${yyyy}-${mm}-01T00:00:00.000Z`);
    const nextMonth = new Date(Date.UTC(Number(yyyy), Number(mm), 1));

    const [dayItems, monthItems] = await Promise.all([
      this.prisma.purchaseItem.findMany({
        where: { isHidden: false, receiptDate: { gte: start, lte: end } },
        include: {
          supplier: { select: { name: true } },
          material: { select: { name: true, unit: true } },
        },
      }),
      this.prisma.purchaseItem.findMany({
        where: { isHidden: false, receiptDate: { gte: monthStart, lt: nextMonth } },
        select: { receiptCode: true, lineTotal: true },
      }),
    ]);

    const dayTotal = dayItems.reduce((s, i) => s + Number(i.lineTotal ?? 0), 0);
    const dayReceipts = new Set(dayItems.map((i) => i.receiptCode));
    const monthTotal = monthItems.reduce((s, i) => s + Number(i.lineTotal ?? 0), 0);
    const monthReceipts = new Set(monthItems.map((i) => i.receiptCode));

    const lines: string[] = [
      `<b>NHẬP KHO NGUYÊN VẬT LIỆU ${target.label} (${target.displayDate})</b>`,
      `• Số phiếu nhập ngày: <b>${dayReceipts.size} phiếu</b> (${dayItems.length} dòng)`,
      `• Tổng tiền nhập ngày: <b>${formatVnd(dayTotal)}</b>`,
      `• Lũy kế tháng ${mm}/${yyyy}: <b>${formatVnd(monthTotal)}</b> (${monthReceipts.size} phiếu)`,
    ];

    if (dayItems.length > 0) {
      lines.push('', '<b>Chi tiết nhập trong ngày:</b>');
      dayItems.slice(0, 12).forEach((it, idx) => {
        lines.push(
          `${idx + 1}. ${escapeHtml(it.material?.name || 'NVL')} — ${Number(it.qty).toLocaleString('vi-VN')} ${escapeHtml(it.material?.unit || '')} (${formatVnd(Number(it.lineTotal ?? 0))})`,
        );
      });
    }

    return lines.join('\n');
  }

  async buildInventoryAlertReport(): Promise<string> {
    const materials = await this.prisma.material.findMany({
      where: { isHidden: false },
      orderBy: { name: 'asc' },
    });

    const lowStock: Array<{ name: string; unit: string; stock: number; minStock: number }> = [];

    for (const m of materials) {
      const stock = Number(Number(m.currentStock ?? 0).toFixed(2));
      const minStock = Number(m.minStock ?? 0);
      if (minStock > 0 && stock <= minStock) {
        lowStock.push({ name: m.name, unit: m.unit, stock, minStock });
      }
    }

    const lines: string[] = [
      `<b>TÌNH TRẠNG TỒN KHO NGUYÊN VẬT LIỆU</b>`,
      `• Tổng số NVL đang quản lý: <b>${materials.length} loại</b>`,
      `• Số NVL dưới/chạm định mức tối thiểu: <b>${lowStock.length} loại</b>`,
    ];

    if (lowStock.length === 0) {
      lines.push('', 'Tất cả nguyên vật liệu đều đang trên định mức tối thiểu.');
    } else {
      lines.push('', '<b>⚠️ Cần nhập thêm:</b>');
      lowStock.slice(0, 15).forEach((m, idx) => {
        lines.push(
          `${idx + 1}. <b>${escapeHtml(m.name)}</b>: tồn <b>${m.stock.toLocaleString('vi-VN')}</b> / tối thiểu ${m.minStock.toLocaleString('vi-VN')} ${escapeHtml(m.unit)}`,
        );
      });
    }

    return lines.join('\n');
  }
}
