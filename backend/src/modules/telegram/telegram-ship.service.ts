import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { TelegramReportsService } from './telegram-reports.service';
import {
  TelegramSenderInfo,
  TelegramTransport,
  TelegramWorkflowsService,
} from './telegram-workflows.service';
import {
  escapeHtml,
  formatUtcIso,
  getVnNow,
  parseTargetDate,
} from './utils/telegram-format.util';

interface ShipTelegramPhotoSize {
  file_id: string;
  width: number;
  height: number;
  file_size?: number;
}

interface ShipTelegramUpdate {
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
    photo?: ShipTelegramPhotoSize[];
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

/**
 * Bot Telegram độc lập dành riêng cho Nhóm Shipper (TELEGRAM_SHIP_BOT_TOKEN + TELEGRAM_SHIP_CHAT_ID).
 * Chạy vòng polling tách biệt hoàn toàn với TelegramService chính để không ảnh hưởng bot ERP cũ
 * và không bao giờ lộ các lệnh doanh thu / công nợ / BCTC.
 */
@Injectable()
export class TelegramShipService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TelegramShipService.name);
  private pollingActive = false;
  private lastUpdateId = 0;
  private nightlyScheduleTimer: NodeJS.Timeout | null = null;
  private lastNightlyScheduleDate = '';
  private readonly pendingMediaGroups = new Map<
    string,
    {
      chatId: number;
      fileIds: string[];
      sender?: TelegramSenderInfo;
      timer: NodeJS.Timeout;
    }
  >();

  constructor(
    private readonly workflowsService: TelegramWorkflowsService,
    private readonly reportsService: TelegramReportsService,
  ) {}

  private get ownBotToken(): string {
    return (process.env.TELEGRAM_SHIP_BOT_TOKEN ?? '').trim();
  }

  private get mainBotToken(): string {
    return (process.env.TELEGRAM_BOT_TOKEN ?? '').trim();
  }

  /** Token dùng để gọi API gửi tin / tải ảnh: ưu tiên bot riêng, nếu trống thì dùng chung bot chính */
  private get activeBotToken(): string {
    return this.ownBotToken || this.mainBotToken;
  }

  /** True khi chạy bằng 1 bot riêng khác bot chính; False khi dùng chung TELEGRAM_BOT_TOKEN */
  isDedicatedBotMode(): boolean {
    return Boolean(this.ownBotToken && this.ownBotToken !== this.mainBotToken);
  }

  getShipChatId(): string {
    return (process.env.TELEGRAM_SHIP_CHAT_ID ?? '').trim();
  }

  isShipChat(chatId: number): boolean {
    const id = this.getShipChatId();
    return Boolean(id && String(chatId) === id);
  }

  private get isPollingEnabled(): boolean {
    const own = (process.env.TELEGRAM_SHIP_POLLING_ENABLED ?? '').trim().toLowerCase();
    if (own === 'true' || own === '1') return true;
    if (own === 'false' || own === '0') return false;
    const shared = (process.env.TELEGRAM_POLLING_ENABLED ?? '').trim().toLowerCase();
    if (shared === 'true' || shared === '1') return true;
    if (shared === 'false' || shared === '0') return false;
    return (process.env.NODE_ENV ?? '').trim().toLowerCase() === 'production';
  }

  private isAllowedChat(chatId: number): boolean {
    const id = this.getShipChatId();
    if (!id) return true;
    return String(chatId) === id;
  }

  private get transport(): TelegramTransport {
    return {
      sendMessage: (chatId, text, replyMarkup) =>
        this.sendMessage(chatId, text, replyMarkup),
      downloadPhotoAsBase64: (fileId) => this.downloadPhotoAsBase64(fileId),
    };
  }

  onModuleInit(): void {
    if (!this.isDedicatedBotMode()) {
      if (this.getShipChatId() && this.mainBotToken) {
        this.logger.log(
          'Nhóm Ship đang chạy ở chế độ dùng chung TELEGRAM_BOT_TOKEN (ủy quyền xử lý độc lập qua TelegramShipService).',
        );
        if (this.isPollingEnabled) {
          this.startNightlyTomorrowOrdersScheduler();
        }
      }
      return;
    }
    if (!this.isPollingEnabled) {
      this.logger.log(
        'Đã tắt Telegram Ship Bot polling ở môi trường dev (đặt TELEGRAM_POLLING_ENABLED=true nếu muốn bật).',
      );
      return;
    }
    this.pollingActive = true;
    void this.registerBotCommands();
    void this.pollLoop();
    this.startNightlyTomorrowOrdersScheduler();
    this.logger.log('Telegram Ship Bot độc lập đã sẵn sàng lắng nghe ảnh PGH từ nhóm Ship.');
  }

  onModuleDestroy(): void {
    this.pollingActive = false;
    if (this.nightlyScheduleTimer) {
      clearInterval(this.nightlyScheduleTimer);
      this.nightlyScheduleTimer = null;
    }
    for (const grp of this.pendingMediaGroups.values()) {
      clearTimeout(grp.timer);
    }
    this.pendingMediaGroups.clear();
  }

  /**
   * Tự động gửi lịch tổng đơn hàng & danh sách điểm giao NGÀY MAI vào Nhóm Ship lúc 23:31 giờ VN
   * (cùng khung giờ tổng kết cuối ngày với Bot ERP chính).
   */
  private startNightlyTomorrowOrdersScheduler(): void {
    const shipChatId = this.getShipChatId();
    if (!shipChatId || !this.activeBotToken) return;
    if (this.nightlyScheduleTimer) clearInterval(this.nightlyScheduleTimer);

    const checkAndNotify = async () => {
      const vnNow = getVnNow();
      const hour = vnNow.getUTCHours();
      const minute = vnNow.getUTCMinutes();
      const todayIso = formatUtcIso(vnNow);

      if (hour === 23 && minute === 31 && this.lastNightlyScheduleDate !== todayIso) {
        this.lastNightlyScheduleDate = todayIso;
        try {
          await this.sendNightlyTomorrowOrdersSchedule();
        } catch (err: any) {
          this.logger.warn(
            `Lỗi gửi lịch giao hàng ngày mai cho Nhóm Ship lúc 23:31: ${err?.message || err}`,
          );
        }
      }
    };

    this.nightlyScheduleTimer = setInterval(() => {
      void checkAndNotify();
    }, 30_000);
  }

  async sendNightlyTomorrowOrdersSchedule(overrideChatId?: number): Promise<void> {
    const chatId = overrideChatId ?? (this.getShipChatId() ? Number(this.getShipChatId()) : 0);
    if (!chatId || !this.activeBotToken) return;
    const target = parseTargetDate('ngày mai');
    const report = await this.reportsService.buildShipOrdersScheduleReport(target);
    const header = `🌙 <b>THÔNG BÁO TỰ ĐỘNG 23:31 — LỊCH GIAO NGÀY MAI</b>\n\n`;
    await this.sendMessage(chatId, `${header}${report}`, this.buildShipOrdersKeyboard());
  }

  // ===========================================================================
  // TELEGRAM API & POLLING
  // ===========================================================================

  private async callTelegramApi<T = any>(
    method: string,
    body?: Record<string, unknown>,
  ): Promise<T | null> {
    const token = this.activeBotToken;
    if (!token) return null;
    try {
      const res = await fetch(
        `https://api.telegram.org/bot${token}/${method}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body ?? {}),
        },
      );
      const json = (await res.json()) as {
        ok: boolean;
        result?: T;
        description?: string;
      };
      if (!json.ok) {
        this.logger.warn(
          `Telegram Ship API ${method} lỗi: ${json.description || 'Unknown'}`,
        );
        return null;
      }
      return json.result ?? null;
    } catch (err: any) {
      this.logger.warn(
        `Không gọi được Telegram Ship API ${method}: ${err?.message || err}`,
      );
      return null;
    }
  }

  private async sendMessage(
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

  private async downloadPhotoAsBase64(
    fileId: string,
  ): Promise<{ base64: string; mimeType: string } | null> {
    const fileInfo = await this.callTelegramApi<{ file_path?: string }>('getFile', {
      file_id: fileId,
    });
    const filePath = fileInfo?.file_path;
    const token = this.activeBotToken;
    if (!filePath || !token) return null;
    try {
      const res = await fetch(
        `https://api.telegram.org/file/bot${token}/${filePath}`,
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
      this.logger.warn(`Không tải được ảnh Ship Bot: ${err?.message || err}`);
      return null;
    }
  }

  getShipBotCommands() {
    return [
      {
        command: 'donmai',
        description: 'Xem tổng đơn hàng & danh sách điểm giao ngày mai',
      },
      {
        command: 'donhang',
        description: 'Xem tổng đơn & điểm giao (VD: /donhang hôm nay, /donhang ngày mai)',
      },
      {
        command: 'mapship',
        description: 'Liên kết tài khoản Telegram với tên Shipper (VD: /mapship Doãn)',
      },
      {
        command: 'ds_ship',
        description: 'Xem danh sách Shipper đã liên kết Telegram',
      },
      {
        command: 'luongship',
        description: 'Xem số chuyến & tiền ship của bạn trong tháng',
      },
      { command: 'chatid', description: 'Xem Chat ID của nhóm hiện tại' },
      { command: 'help', description: 'Hướng dẫn gửi ảnh PGH tạo PXK cho Shipper' },
    ];
  }

  private async registerBotCommands(): Promise<void> {
    const commands = this.getShipBotCommands();
    await this.callTelegramApi('setMyCommands', { commands });
    await this.callTelegramApi('setMyCommands', {
      commands,
      scope: { type: 'all_group_chats' },
    });
  }

  /** Được TelegramService gọi khi dùng chung TELEGRAM_BOT_TOKEN cho nhóm TELEGRAM_SHIP_CHAT_ID */
  async handleForwardedMessage(
    chatId: number,
    rawText: string,
    photoFileId?: string,
    mediaGroupId?: string,
    sender?: TelegramSenderInfo,
    repliedSender?: TelegramSenderInfo,
  ): Promise<void> {
    await this.handleIncomingMessage(
      chatId,
      rawText,
      photoFileId,
      mediaGroupId,
      sender,
      repliedSender,
    );
  }

  /** Được TelegramService gọi khi dùng chung TELEGRAM_BOT_TOKEN cho callback của nhóm Ship */
  async handleForwardedCallbackQuery(
    cb: NonNullable<ShipTelegramUpdate['callback_query']>,
  ): Promise<void> {
    await this.handleCallbackQuery(cb);
  }

  private async pollLoop(): Promise<void> {
    try {
      const initial = await this.callTelegramApi<ShipTelegramUpdate[]>('getUpdates', {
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
        const updates = await this.callTelegramApi<ShipTelegramUpdate[]>('getUpdates', {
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
                  ? (
                      photos.find((p) => Math.max(p.width || 0, p.height || 0) >= 720) ??
                      photos[photos.length - 1]
                    ).file_id
                  : undefined;
              await this.handleIncomingMessage(
                upd.message.chat.id,
                incomingText,
                bestPhotoFileId,
                upd.message.media_group_id,
                upd.message.from,
                upd.message.reply_to_message?.from,
              );
            } else if (upd.callback_query) {
              await this.handleCallbackQuery(upd.callback_query);
            }
          }
        }
      } catch (err: any) {
        this.logger.warn(`Telegram Ship poll lỗi: ${err?.message || err}`);
        await new Promise((r) => setTimeout(r, 3000));
      }
    }
  }

  // ===========================================================================
  // MEDIA GROUP DEBOUNCE & SCAN
  // ===========================================================================

  private enqueueMediaGroupPhoto(
    chatId: number,
    mediaGroupId: string,
    fileId: string,
    sender?: TelegramSenderInfo,
  ): void {
    const key = `${chatId}:${mediaGroupId}`;
    const existing = this.pendingMediaGroups.get(key);
    if (existing) {
      clearTimeout(existing.timer);
      if (!existing.fileIds.includes(fileId)) {
        existing.fileIds.push(fileId);
      }
      if (!existing.sender && sender) {
        existing.sender = sender;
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
      sender,
      timer,
    });
  }

  private async flushMediaGroup(key: string): Promise<void> {
    const entry = this.pendingMediaGroups.get(key);
    if (!entry) return;
    this.pendingMediaGroups.delete(key);
    await this.scanShipPhotos(entry.chatId, entry.fileIds, entry.sender);
  }

  private async scanShipPhotos(
    chatId: number,
    fileIds: string[],
    sender?: TelegramSenderInfo,
  ): Promise<void> {
    const overrideShipper =
      await this.workflowsService.resolveTelegramSenderShipper(sender);
    const senderLabel =
      [sender?.first_name, sender?.last_name].filter(Boolean).join(' ') ||
      (sender?.username ? `@${sender.username}` : 'Admin');

    // Nếu người gửi KHÔNG được /mapship (VD: Admin tự giao / gửi ảnh hộ) -> skipShippingFee = true (tiền ship = 0 đ)
    await this.workflowsService.handlePxkScanFromTelegram(
      this.transport,
      chatId,
      fileIds,
      {
        overrideShipper,
        skipShippingFee: !overrideShipper,
        senderLabel,
        isShipGroup: true,
      },
    );
  }

  private buildShipOrdersKeyboard(): Record<string, unknown> {
    return {
      inline_keyboard: [
        [
          { text: '📅 Hôm nay', callback_data: 'shiporders:today' },
          { text: '📅 Ngày mai', callback_data: 'shiporders:tomorrow' },
        ],
      ],
    };
  }

  private buildHelpMessage(): string {
    return [
      `🚚 <b>BOT GIAO HÀNG — VIETTHANGFOOD SHIPPER</b>`,
      '',
      `1️⃣ <b>Liên kết Shipper (làm 1 lần duy nhất):</b>`,
      `• Shipper tự gõ: <code>/mapship TênShip</code> (VD: <code>/mapship Doãn</code>)`,
      `• Hoặc Admin reply tin nhắn của shipper rồi gõ <code>/mapship Doãn</code>`,
      `• Hủy liên kết: <code>/mapship huy</code>`,
      '',
      `2️⃣ <b>Gửi ảnh phiếu giao hàng để tạo PXK:</b>`,
      `• Chụp 1 hoặc nhiều ảnh phiếu giao hàng rồi <b>gửi thẳng vào nhóm</b> — bot tự quét và hiện nút <b>✅ Duyệt &amp; Tạo PXK</b>.`,
      `• <b>Shipper đã liên kết gửi ảnh:</b> tự gán tên Ship &amp; tính tiền ship tự động.`,
      `• <b>Admin (chưa liên kết ship) gửi ảnh:</b> vẫn quét &amp; tạo PXK bình thường nhưng <b>không tính vào tiền ship (0 đ)</b>.`,
      '',
      `3️⃣ <b>Xem lịch giao &amp; tra cứu nhanh:</b>`,
      `• <code>/donmai</code> — Xem tổng đơn hàng &amp; danh sách điểm giao ngày mai`,
      `• <code>/donhang hôm nay</code> | <code>/donhang ngày mai</code> | <code>/donhang 10/12/2026</code>`,
      `• <code>/luongship</code> — Xem số chuyến &amp; tiền ship tháng này của bạn`,
      `• <code>/luongship hôm nay</code> | <code>/luongship tháng trước</code> | <code>/luongship 11/2026</code>`,
      `• <code>/ds_ship</code> — Xem danh sách Shipper đã liên kết`,
    ].join('\n');
  }

  // ===========================================================================
  // MESSAGE & CALLBACK ROUTERS
  // ===========================================================================

  private async handleIncomingMessage(
    chatId: number,
    rawText: string,
    photoFileId?: string,
    mediaGroupId?: string,
    sender?: TelegramSenderInfo,
    repliedSender?: TelegramSenderInfo,
  ): Promise<void> {
    const text = rawText.trim();
    const lower = text.toLowerCase();

    if (/^\/chatid(?:@\w+)?(?:\s|$)/i.test(text)) {
      await this.sendMessage(
        chatId,
        `🆔 <b>Chat ID của nhóm Ship này:</b>\n<code>${chatId}</code>`,
      );
      return;
    }

    if (!this.isAllowedChat(chatId)) return;

    if (mediaGroupId && photoFileId) {
      this.enqueueMediaGroupPhoto(chatId, mediaGroupId, photoFileId, sender);
      return;
    }

    if (/^\/mapship(?:@\w+)?(?:\s|$)/i.test(text)) {
      await this.workflowsService.handleMapShipCommand(
        this.transport,
        chatId,
        text,
        sender,
        repliedSender,
      );
      return;
    }

    if (/^\/ds_ship(?:@\w+)?(?:\s|$)/i.test(text)) {
      await this.workflowsService.handleListMappedShippers(this.transport, chatId);
      return;
    }

    if (/^\/luongship(?:@\w+)?(?:\s|$)/i.test(text)) {
      await this.workflowsService.handleShipperSalaryCommand(
        this.transport,
        chatId,
        sender,
        text,
      );
      return;
    }

    if (/^\/donmai(?:@\w+)?(?:\s|$)/i.test(text)) {
      const target = parseTargetDate('ngày mai');
      const report = await this.reportsService.buildShipOrdersScheduleReport(target);
      await this.sendMessage(chatId, report, this.buildShipOrdersKeyboard());
      return;
    }

    if (
      /^\/donhang(?:@\w+)?(?:\s|$)/i.test(text) ||
      (!photoFileId &&
        (lower.includes('đơn ngày mai') ||
          lower.includes('don ngay mai') ||
          lower.includes('mai giao') ||
          lower.includes('điểm giao ngày mai') ||
          lower.includes('diem giao ngay mai') ||
          lower.includes('tổng đơn ngày mai') ||
          lower.includes('tong don ngay mai') ||
          lower.includes('đơn hôm nay') ||
          lower.includes('don hom nay') ||
          lower.includes('hôm nay giao') ||
          lower.includes('hom nay giao')))
    ) {
      const arg = text.replace(/^\/donhang(?:@\w+)?\s*/i, '').trim();
      const target = parseTargetDate(arg || 'ngày mai');
      const report = await this.reportsService.buildShipOrdersScheduleReport(target);
      await this.sendMessage(chatId, report, this.buildShipOrdersKeyboard());
      return;
    }

    if (lower.startsWith('/start') || lower.startsWith('/help')) {
      await this.sendMessage(chatId, this.buildHelpMessage());
      return;
    }

    if (photoFileId) {
      await this.scanShipPhotos(chatId, [photoFileId], sender);
    }
  }

  private async handleCallbackQuery(
    cb: NonNullable<ShipTelegramUpdate['callback_query']>,
  ): Promise<void> {
    const chatId = cb.message?.chat.id;
    if (!chatId || !this.isAllowedChat(chatId)) return;

    const data = cb.data || '';
    if (!data.startsWith('pxkscan:') && !data.startsWith('shiporders:')) {
      await this.callTelegramApi('answerCallbackQuery', {
        callback_query_id: cb.id,
        text: 'Thao tác không hợp lệ.',
      });
      return;
    }

    const actor =
      [cb.from?.first_name, cb.from?.last_name].filter(Boolean).join(' ') ||
      cb.from?.username ||
      'Shipper';

    let resultMsg = '';
    let toastText = 'Đã xử lý!';
    let nextKeyboard: Record<string, unknown> = { inline_keyboard: [] };

    if (data.startsWith('shiporders:')) {
      const [, preset] = data.split(':');
      const target = parseTargetDate(preset === 'today' ? 'hôm nay' : 'ngày mai');
      resultMsg = await this.reportsService.buildShipOrdersScheduleReport(target);
      nextKeyboard = this.buildShipOrdersKeyboard();
      toastText = `Đã chuyển sang ${target.displayDate}`;
    } else {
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
        reply_markup: nextKeyboard,
      });
    }
  }
}
