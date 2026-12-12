import { Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { OrdersService } from '../orders/orders.service';
import { TelegramAgentService } from './telegram-agent.service';
import { TelegramReportsService } from './telegram-reports.service';
import { TelegramShipService } from './telegram-ship.service';
import {
  TelegramSenderInfo,
  TelegramTransport,
  TelegramWorkflowsService,
} from './telegram-workflows.service';
import {
  escapeHtml,
  formatAgentReplyHtml,
  formatUtcDisplay,
  formatUtcIso,
  getVnNow,
  getVnTodayIso,
  parseTargetDate,
} from './utils/telegram-format.util';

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
    from?: TelegramSenderInfo;
    reply_to_message?: {
      from?: TelegramSenderInfo;
    };
    text?: string;
    caption?: string;
    photo?: TelegramPhotoSize[];
    media_group_id?: string;
  };
  callback_query?: {
    id: string;
    from?: TelegramSenderInfo;
    message?: {
      message_id: number;
      chat: { id: number; type: string };
      text?: string;
    };
    data?: string;
  };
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
  private readonly recentChatPhotos = new Map<string, Array<{ fileId: string; at: number }>>();
  private readonly pendingMediaGroups = new Map<
    string,
    { chatId: number; fileIds: string[]; caption: string; timer: NodeJS.Timeout }
  >();

  constructor(
    private readonly prisma: PrismaService,
    private readonly reportsService: TelegramReportsService,
    private readonly workflowsService: TelegramWorkflowsService,
    @Optional() private readonly shipService?: TelegramShipService,
    @Optional() private readonly ordersService?: OrdersService,
    @Optional() private readonly telegramAgent?: TelegramAgentService,
  ) {}

  private get transport(): TelegramTransport {
    return {
      sendMessage: (chatId, text, replyMarkup) => this.sendMessage(chatId, text, replyMarkup),
      downloadPhotoAsBase64: (fileId) => this.downloadTelegramPhotoAsBase64(fileId),
    };
  }

  private get botToken(): string {
    return (process.env.TELEGRAM_BOT_TOKEN ?? '').trim();
  }

  private get allowedChatId(): string {
    return (process.env.TELEGRAM_CHAT_ID ?? '').trim();
  }

  private get agentChatId(): string {
    return (process.env.TELEGRAM_AGENT_CHAT_ID ?? '').trim();
  }

  private isAllowedChat(chatId: number): boolean {
    const idStr = String(chatId);
    if (!this.allowedChatId && !this.agentChatId) return true;
    if (this.allowedChatId && idStr === this.allowedChatId) return true;
    if (this.agentChatId && idStr === this.agentChatId) return true;
    return false;
  }

  private isAgentChat(chatId: number): boolean {
    return Boolean(this.agentChatId && String(chatId) === this.agentChatId);
  }

  private async getDefaultAdminUserId(): Promise<number> {
    const adminUser = await this.prisma.user.findFirst({
      where: { role: 'admin', isHidden: false },
      orderBy: { id: 'asc' },
      select: { id: true },
    });
    return adminUser?.id ?? 1;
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
    for (const grp of this.pendingMediaGroups.values()) {
      clearTimeout(grp.timer);
    }
    this.pendingMediaGroups.clear();
  }

  // ===========================================================================
  // NIGHTLY PGH ROLLOVER SCHEDULER
  // ===========================================================================

  private startNightlyRolloverScheduler(): void {
    if (!this.allowedChatId || !this.ordersService) return;
    if (this.rolloverTimer) clearInterval(this.rolloverTimer);

    const checkAndNotify = async () => {
      const vnNow = getVnNow();
      const hour = vnNow.getUTCHours();
      const minute = vnNow.getUTCMinutes();
      const todayIso = formatUtcIso(vnNow);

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

  async sendNightlyUnfulfilledPghSummary(
    sourceDateIso: string,
    overrideChatId?: number,
  ): Promise<void> {
    const chatId = overrideChatId ?? (this.allowedChatId ? Number(this.allowedChatId) : 0);
    if (!chatId || !this.ordersService) return;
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
    const tomorrowDisplay = formatUtcDisplay(tomorrowUtc);

    const lines: string[] = [
      `🌙 <b>TỔNG KẾT CUỐI NGÀY (${displayDate})</b>`,
      `Còn <b>${items.length} PGH</b> hôm nay chưa tạo PXK:`,
      '',
    ];

    items.slice(0, 30).forEach((it, idx) => {
      lines.push(
        `${idx + 1}. <b>#${escapeHtml(it.code)}</b> — ${escapeHtml(it.locationName || it.customerName)} (${Math.round(it.totalQty).toLocaleString('vi-VN')} chai)`,
      );
    });
    if (items.length > 30) {
      lines.push(`... và ${items.length - 30} phiếu khác.`);
    }

    lines.push(
      '',
      `Bấm xác nhận để copy toàn bộ sang <b>ngày mai (${tomorrowDisplay})</b> và tự động ẩn phiếu ngày ${displayDate}:`,
    );

    await this.sendMessage(chatId, lines.join('\n'), {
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
    });
  }

  // ===========================================================================
  // TELEGRAM BOT API & POLLING
  // ===========================================================================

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

  private async downloadTelegramPhotoAsBase64(
    fileId: string,
  ): Promise<{ base64: string; mimeType: string } | null> {
    const fileInfo = await this.callTelegramApi<{ file_path?: string }>('getFile', {
      file_id: fileId,
    });
    const filePath = fileInfo?.file_path;
    if (!filePath || !this.botToken) return null;
    try {
      const res = await fetch(`https://api.telegram.org/file/bot${this.botToken}/${filePath}`);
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

  private async registerBotCommands(): Promise<void> {
    const commands = [
      { command: 'order', description: 'Đặt đơn AI từ tin nhắn hoặc ảnh chụp (VD: /order ...)' },
      { command: 'pxk', description: 'Quét ảnh phiếu giao hàng đối soát & tạo PXK hàng loạt' },
      { command: 'bctc', description: 'AI tự đọc số liệu & phân tích Báo cáo Tài chính tháng' },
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
      { command: 'chatid', description: 'Xem Chat ID của nhóm hiện tại' },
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
    if (this.agentChatId) {
      await this.callTelegramApi('setMyCommands', {
        commands,
        scope: { type: 'chat', chat_id: Number(this.agentChatId) },
      });
    }
    if (this.shipService && !this.shipService.isDedicatedBotMode() && this.shipService.getShipChatId()) {
      await this.callTelegramApi('setMyCommands', {
        commands: this.shipService.getShipBotCommands(),
        scope: { type: 'chat', chat_id: Number(this.shipService.getShipChatId()) },
      });
    }
  }

  private async pollLoop(): Promise<void> {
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
              // Lấy ảnh độ phân giải cao nhất Telegram gửi về (~1280px) để lưu Cloudinary sắc nét chữ viết tay
              const bestPhotoFileId =
                Array.isArray(photos) && photos.length > 0
                  ? photos[photos.length - 1].file_id
                  : undefined;
              // Nếu tin nhắn thuộc Nhóm Ship (dùng chung bot) → chuyển hẳn sang TelegramShipService xử lý tách biệt
              if (
                this.shipService &&
                !this.shipService.isDedicatedBotMode() &&
                this.shipService.isShipChat(upd.message.chat.id)
              ) {
                await this.shipService.handleForwardedMessage(
                  upd.message.chat.id,
                  incomingText,
                  bestPhotoFileId,
                  upd.message.media_group_id,
                  upd.message.from,
                  upd.message.reply_to_message?.from,
                );
                continue;
              }
              await this.handleIncomingMessage(
                upd.message.chat.id,
                incomingText,
                bestPhotoFileId,
                upd.message.media_group_id,
              );
            } else if (upd.callback_query) {
              const cbChatId = upd.callback_query.message?.chat.id;
              if (
                cbChatId &&
                this.shipService &&
                !this.shipService.isDedicatedBotMode() &&
                this.shipService.isShipChat(cbChatId)
              ) {
                await this.shipService.handleForwardedCallbackQuery(upd.callback_query);
                continue;
              }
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

  // ===========================================================================
  // KEYBOARDS & HELP
  // ===========================================================================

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

  private getRoleLabel(role: string): string {
    if (role === 'admin') return 'Admin';
    if (role === 'manager') return 'Quản lý';
    if (role === 'kitchen') return 'Bếp / Kho';
    return 'Nhân viên';
  }

  buildHelpMessage(): string {
    return [
      `🤖 <b>HƯỚNG DẪN CÚ PHÁP TRA CỨU VIETTHANGFOOD ERP</b>`,
      '',
      `<b>📌 Danh sách lệnh nhanh:</b>`,
      `• <code>/order [tin nhắn hoặc gửi ảnh]</code> — AI tự tách đơn &amp; bấm Duyệt tạo PGH`,
      `• <code>/pxk</code> — Quét ảnh phiếu giao hàng đối soát &amp; bấm Duyệt tạo PXK hàng loạt`,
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
      `• <code>/bctc [MM/YYYY]</code> — AI tự đọc số liệu &amp; phân tích Báo cáo Tài chính tháng`,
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
      `• <b>Tuần:</b> <code>tuần này</code>, <code>tuần trước</code>, <code>tuần tới</code>`,
      `• <b>Tháng:</b> <code>tháng này</code>, <code>tháng trước</code>, <code>tháng 11/2026</code>`,
      `• <b>Khoảng ngày:</b> <code>01/11/2026 - 30/11/2026</code>, <code>từ 20/11 đến 27/11</code>`,
      `• Hoặc bấm trực tiếp các nút nhanh ngay bên dưới mỗi tin nhắn báo cáo.`,
    ].join('\n');
  }

  // ===========================================================================
  // USER APPROVALS
  // ===========================================================================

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
        `👤 <b>#${u.id} — ${escapeHtml(u.fullName)}</b>`,
        `• Gmail: <code>${escapeHtml(u.email || u.username)}</code>`,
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
      return `✅ <b>ĐÃ DUYỆT TÀI KHOẢN</b>\n• Họ tên: <b>${escapeHtml(updated.fullName)}</b>\n• Gmail: <code>${escapeHtml(updated.email || updated.username)}</code>\n• Quyền cấp: <b>${this.getRoleLabel(role)}</b>\n• Người duyệt: ${escapeHtml(actorName)}`;
    }

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { status: 'rejected', isHidden: true },
    });
    return `❌ <b>ĐÃ TỪ CHỐI TÀI KHOẢN</b>\n• Họ tên: <b>${escapeHtml(updated.fullName)}</b>\n• Gmail: <code>${escapeHtml(updated.email || updated.username)}</code>\n• Người xử lý: ${escapeHtml(actorName)}`;
  }

  // ===========================================================================
  // PHOTO BUFFER & MEDIA GROUP DEBOUNCE
  // ===========================================================================

  private rememberChatPhoto(chatId: number, fileId: string): number {
    const key = String(chatId);
    const now = Date.now();
    const list = (this.recentChatPhotos.get(key) ?? []).filter(
      (item) => now - item.at < 5 * 60 * 1000,
    );
    if (!list.some((item) => item.fileId === fileId)) {
      list.push({ fileId, at: now });
    }
    if (list.length > 30) {
      list.splice(0, list.length - 30);
    }
    this.recentChatPhotos.set(key, list);
    return list.length;
  }

  private getRecentChatPhotos(chatId: number): string[] {
    const key = String(chatId);
    const now = Date.now();
    const list = (this.recentChatPhotos.get(key) ?? []).filter(
      (item) => now - item.at < 5 * 60 * 1000,
    );
    this.recentChatPhotos.set(key, list);
    return list.map((item) => item.fileId);
  }

  private popRecentChatPhotos(chatId: number): string[] {
    const ids = this.getRecentChatPhotos(chatId);
    this.recentChatPhotos.delete(String(chatId));
    return ids;
  }

  private enqueueMediaGroupPhoto(
    chatId: number,
    mediaGroupId: string,
    fileId: string,
    caption: string,
  ): void {
    const key = `${chatId}:${mediaGroupId}`;
    const existing = this.pendingMediaGroups.get(key);
    if (existing) {
      clearTimeout(existing.timer);
      if (!existing.fileIds.includes(fileId)) {
        existing.fileIds.push(fileId);
      }
      if (!existing.caption && caption.trim()) {
        existing.caption = caption.trim();
      }
      existing.timer = setTimeout(() => {
        void this.flushMediaGroup(key);
      }, 1800);
      return;
    }

    const timer = setTimeout(() => {
      void this.flushMediaGroup(key);
    }, 1800);
    this.pendingMediaGroups.set(key, {
      chatId,
      fileIds: [fileId],
      caption: caption.trim(),
      timer,
    });
  }

  private async flushMediaGroup(key: string): Promise<void> {
    const entry = this.pendingMediaGroups.get(key);
    if (!entry) return;
    this.pendingMediaGroups.delete(key);

    const { chatId, fileIds, caption } = entry;
    if (/^\/pxk(?:@\w+)?(?:\s|$)/i.test(caption)) {
      await this.workflowsService.handlePxkScanFromTelegram(this.transport, chatId, fileIds);
      return;
    }
    if (/^\/(?:order|datdon)(?:@\w+)?(?:\s|$)/i.test(caption)) {
      const bodyText = caption.replace(/^\/(?:order|datdon)(?:@\w+)?\s*/i, '').trim();
      await this.workflowsService.handleAiOrderFromTelegram(
        this.transport,
        chatId,
        bodyText,
        fileIds[0],
      );
      return;
    }

    let totalBuffered = 0;
    for (const fid of fileIds) {
      totalBuffered = this.rememberChatPhoto(chatId, fid);
    }

    if (this.isAgentChat(chatId)) {
      if (caption) {
        await this.handleAgentChatMessage(chatId, caption);
      } else {
        await this.sendMessage(
          chatId,
          `📸 Đã nhận <b>${fileIds.length} ảnh</b> (tổng ${totalBuffered} ảnh đang chờ).\nNhắn <i>"kiểm tra mấy phiếu này tạo PXK"</i> hoặc gõ <code>/pxk</code> để AI quét đối soát nhé!`,
        );
      }
    }
  }

  // ===========================================================================
  // CALLBACK QUERY ROUTER
  // ===========================================================================

  private async handleCallbackQuery(
    cb: NonNullable<TelegramUpdate['callback_query']>,
  ): Promise<void> {
    const chatId = cb.message?.chat.id;
    if (!chatId || !this.isAllowedChat(chatId)) return;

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
      const target = parseTargetDate(presetMap[preset] ?? '');
      if (preset === 'today') target.hasExplicitRange = true;
      else if (preset === 'all') target.hasExplicitRange = false;
      resultMsg = await this.reportsService.buildReportByCommand(cmd, target);
      nextKeyboard = this.buildRangeKeyboard(cmd);
      toastText = `Đã chuyển sang ${preset === 'all' ? 'Tất cả' : target.displayDate}`;
    } else if (data.startsWith('approve:')) {
      const [, idStr, roleStr] = data.split(':');
      const validRoles = ['admin', 'manager', 'kitchen', 'staff'] as const;
      const role = validRoles.includes(roleStr as any)
        ? (roleStr as (typeof validRoles)[number])
        : 'staff';
      resultMsg = await this.approveOrRejectUser(Number(idStr), 'approve', role, actor);
      toastText = 'Đã duyệt tài khoản!';
    } else if (data.startsWith('reject:')) {
      const [, idStr] = data.split(':');
      resultMsg = await this.approveOrRejectUser(Number(idStr), 'reject', 'staff', actor);
      toastText = 'Đã từ chối tài khoản!';
    } else if (data.startsWith('aidon:')) {
      const [, action, draftId] = data.split(':');
      if (action === 'cancel') {
        this.workflowsService.cancelAiOrderDraft(draftId);
        resultMsg = `❌ <b>ĐÃ HỦY ĐƠN NHÁP AI</b>\n• Người hủy: ${escapeHtml(actor)}`;
        toastText = 'Đã hủy đơn nháp!';
      } else if (action === 'approve') {
        if (!this.workflowsService.hasAiOrderDraft(draftId)) {
          toastText = 'Đơn nháp này đã được xử lý trước đó!';
        } else {
          resultMsg = await this.workflowsService.approveAiOrderDraft(draftId, actor);
          toastText = 'Đã duyệt & tạo phiếu giao hàng!';
        }
      }
    } else if (data.startsWith('rollover:')) {
      const [, action, sourceIso] = data.split(':');
      const dispSource = (sourceIso || '').split('-').reverse().join('/');
      if (action === 'cancel') {
        resultMsg = `ℹ️ <b>ĐÃ GIỮ NGUYÊN CÁC PGH NGÀY ${dispSource}</b>\n• Người xử lý: ${escapeHtml(actor)}`;
        toastText = 'Đã giữ nguyên!';
      } else if (action === 'confirm' && sourceIso && this.ordersService) {
        if (this.rolloverInProgress.has(sourceIso)) {
          toastText = 'Đang xử lý chuyển phiếu, vui lòng chờ...';
        } else {
          this.rolloverInProgress.add(sourceIso);
          try {
            const actorUserId = await this.getDefaultAdminUserId();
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
                    `${i + 1}. #${escapeHtml(m.oldCode)} → <b>#${escapeHtml(m.newCode)}</b> — ${escapeHtml(m.locationName)} (${Math.round(m.totalQty).toLocaleString('vi-VN')} chai)`,
                );
              if (res.movedOrders.length > 25) {
                movedLines.push(`... và ${res.movedOrders.length - 25} phiếu khác.`);
              }
              resultMsg = [
                `✅ <b>ĐÃ CHUYỂN ${res.movedCount} PGH SANG NGÀY ${dispTarget}</b>`,
                `• Đã tự động ẩn ${res.movedCount} phiếu gốc ngày ${dispSource}`,
                `• Người xác nhận: ${escapeHtml(actor)}`,
                '',
                ...movedLines,
              ].join('\n');
              toastText = `Đã chuyển ${res.movedCount} PGH sang ${dispTarget}!`;
            }
          } catch (err: any) {
            resultMsg = `⚠️ Lỗi khi chuyển PGH ngày ${dispSource}: ${escapeHtml(err?.message || 'Unknown error')}`;
            toastText = 'Có lỗi khi chuyển phiếu!';
          } finally {
            this.rolloverInProgress.delete(sourceIso);
          }
        }
      }
    } else if (data.startsWith('pxkscan:')) {
      const [, action, draftId] = data.split(':');
      if (action === 'cancel') {
        this.workflowsService.cancelPxkBatchDraft(draftId);
        resultMsg = `❌ <b>ĐÃ HỦY LÔ QUÉT PXK</b>\n• Người hủy: ${escapeHtml(actor)}`;
        toastText = 'Đã hủy lô PXK!';
      } else if (action === 'confirm') {
        if (
          !this.workflowsService.hasPxkBatchDraft(draftId) ||
          this.workflowsService.isPxkConfirmLocked(draftId)
        ) {
          toastText = 'Lô PXK này đã được xử lý trước đó!';
        } else {
          resultMsg = await this.workflowsService.confirmPxkBatchDraft(draftId, actor);
          toastText = 'Đã duyệt & tạo PXK!';
        }
      }
    } else if (data.startsWith('debtreceipt:')) {
      const [, action, draftId] = data.split(':');
      if (action === 'cancel') {
        this.workflowsService.cancelDebtReceiptDraft(draftId);
        resultMsg = `❌ <b>ĐÃ HỦY PHIẾU THU NHÁP</b>\n• Người hủy: ${escapeHtml(actor)}`;
        toastText = 'Đã hủy phiếu thu!';
      } else if (action === 'confirm') {
        if (
          !this.workflowsService.hasDebtReceiptDraft(draftId) ||
          this.workflowsService.isDebtReceiptLocked(draftId)
        ) {
          toastText = 'Phiếu thu này đã được duyệt trước đó!';
        } else {
          resultMsg = await this.workflowsService.confirmDebtReceiptDraft(draftId, actor);
          toastText = 'Đã duyệt & lưu phiếu thu!';
        }
      }
    } else if (data.startsWith('expensevoucher:')) {
      const [, action, draftId] = data.split(':');
      if (action === 'cancel') {
        this.workflowsService.cancelExpenseVoucherDraft(draftId);
        resultMsg = `❌ <b>ĐÃ HỦY PHIẾU CHI NHÁP</b>\n• Người hủy: ${escapeHtml(actor)}`;
        toastText = 'Đã hủy phiếu chi!';
      } else if (action === 'confirm') {
        if (
          !this.workflowsService.hasExpenseVoucherDraft(draftId) ||
          this.workflowsService.isExpenseVoucherLocked(draftId)
        ) {
          toastText = 'Phiếu chi này đã được duyệt trước đó!';
        } else {
          resultMsg = await this.workflowsService.confirmExpenseVoucherDraft(draftId, actor);
          toastText = 'Đã duyệt & lưu phiếu chi!';
        }
      }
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

  // ===========================================================================
  // AGENT & FINANCIAL REPORT HANDLERS
  // ===========================================================================

  private async handleFinancialReportCommand(chatId: number, text: string): Promise<void> {
    if (!this.telegramAgent) {
      await this.sendMessage(chatId, '⚠️ Trợ lý AI Agent chưa được khởi tạo.');
      return;
    }

    void this.callTelegramApi('sendChatAction', { chat_id: chatId, action: 'typing' });

    const arg = text.replace(/^\/(?:bctc|taichinh)(?:@\w+)?\s*/i, '').trim();
    let year: number | undefined;
    let month: number | undefined;

    if (arg) {
      const normalized = arg
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();

      const ymMatch = normalized.match(/^(\d{4})[-/](\d{1,2})$/);
      const myMatch = normalized.match(/^(\d{1,2})[-/](\d{4})$/);
      const mOnlyMatch = normalized.match(/^(?:thang\s*)?(\d{1,2})$/);

      if (ymMatch) {
        year = Number(ymMatch[1]);
        month = Number(ymMatch[2]);
      } else if (myMatch) {
        month = Number(myMatch[1]);
        year = Number(myMatch[2]);
      } else if (mOnlyMatch) {
        month = Number(mOnlyMatch[1]);
      } else if (normalized.includes('thang truoc')) {
        const vnNow = getVnNow();
        let y = vnNow.getUTCFullYear();
        let m = vnNow.getUTCMonth();
        if (m === 0) {
          m = 12;
          y -= 1;
        }
        year = y;
        month = m;
      }

      if (month !== undefined && (month < 1 || month > 12)) {
        await this.sendMessage(
          chatId,
          `⚠️ Tháng không hợp lệ. Cú pháp: <code>/bctc</code>, <code>/bctc 11/2026</code>, <code>/bctc 11</code> hoặc <code>/bctc tháng trước</code>.`,
        );
        return;
      }
    }

    try {
      const reply = await this.telegramAgent.analyzeFinancialReportDirect(year, month);
      await this.sendMessage(chatId, formatAgentReplyHtml(reply));
    } catch (err: any) {
      this.logger.error(`Lỗi /bctc: ${err?.message || err}`);
      await this.sendMessage(
        chatId,
        `⚠️ Không thể tổng hợp Báo cáo Tài chính lúc này (${escapeHtml(err?.message || 'Lỗi hệ thống')}).`,
      );
    }
  }

  private async handleAgentChatMessage(chatId: number, text: string): Promise<void> {
    if (!this.telegramAgent) {
      await this.sendMessage(chatId, '⚠️ Trợ lý AI Agent chưa được khởi tạo.');
      return;
    }

    void this.callTelegramApi('sendChatAction', { chat_id: chatId, action: 'typing' });

    const recentPhotos = this.getRecentChatPhotos(chatId);
    const result = await this.telegramAgent.handleAgentMessage(
      chatId,
      text,
      recentPhotos.length > 0,
      recentPhotos.length,
    );

    if (result.action?.type === 'create_order_draft') {
      const photos = this.popRecentChatPhotos(chatId);
      const latestPhoto = photos.length > 0 ? photos[photos.length - 1] : undefined;
      await this.workflowsService.handleAiOrderFromTelegram(
        this.transport,
        chatId,
        result.action.orderText || text,
        latestPhoto,
      );
      return;
    }

    if (result.action?.type === 'scan_pxk_photos') {
      const photos = this.popRecentChatPhotos(chatId);
      await this.workflowsService.handlePxkScanFromTelegram(this.transport, chatId, photos);
      return;
    }

    if (result.action?.type === 'preview_rollover_pgh') {
      const sourceIso = result.action.sourceDate || getVnTodayIso();
      await this.sendNightlyUnfulfilledPghSummary(sourceIso, chatId);
      return;
    }

    if (result.action?.type === 'create_debt_receipt_draft') {
      const photos = this.popRecentChatPhotos(chatId);
      const latestPhoto = photos.length > 0 ? photos[photos.length - 1] : undefined;
      await this.workflowsService.handleDebtReceiptFromTelegram(
        this.transport,
        chatId,
        result.action.debtReceipt || {},
        text,
        latestPhoto,
      );
      return;
    }

    if (result.action?.type === 'create_expense_voucher_draft') {
      const photos = this.popRecentChatPhotos(chatId);
      const latestPhoto = photos.length > 0 ? photos[photos.length - 1] : undefined;
      await this.workflowsService.handleExpenseVoucherFromTelegram(
        this.transport,
        chatId,
        result.action.expenseVouchers || [],
        text,
        latestPhoto,
      );
      return;
    }

    if (result.replyText) {
      await this.sendMessage(chatId, formatAgentReplyHtml(result.replyText));
    }
  }

  // ===========================================================================
  // INCOMING MESSAGE ROUTER
  // ===========================================================================

  private async handleIncomingMessage(
    chatId: number,
    rawText: string,
    photoFileId?: string,
    mediaGroupId?: string,
  ): Promise<void> {
    const text = rawText.trim();
    const lower = text.toLowerCase();

    if (/^\/chatid(?:@\w+)?(?:\s|$)/i.test(text)) {
      await this.sendMessage(
        chatId,
        `🆔 <b>Chat ID của cuộc trò chuyện này:</b>\n<code>${chatId}</code>`,
      );
      return;
    }

    if (!this.isAllowedChat(chatId)) return;

    if (mediaGroupId && photoFileId) {
      this.enqueueMediaGroupPhoto(chatId, mediaGroupId, photoFileId, text);
      return;
    }

    if (photoFileId && !text) {
      const count = this.rememberChatPhoto(chatId, photoFileId);
      if (this.isAgentChat(chatId)) {
        await this.sendMessage(
          chatId,
          `📸 Đã lưu ảnh (<b>${count} ảnh</b> đang chờ). Gửi thêm hoặc nhắn <i>"check PXK"</i> / <i>"lên đơn giúp anh"</i> nhé!`,
        );
      }
      return;
    }

    if (/^\/(?:bctc|taichinh)(?:@\w+)?(?:\s|$)/i.test(text)) {
      await this.handleFinancialReportCommand(chatId, text);
      return;
    }

    if (/^\/pxk(?:@\w+)?(?:\s|$)/i.test(text)) {
      const buffered = this.popRecentChatPhotos(chatId);
      const fileIds = photoFileId ? [photoFileId, ...buffered] : buffered;
      await this.workflowsService.handlePxkScanFromTelegram(this.transport, chatId, fileIds);
      return;
    }

    if (/^\/viettat(?:@\w+)?(?:\s|$)/i.test(text)) {
      await this.workflowsService.handleAliasCommand(this.transport, chatId, text);
      return;
    }

    if (/^\/(?:order|datdon)(?:@\w+)?(?:\s|$)/i.test(text)) {
      const bodyText = text.replace(/^\/(?:order|datdon)(?:@\w+)?\s*/i, '').trim();
      await this.workflowsService.handleAiOrderFromTelegram(
        this.transport,
        chatId,
        bodyText,
        photoFileId,
      );
      return;
    }

    // NHÓM 2 (TELEGRAM_AGENT_CHAT_ID): Chế độ AI Agent trò chuyện tự nhiên
    if (this.isAgentChat(chatId)) {
      if (photoFileId) this.rememberChatPhoto(chatId, photoFileId);
      if (lower.startsWith('/start') || lower.startsWith('/help')) {
        await this.sendMessage(
          chatId,
          [
            `🤖 <b>TRỢ LÝ AI AGENT — VIETTHANGFOOD ERP</b>`,
            `Anh cứ nhắn tự nhiên như nói chuyện với nhân viên, em tự tra cứu MySQL và xử lý giúp anh:`,
            '',
            `• <b>Hỏi số liệu:</b> <i>"Hôm nay có mấy đơn, doanh thu bao nhiêu?", "Tháng này ai đang nợ nhiều nhất?", "Lương ship tháng này của anh Tuấn?"</i>`,
            `• <b>Bếp &amp; Kho:</b> <i>"Ngày mai bếp cần nấu mấy mẻ?", "Có nguyên liệu nào sắp hết không?"</i>`,
            `• <b>Lên đơn PGH:</b> Nhắn thẳng nội dung đơn hoặc gửi ảnh rồi bảo <i>"Lên đơn này giúp anh"</i>`,
            `• <b>Quét ảnh tạo PXK:</b> Thả 1 loạt ảnh phiếu giao hàng rồi nhắn <i>"Kiểm tra mấy phiếu này tạo PXK"</i> (hoặc gõ <code>/pxk</code>)`,
            `• <b>Thu nợ &amp; Lập phiếu thu:</b> Gửi ảnh biên lai CK kèm tin nhắn <i>"Thu tiền GenZ Tân Khai từ 01/11 đến 15/11"</i> → bấm <b>Duyệt</b>`,
            `• <b>Tạo phiếu chi &amp; Tra cứu chi:</b> Nhắn <i>"Cọc 1.000.000 mua nồi cánh khuấy"</i> (hoặc gửi ảnh bill CK) → bấm <b>Duyệt</b>; hỏi <i>"Tháng này đã chi bao nhiêu?"</i>`,
            `• <b>Phân tích Báo cáo Tài chính:</b> Gõ <code>/bctc</code> (hoặc <code>/bctc 11/2026</code>, <code>/bctc tháng trước</code>) hoặc hỏi <i>"Phân tích báo cáo tài chính tháng này"</i>`,
            `• <b>Chuyển PGH cuối ngày:</b> <i>"Xem hôm nay còn PGH nào chưa giao chuyển sang mai"</i>`,
          ].join('\n'),
        );
        return;
      }
      if (text) {
        await this.handleAgentChatMessage(chatId, text);
      }
      return;
    }

    // NHÓM 1: Lệnh tra cứu nhanh & từ khóa tiếng Việt
    const target = parseTargetDate(text);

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
        await this.reportsService.buildFullSummaryReport(target),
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
        await this.sendMessage(chatId, await this.approveOrRejectUser(userId, 'reject'));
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
      await this.sendMessage(chatId, await this.approveOrRejectUser(userId, 'approve', role));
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
        await this.reportsService.buildDebtReport(target),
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
      await this.sendMessage(chatId, await this.reportsService.buildInventoryAlertReport());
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
        await this.reportsService.buildPurchaseReport(target),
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
        await this.reportsService.buildShipperReport(target),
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
        await this.reportsService.buildBatchReport(target),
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
        await this.reportsService.buildProductionReport(target),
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
        await this.reportsService.buildRevenueReport(target),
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
        await this.reportsService.buildOrdersReport(target),
        this.buildRangeKeyboard('donhang'),
      );
      return;
    }
  }

  // ===========================================================================
  // PUBLIC HOOKS (Auth & Controller)
  // ===========================================================================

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
      `• Họ tên: <b>${escapeHtml(user.fullName)}</b>`,
      `• Gmail: <code>${escapeHtml(user.email || user.username)}</code>`,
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
    const target = parseTargetDate(dateText || '');
    const msg = `${this.buildHelpMessage()}\n\n${await this.reportsService.buildFullSummaryReport(target)}`;
    const sent = await this.sendMessage(this.allowedChatId, msg);
    return { sent, chatId: this.allowedChatId };
  }

  /**
   * Nhận thông tin liên hệ từ website giới thiệu công khai và gửi về nhóm Telegram.
   */
  async sendShowcaseContactInquiry(payload: {
    name?: string;
    phone?: string;
    email?: string;
    topic?: string;
    message?: string;
  }): Promise<{ ok: boolean; message: string }> {
    const name = String(payload.name ?? '').trim();
    const phone = String(payload.phone ?? '').trim();
    const email = String(payload.email ?? '').trim();
    const topic = String(payload.topic ?? '').trim();
    const message = String(payload.message ?? '').trim();

    if (!phone || !message) {
      return {
        ok: false,
        message: 'Vui lòng nhập số điện thoại và nội dung liên hệ.',
      };
    }

    if (!this.allowedChatId || !this.botToken) {
      this.logger.warn('Chưa cấu hình TELEGRAM_BOT_TOKEN hoặc TELEGRAM_CHAT_ID để nhận liên hệ.');
      return {
        ok: false,
        message: 'Hệ thống Telegram chưa được cấu hình.',
      };
    }

    const nowStr = new Date().toLocaleString('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
    });

    const lines = [
      '📩 <b>LIÊN HỆ MỚI TỪ WEBSITE</b>',
      `• <b>Họ và tên:</b> ${escapeHtml(name || 'Khách hàng')}`,
      `• <b>Số điện thoại:</b> <code>${escapeHtml(phone)}</code>`,
      ...(email ? [`• <b>Email:</b> ${escapeHtml(email)}`] : []),
      ...(topic ? [`• <b>Nhu cầu:</b> ${escapeHtml(topic)}`] : []),
      `• <b>Thời gian:</b> ${nowStr}`,
      '',
      '<b>Nội dung liên hệ:</b>',
      escapeHtml(message),
    ];

    const sent = await this.sendMessage(this.allowedChatId, lines.join('\n'));
    return {
      ok: sent,
      message: sent
        ? 'Đã gửi thông tin thành công! VietThangFoods sẽ liên hệ lại sớm nhất.'
        : 'Không thể gửi tin nhắn tới Telegram lúc này.',
    };
  }
}
