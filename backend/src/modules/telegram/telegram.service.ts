import { Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import {
  OrderAiParserService,
  ParsedAiOrderCard,
} from '../orders/order-ai-parser.service';
import { OrdersService } from '../orders/orders.service';

interface TelegramPhotoSize {
  file_id: string;
  width: number;
  height: number;
  file_size?: number;
}

interface TelegramUpdate {
  update_id: number;
  message?: {
    message_id: number;
    chat: { id: number; type: string; title?: string };
    from?: { first_name?: string; last_name?: string; username?: string };
    text?: string;
    caption?: string;
    photo?: TelegramPhotoSize[];
  };
  callback_query?: {
    id: string;
    from?: { first_name?: string; last_name?: string; username?: string };
    message?: {
      message_id: number;
      chat: { id: number; type: string };
      text?: string;
    };
    data?: string;
  };
}

interface ParsedDateTarget {
  isoDate: string; // YYYY-MM-DD (ngày bắt đầu)
  fromIso: string; // YYYY-MM-DD
  toIso: string; // YYYY-MM-DD
  displayDate: string; // DD/MM/YYYY hoặc DD/MM/YYYY - DD/MM/YYYY
  planDateKey: string; // DD/MM/YYYY hoặc DD/MM/YYYY_DD/MM/YYYY
  label: string;
  isRange: boolean;
  hasExplicitRange: boolean;
}

@Injectable()
export class TelegramService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TelegramService.name);
  private pollingActive = false;
  private lastUpdateId = 0;
  private rolloverTimer: NodeJS.Timeout | null = null;
  private lastRolloverNotifyDate = '';
  private readonly rolloverInProgress = new Set<string>();
  private readonly pendingNotifyCooldown = new Map<string, number>();
  private readonly pendingAiOrders = new Map<
    string,
    { orders: ParsedAiOrderCard[]; createdAt: number }
  >();

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly orderAiParser?: OrderAiParserService,
    @Optional() private readonly ordersService?: OrdersService,
  ) {}

  private get botToken(): string {
    return (process.env.TELEGRAM_BOT_TOKEN ?? '').trim();
  }

  private get allowedChatId(): string {
    return (process.env.TELEGRAM_CHAT_ID ?? '').trim();
  }

  private get isPollingEnabled(): boolean {
    const raw = (process.env.TELEGRAM_POLLING_ENABLED ?? '').trim().toLowerCase();
    if (raw === 'true' || raw === '1') return true;
    if (raw === 'false' || raw === '0') return false;
    return (process.env.NODE_ENV ?? '').trim().toLowerCase() === 'production';
  }

  onModuleInit(): void {
    if (!this.botToken) {
      this.logger.log('Chưa cấu hình TELEGRAM_BOT_TOKEN — bỏ qua khởi chạy Telegram Bot.');
      return;
    }
    if (!this.isPollingEnabled) {
      this.logger.log(
        'Đã tắt Telegram getUpdates polling ở môi trường dev để tránh xung đột với VPS (đặt TELEGRAM_POLLING_ENABLED=true nếu muốn bật).',
      );
      return;
    }
    this.pollingActive = true;
    void this.registerBotCommands();
    void this.pollLoop();
    this.startNightlyRolloverScheduler();
    this.logger.log('Telegram Bot đã sẵn sàng lắng nghe tin nhắn tra cứu ERP.');
  }

  onModuleDestroy(): void {
    this.pollingActive = false;
    if (this.rolloverTimer) {
      clearInterval(this.rolloverTimer);
      this.rolloverTimer = null;
    }
  }

  /**
   * Lịch tự động lúc 23:31 giờ Việt Nam (ngay sau cron backup 23:30):
   * - Nếu còn PGH hôm nay chưa tạo PXK → gửi danh sách + nút xác nhận chuyển sang ngày mai & ẩn phiếu hôm nay.
   * - Nếu đã tạo đủ PXK 100% → gửi 1 dòng thông báo ngắn gọn.
   */
  private startNightlyRolloverScheduler(): void {
    if (!this.allowedChatId || !this.ordersService) return;
    if (this.rolloverTimer) clearInterval(this.rolloverTimer);

    const checkAndNotify = async () => {
      const vnNow = new Date(Date.now() + 7 * 60 * 60 * 1000);
      const hour = vnNow.getUTCHours();
      const minute = vnNow.getUTCMinutes();
      const todayIso = this.formatUtcIso(vnNow);

      if (hour === 23 && minute === 31 && this.lastRolloverNotifyDate !== todayIso) {
        this.lastRolloverNotifyDate = todayIso;
        try {
          await this.sendNightlyUnfulfilledPghSummary(todayIso);
        } catch (err: any) {
          this.logger.warn(
            `Lỗi gửi tổng kết PGH chưa tạo PXK lúc 23:31: ${err?.message || err}`,
          );
        }
      }
    };

    this.rolloverTimer = setInterval(() => {
      void checkAndNotify();
    }, 30_000);
  }

  async sendNightlyUnfulfilledPghSummary(sourceDateIso: string): Promise<void> {
    if (!this.allowedChatId || !this.ordersService) return;
    const chatId = Number(this.allowedChatId);
    const { items } = await this.ordersService.getUnfulfilledPghForDate(sourceDateIso);
    const displayDate = sourceDateIso.split('-').reverse().join('/');

    if (items.length === 0) {
      await this.sendMessage(
        chatId,
        `✅ <b>Hôm nay (${displayDate}) đã tạo đủ PXK 100%!</b>`,
      );
      return;
    }

    const [y, m, d] = sourceDateIso.split('-').map(Number);
    const tomorrowUtc = new Date(Date.UTC(y, m - 1, d + 1));
    const tomorrowDisplay = this.formatUtcDisplay(tomorrowUtc);

    const lines: string[] = [
      `🌙 <b>TỔNG KẾT CUỐI NGÀY (${displayDate})</b>`,
      `Còn <b>${items.length} PGH</b> hôm nay chưa tạo PXK:`,
      '',
    ];

    items.slice(0, 30).forEach((it, idx) => {
      lines.push(
        `${idx + 1}. <b>#${this.escapeHtml(it.code)}</b> — ${this.escapeHtml(it.locationName || it.customerName)} (${Math.round(it.totalQty).toLocaleString('vi-VN')} chai)`,
      );
    });
    if (items.length > 30) {
      lines.push(`... và ${items.length - 30} phiếu khác.`);
    }

    lines.push(
      '',
      `Bấm xác nhận để copy toàn bộ sang <b>ngày mai (${tomorrowDisplay})</b> và tự động ẩn phiếu ngày ${displayDate}:`,
    );

    const keyboard = {
      inline_keyboard: [
        [
          {
            text: `✅ Xác nhận chuyển ${items.length} PGH sang ${tomorrowDisplay}`,
            callback_data: `rollover:confirm:${sourceDateIso}`,
          },
        ],
        [
          {
            text: '❌ Giữ nguyên',
            callback_data: `rollover:cancel:${sourceDateIso}`,
          },
        ],
      ],
    };

    await this.sendMessage(chatId, lines.join('\n'), keyboard);
  }

  private async callTelegramApi<T = any>(
    method: string,
    body?: Record<string, unknown>,
  ): Promise<T | null> {
    if (!this.botToken) return null;
    try {
      const res = await fetch(`https://api.telegram.org/bot${this.botToken}/${method}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body ?? {}),
      });
      const json = (await res.json()) as { ok: boolean; result?: T; description?: string };
      if (!json.ok) {
        this.logger.warn(`Telegram API ${method} lỗi: ${json.description || 'Unknown'}`);
        return null;
      }
      return json.result ?? null;
    } catch (err: any) {
      this.logger.warn(`Không gọi được Telegram API ${method}: ${err?.message || err}`);
      return null;
    }
  }

  private async registerBotCommands(): Promise<void> {
    const commands = [
      { command: 'order', description: 'Đặt đơn AI từ tin nhắn hoặc ảnh chụp (VD: /order ...)' },
      { command: 'viettat', description: 'Xem / dạy từ viết tắt cho AI (VD: /viettat ngô = Sữa Ngô)' },
      { command: 'donhang', description: 'Tổng đơn hàng & danh sách địa điểm giao' },
      { command: 'doanhthu', description: 'Tổng doanh thu hôm nay & lũy kế tháng' },
      { command: 'sanxuat', description: 'Tổng lượng sản xuất theo từng món' },
      { command: 'mesx', description: 'Tổng số mẻ sản xuất & thực nấu ra lò' },
      { command: 'congno', description: 'Tổng công nợ khách hàng chưa thu (PXK)' },
      { command: 'choduyet', description: 'Xem danh sách chờ duyệt & bấm duyệt nhanh' },
      { command: 'duyet', description: 'Duyệt nhanh tài khoản (VD: /duyet 7 staff)' },
      { command: 'ship', description: 'Phân công giao hàng theo từng Shipper' },
      { command: 'nhapkho', description: 'Tổng chi phí nhập kho ngày & tháng' },
      { command: 'tonkho', description: 'Cảnh báo tồn kho nguyên vật liệu sắp hết' },
      { command: 'baocao', description: 'Báo cáo tổng hợp đầy đủ 4 chỉ số chính' },
      { command: 'help', description: 'Xem hướng dẫn cú pháp & mẫu câu hỏi' },
    ];
    await this.callTelegramApi('setMyCommands', { commands });
    await this.callTelegramApi('setMyCommands', {
      commands,
      scope: { type: 'all_group_chats' },
    });
    if (this.allowedChatId) {
      await this.callTelegramApi('setMyCommands', {
        commands,
        scope: { type: 'chat', chat_id: Number(this.allowedChatId) },
      });
    }
  }

  async sendMessage(
    chatId: string | number,
    text: string,
    replyMarkup?: Record<string, unknown>,
  ): Promise<boolean> {
    const result = await this.callTelegramApi('sendMessage', {
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    });
    return Boolean(result);
  }

  private buildApprovalInlineKeyboard(userId: number): Record<string, unknown> {
    return {
      inline_keyboard: [
        [
          { text: '✅ Duyệt Nhân viên', callback_data: `approve:${userId}:staff` },
          { text: '🍳 Duyệt Bếp/Kho', callback_data: `approve:${userId}:kitchen` },
        ],
        [
          { text: '👔 Duyệt Quản lý', callback_data: `approve:${userId}:manager` },
          { text: '👑 Duyệt Admin', callback_data: `approve:${userId}:admin` },
        ],
        [{ text: '❌ Từ chối', callback_data: `reject:${userId}` }],
      ],
    };
  }

  private buildRangeKeyboard(cmd: string): Record<string, unknown> {
    const row1 = [
      { text: 'Hôm nay', callback_data: `range:${cmd}:today` },
      { text: 'Ngày mai', callback_data: `range:${cmd}:tomorrow` },
      { text: 'Hôm qua', callback_data: `range:${cmd}:yesterday` },
    ];
    const row2 = [
      { text: 'Tuần này', callback_data: `range:${cmd}:this_week` },
      { text: 'Tuần trước', callback_data: `range:${cmd}:last_week` },
      { text: 'Tháng này', callback_data: `range:${cmd}:this_month` },
    ];
    if (cmd === 'congno') {
      row2.push({ text: 'Tất cả', callback_data: `range:${cmd}:all` });
    }
    return { inline_keyboard: [row1, row2] };
  }

  private async buildReportByCommand(
    cmd: string,
    target: ParsedDateTarget,
  ): Promise<string> {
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

  private getRoleLabel(role: string): string {
    if (role === 'admin') return 'Admin';
    if (role === 'manager') return 'Quản lý';
    if (role === 'kitchen') return 'Bếp / Kho';
    return 'Nhân viên';
  }

  private async pollLoop(): Promise<void> {
    // Bỏ qua các tin nhắn cũ trước khi server khởi động
    try {
      const initial = await this.callTelegramApi<TelegramUpdate[]>('getUpdates', {
        timeout: 0,
        limit: 100,
      });
      if (Array.isArray(initial) && initial.length > 0) {
        this.lastUpdateId = initial[initial.length - 1].update_id;
      }
    } catch {
      // ignore
    }

    while (this.pollingActive) {
      try {
        const updates = await this.callTelegramApi<TelegramUpdate[]>('getUpdates', {
          offset: this.lastUpdateId + 1,
          timeout: 20,
          allowed_updates: ['message', 'callback_query'],
        });

        if (Array.isArray(updates)) {
          for (const upd of updates) {
            if (upd.update_id > this.lastUpdateId) {
              this.lastUpdateId = upd.update_id;
            }
            if (upd.message?.text || upd.message?.photo?.length) {
              const incomingText = upd.message.text || upd.message.caption || '';
              const photos = upd.message.photo;
              const bestPhotoFileId =
                Array.isArray(photos) && photos.length > 0
                  ? photos[photos.length - 1].file_id
                  : undefined;
              await this.handleIncomingMessage(
                upd.message.chat.id,
                incomingText,
                bestPhotoFileId,
              );
            } else if (upd.callback_query) {
              await this.handleCallbackQuery(upd.callback_query);
            }
          }
        }
      } catch (err: any) {
        this.logger.warn(`Telegram poll lỗi: ${err?.message || err}`);
        await new Promise((r) => setTimeout(r, 3000));
      }
    }
  }

  private formatUtcIso(d: Date): string {
    const yyyy = d.getUTCFullYear();
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(d.getUTCDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  private formatUtcDisplay(d: Date): string {
    const yyyy = d.getUTCFullYear();
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(d.getUTCDate()).padStart(2, '0');
    return `${dd}/${mm}/${yyyy}`;
  }

  private parseTargetDate(text: string): ParsedDateTarget {
    const lower = text.toLowerCase();
    const now = new Date();
    // Múi giờ VN (+7)
    const vnNow = new Date(now.getTime() + 7 * 60 * 60 * 1000);
    const curY = vnNow.getUTCFullYear();
    const curM = vnNow.getUTCMonth();
    const curD = vnNow.getUTCDate();
    const todayUtc = new Date(Date.UTC(curY, curM, curD));

    let fromUtc = new Date(todayUtc.getTime());
    let toUtc = new Date(todayUtc.getTime());
    let label = 'HÔM NAY';
    let hasExplicitRange = false;

    // 1. Khoảng 2 ngày cụ thể: VD "01/11/2026 - 30/11/2026", "23/11 đến 29/11", "từ 01/11 tới 15/11"
    const allDates = Array.from(
      text.matchAll(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/g),
    );
    if (allDates.length >= 2) {
      const parsePart = (m: RegExpMatchArray) => {
        const dd = Number(m[1]);
        const mm = Number(m[2]);
        let yyyy = m[3] ? Number(m[3]) : curY;
        if (yyyy < 100) yyyy += 2000;
        if (dd >= 1 && dd <= 31 && mm >= 1 && mm <= 12) {
          return new Date(Date.UTC(yyyy, mm - 1, dd));
        }
        return null;
      };
      const d1 = parsePart(allDates[0]);
      const d2 = parsePart(allDates[1]);
      if (d1 && d2) {
        fromUtc = d1 <= d2 ? d1 : d2;
        toUtc = d1 <= d2 ? d2 : d1;
        label = 'KHOẢNG';
        hasExplicitRange = true;
      }
    } else if (allDates.length === 1) {
      const m = allDates[0];
      const dd = Number(m[1]);
      const mm = Number(m[2]);
      let yyyy = m[3] ? Number(m[3]) : curY;
      if (yyyy < 100) yyyy += 2000;
      if (dd >= 1 && dd <= 31 && mm >= 1 && mm <= 12) {
        fromUtc = new Date(Date.UTC(yyyy, mm - 1, dd));
        toUtc = new Date(fromUtc.getTime());
        label = 'NGÀY';
        hasExplicitRange = true;
      }
    } else if (lower.includes('tuần này') || lower.includes('tuan nay')) {
      const dayOfWeek = todayUtc.getUTCDay(); // 0=CN, 1=T2..6=T7
      const diffToMon = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
      fromUtc = new Date(Date.UTC(curY, curM, curD + diffToMon));
      toUtc = new Date(Date.UTC(curY, curM, curD + diffToMon + 6));
      label = 'TUẦN NÀY';
      hasExplicitRange = true;
    } else if (lower.includes('tuần trước') || lower.includes('tuan truoc')) {
      const dayOfWeek = todayUtc.getUTCDay();
      const diffToMon = (dayOfWeek === 0 ? -6 : 1 - dayOfWeek) - 7;
      fromUtc = new Date(Date.UTC(curY, curM, curD + diffToMon));
      toUtc = new Date(Date.UTC(curY, curM, curD + diffToMon + 6));
      label = 'TUẦN TRƯỚC';
      hasExplicitRange = true;
    } else if (lower.includes('tuần tới') || lower.includes('tuan toi') || lower.includes('tuần sau') || lower.includes('tuan sau')) {
      const dayOfWeek = todayUtc.getUTCDay();
      const diffToMon = (dayOfWeek === 0 ? -6 : 1 - dayOfWeek) + 7;
      fromUtc = new Date(Date.UTC(curY, curM, curD + diffToMon));
      toUtc = new Date(Date.UTC(curY, curM, curD + diffToMon + 6));
      label = 'TUẦN TỚI';
      hasExplicitRange = true;
    } else if (lower.includes('tháng này') || lower.includes('thang nay')) {
      fromUtc = new Date(Date.UTC(curY, curM, 1));
      toUtc = new Date(Date.UTC(curY, curM + 1, 0));
      label = `THÁNG ${String(curM + 1).padStart(2, '0')}/${curY}`;
      hasExplicitRange = true;
    } else if (lower.includes('tháng trước') || lower.includes('thang truoc')) {
      fromUtc = new Date(Date.UTC(curY, curM - 1, 1));
      toUtc = new Date(Date.UTC(curY, curM, 0));
      label = `THÁNG ${String(fromUtc.getUTCMonth() + 1).padStart(2, '0')}/${fromUtc.getUTCFullYear()}`;
      hasExplicitRange = true;
    } else if (/(?:tháng|thang)\s*(\d{1,2})(?:[/-](\d{2,4}))?/.test(lower)) {
      const mMatch = lower.match(/(?:tháng|thang)\s*(\d{1,2})(?:[/-](\d{2,4}))?/);
      if (mMatch) {
        const mm = Number(mMatch[1]);
        let yyyy = mMatch[2] ? Number(mMatch[2]) : curY;
        if (yyyy < 100) yyyy += 2000;
        if (mm >= 1 && mm <= 12) {
          fromUtc = new Date(Date.UTC(yyyy, mm - 1, 1));
          toUtc = new Date(Date.UTC(yyyy, mm, 0));
          label = `THÁNG ${String(mm).padStart(2, '0')}/${yyyy}`;
          hasExplicitRange = true;
        }
      }
    } else if (lower.includes('ngày mai') || lower.includes('ngay mai') || /\bmai\b/.test(lower)) {
      fromUtc = new Date(Date.UTC(curY, curM, curD + 1));
      toUtc = new Date(fromUtc.getTime());
      label = 'NGÀY MAI';
      hasExplicitRange = true;
    } else if (lower.includes('hôm qua') || lower.includes('hom qua')) {
      fromUtc = new Date(Date.UTC(curY, curM, curD - 1));
      toUtc = new Date(fromUtc.getTime());
      label = 'HÔM QUA';
      hasExplicitRange = true;
    }

    const fromIso = this.formatUtcIso(fromUtc);
    const toIso = this.formatUtcIso(toUtc);
    const fromDisplay = this.formatUtcDisplay(fromUtc);
    const toDisplay = this.formatUtcDisplay(toUtc);
    const isRange = fromIso !== toIso;

    return {
      isoDate: fromIso,
      fromIso,
      toIso,
      displayDate: isRange ? `${fromDisplay} - ${toDisplay}` : fromDisplay,
      planDateKey: isRange ? `${fromDisplay}_${toDisplay}` : fromDisplay,
      label,
      isRange,
      hasExplicitRange,
    };
  }

  private formatVnd(amount: number): string {
    return `${Math.round(amount).toLocaleString('vi-VN')} đ`;
  }

  private escapeHtml(str: string): string {
    return (str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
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
        const ordered = Number(it.qtyOrdered ?? 0);
        const returned = Number(it.qtyReturned ?? 0);
        const effectiveQty = Math.max(0, ordered - returned);
        if (effectiveQty <= 0) continue;
        const sku = it.product?.code || String(it.productId);
        const existing = prodMap.get(sku);
        if (existing) {
          existing.qty += effectiveQty;
        } else {
          prodMap.set(sku, {
            sku,
            name: it.product?.name || sku,
            unit: it.product?.unit || 'SP',
            qty: effectiveQty,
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

  async buildOrdersReport(target: ParsedDateTarget): Promise<string> {
    const { orders, pghOrders, pxkOrders } = await this.getDayOrdersData(target);

    if (orders.length === 0) {
      return `📦 <b>ĐƠN HÀNG ${target.label} (${target.displayDate})</b>\nChưa có đơn hàng nào.`;
    }

    // Gom theo địa điểm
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
        `${idx}. <b>${this.escapeHtml(loc.locationName)}</b> (${loc.codes.join(', ')}) — ${this.formatVnd(loc.total)}`,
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

    // Doanh thu tháng chứa target.isoDate
    const [yyyy, mm] = target.isoDate.split('-');
    const monthStart = new Date(`${yyyy}-${mm}-01T00:00:00.000Z`);
    const nextMonthDate = new Date(Date.UTC(Number(yyyy), Number(mm), 1));
    const monthOrders = await this.prisma.order.findMany({
      where: {
        isHidden: false,
        status: { not: 'cancelled' },
        orderDate: { gte: monthStart, lt: nextMonthDate },
      },
      select: { id: true, code: true, kind: true, parentOrderId: true, totalAmount: true, isPaid: true },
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
      `• Doanh thu hiệu lực (chống trùng PGH/PXK): <b>${this.formatVnd(effectiveRevenue)}</b>`,
      `• Doanh thu PXK (thực xuất): <b>${this.formatVnd(pxkRevenue)}</b> (${pxkOrders.length} phiếu)`,
      `• Dự kiến PGH: <b>${this.formatVnd(pghRevenue)}</b> (${pghOrders.length} phiếu)`,
      '',
      `📅 <b>LŨY KẾ THÁNG ${mm}/${yyyy}</b>`,
      `• Tổng doanh thu tháng: <b>${this.formatVnd(monthRevenue)}</b>`,
      `• Thực xuất PXK tháng: <b>${this.formatVnd(monthPxkRevenue)}</b> (Đã thu: ${this.formatVnd(monthPaidRevenue)})`,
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
        `${idx + 1}. ${this.escapeHtml(p.name)} — <b>${p.qty.toLocaleString('vi-VN')} ${this.escapeHtml(p.unit)}</b>`,
      );
    });

    return lines.join('\n');
  }

  async buildBatchReport(target: ParsedDateTarget): Promise<string> {
    const { productionItems } = await this.getDayOrdersData(target);

    // Đọc kế hoạch mẻ đã lưu trong MySQL bảng settings (nếu có)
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
      return `${idx + 1}. ${this.escapeHtml(m.name)}: <b>${batches.toLocaleString('vi-VN')} mẻ</b> (${produced.toLocaleString('vi-VN')} ${this.escapeHtml(m.unit)})`;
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
        `${idx}. <b>${this.escapeHtml(shipName)}</b> — ${info.count} phiếu (${info.locations.size} điểm): ${this.escapeHtml(Array.from(info.locations).join(', '))}`,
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
      const minD = this.formatUtcDisplay(dates[0]);
      const maxD = this.formatUtcDisplay(dates[dates.length - 1]);
      titleSuffix = minD === maxD ? ` (${minD})` : ` (${minD} - ${maxD})`;
    }

    if (unpaidPxk.length === 0) {
      return [
        `<b>CÔNG NỢ KHÁCH HÀNG (PXK)${titleSuffix}</b>`,
        `• Tổng PXK: <b>${this.formatVnd(totalAll)}</b> (${allPxk.length} phiếu)`,
        `• Đã thu: <b>${this.formatVnd(totalPaid)}</b> (${paidPxk.length} phiếu)`,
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
      `• Tổng PXK: <b>${this.formatVnd(totalAll)}</b> (${allPxk.length} phiếu)`,
      `• Đã thu: <b>${this.formatVnd(totalPaid)}</b> (${paidPxk.length} phiếu)`,
      `• Chưa thu: <b>${this.formatVnd(totalDebt)}</b> (${unpaidPxk.length} phiếu / ${sorted.length} điểm)`,
      '',
      '<b>Chi tiết điểm chưa thu:</b>',
    ];
    sorted.slice(0, 15).forEach(([loc, info], idx) => {
      lines.push(
        `${idx + 1}. <b>${this.escapeHtml(loc)}</b> (${info.count} phiếu) — <b>${this.formatVnd(info.amount)}</b>`,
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
      `• Tổng tiền nhập ngày: <b>${this.formatVnd(dayTotal)}</b>`,
      `• Lũy kế tháng ${mm}/${yyyy}: <b>${this.formatVnd(monthTotal)}</b> (${monthReceipts.size} phiếu)`,
    ];

    if (dayItems.length > 0) {
      lines.push('', '<b>Chi tiết nhập trong ngày:</b>');
      dayItems.slice(0, 12).forEach((it, idx) => {
        lines.push(
          `${idx + 1}. ${this.escapeHtml(it.material?.name || 'NVL')} — ${Number(it.qty).toLocaleString('vi-VN')} ${this.escapeHtml(it.material?.unit || '')} (${this.formatVnd(Number(it.lineTotal ?? 0))})`,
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
          `${idx + 1}. <b>${this.escapeHtml(m.name)}</b>: tồn <b>${m.stock.toLocaleString('vi-VN')}</b> / tối thiểu ${m.minStock.toLocaleString('vi-VN')} ${this.escapeHtml(m.unit)}`,
        );
      });
    }

    return lines.join('\n');
  }

  async sendPendingUsersWithButtons(chatId: number): Promise<void> {
    const pending = await this.prisma.user.findMany({
      where: { status: 'pending', isHidden: false },
      orderBy: { createdAt: 'desc' },
    });

    if (pending.length === 0) {
      await this.sendMessage(
        chatId,
        `👥 <b>TÀI KHOẢN CHỜ DUYỆT</b>\nHiện không có nhân viên mới nào đang chờ phê duyệt.`,
      );
      return;
    }

    await this.sendMessage(
      chatId,
      `⏳ <b>CÓ ${pending.length} TÀI KHOẢN GOOGLE ĐANG CHỜ DUYỆT</b>\nBấm nút bên dưới từng tài khoản để duyệt hoặc từ chối ngay:`,
    );

    for (const u of pending) {
      const card = [
        `👤 <b>#${u.id} — ${this.escapeHtml(u.fullName)}</b>`,
        `• Gmail: <code>${this.escapeHtml(u.email || u.username)}</code>`,
      ].join('\n');
      await this.sendMessage(chatId, card, this.buildApprovalInlineKeyboard(u.id));
    }
  }

  private async approveOrRejectUser(
    userId: number,
    action: 'approve' | 'reject',
    role: 'admin' | 'manager' | 'kitchen' | 'staff' = 'staff',
    actorName = 'Admin',
  ): Promise<string> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      return `⚠️ Không tìm thấy tài khoản ID #${userId}.`;
    }

    if (action === 'approve') {
      const updated = await this.prisma.user.update({
        where: { id: userId },
        data: { status: 'active', isHidden: false, role },
      });
      return `✅ <b>ĐÃ DUYỆT TÀI KHOẢN</b>\n• Họ tên: <b>${this.escapeHtml(updated.fullName)}</b>\n• Gmail: <code>${this.escapeHtml(updated.email || updated.username)}</code>\n• Quyền cấp: <b>${this.getRoleLabel(role)}</b>\n• Người duyệt: ${this.escapeHtml(actorName)}`;
    }

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { status: 'rejected', isHidden: true },
    });
    return `❌ <b>ĐÃ TỪ CHỐI TÀI KHOẢN</b>\n• Họ tên: <b>${this.escapeHtml(updated.fullName)}</b>\n• Gmail: <code>${this.escapeHtml(updated.email || updated.username)}</code>\n• Người xử lý: ${this.escapeHtml(actorName)}`;
  }

  private async handleCallbackQuery(
    cb: NonNullable<TelegramUpdate['callback_query']>,
  ): Promise<void> {
    const chatId = cb.message?.chat.id;
    if (!chatId) return;
    if (this.allowedChatId && String(chatId) !== this.allowedChatId) return;

    const data = cb.data || '';
    const actor =
      [cb.from?.first_name, cb.from?.last_name].filter(Boolean).join(' ') ||
      cb.from?.username ||
      'Admin';

    let resultMsg = '';
    let nextKeyboard: Record<string, unknown> | undefined;
    let toastText = 'Đã cập nhật!';

    if (data.startsWith('range:')) {
      const [, cmd, preset] = data.split(':');
      const presetMap: Record<string, string> = {
        today: 'hôm nay',
        tomorrow: 'ngày mai',
        yesterday: 'hôm qua',
        this_week: 'tuần này',
        last_week: 'tuần trước',
        this_month: 'tháng này',
        all: '',
      };
      const target = this.parseTargetDate(presetMap[preset] ?? '');
      if (preset === 'today') {
        target.hasExplicitRange = true;
      } else if (preset === 'all') {
        target.hasExplicitRange = false;
      }
      resultMsg = await this.buildReportByCommand(cmd, target);
      nextKeyboard = this.buildRangeKeyboard(cmd);
      toastText = `Đã chuyển sang ${preset === 'all' ? 'Tất cả' : target.displayDate}`;
    } else if (data.startsWith('approve:')) {
      const [, idStr, roleStr] = data.split(':');
      const userId = Number(idStr);
      const validRoles = ['admin', 'manager', 'kitchen', 'staff'] as const;
      const role = validRoles.includes(roleStr as any)
        ? (roleStr as (typeof validRoles)[number])
        : 'staff';
      resultMsg = await this.approveOrRejectUser(userId, 'approve', role, actor);
      toastText = 'Đã duyệt tài khoản!';
    } else if (data.startsWith('aidon:')) {
      const [, action, draftId] = data.split(':');
      if (action === 'cancel') {
        this.pendingAiOrders.delete(draftId);
        resultMsg = `❌ <b>ĐÃ HỦY ĐƠN NHÁP AI</b>\n• Người hủy: ${this.escapeHtml(actor)}`;
        toastText = 'Đã hủy đơn nháp!';
      } else if (action === 'approve') {
        if (!this.pendingAiOrders.has(draftId)) {
          // Tránh ghi đè tin nhắn thành công nếu bấm đúp hoặc đã xử lý trước đó
          toastText = 'Đơn nháp này đã được xử lý trước đó!';
        } else {
          resultMsg = await this.approveAiOrderDraft(draftId, actor);
          toastText = 'Đã duyệt & tạo phiếu giao hàng!';
        }
      }
    } else if (data.startsWith('rollover:')) {
      const [, action, sourceIso] = data.split(':');
      const dispSource = (sourceIso || '').split('-').reverse().join('/');
      if (action === 'cancel') {
        resultMsg = `ℹ️ <b>ĐÃ GIỮ NGUYÊN CÁC PGH NGÀY ${dispSource}</b>\n• Người xử lý: ${this.escapeHtml(actor)}`;
        toastText = 'Đã giữ nguyên!';
      } else if (action === 'confirm' && sourceIso && this.ordersService) {
        if (this.rolloverInProgress.has(sourceIso)) {
          toastText = 'Đang xử lý chuyển phiếu, vui lòng chờ...';
        } else {
          this.rolloverInProgress.add(sourceIso);
          try {
            const adminUser = await this.prisma.user.findFirst({
              where: { role: 'admin', isHidden: false },
              orderBy: { id: 'asc' },
              select: { id: true },
            });
            const actorUserId = adminUser?.id ?? 1;
            const res = await this.ordersService.rolloverUnfulfilledPghToNextDay(
              actorUserId,
              sourceIso,
            );
            const dispTarget = res.targetDate.split('-').reverse().join('/');
            if (res.movedCount === 0) {
              resultMsg = `✅ Không còn PGH nào của ngày <b>${dispSource}</b> chưa có PXK (có thể đã được chuyển trước đó).`;
              toastText = 'Không còn PGH nào cần chuyển!';
            } else {
              const movedLines = res.movedOrders
                .slice(0, 25)
                .map(
                  (m, i) =>
                    `${i + 1}. #${this.escapeHtml(m.oldCode)} → <b>#${this.escapeHtml(m.newCode)}</b> — ${this.escapeHtml(m.locationName)} (${Math.round(m.totalQty).toLocaleString('vi-VN')} chai)`,
                );
              if (res.movedOrders.length > 25) {
                movedLines.push(`... và ${res.movedOrders.length - 25} phiếu khác.`);
              }
              resultMsg = [
                `✅ <b>ĐÃ CHUYỂN ${res.movedCount} PGH SANG NGÀY ${dispTarget}</b>`,
                `• Đã tự động ẩn ${res.movedCount} phiếu gốc ngày ${dispSource}`,
                `• Người xác nhận: ${this.escapeHtml(actor)}`,
                '',
                ...movedLines,
              ].join('\n');
              toastText = `Đã chuyển ${res.movedCount} PGH sang ${dispTarget}!`;
            }
          } catch (err: any) {
            resultMsg = `⚠️ Lỗi khi chuyển PGH ngày ${dispSource}: ${this.escapeHtml(err?.message || 'Unknown error')}`;
            toastText = 'Có lỗi khi chuyển phiếu!';
          } finally {
            this.rolloverInProgress.delete(sourceIso);
          }
        }
      }
    } else if (data.startsWith('reject:')) {
      const [, idStr] = data.split(':');
      resultMsg = await this.approveOrRejectUser(Number(idStr), 'reject', 'staff', actor);
      toastText = 'Đã từ chối tài khoản!';
    }

    await this.callTelegramApi('answerCallbackQuery', {
      callback_query_id: cb.id,
      text: toastText,
    });

    if (resultMsg && cb.message?.message_id) {
      await this.callTelegramApi('editMessageText', {
        chat_id: chatId,
        message_id: cb.message.message_id,
        text: resultMsg,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
        reply_markup: nextKeyboard ?? { inline_keyboard: [] },
      });
    }
  }

  buildHelpMessage(): string {
    return [
      `🤖 <b>HƯỚNG DẪN CÚ PHÁP TRA CỨU VIETTHANGFOOD ERP</b>`,
      '',
      `<b>📌 Danh sách lệnh nhanh:</b>`,
      `• <code>/order [tin nhắn hoặc gửi ảnh]</code> — AI tự tách đơn &amp; bấm Duyệt tạo PGH`,
      `• <code>/viettat [từ] = [tên món/điểm]</code> — Dạy từ viết tắt cho AI nhớ vĩnh viễn`,
      `• <code>/donhang</code> — Tổng đơn hàng &amp; danh sách địa điểm giao`,
      `• <code>/doanhthu</code> — Tổng doanh thu ngày &amp; lũy kế tháng`,
      `• <code>/sanxuat</code> — Tổng lượng sản xuất theo từng món`,
      `• <code>/mesx</code> — Tổng số mẻ sản xuất &amp; thực nấu ra lò`,
      `• <code>/congno</code> — Tổng công nợ khách hàng chưa thu (PXK)`,
      `• <code>/choduyet</code> — Xem danh sách chờ duyệt &amp; bấm duyệt ngay`,
      `• <code>/duyet [ID] [role]</code> — Duyệt nhanh bằng lệnh (VD: <code>/duyet 7 staff</code>)`,
      `• <code>/ship</code> — Phân công giao hàng theo từng Shipper`,
      `• <code>/nhapkho</code> — Tổng chi phí nhập kho ngày &amp; tháng`,
      `• <code>/tonkho</code> — Cảnh báo tồn kho nguyên vật liệu sắp hết`,
      `• <code>/baocao</code> — Gộp đầy đủ cả 4 báo cáo chính`,
      `• <code>/help</code> — Hiển thị lại bảng hướng dẫn cú pháp này`,
      '',
      `<b>💬 Hoặc nhắn tự nhiên bằng tiếng Việt:</b>`,
      `• <i>"Tổng đơn hàng hôm nay có mấy đơn và địa điểm nào"</i>`,
      `• <i>"Tổng doanh thu hôm nay"</i> | <i>"Công nợ chưa thu"</i>`,
      `• <i>"Tổng lượng sản xuất hôm nay"</i> | <i>"Tổng số mẻ sản xuất ngày mai"</i>`,
      `• <i>"Hôm nay ai đi ship"</i> | <i>"Tồn kho sắp hết"</i> | <i>"Nhập kho hôm nay"</i>`,
      `• <i>"Có ai chờ duyệt không"</i>`,
      '',
      `<b>📅 Cú pháp xem theo ngày hoặc khoảng thời gian:</b>`,
      `• <b>Ngày:</b> <code>ngày mai</code>, <code>hôm qua</code>, <code>27/11/2026</code>`,
      `• <b>Tuần / Tháng:</b> <code>tuần này</code>, <code>tuần trước</code>, <code>tuần tới</code>, <code>tháng này</code>, <code>tháng trước</code>, <code>tháng 11</code>`,
      `• <b>Khoảng ngày:</b> <code>01/11/2026 - 30/11/2026</code> hoặc <code>23/11 đến 29/11</code>`,
      `  <i>(VD: <code>/congno tháng này</code>, <code>/doanhthu 01/11 - 30/11</code>, <code>/donhang tuần này</code>)</i>`,
    ].join('\n');
  }

  private async downloadTelegramPhotoAsBase64(
    fileId: string,
  ): Promise<{ base64: string; mimeType: string } | null> {
    const fileInfo = await this.callTelegramApi<{ file_path?: string }>('getFile', {
      file_id: fileId,
    });
    const filePath = fileInfo?.file_path;
    if (!filePath || !this.botToken) return null;
    try {
      const res = await fetch(
        `https://api.telegram.org/file/bot${this.botToken}/${filePath}`,
      );
      if (!res.ok) return null;
      const arrBuf = await res.arrayBuffer();
      const base64 = Buffer.from(arrBuf).toString('base64');
      const lowerPath = filePath.toLowerCase();
      const mimeType = lowerPath.endsWith('.png')
        ? 'image/png'
        : lowerPath.endsWith('.webp')
          ? 'image/webp'
          : 'image/jpeg';
      return { base64, mimeType };
    } catch (err: any) {
      this.logger.warn(`Không tải được ảnh Telegram: ${err?.message || err}`);
      return null;
    }
  }

  private async handleAiOrderFromTelegram(
    chatId: number,
    rawBodyText: string,
    photoFileId?: string,
  ): Promise<void> {
    if (!this.orderAiParser || !this.ordersService) {
      await this.sendMessage(chatId, '⚠️ Tính năng AI tách đơn chưa được khởi tạo.');
      return;
    }

    await this.sendMessage(chatId, '✨ Đang phân tích đơn hàng bằng AI...');

    let imageBase64: string | undefined;
    let mimeType: string | undefined;
    if (photoFileId) {
      const downloaded = await this.downloadTelegramPhotoAsBase64(photoFileId);
      if (downloaded) {
        imageBase64 = downloaded.base64;
        mimeType = downloaded.mimeType;
      }
    }

    try {
      const parsed = await this.orderAiParser.parseOrdersWithAi({
        text: rawBodyText || undefined,
        imageBase64,
        mimeType,
      });

      if (!parsed.orders || parsed.orders.length === 0) {
        await this.sendMessage(
          chatId,
          '⚠️ AI không tìm thấy dòng sản phẩm hợp lệ nào trong tin nhắn/ảnh vừa gửi. Vui lòng thử gửi rõ hơn!',
        );
        return;
      }

      // Dọn các nháp cũ quá 1 giờ
      const now = Date.now();
      for (const [k, v] of this.pendingAiOrders.entries()) {
        if (now - v.createdAt > 60 * 60 * 1000) this.pendingAiOrders.delete(k);
      }

      const draftId = `ai${now.toString(36)}`;
      this.pendingAiOrders.set(draftId, {
        orders: parsed.orders,
        createdAt: now,
      });

      const lines: string[] = [
        `✨ <b>XEM TRƯỚC ĐƠN AI (${parsed.orders.length} PHIẾU)</b>`,
        '',
      ];

      let validOrderCount = 0;
      parsed.orders.forEach((ord, idx) => {
        const dateDisp = ord.orderDate.split('-').reverse().join('/');
        const locTitle = ord.locationName
          ? `<b>${this.escapeHtml(ord.locationName)}</b>`
          : `⚠️ <b>Chưa rõ địa điểm</b> (${this.escapeHtml(ord.rawLocationText || 'trống')})`;
        lines.push(`<b>${idx + 1}. 📍 ${locTitle}</b> — Ngày: ${dateDisp}`);
        if (ord.regionName) {
          lines.push(`   • Khu vực giá: ${this.escapeHtml(ord.regionName)}${ord.applyVat ? ' (Có VAT)' : ''}`);
        }
        if (ord.note) {
          lines.push(`   • Ghi chú: <i>${this.escapeHtml(ord.note)}</i>`);
        }

        let validItems = 0;
        ord.items.forEach((it) => {
          if (it.productId && it.productName) {
            validItems++;
            const warnTag = it.confidence === 'needs_review' ? ' ⚠️' : '';
            lines.push(
              `   - ${this.escapeHtml(it.productName)} × <b>${it.qty}</b> (${this.formatVnd(it.unitPrice)})${warnTag}`,
            );
          } else {
            lines.push(
              `   - ⚠️ <i>${this.escapeHtml(it.rawText)} × ${it.qty} (chưa khớp danh mục)</i>`,
            );
          }
        });

        lines.push(`   💰 Tạm tính: <b>${this.formatVnd(ord.totalAmount)}</b>`);
        if (ord.warning) {
          lines.push(`   ⚠️ <i>${this.escapeHtml(ord.warning)}</i>`);
        }
        lines.push('');

        if (ord.locationId && ord.customerId && validItems > 0) {
          validOrderCount++;
        }
      });

      const keyboard = {
        inline_keyboard: [
          [
            ...(validOrderCount > 0
              ? [
                  {
                    text: `✅ Duyệt & Tạo ${validOrderCount} PGH`,
                    callback_data: `aidon:approve:${draftId}`,
                  },
                ]
              : []),
            { text: '❌ Hủy bỏ', callback_data: `aidon:cancel:${draftId}` },
          ],
        ],
      };

      if (validOrderCount === 0) {
        lines.push(
          '⚠️ <i>Chưa đủ thông tin địa điểm/món khớp danh mục để tạo tự động. Bạn có thể dạy từ viết tắt bằng <code>/viettat từ = tên món</code> hoặc dùng nút ✨ Nhập đơn AI trên Web ERP!</i>',
        );
      }

      await this.sendMessage(chatId, lines.join('\n'), keyboard);
    } catch (err: any) {
      await this.sendMessage(
        chatId,
        `❌ <b>Lỗi phân tích AI:</b> ${this.escapeHtml(err?.message || 'Không xác định')}`,
      );
    }
  }

  private async approveAiOrderDraft(draftId: string, actor: string): Promise<string> {
    const draft = this.pendingAiOrders.get(draftId);
    if (!draft) {
      return '⚠️ Đơn nháp AI đã hết hạn hoặc đã được xử lý trước đó.';
    }
    if (!this.ordersService) {
      return '⚠️ Không thể kết nối dịch vụ tạo đơn.';
    }

    this.pendingAiOrders.delete(draftId);
    const adminUser = await this.prisma.user.findFirst({
      where: { isHidden: false, status: 'active' },
      orderBy: { id: 'asc' },
      select: { id: true },
    });
    const userId = adminUser?.id ?? 1;

    const createdLines: string[] = [];
    const skippedLines: string[] = [];

    for (const ord of draft.orders) {
      const validItems = ord.items.filter((it) => it.productId && it.qty > 0);
      if (!ord.locationId || !ord.customerId || validItems.length === 0) {
        skippedLines.push(
          ord.locationName || ord.rawLocationText || 'Đơn thiếu địa điểm/sản phẩm',
        );
        continue;
      }

      try {
        const created = await this.ordersService.createOrder(
          {
            customerId: ord.customerId,
            locationId: ord.locationId,
            orderDate: ord.orderDate,
            deliveryAt: `${ord.orderDate}T08:00:00.000Z`,
            shipperName: ord.shipperName || undefined,
            note: ord.note || undefined,
            items: validItems.map((it) => ({
              productId: it.productId!,
              qtyOrdered: String(it.qty),
              unitPrice: String(it.unitPrice),
              vatRate: String(it.vatRate),
            })),
          } as any,
          userId,
        );
        createdLines.push(
          `• <b>#${created.code}</b> — ${this.escapeHtml(ord.locationName || '')} (${validItems.length} món • ${this.formatVnd(Number(created.totalAmount ?? ord.totalAmount))})`,
        );
      } catch (err: any) {
        skippedLines.push(
          `${ord.locationName || 'Đơn lỗi'}: ${err?.message || 'Lỗi tạo đơn'}`,
        );
      }
    }

    const out: string[] = [
      `✅ <b>ĐÃ DUYỆT &amp; TẠO ${createdLines.length} PHIẾU GIAO HÀNG</b>`,
      `• Người duyệt: <b>${this.escapeHtml(actor)}</b>`,
      '',
      ...createdLines,
    ];
    if (skippedLines.length > 0) {
      out.push(
        '',
        `⚠️ <b>Bỏ qua ${skippedLines.length} đơn chưa đủ thông tin:</b>`,
        ...skippedLines.map((s) => `• ${this.escapeHtml(s)}`),
      );
    }
    return out.join('\n');
  }

  private async handleAliasCommand(chatId: number, rawText: string): Promise<void> {
    if (!this.orderAiParser) return;
    const body = rawText.replace(/^\/viettat(?:@\w+)?\s*/i, '').trim();
    if (!body) {
      const detailed = await this.orderAiParser.getAliasesDetailed();
      const lines: string[] = [`📚 <b>TỪ ĐIỂN VIẾT TẮT AI (LƯU TRONG MYSQL)</b>`, ''];
      if (detailed.products.length === 0 && detailed.locations.length === 0) {
        lines.push('Chưa có từ viết tắt nào. Dạy nhanh bằng cú pháp:');
        lines.push('<code>/viettat ngô = Sữa Ngô</code>');
      } else {
        if (detailed.products.length > 0) {
          lines.push('<b>Sản phẩm:</b>');
          detailed.products.slice(0, 25).forEach((a: any) => {
            lines.push(`• <code>${this.escapeHtml(a.phrase)}</code> → <b>${this.escapeHtml(a.targetName)}</b>`);
          });
        }
        if (detailed.locations.length > 0) {
          lines.push('', '<b>Địa điểm:</b>');
          detailed.locations.slice(0, 25).forEach((a: any) => {
            lines.push(`• <code>${this.escapeHtml(a.phrase)}</code> → <b>${this.escapeHtml(a.targetName)}</b>`);
          });
        }
      }
      await this.sendMessage(chatId, lines.join('\n'));
      return;
    }

    const eqIdx = body.indexOf('=');
    if (eqIdx === -1) {
      await this.sendMessage(
        chatId,
        '⚠️ Sai cú pháp. Dùng dạng: <code>/viettat ngô = Sữa Ngô 250ml</code>',
      );
      return;
    }

    const phrase = body.slice(0, eqIdx).trim();
    const targetQuery = body.slice(eqIdx + 1).trim();
    if (!phrase || !targetQuery) {
      await this.sendMessage(
        chatId,
        '⚠️ Vui lòng nhập đầy đủ cả từ viết tắt và tên sản phẩm/địa điểm.',
      );
      return;
    }

    const matchedProd = await this.prisma.product.findFirst({
      where: {
        isHidden: false,
        OR: [
          { name: { contains: targetQuery } },
          { code: { contains: targetQuery } },
        ],
      },
      select: { id: true, name: true, code: true },
    });

    if (matchedProd) {
      await this.orderAiParser.saveAliases([
        { kind: 'product', phrase, targetId: matchedProd.id },
      ]);
      await this.sendMessage(
        chatId,
        `✅ Đã lưu từ viết tắt vào MySQL:\n<code>${this.escapeHtml(phrase)}</code> → <b>${this.escapeHtml(matchedProd.name)}</b> (${matchedProd.code})`,
      );
      return;
    }

    const matchedLoc = await this.prisma.customerLocation.findFirst({
      where: {
        isHidden: false,
        name: { contains: targetQuery },
      },
      select: { id: true, name: true },
    });

    if (matchedLoc) {
      await this.orderAiParser.saveAliases([
        { kind: 'location', phrase, targetId: matchedLoc.id },
      ]);
      await this.sendMessage(
        chatId,
        `✅ Đã lưu từ viết tắt địa điểm vào MySQL:\n<code>${this.escapeHtml(phrase)}</code> → <b>${this.escapeHtml(matchedLoc.name)}</b>`,
      );
      return;
    }

    await this.sendMessage(
      chatId,
      `⚠️ Không tìm thấy sản phẩm hoặc địa điểm nào khớp với "<b>${this.escapeHtml(targetQuery)}</b>" trong MySQL.`,
    );
  }

  private async handleIncomingMessage(
    chatId: number,
    rawText: string,
    photoFileId?: string,
  ): Promise<void> {
    // Chỉ trả lời đúng nhóm/chat đã cấu hình trong TELEGRAM_CHAT_ID (nếu có đặt)
    if (this.allowedChatId && String(chatId) !== this.allowedChatId) {
      return;
    }

    const text = rawText.trim();
    const lower = text.toLowerCase();

    // Lệnh dạy / xem từ viết tắt cho AI
    if (/^\/viettat(?:@\w+)?(?:\s|$)/i.test(text)) {
      await this.handleAliasCommand(chatId, text);
      return;
    }

    // Lệnh tạo đơn AI từ tin nhắn hoặc ảnh chụp: /order ... (hỗ trợ cả /order@BotName từ menu / trong nhóm)
    if (/^\/(?:order|datdon)(?:@\w+)?(?:\s|$)/i.test(text)) {
      const bodyText = text.replace(/^\/(?:order|datdon)(?:@\w+)?\s*/i, '').trim();
      await this.handleAiOrderFromTelegram(chatId, bodyText, photoFileId);
      return;
    }

    const target = this.parseTargetDate(text);

    if (
      lower.startsWith('/start') ||
      lower.startsWith('/help') ||
      lower === 'menu' ||
      lower.includes('hướng dẫn') ||
      lower.includes('huong dan') ||
      lower.includes('cú pháp') ||
      lower.includes('cu phap') ||
      lower.includes('trợ giúp') ||
      lower.includes('tro giup')
    ) {
      await this.sendMessage(chatId, this.buildHelpMessage());
      return;
    }

    if (
      lower.startsWith('/baocao') ||
      lower.includes('báo cáo') ||
      lower.includes('bao cao') ||
      lower.includes('tổng hợp')
    ) {
      await this.sendMessage(
        chatId,
        await this.buildFullSummaryReport(target),
        this.buildRangeKeyboard('baocao'),
      );
      return;
    }

    if (
      lower.startsWith('/choduyet') ||
      lower.includes('chờ duyệt') ||
      lower.includes('cho duyet') ||
      lower.includes('người mới')
    ) {
      await this.sendPendingUsersWithButtons(chatId);
      return;
    }

    if (lower.startsWith('/duyet') || lower.startsWith('/tuchoi')) {
      const parts = text.split(/\s+/);
      const userId = Number(parts[1]);
      if (Number.isNaN(userId) || userId <= 0) {
        await this.sendPendingUsersWithButtons(chatId);
        return;
      }
      if (lower.startsWith('/tuchoi')) {
        const msg = await this.approveOrRejectUser(userId, 'reject');
        await this.sendMessage(chatId, msg);
        return;
      }
      const rawRole = (parts[2] || 'staff').toLowerCase();
      const roleMap: Record<string, 'admin' | 'manager' | 'kitchen' | 'staff'> = {
        admin: 'admin',
        manager: 'manager',
        quanly: 'manager',
        kitchen: 'kitchen',
        bep: 'kitchen',
        kho: 'kitchen',
        staff: 'staff',
        nhanvien: 'staff',
      };
      const role = roleMap[rawRole] ?? 'staff';
      const msg = await this.approveOrRejectUser(userId, 'approve', role);
      await this.sendMessage(chatId, msg);
      return;
    }

    if (
      lower.startsWith('/congno') ||
      lower.startsWith('/cong nợ') ||
      lower.startsWith('/cong no') ||
      lower.includes('công nợ') ||
      lower.includes('cong no') ||
      lower.includes('chưa thu') ||
      lower.includes('chua thu') ||
      lower.includes('chưa trả tiền')
    ) {
      await this.sendMessage(
        chatId,
        await this.buildDebtReport(target),
        this.buildRangeKeyboard('congno'),
      );
      return;
    }

    if (
      lower.startsWith('/tonkho') ||
      lower.includes('tồn kho') ||
      lower.includes('ton kho') ||
      lower.includes('sắp hết') ||
      lower.includes('sap het')
    ) {
      await this.sendMessage(chatId, await this.buildInventoryAlertReport());
      return;
    }

    if (
      lower.startsWith('/nhapkho') ||
      lower.includes('nhập kho') ||
      lower.includes('nhap kho') ||
      lower.includes('mua hàng') ||
      lower.includes('chi phí nhập')
    ) {
      await this.sendMessage(
        chatId,
        await this.buildPurchaseReport(target),
        this.buildRangeKeyboard('nhapkho'),
      );
      return;
    }

    if (
      lower.startsWith('/ship') ||
      lower.includes('shipper') ||
      lower.includes('đi ship') ||
      lower.includes('di ship') ||
      lower.includes('ai đi giao') ||
      lower.includes('phân công giao')
    ) {
      await this.sendMessage(
        chatId,
        await this.buildShipperReport(target),
        this.buildRangeKeyboard('ship'),
      );
      return;
    }

    if (
      lower.startsWith('/mesx') ||
      lower.includes('số mẻ') ||
      lower.includes('so me') ||
      lower.includes('mẻ sản xuất') ||
      lower.includes('me san xuat') ||
      lower.includes('tổng mẻ') ||
      lower.includes('quy đổi mẻ')
    ) {
      await this.sendMessage(
        chatId,
        await this.buildBatchReport(target),
        this.buildRangeKeyboard('mesx'),
      );
      return;
    }

    if (
      lower.startsWith('/sanxuat') ||
      lower.includes('sản xuất') ||
      lower.includes('san xuat') ||
      lower.includes('tổng bếp') ||
      lower.includes('tong bep')
    ) {
      await this.sendMessage(
        chatId,
        await this.buildProductionReport(target),
        this.buildRangeKeyboard('sanxuat'),
      );
      return;
    }

    if (
      lower.startsWith('/doanhthu') ||
      lower.includes('doanh thu') ||
      lower.includes('tiền hàng')
    ) {
      await this.sendMessage(
        chatId,
        await this.buildRevenueReport(target),
        this.buildRangeKeyboard('doanhthu'),
      );
      return;
    }

    if (
      lower.startsWith('/donhang') ||
      lower.includes('đơn hàng') ||
      lower.includes('don hang') ||
      lower.includes('mấy đơn') ||
      lower.includes('may don') ||
      lower.includes('tổng đơn') ||
      lower.includes('địa điểm') ||
      lower.includes('dia diem')
    ) {
      await this.sendMessage(
        chatId,
        await this.buildOrdersReport(target),
        this.buildRangeKeyboard('donhang'),
      );
      return;
    }
  }

  async notifyNewPendingUser(user: {
    id: number;
    fullName: string;
    email?: string | null;
    username: string;
  }): Promise<void> {
    if (!this.allowedChatId || !this.botToken) return;
    const key = (user.email || user.username).toLowerCase();
    const lastSent = this.pendingNotifyCooldown.get(key) ?? 0;
    if (Date.now() - lastSent < 5 * 60 * 1000) return;
    this.pendingNotifyCooldown.set(key, Date.now());

    const nowStr = new Date().toLocaleString('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
    });
    const msg = [
      `🔔 <b>YÊU CẦU DUYỆT TÀI KHOẢN MỚI (#${user.id})</b>`,
      `Có người dùng mới vừa đăng nhập Google và đang chờ Admin cấp quyền:`,
      '',
      `• Họ tên: <b>${this.escapeHtml(user.fullName)}</b>`,
      `• Gmail: <code>${this.escapeHtml(user.email || user.username)}</code>`,
      `• Thời gian: ${nowStr}`,
      '',
      `👇 Bấm nút bên dưới để <b>duyệt cấp quyền</b> hoặc <b>từ chối</b> ngay:`,
    ].join('\n');
    await this.sendMessage(
      this.allowedChatId,
      msg,
      this.buildApprovalInlineKeyboard(user.id),
    );
  }

  async sendTestMessage(dateText?: string): Promise<{ sent: boolean; chatId: string }> {
    if (!this.allowedChatId) {
      return { sent: false, chatId: '' };
    }
    const target = this.parseTargetDate(dateText || '');
    const msg = `${this.buildHelpMessage()}\n\n${await this.buildFullSummaryReport(target)}`;
    const sent = await this.sendMessage(this.allowedChatId, msg);
    return { sent, chatId: this.allowedChatId };
  }
}
