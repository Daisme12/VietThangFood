import { Injectable, Logger } from '@nestjs/common';
import { OrderStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  fetchJsonWithTimeout,
  resolveGeminiModel,
} from '../orders/utils/ai-vision.util';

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

  constructor(private readonly prisma: PrismaService) {}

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

  private getVnTodayIso(): string {
    const vnNow = new Date(Date.now() + 7 * 60 * 60 * 1000);
    const yyyy = vnNow.getUTCFullYear();
    const mm = String(vnNow.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(vnNow.getUTCDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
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

  private buildToolDeclarations() {
    return [
      {
        functionDeclarations: [
          {
            name: 'query_orders',
            description:
              'Tra cứu danh sách đơn hàng (PGH/PXK), số lượng đơn, danh sách điểm giao hoặc các PGH chưa tạo PXK theo ngày/khoảng ngày và tên khách hàng.',
            parameters: {
              type: 'OBJECT',
              properties: {
                dateFrom: {
                  type: 'STRING',
                  description: 'Ngày bắt đầu YYYY-MM-DD (mặc định hôm nay)',
                },
                dateTo: {
                  type: 'STRING',
                  description: 'Ngày kết thúc YYYY-MM-DD (mặc định bằng dateFrom)',
                },
                customerSearch: {
                  type: 'STRING',
                  description: 'Tên khách hàng hoặc địa điểm cần lọc (VD: Aladdin, GenZ, LW 21)',
                },
                onlyUnfulfilledPgh: {
                  type: 'BOOLEAN',
                  description: 'True nếu chỉ muốn xem các PGH chưa tạo PXK',
                },
              },
            },
          },
          {
            name: 'query_revenue_and_debt',
            description:
              'Tra cứu tổng doanh thu (PXK và PGH) và công nợ khách hàng chưa thu theo khoảng ngày hoặc tháng.',
            parameters: {
              type: 'OBJECT',
              properties: {
                dateFrom: { type: 'STRING', description: 'YYYY-MM-DD (mặc định đầu tháng hiện tại)' },
                dateTo: { type: 'STRING', description: 'YYYY-MM-DD (mặc định hôm nay)' },
                customerSearch: { type: 'STRING', description: 'Tên khách hàng cần lọc (tùy chọn)' },
              },
            },
          },
          {
            name: 'query_shipper_salary',
            description:
              'Tính tổng lương ship theo từng anh Ship trong 1 tháng (từ các PXK hiệu lực: Khoán theo chuyến & Theo SL giao).',
            parameters: {
              type: 'OBJECT',
              properties: {
                monthKey: {
                  type: 'STRING',
                  description: 'Tháng cần xem dạng YYYY-MM (mặc định tháng hiện tại)',
                },
              },
            },
          },
          {
            name: 'query_kitchen_and_stock',
            description:
              'Xem tổng bếp sản xuất theo từng món trong ngày và danh sách nguyên vật liệu sắp hết dưới mức tồn tối thiểu.',
            parameters: {
              type: 'OBJECT',
              properties: {
                date: { type: 'STRING', description: 'Ngày sản xuất YYYY-MM-DD (mặc định hôm nay)' },
              },
            },
          },
          {
            name: 'create_order_draft',
            description:
              'Khi người dùng muốn lên đơn / tạo phiếu giao hàng mới từ tin nhắn hoặc ảnh vừa gửi. Hệ thống sẽ tách đơn và hiện nút Xác nhận.',
            parameters: {
              type: 'OBJECT',
              properties: {
                orderText: {
                  type: 'STRING',
                  description: 'Nội dung đơn hàng người dùng yêu cầu lên đơn',
                },
              },
            },
          },
          {
            name: 'scan_pxk_photos',
            description:
              'Khi người dùng yêu cầu kiểm tra / đối soát / đọc các ảnh Phiếu Giao Hàng vừa gửi trong nhóm để tạo PXK.',
            parameters: {
              type: 'OBJECT',
              properties: {},
            },
          },
          {
            name: 'preview_rollover_pgh',
            description:
              'Khi người dùng muốn chuyển / clone các PGH chưa có PXK của 1 ngày sang ngày hôm sau và ẩn phiếu cũ. Hệ thống sẽ hiện danh sách kèm nút xác nhận.',
            parameters: {
              type: 'OBJECT',
              properties: {
                sourceDate: {
                  type: 'STRING',
                  description: 'Ngày nguồn YYYY-MM-DD (mặc định hôm nay)',
                },
              },
            },
          },
          {
            name: 'create_debt_receipt_draft',
            description:
              'Khi người dùng muốn lập phiếu thu nợ / ghi nhận khách hàng hoặc địa điểm thanh toán công nợ (từ tin nhắn hoặc ảnh chụp biên lai chuyển khoản vừa gửi). Hệ thống sẽ đọc ảnh (nếu có), đối chiếu khách hàng/địa điểm và hiện nút Duyệt.',
            parameters: {
              type: 'OBJECT',
              properties: {
                customerQuery: {
                  type: 'STRING',
                  description: 'Tên khách hàng (VD: Aladdin, GenZ Cinema, Chú Hùng)',
                },
                locationQuery: {
                  type: 'STRING',
                  description: 'Tên địa điểm cụ thể nếu có (VD: Tân Khai, LW 21, Bếp trung tâm HCM)',
                },
                periodFrom: {
                  type: 'STRING',
                  description: 'Ngày bắt đầu kỳ công nợ YYYY-MM-DD (nếu người dùng nhắc từ ngày nào)',
                },
                periodTo: {
                  type: 'STRING',
                  description: 'Ngày kết thúc kỳ công nợ YYYY-MM-DD (nếu người dùng nhắc đến ngày nào)',
                },
                receiptDate: {
                  type: 'STRING',
                  description: 'Ngày thu tiền YYYY-MM-DD (mặc định hôm nay)',
                },
                amount: {
                  type: 'NUMBER',
                  description: 'Số tiền thu bằng VNĐ nếu người dùng có ghi rõ trong tin nhắn (bỏ trống nếu cần đọc từ ảnh bill CK)',
                },
                paymentMethod: {
                  type: 'STRING',
                  description: 'transfer (chuyển khoản, mặc định) hoặc cash (tiền mặt)',
                },
                noteText: {
                  type: 'STRING',
                  description: 'Ghi chú ngắn gọn kèm theo phiếu thu',
                },
              },
            },
          },
          {
            name: 'create_expense_voucher_draft',
            description:
              'Khi người dùng muốn tạo 1 hoặc NHIỀU PHIẾU CHI cùng lúc (VD: 1 tin nhắn có nhiều dòng: "Đã cọc 1 triệu nồi đun đường / Mua máy in 3 triệu 6 / Thanh toán chai nhựa 7 triệu 2", hoặc gửi ảnh bill CK kèm nội dung chi). Phải tách ĐẦY ĐỦ tất cả các khoản chi vào mảng items.',
            parameters: {
              type: 'OBJECT',
              properties: {
                items: {
                  type: 'ARRAY',
                  description: 'Danh sách TẤT CẢ các khoản chi có trong tin nhắn (1 phần tử nếu chỉ có 1 khoản, nhiều phần tử nếu tin nhắn có nhiều dòng chi)',
                  items: {
                    type: 'OBJECT',
                    properties: {
                      title: {
                        type: 'STRING',
                        description: 'Tên khoản chi ngắn gọn, rõ ràng (VD: Cọc nồi đun đường, Mua máy in)',
                      },
                      category: {
                        type: 'STRING',
                        description:
                          'BẮT BUỘC chọn đúng 1 tên loại chi trong danh sách loại chi mặc định đã cấu hình của hệ thống. Tuyệt đối KHÔNG tự bịa hay tạo tên loại chi mới.',
                      },
                      amount: {
                        type: 'NUMBER',
                        description: 'Số tiền chi bằng VNĐ (VD: 1000000, 3600000; bỏ trống nếu cần đọc từ ảnh bill CK)',
                      },
                      expenseDate: {
                        type: 'STRING',
                        description: 'Ngày chi YYYY-MM-DD (mặc định hôm nay)',
                      },
                      paymentMethod: {
                        type: 'STRING',
                        description: 'transfer (chuyển khoản, mặc định) hoặc cash (tiền mặt)',
                      },
                      note: {
                        type: 'STRING',
                        description: 'Ghi chú thêm nếu có',
                      },
                    },
                  },
                },
              },
            },
          },
          {
            name: 'query_expenses',
            description:
              'Tra cứu tổng tiền chi và danh sách các phiếu chi theo khoảng ngày hoặc theo loại chi (VD: "Tháng này đã chi bao nhiêu?", "Chi sửa máy hết bao nhiêu?").',
            parameters: {
              type: 'OBJECT',
              properties: {
                dateFrom: { type: 'STRING', description: 'YYYY-MM-DD (mặc định đầu tháng hiện tại)' },
                dateTo: { type: 'STRING', description: 'YYYY-MM-DD (mặc định hôm nay)' },
                category: { type: 'STRING', description: 'Lọc theo loại chi (tùy chọn)' },
              },
            },
          },
        ],
      },
    ];
  }

  private async executeReadTool(name: string, args: Record<string, any>) {
    const todayIso = this.getVnTodayIso();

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
          items: { select: { qtyOrdered: true } },
        },
      });

      const byShipper = new Map<
        string,
        { name: string; trips: number; totalQty: number; salary: number }
      >();

      for (const o of pxks) {
        const ship = o.shipper || o.location?.shipper;
        const name = (o.shipperName || ship?.name || '').trim();
        if (!name && Number(o.shippingFee ?? 0) <= 0) continue;
        const key = ship?.id ? `id_${ship.id}` : `name_${name.toLowerCase()}`;
        const qty = o.items.reduce(
          (s, it) => s + Math.max(0, Number(it.qtyOrdered ?? 0)),
          0,
        );
        let fee = Number(o.shippingFee ?? 0);
        if (fee <= 0) {
          if (ship?.feeType === 'per_qty') {
            fee = Number(ship.unitFee ?? 0) * qty;
          } else {
            fee = Number(o.location?.fixedShipFee ?? 0);
          }
        }
        const cur = byShipper.get(key) || {
          name: name || 'Chưa gắn ship',
          trips: 0,
          totalQty: 0,
          salary: 0,
        };
        cur.trips += 1;
        cur.totalQty += qty;
        cur.salary += Math.round(fee);
        byShipper.set(key, cur);
      }

      const shippers = Array.from(byShipper.values()).sort(
        (a, b) => b.salary - a.salary,
      );
      return {
        month: monthKey,
        totalSalary: shippers.reduce((s, x) => s + x.salary, 0),
        shippers,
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

    return { error: `Unknown tool: ${name}` };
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
      this.pushHistory(chatId, 'model', `[Đã gửi bản xem trước lên đơn AI]`);
      return { action: { type: 'create_order_draft', orderText: txt } };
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

  private buildOpenAiTools() {
    const decls = this.buildToolDeclarations()[0].functionDeclarations;
    const convertSchema = (schema: any): any => {
      if (!schema || typeof schema !== 'object') return schema;
      const out: any = { ...schema };
      if (typeof out.type === 'string') out.type = out.type.toLowerCase();
      if (out.properties) {
        const props: Record<string, any> = {};
        for (const [k, v] of Object.entries(out.properties)) {
          props[k] = convertSchema(v);
        }
        out.properties = props;
      }
      return out;
    };
    return decls.map((d) => ({
      type: 'function',
      function: {
        name: d.name,
        description: d.description,
        parameters: convertSchema(d.parameters),
      },
    }));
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

    const tools = this.buildOpenAiTools();

    for (let step = 0; step < 3; step++) {
      const { response, json } = await fetchJsonWithTimeout(
        'https://api.groq.com/openai/v1/chat/completions',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${this.groqApiKey}`,
          },
          body: JSON.stringify({
            model: this.groqModel,
            messages,
            tools,
            tool_choice: 'auto',
            temperature: 0.2,
            max_tokens: 1024,
          }),
        },
        25_000,
      );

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

    const todayIso = this.getVnTodayIso();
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
      `QUY TẮC:`,
      `- Trả lời ngắn gọn bằng tiếng Việt, định dạng VNĐ (VD: 1.500.000 đ). Chỉ dùng HTML đơn giản: <b>đậm</b>, <i>nghiêng</i>.`,
      `- Luôn gọi Tool để lấy số liệu thật từ MySQL, không bịa số.`,
      `- Lên đơn / tạo PGH -> create_order_draft. Kiểm tra ảnh PGH tạo PXK -> scan_pxk_photos. Thu tiền / thu nợ (ảnh bill CK hoặc tin nhắn) -> create_debt_receipt_draft. Chi tiền / đặt cọc / mua đồ (ảnh bill CK hoặc tin nhắn như "Cọc 1.000.000 mua nồi...") -> create_expense_voucher_draft. Hỏi đã chi bao nhiêu -> query_expenses. Chuyển PGH chưa có PXK sang mai -> preview_rollover_pgh.`,
      configuredCategories.length > 0
        ? `- Danh sách loại chi mặc định (BẮT BUỘC chỉ chọn đúng 1 tên trong danh sách này khi tạo phiếu chi, TUYỆT ĐỐI KHÔNG tự bịa loại chi mới): ${configuredCategories.join(', ')}.`
        : `- Chưa có loại chi mặc định nào được cấu hình: đặt category là "Chưa phân loại", KHÔNG tự bịa tên loại chi.`,
      hasPendingPhotos ? `- Trong nhóm vừa có ${pendingPhotoCount} ảnh được gửi lên.` : '',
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

    const modelName = this.geminiModel;
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      modelName,
    )}:generateContent?key=${encodeURIComponent(this.geminiApiKey)}`;
    const isGemini3 = /^gemini-3/i.test(modelName);
    const tools = this.buildToolDeclarations();

    for (let step = 0; step < 3; step++) {
      const { response, json } = await fetchJsonWithTimeout(
        endpoint,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemInstruction }] },
            contents,
            tools,
            generationConfig: {
              temperature: 0.2,
              maxOutputTokens: 1024,
              ...(isGemini3 ? { thinkingConfig: { thinkingLevel: 'minimal' } } : {}),
            },
          }),
        },
        30_000,
      );

      if (!response.ok) {
        const errMsg = json?.error?.message || `HTTP ${response.status}`;
        this.logger.warn(`TelegramAgent Gemini lỗi (${modelName}): ${errMsg}`);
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
  ): Promise<{
    amount: number | null;
    receiptDate: string | null;
    transferNote: string | null;
    senderName: string | null;
  }> {
    if (!this.geminiApiKey) {
      return { amount: null, receiptDate: null, transferNote: null, senderName: null };
    }

    const modelName = this.geminiModel;
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      modelName,
    )}:generateContent?key=${encodeURIComponent(this.geminiApiKey)}`;
    const isGemini3 = /^gemini-3/i.test(modelName);

    const prompt = [
      `Đọc ảnh biên lai chuyển khoản / chứng từ thu tiền sau và trả về JSON thuần (không markdown):`,
      `{"amount": số tiền VNĐ (number, chỉ lấy số nguyên dương, VD: 15000000), "receiptDate": "YYYY-MM-DD hoặc null", "transferNote": "nội dung chuyển khoản hoặc null", "senderName": "tên người chuyển / công ty hoặc null"}`,
      hintText ? `Tin nhắn đi kèm của người gửi: "${hintText}"` : '',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const { response, json } = await fetchJsonWithTimeout(
        endpoint,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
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
            generationConfig: {
              temperature: 0.1,
              responseMimeType: 'application/json',
              maxOutputTokens: 384,
              mediaResolution: 'MEDIA_RESOLUTION_LOW',
              ...(isGemini3 ? { thinkingConfig: { thinkingLevel: 'minimal' } } : {}),
            },
          }),
        },
        30_000,
      );

      if (!response.ok) return { amount: null, receiptDate: null, transferNote: null, senderName: null };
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
      };
    } catch (err: any) {
      this.logger.warn(`Không đọc được ảnh biên lai CK: ${err?.message || err}`);
      return { amount: null, receiptDate: null, transferNote: null, senderName: null };
    }
  }
}
