import { Injectable, Logger } from '@nestjs/common';
import { OrderStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  fetchJsonWithTimeout,
  resolveGeminiModel,
} from '../orders/utils/ai-vision.util';
import {
  buildAgentToolDeclarations,
  buildOpenAiAgentTools,
} from './telegram-agent.tools';
import { TelegramReportsService } from './telegram-reports.service';
import { formatVnd, getVnTodayIso } from './utils/telegram-format.util';

export interface ExpenseVoucherDraftItem {
  title?: string;
  category?: string;
  amount?: number;
  expenseDate?: string;
  paymentMethod?: 'transfer' | 'cash';
  note?: string;
}

export interface AgentActionSignal {
  type:
    | 'create_order_draft'
    | 'scan_pxk_photos'
    | 'preview_rollover_pgh'
    | 'create_debt_receipt_draft'
    | 'create_expense_voucher_draft';
  orderText?: string;
  isReturnExchange?: boolean;
  sourceDate?: string;
  debtReceipt?: {
    customerQuery?: string;
    locationQuery?: string;
    periodFrom?: string;
    periodTo?: string;
    receiptDate?: string;
    amount?: number;
    paymentMethod?: 'transfer' | 'cash';
    noteText?: string;
  };
  expenseVouchers?: ExpenseVoucherDraftItem[];
}

export interface AgentTurnResult {
  replyText?: string;
  action?: AgentActionSignal;
}

interface ChatHistoryEntry {
  role: 'user' | 'model';
  text: string;
  at: number;
}

@Injectable()
export class TelegramAgentService {
  private readonly logger = new Logger(TelegramAgentService.name);
  private readonly chatHistories = new Map<string, ChatHistoryEntry[]>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly reportsService: TelegramReportsService,
  ) {}

  private get geminiApiKey(): string {
    return (process.env.GEMINI_API_KEY ?? '').trim();
  }

  private get geminiModel(): string {
    return resolveGeminiModel(process.env.GEMINI_MODEL, 'gemini-3.5-flash-lite');
  }

  private get groqApiKey(): string {
    return (process.env.GROQ_API_KEY ?? '').trim();
  }

  private get groqModel(): string {
    return (process.env.GROQ_MODEL ?? '').trim() || 'llama-3.3-70b-versatile';
  }

  private callGroqChat(payload: Record<string, any>, timeoutMs = 25_000) {
    return fetchJsonWithTimeout(
      'https://api.groq.com/openai/v1/chat/completions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.groqApiKey}`,
        },
        body: JSON.stringify({ model: this.groqModel, ...payload }),
      },
      timeoutMs,
    );
  }

  private callGeminiGenerate(
    payload: Record<string, any>,
    generationConfig: Record<string, any>,
    timeoutMs = 30_000,
  ) {
    const modelName = this.geminiModel;
    const isGemini3 = /^gemini-3/i.test(modelName);
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      modelName,
    )}:generateContent?key=${encodeURIComponent(this.geminiApiKey)}`;
    return fetchJsonWithTimeout(
      endpoint,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          generationConfig: {
            ...generationConfig,
            ...(isGemini3 ? { thinkingConfig: { thinkingLevel: 'minimal' } } : {}),
          },
        }),
      },
      timeoutMs,
    );
  }

  private getHistory(chatId: number): ChatHistoryEntry[] {
    const key = String(chatId);
    const now = Date.now();
    const list = (this.chatHistories.get(key) ?? []).filter(
      (m) => now - m.at < 30 * 60 * 1000,
    );
    this.chatHistories.set(key, list);
    return list;
  }

  private pushHistory(chatId: number, role: 'user' | 'model', text: string) {
    const key = String(chatId);
    const list = this.getHistory(chatId);
    list.push({ role, text: text.slice(0, 800), at: Date.now() });
    if (list.length > 4) {
      list.splice(0, list.length - 4);
    }
    this.chatHistories.set(key, list);
  }

  private async executeReadTool(name: string, args: Record<string, any>) {
    const todayIso = getVnTodayIso();

    if (name === 'query_orders') {
      const fromIso =
        typeof args.dateFrom === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.dateFrom)
          ? args.dateFrom
          : todayIso;
      const toIso =
        typeof args.dateTo === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.dateTo)
          ? args.dateTo
          : fromIso;
      const search = String(args.customerSearch ?? '').trim().toLowerCase();

      const orders = await this.prisma.order.findMany({
        where: {
          isHidden: false,
          status: { not: OrderStatus.cancelled },
          orderDate: {
            gte: new Date(`${fromIso}T00:00:00.000Z`),
            lte: new Date(`${toIso}T23:59:59.999Z`),
          },
        },
        include: {
          customer: { select: { name: true } },
          location: { select: { name: true } },
          items: { select: { qtyOrdered: true } },
        },
        orderBy: [{ orderDate: 'desc' }, { id: 'desc' }],
      });

      const filtered = search
        ? orders.filter(
            (o) =>
              (o.customer?.name || '').toLowerCase().includes(search) ||
              (o.location?.name || '').toLowerCase().includes(search) ||
              o.code.toLowerCase().includes(search),
          )
        : orders;

      const pghs = filtered.filter((o) => o.kind !== 'pxk');
      const pxks = filtered.filter((o) => o.kind === 'pxk');
      const pxkParentIds = new Set(
        pxks.map((x) => x.parentOrderId?.toString()).filter(Boolean),
      );
      const pxkCodes = new Set(pxks.map((x) => x.code));
      const unfulfilledPghs = pghs.filter(
        (p) => !pxkParentIds.has(p.id.toString()) && !pxkCodes.has(p.code),
      );

      const listToShow = args.onlyUnfulfilledPgh ? unfulfilledPghs : pghs;
      return {
        dateRange: `${fromIso}..${toIso}`,
        pghCount: pghs.length,
        pxkCount: pxks.length,
        unfulfilledPghCount: unfulfilledPghs.length,
        totalPghAmount: Math.round(
          pghs.reduce((s, o) => s + Number(o.totalAmount ?? 0), 0),
        ),
        totalPxkAmount: Math.round(
          pxks.reduce((s, o) => s + Number(o.totalAmount ?? 0), 0),
        ),
        orders: listToShow.slice(0, 25).map((o) => ({
          code: o.code,
          date: o.orderDate.toISOString().slice(0, 10),
          customer: o.customer?.name ?? '',
          location: o.location?.name ?? '',
          qty: o.items.reduce((s, it) => s + Number(it.qtyOrdered ?? 0), 0),
          amount: Math.round(Number(o.totalAmount ?? 0)),
          hasPxk: pxkParentIds.has(o.id.toString()) || pxkCodes.has(o.code),
        })),
      };
    }

    if (name === 'query_revenue_and_debt') {
      const monthStart = `${todayIso.slice(0, 7)}-01`;
      const fromIso =
        typeof args.dateFrom === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.dateFrom)
          ? args.dateFrom
          : monthStart;
      const toIso =
        typeof args.dateTo === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.dateTo)
          ? args.dateTo
          : todayIso;
      const search = String(args.customerSearch ?? '').trim().toLowerCase();
      const fromDate = new Date(`${fromIso}T00:00:00.000Z`);
      const toDate = new Date(`${toIso}T23:59:59.999Z`);

      const [customers, allOrdersUpToEnd, allReceiptsUpToEnd] = await Promise.all([
        this.prisma.customer.findMany({
          where: { isHidden: false },
          select: { id: true, name: true, openingDebt: true },
        }),
        this.prisma.order.findMany({
          where: {
            isHidden: false,
            status: { not: OrderStatus.cancelled },
            orderDate: { lte: toDate },
          },
          select: {
            kind: true,
            customerId: true,
            orderDate: true,
            totalAmount: true,
          },
        }),
        this.prisma.debtReceipt.findMany({
          where: {
            isHidden: false,
            receiptDate: { lte: toDate },
          },
          select: {
            customerId: true,
            receiptDate: true,
            amount: true,
          },
        }),
      ]);

      const filteredCusts = search
        ? customers.filter((c) => c.name.toLowerCase().includes(search))
        : customers;
      const allowedCustIds = new Set(filteredCusts.map((c) => c.id));

      const custLedger = new Map<
        number,
        { name: string; baseDebt: number; periodBilled: number; periodPaid: number }
      >();
      for (const c of filteredCusts) {
        custLedger.set(c.id, {
          name: c.name,
          baseDebt: Number(c.openingDebt ?? 0),
          periodBilled: 0,
          periodPaid: 0,
        });
      }

      let pxkCount = 0;
      let pghCount = 0;
      let pxkRevenue = 0;
      let pghEstimatedRevenue = 0;

      for (const o of allOrdersUpToEnd) {
        if (!allowedCustIds.has(o.customerId)) continue;
        const amt = Number(o.totalAmount ?? 0);
        const inRange = o.orderDate >= fromDate;
        const row = custLedger.get(o.customerId);
        if (o.kind === 'pxk') {
          if (inRange) {
            pxkCount += 1;
            pxkRevenue += amt;
            if (row) row.periodBilled += amt;
          } else if (row) {
            row.baseDebt += amt;
          }
        } else if (inRange) {
          pghCount += 1;
          pghEstimatedRevenue += amt;
        }
      }

      let periodReceiptsTotal = 0;
      for (const r of allReceiptsUpToEnd) {
        if (!allowedCustIds.has(r.customerId)) continue;
        const amt = Number(r.amount ?? 0);
        const row = custLedger.get(r.customerId);
        if (r.receiptDate >= fromDate) {
          periodReceiptsTotal += amt;
          if (row) row.periodPaid += amt;
        } else if (row) {
          row.baseDebt -= amt;
        }
      }

      const debtorRows = Array.from(custLedger.values()).map((c) => {
        const remaining = Math.round(c.baseDebt + c.periodBilled - c.periodPaid);
        return {
          customer: c.name,
          baseDebt: Math.round(c.baseDebt),
          periodBilled: Math.round(c.periodBilled),
          periodPaid: Math.round(c.periodPaid),
          unpaid: Math.max(0, remaining),
        };
      });

      const totalBaseDebt = debtorRows.reduce((s, d) => s + d.baseDebt, 0);
      const totalUnpaidDebt = debtorRows.reduce((s, d) => s + d.unpaid, 0);
      const topDebtors = debtorRows
        .filter((d) => d.unpaid > 0)
        .sort((a, b) => b.unpaid - a.unpaid)
        .slice(0, 10);

      return {
        dateRange: `${fromIso}..${toIso}`,
        pxkCount,
        pghCount,
        pxkRevenue: Math.round(pxkRevenue),
        pghEstimatedRevenue: Math.round(pghEstimatedRevenue),
        totalBaseDebt: Math.round(totalBaseDebt),
        paidAmountInPeriod: Math.round(periodReceiptsTotal),
        unpaidDebt: Math.round(totalUnpaidDebt),
        topDebtors,
      };
    }

    if (name === 'query_shipper_salary') {
      const monthKey =
        typeof args.monthKey === 'string' && /^\d{4}-\d{2}$/.test(args.monthKey)
          ? args.monthKey
          : todayIso.slice(0, 7);
      const [y, m] = monthKey.split('-').map(Number);
      const fromDate = new Date(Date.UTC(y, m - 1, 1));
      const toDate = new Date(Date.UTC(y, m, 0, 23, 59, 59));

      // Đọc bảng giá ship theo từng sản phẩm để đồng bộ 100% với Báo cáo Tháng
      let allProdFees: Record<string, Record<string, number>> = {};
      try {
        const feeRow = await this.prisma.setting.findUnique({
          where: { settingKey: 'shipper_product_fees_v1' },
        });
        if (feeRow?.settingValue) {
          const parsed = JSON.parse(feeRow.settingValue);
          if (parsed && typeof parsed === 'object') {
            allProdFees = parsed;
          }
        }
      } catch {
        // ignore
      }

      const pxks = await this.prisma.order.findMany({
        where: {
          kind: 'pxk',
          isHidden: false,
          status: { not: OrderStatus.cancelled },
          orderDate: { gte: fromDate, lte: toDate },
        },
        include: {
          shipper: true,
          location: { include: { shipper: true } },
          items: { select: { productId: true, qtyOrdered: true } },
        },
        orderBy: [{ orderDate: 'desc' }, { id: 'desc' }],
      });

      const byShipper = new Map<
        string,
        {
          name: string;
          trips: number;
          totalQty: number;
          salary: number;
          byDate: Map<string, { trips: number; qty: number; salary: number }>;
        }
      >();

      for (const o of pxks) {
        const ship = o.shipper || o.location?.shipper;
        if (ship?.isHidden) continue;
        const name = (ship?.name || o.shipperName || '').trim();
        if (!name && Number(o.shippingFee ?? 0) <= 0) continue;
        const key = ship?.id ? `id_${ship.id}` : `name_${name.toLowerCase()}`;
        const qty = o.items.reduce(
          (s, it) => s + Math.max(0, Number(it.qtyOrdered ?? 0)),
          0,
        );
        let fee = Number(o.shippingFee ?? 0);
        if (fee <= 0) {
          if (ship?.feeType === 'per_qty') {
            const shipFees = ship?.id ? (allProdFees[String(ship.id)] ?? {}) : {};
            fee = Math.round(
              o.items.reduce((s, it) => {
                const q = Math.max(0, Number(it.qtyOrdered ?? 0));
                const customRate = shipFees[String(it.productId)];
                const rate =
                  customRate !== undefined &&
                  customRate !== null &&
                  Number.isFinite(Number(customRate))
                    ? Math.max(0, Number(customRate))
                    : Number(ship.unitFee ?? 0);
                return s + q * rate;
              }, 0),
            );
          } else {
            fee = Number(o.location?.fixedShipFee ?? 0);
          }
        }
        const roundedFee = Math.round(fee);
        const cur = byShipper.get(key) || {
          name: name || 'Chưa gắn ship',
          trips: 0,
          totalQty: 0,
          salary: 0,
          byDate: new Map(),
        };
        cur.trips += 1;
        cur.totalQty += qty;
        cur.salary += roundedFee;

        const isoDay = o.orderDate.toISOString().slice(0, 10);
        const dCur = cur.byDate.get(isoDay) || { trips: 0, qty: 0, salary: 0 };
        dCur.trips += 1;
        dCur.qty += qty;
        dCur.salary += roundedFee;
        cur.byDate.set(isoDay, dCur);

        byShipper.set(key, cur);
      }

      const fmtDay = (iso: string) => {
        const [yy, mm, dd] = iso.split('-');
        return dd && mm && yy ? `${dd}/${mm}/${yy}` : iso;
      };

      const shippers = Array.from(byShipper.values())
        .sort((a, b) => b.salary - a.salary)
        .map((s) => ({
          name: s.name,
          trips: s.trips,
          totalQty: s.totalQty,
          salary: s.salary,
          dailyBreakdown: Array.from(s.byDate.entries())
            .sort((a, b) => b[0].localeCompare(a[0]))
            .map(([iso, d]) => ({
              date: fmtDay(iso),
              trips: d.trips,
              qty: d.qty,
              salary: d.salary,
            })),
        }));
      return {
        month: monthKey,
        totalSalary: shippers.reduce((s, x) => s + x.salary, 0),
        shippers,
        displayHint:
          'Luôn trình bày rõ lương từng ngày (ngày, số chuyến, số chai, tiền ship) kèm TỔNG TIỀN của từng shipper và tổng cộng toàn tháng.',
      };
    }

    if (name === 'query_kitchen_and_stock') {
      const targetIso =
        typeof args.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.date)
          ? args.date
          : todayIso;

      const [pghs, lowMaterials] = await Promise.all([
        this.prisma.order.findMany({
          where: {
            kind: 'pgh',
            isHidden: false,
            status: { not: OrderStatus.cancelled },
            orderDate: {
              gte: new Date(`${targetIso}T00:00:00.000Z`),
              lte: new Date(`${targetIso}T23:59:59.999Z`),
            },
          },
          include: {
            items: { include: { product: { select: { name: true, unit: true } } } },
          },
        }),
        this.prisma.material.findMany({
          where: { isHidden: false },
          select: { name: true, unit: true, currentStock: true, minStock: true },
        }),
      ]);

      const byProd = new Map<string, { name: string; unit: string; qty: number }>();
      for (const o of pghs) {
        for (const it of o.items) {
          const pName = it.product?.name || 'SP';
          const cur = byProd.get(pName) || {
            name: pName,
            unit: it.product?.unit || 'Chai',
            qty: 0,
          };
          cur.qty += Number(it.qtyOrdered ?? 0);
          byProd.set(pName, cur);
        }
      }

      const alerts = lowMaterials
        .filter((m) => Number(m.currentStock) < Number(m.minStock))
        .slice(0, 15)
        .map((m) => ({
          name: m.name,
          stock: Number(m.currentStock),
          minStock: Number(m.minStock),
          unit: m.unit,
        }));

      return {
        date: targetIso,
        orderCount: pghs.length,
        productsToProduce: Array.from(byProd.values()).sort((a, b) => b.qty - a.qty),
        lowStockMaterials: alerts,
      };
    }

    if (name === 'query_expenses') {
      const monthStart = `${todayIso.slice(0, 7)}-01`;
      const fromIso =
        typeof args.dateFrom === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.dateFrom)
          ? args.dateFrom
          : monthStart;
      const toIso =
        typeof args.dateTo === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.dateTo)
          ? args.dateTo
          : todayIso;
      const catFilter = String(args.category ?? '').trim().toLowerCase();

      const vouchers = await this.prisma.expenseVoucher.findMany({
        where: {
          isHidden: false,
          expenseDate: {
            gte: new Date(`${fromIso}T00:00:00.000Z`),
            lte: new Date(`${toIso}T23:59:59.999Z`),
          },
        },
        orderBy: [{ expenseDate: 'desc' }, { id: 'desc' }],
      });

      const filtered = catFilter
        ? vouchers.filter(
            (v) =>
              v.category.toLowerCase().includes(catFilter) ||
              v.title.toLowerCase().includes(catFilter),
          )
        : vouchers;

      const byCategory = new Map<string, number>();
      let totalAmount = 0;
      for (const v of filtered) {
        const amt = Math.round(Number(v.amount ?? 0));
        totalAmount += amt;
        byCategory.set(v.category, (byCategory.get(v.category) ?? 0) + amt);
      }

      return {
        dateRange: `${fromIso}..${toIso}`,
        count: filtered.length,
        totalExpense: totalAmount,
        byCategory: Array.from(byCategory.entries())
          .map(([category, amount]) => ({ category, amount }))
          .sort((a, b) => b.amount - a.amount),
        items: filtered.slice(0, 20).map((v) => ({
          code: v.code,
          date: v.expenseDate.toISOString().slice(0, 10),
          title: v.title,
          category: v.category,
          amount: Math.round(Number(v.amount ?? 0)),
        })),
      };
    }

    if (name === 'analyze_financial_report') {
      const todayParts = todayIso.split('-').map(Number);
      const targetYear = Number(args.year) || todayParts[0];
      const targetMonth = Number(args.month) || todayParts[1];
      return this.buildFinancialReportSnapshot(targetYear, targetMonth);
    }

    return { error: `Unknown tool: ${name}` };
  }

  /**
   * Tính toàn bộ thông số Báo cáo Tài chính Tháng trực tiếp từ MySQL (khớp 100% trang /reports/monthly)
   * và đóng gói thành JSON siêu gọn (~250 token) để tiết kiệm tối đa chi phí LLM.
   */
  async buildFinancialReportSnapshot(year: number, month: number) {
    const safeYear = Math.min(2100, Math.max(2020, Math.floor(year)));
    const safeMonth = Math.min(12, Math.max(1, Math.floor(month)));
    const monthKey = `${safeYear}-${String(safeMonth).padStart(2, '0')}`;

    const prevDate = new Date(Date.UTC(safeYear, safeMonth - 2, 1));
    const prevYear = prevDate.getUTCFullYear();
    const prevMonth = prevDate.getUTCMonth() + 1;
    const prevMonthKey = `${prevYear}-${String(prevMonth).padStart(2, '0')}`;

    const curStart = new Date(Date.UTC(safeYear, safeMonth - 1, 1, 0, 0, 0));
    const curEnd = new Date(Date.UTC(safeYear, safeMonth, 0, 23, 59, 59, 999));
    const prevStart = new Date(Date.UTC(prevYear, prevMonth - 1, 1, 0, 0, 0));
    const prevEnd = new Date(Date.UTC(prevYear, prevMonth, 0, 23, 59, 59, 999));

    const [
      curPxks,
      prevPxks,
      products,
      fixedSetting,
      curVouchers,
      prevVouchers,
      debtSummary,
      monthReceiptAgg,
    ] = await Promise.all([
      this.prisma.order.findMany({
        where: {
          kind: 'pxk',
          isHidden: false,
          status: { not: OrderStatus.cancelled },
          orderDate: { gte: curStart, lte: curEnd },
        },
        select: {
          id: true,
          totalBeforeVat: true,
          totalVat: true,
          totalAmount: true,
          shippingFee: true,
          items: {
            select: { productId: true, qtyOrdered: true, qtyReturned: true },
          },
        },
      }),
      this.prisma.order.findMany({
        where: {
          kind: 'pxk',
          isHidden: false,
          status: { not: OrderStatus.cancelled },
          orderDate: { gte: prevStart, lte: prevEnd },
        },
        select: {
          totalBeforeVat: true,
          totalAmount: true,
          shippingFee: true,
          items: {
            select: { productId: true, qtyOrdered: true, qtyReturned: true },
          },
        },
      }),
      this.prisma.product.findMany({
        select: {
          id: true,
          costPrice: true,
          batchSize: true,
          recipeItems: { select: { qtyPerBatch: true, unitPrice: true } },
        },
      }),
      this.prisma.setting.findUnique({
        where: { settingKey: 'vietthang_monthly_report_expenses_v1' },
      }),
      this.prisma.expenseVoucher.findMany({
        where: {
          isHidden: false,
          expenseDate: { gte: curStart, lte: curEnd },
        },
        select: { title: true, category: true, amount: true },
        orderBy: { amount: 'desc' },
      }),
      this.prisma.expenseVoucher.findMany({
        where: {
          isHidden: false,
          expenseDate: { gte: prevStart, lte: prevEnd },
        },
        select: { amount: true },
      }),
      this.reportsService.computeCustomerDebts(),
      this.prisma.debtReceipt.aggregate({
        where: {
          isHidden: false,
          receiptDate: { gte: curStart, lte: curEnd },
        },
        _sum: { amount: true },
      }),
    ]);

    // 1. Giá Cost 1 SP (khớp MonthlyFinancialReportPage)
    const unitCostByProd = new Map<number, number>();
    for (const p of products) {
      const directCost = Number(p.costPrice ?? 0);
      if (directCost > 0) {
        unitCostByProd.set(p.id, directCost);
      } else if (p.batchSize > 0 && p.recipeItems.length > 0) {
        const batchCost = p.recipeItems.reduce(
          (s, r) => s + Number(r.qtyPerBatch ?? 0) * Number(r.unitPrice ?? 0),
          0,
        );
        if (batchCost > 0) {
          unitCostByProd.set(p.id, Math.round(batchCost / p.batchSize));
        }
      }
    }

    const calcOrderStats = (
      orders: Array<{
        totalBeforeVat: any;
        totalAmount: any;
        shippingFee: any;
        items: Array<{ productId: number; qtyOrdered: any; qtyReturned: any }>;
      }>,
    ) => {
      let revBeforeVat = 0;
      let revAfterVat = 0;
      let cogs = 0;
      let shipSalary = 0;
      for (const o of orders) {
        revBeforeVat += Number(o.totalBeforeVat ?? 0);
        revAfterVat += Number(o.totalAmount ?? 0);
        shipSalary += Number(o.shippingFee ?? 0);
        for (const it of o.items) {
          // Giá vốn tính trên tổng SL thực giao (kể cả chai bù đổi date vì hàng trả đổi date là hàng hủy)
          const deliveredQty = Math.max(0, Number(it.qtyOrdered ?? 0));
          cogs += deliveredQty * (unitCostByProd.get(it.productId) ?? 0);
        }
      }
      return {
        pxkCount: orders.length,
        revBeforeVat: Math.round(revBeforeVat),
        revAfterVat: Math.round(revAfterVat),
        cogs: Math.round(cogs),
        grossProfit: Math.round(revBeforeVat - cogs),
        shipSalary: Math.round(shipSalary),
      };
    };

    const curStats = calcOrderStats(curPxks);
    const prevStats = calcOrderStats(prevPxks);

    // 2. Chi phí cố định Mục A (từ settings)
    let fixedMap: Record<string, any> = {};
    try {
      if (fixedSetting?.settingValue) {
        fixedMap = JSON.parse(fixedSetting.settingValue) || {};
      }
    } catch {
      fixedMap = {};
    }
    const readFixed = (mKey: string, shipSal: number) => {
      const sheet = fixedMap?.[mKey] || {};
      const salary = Math.round(Number(sheet.salary ?? 0) || 0);
      const rent = Math.round(Number(sheet.rent ?? 0) || 0);
      const utilities = Math.round(Number(sheet.utilities ?? 0) || 0);
      return {
        salary,
        rent,
        utilities,
        shipSalary: shipSal,
        total: salary + rent + utilities + shipSal,
      };
    };
    const curFixed = readFixed(monthKey, curStats.shipSalary);
    const prevFixed = readFixed(prevMonthKey, prevStats.shipSalary);

    // 3. Phiếu chi Mục B
    const curOtherExp = Math.round(
      curVouchers.reduce((s, v) => s + Number(v.amount ?? 0), 0),
    );
    const prevOtherExp = Math.round(
      prevVouchers.reduce((s, v) => s + Number(v.amount ?? 0), 0),
    );
    const catTotals = new Map<string, number>();
    for (const v of curVouchers) {
      const cat = (v.category || 'Khác').trim();
      catTotals.set(cat, (catTotals.get(cat) || 0) + Math.round(Number(v.amount ?? 0)));
    }
    const byCategory = Array.from(catTotals.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([cat, amt]) => ({
        cat,
        amt,
        pct: curOtherExp > 0 ? Math.round((amt / curOtherExp) * 100) : 0,
      }));

    const curTotalExp = curFixed.total + curOtherExp;
    const prevTotalExp = prevFixed.total + prevOtherExp;
    const curNetProfit = curStats.grossProfit - curTotalExp;
    const prevNetProfit = prevStats.grossProfit - prevTotalExp;

    // 4. Công nợ toàn hệ thống (Mục C - dùng chung từ TelegramReportsService) & Thực thu trong tháng (Mục D)
    const debtors = debtSummary.items.map((d) => ({ name: d.customerName, debt: d.remainingDebt }));
    const totalRemainingDebt = debtSummary.totalRemaining;
    const monthCollected = Math.round(Number(monthReceiptAgg._sum.amount ?? 0));
    const pctDelta = (cur: number, prev: number) =>
      prev !== 0 ? Math.round(((cur - prev) / Math.abs(prev)) * 100) : null;

    return {
      period: `${String(safeMonth).padStart(2, '0')}/${safeYear}`,
      prevPeriod: `${String(prevMonth).padStart(2, '0')}/${prevYear}`,
      pxkCount: curStats.pxkCount,
      rev: curStats.revAfterVat,
      revBeforeVat: curStats.revBeforeVat,
      cogs: curStats.cogs,
      grossProfit: curStats.grossProfit,
      grossMarginPct:
        curStats.revBeforeVat > 0
          ? Math.round((curStats.grossProfit / curStats.revBeforeVat) * 1000) / 10
          : 0,
      fixedExp: curFixed,
      otherExp: curOtherExp,
      voucherCount: curVouchers.length,
      totalExp: curTotalExp,
      netProfit: curNetProfit,
      netMarginPct:
        curStats.revBeforeVat > 0
          ? Math.round((curNetProfit / curStats.revBeforeVat) * 1000) / 10
          : 0,
      vsPrev: {
        prevRev: prevStats.revAfterVat,
        revPct: pctDelta(curStats.revAfterVat, prevStats.revAfterVat),
        prevExp: prevTotalExp,
        expPct: pctDelta(curTotalExp, prevTotalExp),
        prevNet: prevNetProfit,
        netPct: pctDelta(curNetProfit, prevNetProfit),
      },
      expByCat: byCategory,
      topExp: curVouchers.slice(0, 3).map((v) => ({
        title: v.title,
        amt: Math.round(Number(v.amount ?? 0)),
      })),
      debt: {
        totalRemaining: totalRemainingDebt,
        debtorCount: debtors.length,
        monthCollected: Math.round(monthCollected),
        cashFlow: Math.round(monthCollected - curTotalExp),
        topDebtors: debtors.slice(0, 5),
      },
      missingFixedInput:
        curFixed.salary === 0 && curFixed.rent === 0 && curFixed.utilities === 0,
    };
  }

  /**
   * Chạy lệnh /bctc trực tiếp bằng 1 lần gọi LLM duy nhất (tối ưu prompt siêu gọn để tiết kiệm tối đa token).
   * Ưu tiên Groq miễn phí (0đ), fallback Gemini flash-lite, và fallback thuần số nếu mất API.
   */
  async analyzeFinancialReportDirect(year?: number, month?: number): Promise<string> {
    const todayParts = getVnTodayIso().split('-').map(Number);
    const targetYear = year || todayParts[0];
    const targetMonth = month || todayParts[1];
    const snap = await this.buildFinancialReportSnapshot(targetYear, targetMonth);

    const compactPrompt = [
      `Bạn là CFO phân tích BCTC VietThangFood (VNĐ). Chỉ dùng số từ JSON, không bịa.`,
      `Chỉ dùng HTML Telegram: <b>đậm</b>, <i>nghiêng</i>. Viết súc tích <= 220 chữ gồm 4 mục:`,
      `1) <b>Tổng quan ${snap.period}</b> (Doanh thu, Giá vốn, Lãi gộp %, Chi phí, Lãi ròng % & so sánh ${snap.prevPeriod})`,
      `2) <b>Chi phí & Cảnh báo</b> (nhóm chi lớn nhất; lưu ý nếu missingFixedInput=true thì nhắc chưa nhập Lương/Thuê nhà/Điện nước)`,
      `3) <b>Công nợ & Dòng tiền</b> (còn nợ, đã thu tháng, dòng tiền thực, Top khách cần ưu tiên đòi)`,
      `4) <b>Đề xuất</b> (2-3 gạch đầu dòng thực tế ngắn gọn)`,
    ].join('\n');
    const userPayload = JSON.stringify(snap);

    // 1. Ưu tiên Groq miễn phí (0đ)
    if (this.groqApiKey) {
      try {
        const { response, json } = await this.callGroqChat({
          temperature: 0.2,
          max_tokens: 750,
          messages: [
            { role: 'system', content: compactPrompt },
            { role: 'user', content: userPayload },
          ],
        });
        const text = json?.choices?.[0]?.message?.content?.trim();
        if (response.ok && text) return text;
      } catch (err: any) {
        this.logger.warn(`/bctc Groq lỗi, chuyển Gemini: ${err?.message || err}`);
      }
    }

    // 2. Fallback Gemini flash-lite (siêu rẻ)
    if (this.geminiApiKey) {
      try {
        const { response, json } = await this.callGeminiGenerate(
          {
            systemInstruction: { parts: [{ text: compactPrompt }] },
            contents: [{ role: 'user', parts: [{ text: userPayload }] }],
          },
          { temperature: 0.2, maxOutputTokens: 750 },
          25_000,
        );
        const text = json?.candidates?.[0]?.content?.parts
          ?.map((p: any) => p?.text || '')
          .join('')
          .trim();
        if (response.ok && text) return text;
      } catch (err: any) {
        this.logger.warn(`/bctc Gemini lỗi: ${err?.message || err}`);
      }
    }

    // 3. Fallback thuần số liệu (0đ, không bao giờ lỗi)
    const lines = [
      `📊 <b>BÁO CÁO TÀI CHÍNH THÁNG ${snap.period}</b> (${snap.pxkCount} PXK)`,
      `• Doanh thu: <b>${formatVnd(snap.rev)}</b> | Giá vốn: <b>${formatVnd(snap.cogs)}</b>`,
      `• Lãi gộp SP: <b>${formatVnd(snap.grossProfit)}</b> (${snap.grossMarginPct}%)`,
      `• Tổng chi phí: <b>${formatVnd(snap.totalExp)}</b> (Cố định: ${formatVnd(snap.fixedExp.total)} | Phiếu chi: ${formatVnd(snap.otherExp)})`,
      `• Lợi nhuận ròng: <b>${formatVnd(snap.netProfit)}</b> (${snap.netMarginPct}%)`,
      `• Công nợ còn nợ: <b>${formatVnd(snap.debt.totalRemaining)}</b> (${snap.debt.debtorCount} khách) | Đã thu tháng: <b>${formatVnd(snap.debt.monthCollected)}</b>`,
    ];
    if (snap.missingFixedInput) {
      lines.push(`⚠️ <i>Lưu ý: Chưa nhập chi phí cố định tháng ${snap.period} (Lương, Thuê nhà, Điện nước = 0đ).</i>`);
    }
    return lines.join('\n');
  }

  private mapActionToolCall(
    chatId: number,
    fnName: string,
    fnArgs: Record<string, any>,
    userText: string,
    configuredCategories: string[] = [],
  ): AgentTurnResult | null {
    if (fnName === 'create_order_draft') {
      const txt = String(fnArgs.orderText || userText);
      const returnRegex =
        /(trả\s*hàng|tra\s*hang|đổi\s*trả|doi\s*tra|đổi\s*date|doi\s*date|hàng\s*trả|hang\s*tra|thu\s*hồi|thu\s*hoi|bù\s*date|bu\s*date)/i;
      const isReturnExchange =
        Boolean(fnArgs.isReturnExchange) || returnRegex.test(userText) || returnRegex.test(txt);
      this.pushHistory(
        chatId,
        'model',
        isReturnExchange
          ? `[Đã gửi bản xem trước đơn giao kèm đổi trả AI]`
          : `[Đã gửi bản xem trước lên đơn AI]`,
      );
      return {
        action: {
          type: 'create_order_draft',
          orderText: txt,
          isReturnExchange,
        },
      };
    }
    if (fnName === 'scan_pxk_photos') {
      this.pushHistory(chatId, 'model', `[Đã bắt đầu quét ảnh PGH tạo PXK]`);
      return { action: { type: 'scan_pxk_photos' } };
    }
    if (fnName === 'preview_rollover_pgh') {
      this.pushHistory(chatId, 'model', `[Đã gửi danh sách PGH chưa có PXK để xác nhận chuyển]`);
      return {
        action: {
          type: 'preview_rollover_pgh',
          sourceDate: typeof fnArgs.sourceDate === 'string' ? fnArgs.sourceDate : undefined,
        },
      };
    }
    if (fnName === 'create_debt_receipt_draft') {
      this.pushHistory(chatId, 'model', `[Đã tạo bản nháp Phiếu thu công nợ chờ duyệt]`);
      return {
        action: {
          type: 'create_debt_receipt_draft',
          debtReceipt: {
            customerQuery: typeof fnArgs.customerQuery === 'string' ? fnArgs.customerQuery : undefined,
            locationQuery: typeof fnArgs.locationQuery === 'string' ? fnArgs.locationQuery : undefined,
            periodFrom: typeof fnArgs.periodFrom === 'string' ? fnArgs.periodFrom : undefined,
            periodTo: typeof fnArgs.periodTo === 'string' ? fnArgs.periodTo : undefined,
            receiptDate: typeof fnArgs.receiptDate === 'string' ? fnArgs.receiptDate : undefined,
            amount: typeof fnArgs.amount === 'number' && Number.isFinite(fnArgs.amount) ? fnArgs.amount : undefined,
            paymentMethod: fnArgs.paymentMethod === 'cash' ? 'cash' : 'transfer',
            noteText: typeof fnArgs.noteText === 'string' ? fnArgs.noteText : userText,
          },
        },
      };
    }
    if (fnName === 'create_expense_voucher_draft') {
      const parsedItems = this.extractExpenseItemsFromArgs(
        fnArgs,
        userText,
        configuredCategories,
      );
      this.pushHistory(
        chatId,
        'model',
        `[Đã tạo bản nháp ${parsedItems.length} Phiếu chi chờ duyệt]`,
      );
      return {
        action: {
          type: 'create_expense_voucher_draft',
          expenseVouchers: parsedItems,
        },
      };
    }
    return null;
  }

  private resolveConfiguredExpenseCategory(
    rawCategory: unknown,
    configuredCategories: string[],
  ): string {
    const clean = typeof rawCategory === 'string' ? rawCategory.trim() : '';
    if (configuredCategories.length === 0) {
      return 'Chưa phân loại';
    }
    if (clean) {
      const exact = configuredCategories.find(
        (c) => c.toLowerCase() === clean.toLowerCase(),
      );
      if (exact) return exact;
      const stripAccents = (s: string) =>
        s
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/đ/gi, 'd')
          .toLowerCase()
          .trim();
      const targetNorm = stripAccents(clean);
      const fuzzy = configuredCategories.find(
        (c) =>
          stripAccents(c) === targetNorm ||
          stripAccents(c).includes(targetNorm) ||
          targetNorm.includes(stripAccents(c)),
      );
      if (fuzzy) return fuzzy;
    }
    const otherCat = configuredCategories.find((c) =>
      c.toLowerCase().includes('khác'),
    );
    return otherCat || configuredCategories[0];
  }

  private extractExpenseItemsFromArgs(
    fnArgs: Record<string, any>,
    fallbackTitle: string,
    configuredCategories: string[] = [],
  ): ExpenseVoucherDraftItem[] {
    const normalizeOne = (raw: any): ExpenseVoucherDraftItem => ({
      title: typeof raw?.title === 'string' && raw.title.trim() ? raw.title.trim() : fallbackTitle,
      category: this.resolveConfiguredExpenseCategory(raw?.category, configuredCategories),
      amount:
        typeof raw?.amount === 'number' && Number.isFinite(raw.amount)
          ? raw.amount
          : Number(raw?.amount) > 0
            ? Number(raw.amount)
            : undefined,
      expenseDate: typeof raw?.expenseDate === 'string' ? raw.expenseDate : undefined,
      paymentMethod: raw?.paymentMethod === 'cash' ? 'cash' : 'transfer',
      note: typeof raw?.note === 'string' ? raw.note : undefined,
    });

    if (Array.isArray(fnArgs?.items) && fnArgs.items.length > 0) {
      return fnArgs.items.map(normalizeOne);
    }
    return [normalizeOne(fnArgs)];
  }

  private async runGroqAgentLoop(
    chatId: number,
    systemInstruction: string,
    history: ChatHistoryEntry[],
    userText: string,
    configuredCategories: string[],
  ): Promise<AgentTurnResult | null> {
    if (!this.groqApiKey) return null;

    const messages: any[] = [
      { role: 'system', content: systemInstruction },
      ...history.map((h) => ({
        role: h.role === 'model' ? 'assistant' : 'user',
        content: h.text,
      })),
      { role: 'user', content: userText },
    ];

    const tools = buildOpenAiAgentTools();

    for (let step = 0; step < 3; step++) {
      const { response, json } = await this.callGroqChat({
        messages,
        tools,
        tool_choice: 'auto',
        temperature: 0.2,
        max_tokens: 1024,
      });

      if (!response.ok) {
        const errMsg = json?.error?.message || `HTTP ${response.status}`;
        this.logger.warn(`TelegramAgent Groq lỗi (${this.groqModel}), tự fallback Gemini: ${errMsg}`);
        return null;
      }

      const msg = json?.choices?.[0]?.message;
      const toolCalls: any[] = msg?.tool_calls ?? [];

      if (toolCalls.length > 0) {
        // Nếu LLM gọi nhiều lệnh create_expense_voucher_draft song song trong cùng 1 tin -> gộp tất cả thành 1 lô
        const expenseCalls = toolCalls.filter(
          (tc) => String(tc?.function?.name || '') === 'create_expense_voucher_draft',
        );
        if (expenseCalls.length > 1) {
          const mergedItems: ExpenseVoucherDraftItem[] = [];
          for (const tc of expenseCalls) {
            let argsObj: Record<string, any> = {};
            try {
              argsObj = JSON.parse(tc?.function?.arguments || '{}');
            } catch {
              argsObj = {};
            }
            mergedItems.push(
              ...this.extractExpenseItemsFromArgs(argsObj, userText, configuredCategories),
            );
          }
          this.pushHistory(
            chatId,
            'model',
            `[Đã tạo bản nháp ${mergedItems.length} Phiếu chi chờ duyệt]`,
          );
          return {
            action: {
              type: 'create_expense_voucher_draft',
              expenseVouchers: mergedItems,
            },
          };
        }

        const firstCall = toolCalls[0];
        const fnName = String(firstCall?.function?.name || '');
        let fnArgs: Record<string, any> = {};
        try {
          fnArgs = JSON.parse(firstCall?.function?.arguments || '{}');
        } catch {
          fnArgs = {};
        }

        const actionResult = this.mapActionToolCall(
          chatId,
          fnName,
          fnArgs,
          userText,
          configuredCategories,
        );
        if (actionResult) return actionResult;

        messages.push(msg);
        for (const tc of toolCalls) {
          const tcName = String(tc?.function?.name || '');
          let tcArgs: Record<string, any> = {};
          try {
            tcArgs = JSON.parse(tc?.function?.arguments || '{}');
          } catch {
            tcArgs = {};
          }
          const toolResult = await this.executeReadTool(tcName, tcArgs);
          messages.push({
            role: 'tool',
            tool_call_id: tc.id,
            content: JSON.stringify(toolResult),
          });
        }
        continue;
      }

      const replyText = String(msg?.content || '').trim();
      if (replyText) {
        this.pushHistory(chatId, 'model', replyText);
        return { replyText };
      }
      break;
    }

    return null;
  }

  /**
   * Xử lý 1 lượt chat tự nhiên từ Nhóm AI Agent:
   * - Ưu tiên Groq (MIỄN PHÍ, tốc độ cực nhanh)
   * - Tự động fallback sang Gemini 3.5 Flash-Lite nếu chưa có GROQ_API_KEY hoặc Groq quá tải.
   */
  async handleAgentMessage(
    chatId: number,
    userText: string,
    hasPendingPhotos: boolean,
    pendingPhotoCount: number,
  ): Promise<AgentTurnResult> {
    if (!this.groqApiKey && !this.geminiApiKey) {
      return {
        replyText:
          '⚠️ Chưa cấu hình GROQ_API_KEY hoặc GEMINI_API_KEY nên AI Agent chưa hoạt động được.',
      };
    }

    const todayIso = getVnTodayIso();
    // Đọc danh sách loại chi mặc định do người dùng cấu hình (KHÔNG tự bịa loại chi mới)
    const configuredCategories = await this.prisma.setting
      .findUnique({
        where: { settingKey: 'vietthang_custom_expense_categories_v1' },
      })
      .then((row) => {
        if (!row?.settingValue) return [] as string[];
        const parsed = JSON.parse(row.settingValue);
        return Array.isArray(parsed)
          ? parsed.map((c) => String(c || '').trim()).filter(Boolean)
          : [];
      })
      .catch(() => [] as string[]);

    const systemInstruction = [
      `Bạn là Trợ lý AI Agent ERP của VietThangFood (nhà xưởng trà sữa & nước đóng chai tại Việt Nam). Hôm nay: ${todayIso} (giờ VN).`,
      `NHIỆM VỤ: Đọc hiểu tin nhắn tự nhiên của người dùng (kèm 1 đến 10 ảnh nếu có) và gọi ĐÚNG tool để thực hiện ngay.`,
      `QUY TẮC ĐIỀU PHỐI:`,
      `1. Trả lời ngắn gọn bằng tiếng Việt, định dạng VNĐ (VD: 1.500.000 đ). Chỉ dùng HTML đơn giản: <b>đậm</b>, <i>nghiêng</i>. Luôn gọi Tool để lấy số liệu thật từ MySQL, không bịa số.`,
      `2. Phân biệt 5 hành động chính (ĐỀU hỗ trợ xử lý cùng lúc từ 1 đến 10 ảnh):`,
      `   - Lên đơn / tạo PGH mới (text hoặc 1–10 ảnh bảng đơn/Zalo) -> create_order_draft (isReturnExchange=false).`,
      `   - Báo đổi trả / trả hàng / đổi date / thu hồi (text HOẶC gửi 1–10 ảnh kèm chữ "trả hàng", "đổi trả", "đổi date", "hàng trả") -> create_order_draft với isReturnExchange=true.`,
      `   - Kiểm tra / đối soát ảnh PGH đã giao xong để tạo PXK -> scan_pxk_photos.`,
      `   - Thu tiền / thu nợ khách hàng (text hoặc 1–10 ảnh bill chuyển khoản) -> create_debt_receipt_draft.`,
      `   - Chi tiền / mua đồ / cọc / thanh toán NCC (text 1–nhiều dòng hoặc 1–10 ảnh bill CK / hóa đơn) -> create_expense_voucher_draft.`,
      `3. Các lệnh tra cứu & quản trị: Hỏi đơn hàng -> query_orders; doanh thu & công nợ -> query_revenue_and_debt; lương ship -> query_shipper_salary; bếp & tồn kho -> query_kitchen_and_stock; đã chi bao nhiêu -> query_expenses; phân tích BCTC / lãi lỗ tháng -> analyze_financial_report; chuyển PGH chưa có PXK sang mai -> preview_rollover_pgh.`,
      configuredCategories.length > 0
        ? `4. Danh sách loại chi mặc định (BẮT BUỘC chỉ chọn đúng 1 tên trong danh sách này khi tạo phiếu chi, TUYỆT ĐỐI KHÔNG tự bịa loại chi mới): ${configuredCategories.join(', ')}.`
        : `4. Chưa có loại chi mặc định nào được cấu hình: đặt category là "Chưa phân loại", KHÔNG tự bịa tên loại chi.`,
      hasPendingPhotos
        ? `5. HIỆN CÓ ${pendingPhotoCount} ẢNH vừa được gửi lên (xử lý tối đa 10 ảnh/lượt) — ưu tiên gọi tool xử lý ảnh tương ứng với yêu cầu của người dùng.`
        : '',
    ]
      .filter(Boolean)
      .join('\n');

    const history = this.getHistory(chatId);
    this.pushHistory(chatId, 'user', userText);

    // 1. Ưu tiên Groq miễn phí trước (0 đ)
    if (this.groqApiKey) {
      const groqRes = await this.runGroqAgentLoop(
        chatId,
        systemInstruction,
        history,
        userText,
        configuredCategories,
      );
      if (groqRes) return groqRes;
    }

    if (!this.geminiApiKey) {
      return {
        replyText: '⚠️ AI Agent đang bận, anh/chị thử nhắn lại sau vài giây nhé!',
      };
    }

    // 2. Fallback sang Gemini 3.5 Flash-Lite
    const contents: any[] = [
      ...history.map((h) => ({
        role: h.role,
        parts: [{ text: h.text }],
      })),
      { role: 'user', parts: [{ text: userText }] },
    ];

    const tools = buildAgentToolDeclarations();

    for (let step = 0; step < 3; step++) {
      const { response, json } = await this.callGeminiGenerate(
        {
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents,
          tools,
        },
        { temperature: 0.2, maxOutputTokens: 1024 },
        30_000,
      );

      if (!response.ok) {
        const errMsg = json?.error?.message || `HTTP ${response.status}`;
        this.logger.warn(`TelegramAgent Gemini lỗi (${this.geminiModel}): ${errMsg}`);
        return { replyText: `⚠️ AI Agent đang bận (${errMsg}). Vui lòng thử lại sau!` };
      }

      const candidateParts: any[] = json?.candidates?.[0]?.content?.parts ?? [];
      const allFnParts = candidateParts.filter((p) => p?.functionCall);
      const expenseFnParts = allFnParts.filter(
        (p) => String(p.functionCall?.name || '') === 'create_expense_voucher_draft',
      );
      if (expenseFnParts.length > 1) {
        const mergedItems: ExpenseVoucherDraftItem[] = [];
        for (const p of expenseFnParts) {
          mergedItems.push(
            ...this.extractExpenseItemsFromArgs(
              (p.functionCall?.args || {}) as Record<string, any>,
              userText,
              configuredCategories,
            ),
          );
        }
        this.pushHistory(
          chatId,
          'model',
          `[Đã tạo bản nháp ${mergedItems.length} Phiếu chi chờ duyệt]`,
        );
        return {
          action: {
            type: 'create_expense_voucher_draft',
            expenseVouchers: mergedItems,
          },
        };
      }

      const fnCallPart = allFnParts[0];

      if (fnCallPart?.functionCall) {
        const fnName = String(fnCallPart.functionCall.name || '');
        const fnArgs = (fnCallPart.functionCall.args || {}) as Record<string, any>;

        const actionResult = this.mapActionToolCall(
          chatId,
          fnName,
          fnArgs,
          userText,
          configuredCategories,
        );
        if (actionResult) return actionResult;

        // Các tool chỉ đọc MySQL -> thực thi rồi đưa kết quả lại cho Gemini tổng hợp câu trả lời
        const toolResult = await this.executeReadTool(fnName, fnArgs);
        contents.push({ role: 'model', parts: candidateParts });
        contents.push({
          role: 'user',
          parts: [
            {
              functionResponse: {
                name: fnName,
                response: { result: toolResult },
              },
            },
          ],
        });
        continue;
      }

      const replyText = candidateParts
        .map((p) => p?.text || '')
        .join('')
        .trim();

      if (replyText) {
        this.pushHistory(chatId, 'model', replyText);
        return { replyText };
      }
      break;
    }

    return {
      replyText: 'Em chưa hiểu rõ yêu cầu này, anh/chị nói rõ hơn giúp em nhé!',
    };
  }

  /**
   * Đọc ảnh biên lai chuyển khoản / thu tiền bằng Gemini Vision -> trích xuất số tiền, ngày, nội dung CK.
   */
  async parseTransferReceiptImage(
    imageBase64: string,
    mimeType: string,
    hintText?: string,
    configuredCategories?: string[],
  ): Promise<{
    amount: number | null;
    receiptDate: string | null;
    transferNote: string | null;
    senderName: string | null;
    recipientName: string | null;
    suggestedCategory: string | null;
  }> {
    if (!this.geminiApiKey) {
      return {
        amount: null,
        receiptDate: null,
        transferNote: null,
        senderName: null,
        recipientName: null,
        suggestedCategory: null,
      };
    }

    const catRule =
      configuredCategories && configuredCategories.length > 0
        ? `"suggestedCategory": "CHỌN ĐÚNG 1 tên trong [${configuredCategories.join(', ')}] phù hợp nhất với hóa đơn/bill chi này, hoặc null"`
        : `"suggestedCategory": null`;

    const prompt = [
      `Đọc ảnh biên lai chuyển khoản / hóa đơn thu chi sau và trả về JSON thuần (không markdown):`,
      `{"amount": số tiền VNĐ (number, chỉ lấy số nguyên dương, VD: 15000000), "receiptDate": "YYYY-MM-DD hoặc null", "transferNote": "nội dung chuyển khoản / tên khoản chi ngắn gọn hoặc null", "senderName": "tên người chuyển / công ty gửi hoặc null", "recipientName": "tên người nhận / nhà cung cấp hoặc null", ${catRule}}`,
      hintText ? `Tin nhắn đi kèm của người gửi: "${hintText}"` : '',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const { response, json } = await this.callGeminiGenerate(
        {
          contents: [
            {
              role: 'user',
              parts: [
                { text: prompt },
                {
                  inlineData: {
                    mimeType: mimeType || 'image/jpeg',
                    data: imageBase64,
                  },
                },
              ],
            },
          ],
        },
        {
          temperature: 0.1,
          responseMimeType: 'application/json',
          maxOutputTokens: 420,
          mediaResolution: 'MEDIA_RESOLUTION_LOW',
        },
        30_000,
      );

      if (!response.ok) {
        return {
          amount: null,
          receiptDate: null,
          transferNote: null,
          senderName: null,
          recipientName: null,
          suggestedCategory: null,
        };
      }
      const rawText = (json?.candidates?.[0]?.content?.parts ?? [])
        .map((p: any) => p?.text || '')
        .join('')
        .trim();
      const cleaned = rawText
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
      const parsed = JSON.parse(cleaned);
      const amt = Number(parsed?.amount);
      return {
        amount: Number.isFinite(amt) && amt > 0 ? Math.round(amt) : null,
        receiptDate:
          typeof parsed?.receiptDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.receiptDate)
            ? parsed.receiptDate
            : null,
        transferNote: typeof parsed?.transferNote === 'string' ? parsed.transferNote.trim() : null,
        senderName: typeof parsed?.senderName === 'string' ? parsed.senderName.trim() : null,
        recipientName: typeof parsed?.recipientName === 'string' ? parsed.recipientName.trim() : null,
        suggestedCategory:
          typeof parsed?.suggestedCategory === 'string' ? parsed.suggestedCategory.trim() : null,
      };
    } catch (err: any) {
      this.logger.warn(`Không đọc được ảnh biên lai CK: ${err?.message || err}`);
      return {
        amount: null,
        receiptDate: null,
        transferNote: null,
        senderName: null,
        recipientName: null,
        suggestedCategory: null,
      };
    }
  }
}
