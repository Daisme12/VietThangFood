import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { PrismaService } from '../../prisma/prisma.service';
import { RealtimeEventsService } from '../events/realtime-events.service';
import { OrderAiParserService, ParsedAiOrderCard } from '../orders/order-ai-parser.service';
import { OrdersService } from '../orders/orders.service';
import { TelegramService } from '../telegram/telegram.service';
import { TelegramWorkflowsService } from '../telegram/telegram-workflows.service';
import {
  QueryZaloLogsDto,
  QueryZaloSourcesDto,
  UpdateZaloSourceDto,
  UpsertZaloSourceDto,
  ZaloInboundDto,
} from './dto/zalo.dto';
import { extractSpreadsheetTextFromBuffer } from './zalo-excel.util';

interface GroupReplyBatch {
  zaloSourceId: string;
  zaloType: number;
  entries: Array<{ code: string; locationName: string }>;
  unclearCount: number;
  logIds: bigint[];
  firstAddedAt: number;
  timer: NodeJS.Timeout | null;
}

const CONTEXT_GRACE_MS = 15_000;
const CONTEXT_WINDOW_MS = 60_000;
const DUPLICATE_FILE_WINDOW_MS = 10 * 60_000;
const MAX_CONCURRENCY = 2;

@Injectable()
export class ZaloService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ZaloService.name);
  private readonly uploadsRoot = path.resolve(process.cwd(), 'uploads', 'zalo');

  // Hàng đợi xử lý nền (chống rơi tin & chống 429 khi khách gửi 10–20 ảnh cùng lúc)
  private readonly pendingLogIds: bigint[] = [];
  private activeWorkers = 0;

  // Bộ gom xác nhận 2–3 phút (tối đa 5 phút) theo từng zalo_source_id
  private readonly replyBatches = new Map<string, GroupReplyBatch>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly aiParser: OrderAiParserService,
    private readonly ordersService: OrdersService,
    private readonly telegramService: TelegramService,
    private readonly telegramWorkflows: TelegramWorkflowsService,
    private readonly realtimeEvents: RealtimeEventsService,
  ) {
    fs.mkdirSync(this.uploadsRoot, { recursive: true });
  }

  onModuleInit(): void {
    // Khôi phục các dòng Zalo còn đang queued/processing từ trước khi server restart (trong 24h gần nhất)
    setTimeout(() => {
      void this.resumePendingLogsOnStartup();
    }, 3000);
  }

  private async resumePendingLogsOnStartup(): Promise<void> {
    try {
      const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
      await this.prisma.zaloChatLog.updateMany({
        where: {
          status: 'processing',
          createdAt: { gte: since },
        },
        data: { status: 'queued' },
      });

      const pending = await this.prisma.zaloChatLog.findMany({
        where: {
          status: 'queued',
          createdAt: { gte: since },
        },
        orderBy: { createdAt: 'asc' },
        select: { id: true },
        take: 100,
      });

      if (pending.length > 0) {
        this.logger.log(`Khôi phục ${pending.length} tin Zalo đang chờ xử lý sau khi khởi động lại server.`);
        pending.forEach((row) => this.enqueueLog(row.id));
      }
    } catch (err) {
      this.logger.warn(`Không thể quét khôi phục hàng đợi Zalo khi khởi động: ${String(err)}`);
    }
  }

  onModuleDestroy(): void {
    for (const batch of this.replyBatches.values()) {
      if (batch.timer) clearTimeout(batch.timer);
    }
    this.replyBatches.clear();
  }

  verifyWebhookSecret(headerSecret?: string): void {
    const expected = (process.env.ZALO_WEBHOOK_SECRET || '').trim();
    if (!expected) return;
    if (!headerSecret || headerSecret.trim() !== expected) {
      throw new UnauthorizedException('Sai hoặc thiếu header x-zalo-secret.');
    }
  }

  private get n8nReplyWebhookUrl(): string {
    return (process.env.N8N_ZALO_REPLY_WEBHOOK_URL || '').trim();
  }

  private get telegramAgentChatId(): string {
    return (
      process.env.ZALO_TELEGRAM_CHAT_ID ||
      process.env.TELEGRAM_AGENT_CHAT_ID ||
      process.env.TELEGRAM_CHAT_ID ||
      ''
    ).trim();
  }

  private getVietnamDateStr(offsetDays = 0): string {
    const now = new Date(Date.now() + 7 * 60 * 60 * 1000 + offsetDays * 86400_000);
    const yyyy = now.getUTCFullYear();
    const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(now.getUTCDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  private inferExtension(inputType: string, fileName?: string | null): string {
    const ext = fileName ? path.extname(fileName).toLowerCase() : '';
    if (ext && /^\.[a-z0-9]{2,5}$/.test(ext)) return ext;
    if (inputType === 'pdf') return '.pdf';
    if (inputType === 'excel') return '.xlsx';
    if (inputType === 'image') return '.jpg';
    return '.bin';
  }

  private saveBackupFile(
    base64Raw: string,
    inputType: string,
    msgId: string,
    fileName?: string | null,
  ): { relativeUrl: string; absolutePath: string; fileHash: string; buffer: Buffer } | null {
    const cleanB64 = base64Raw.replace(/^data:[^;]+;base64,/, '').trim();
    if (!cleanB64) return null;

    const buffer = Buffer.from(cleanB64, 'base64');
    if (buffer.length === 0) return null;

    const fileHash = crypto.createHash('sha256').update(buffer).digest('hex');
    const now = new Date(Date.now() + 7 * 60 * 60 * 1000);
    const monthFolder = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    const targetDir = path.join(this.uploadsRoot, monthFolder);
    fs.mkdirSync(targetDir, { recursive: true });

    const ext = this.inferExtension(inputType, fileName);
    const safeMsg = msgId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || String(Date.now());
    const storedName = `${safeMsg}_${fileHash.slice(0, 8)}${ext}`;
    const absolutePath = path.join(targetDir, storedName);
    fs.writeFileSync(absolutePath, buffer);

    return {
      relativeUrl: `/api/v1/zalo/files/${monthFolder}/${storedName}`,
      absolutePath,
      fileHash,
      buffer,
    };
  }

  resolveBackupFilePath(month: string, fileName: string): string {
    if (!/^\d{4}-\d{2}$/.test(month) || !/^[a-zA-Z0-9._-]+$/.test(fileName)) {
      throw new BadRequestException('Đường dẫn file không hợp lệ.');
    }
    const fullPath = path.join(this.uploadsRoot, month, fileName);
    if (!fs.existsSync(fullPath)) {
      throw new NotFoundException('Không tìm thấy file lưu trữ.');
    }
    return fullPath;
  }

  // ============================================================================
  // 1. NHẬN TIN TỪ n8n (POST /api/v1/zalo/inbound) — TRẢ 200 OK TỨC THÌ (< 20ms)
  // ============================================================================

  /**
   * Nhận diện nhanh tin nhắn Text có phải đơn hàng hay không (0 token AI):
   * - Đã có @Bot / từ khoá đặt đơn từ n8n, HOẶC
   * - Có số + đơn vị hàng hoá (chai, thùng, hộp, lít, can, túi, gói, kg, lốc...), HOẶC
   * - Có từ 2 dòng trở lên dạng "số + tên/mã" (VD: "4 CL\n4 DT\n4 DD").
   */
  /**
   * Nhận diện tin nhắn yêu cầu sửa đơn (VD: "sửa đơn #0832 ...", "sửa 0832 thành 50 chai...", "#0832 đổi thành...")
   */
  private extractOrderCodeMention(rawText: string): string | null {
    const text = (rawText || '').trim();
    if (!text) return null;
    const hashMatch = text.match(/#\s*(\d{3,6})\b/);
    if (hashMatch) return hashMatch[1];
    const wordMatch = text.match(/\b(?:đơn|don|mã|ma|phiếu|phieu)\s*#?\s*(\d{3,6})\b/i);
    if (wordMatch) return wordMatch[1];
    return null;
  }

  private looksLikeEditOrderIntent(rawText: string): boolean {
    const text = (rawText || '').trim();
    if (!text) return false;
    return /\b(sửa\s*đơn|sua\s*don|sửa\s*lại|sua\s*lai|đổi\s*đơn|doi\s*don|cập\s*nhật\s*đơn|cap\s*nhat\s*don|chỉnh\s*đơn|chinh\s*don|sửa\s*thành|sua\s*thanh|đổi\s*thành|doi\s*thanh|sửa\s*#|sua\s*#|sửa\s+\d{3,6}|sua\s+\d{3,6}|huỷ\s*đơn|hủy\s*đơn|huy\s*don|bỏ\s*đơn|bo\s*don)\b/i.test(
      text,
    );
  }

  private looksLikeTextOrder(rawText: string): boolean {
    const text = (rawText || '').trim();
    if (!text) return false;
    if (this.looksLikeEditOrderIntent(text) || this.extractOrderCodeMention(text)) {
      return true;
    }
    if (/\b\d+\s*(chai|thùng|thung|hộp|hop|lít|lit|l\b|can|túi|tui|gói|goi|kg|lốc|loc|cốc|coc|ly|bình|binh|bịch|bich|túi|cái|cai|hũ|hu)\b/i.test(text)) {
      return true;
    }
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const qtyLineCount = lines.filter(
      (l) => /^\s*[-•*+]?\s*\d{1,4}\s+[a-zA-ZÀ-ỹ]{2,}/.test(l) || /[a-zA-ZÀ-ỹ]{2,}.*[:x×\s-]+\d{1,4}\s*$/i.test(l),
    ).length;
    return qtyLineCount >= 2;
  }

  async handleInbound(dto: ZaloInboundDto) {
    const msgId = dto.msg_id.trim();
    const zaloSourceId = dto.zalo_source_id.trim();
    const chatType = dto.chat_type === 'personal' || dto.zalo_type === 0 ? 'personal' : 'group';
    const inputType = dto.input_type || 'text';
    const rawContent = (dto.raw_content || '').trim();
    const senderId = (dto.sender_id || '').trim();
    const senderName = (dto.sender_name || 'Khách hàng').trim();
    const isExplicitOrder =
      Boolean(dto.is_explicit_order) ||
      (inputType === 'text' && this.looksLikeTextOrder(rawContent));

    // 1. Chống trùng theo msg_id (nếu Zalo kéo bù lại tin cũ)
    const existed = await this.prisma.zaloChatLog.findUnique({ where: { msgId } });
    if (existed) {
      return {
        ok: true,
        duplicate: true,
        status: existed.status,
        should_reply: false,
      };
    }

    // 2. Tra cứu cấu hình nguồn Zalo (nếu chưa có → tự lưu vào danh sách Chờ gán)
    let source = await this.prisma.zaloSource.findUnique({
      where: { zaloSourceId },
      include: { customer: true, location: true },
    });

    if (!source) {
      source = await this.prisma.zaloSource.create({
        data: {
          zaloSourceId,
          sourceName: dto.source_name?.trim() || (chatType === 'personal' ? senderName : `Nhóm ${zaloSourceId.slice(-6)}`),
          chatType,
          groupType: 'unassigned',
          isActive: true,
        },
        include: { customer: true, location: true },
      });

      this.logger.log(`Phát hiện nguồn Zalo mới chưa gán: ${zaloSourceId} (${source.sourceName}) → vẫn xử lý đơn bình thường với toàn bộ danh mục.`);
    } else if (
      dto.source_name?.trim() &&
      /^Nhóm \d{6}$/.test(source.sourceName) &&
      dto.source_name.trim() !== source.sourceName
    ) {
      // Nếu nguồn đang mang tên tạm "Nhóm xxxxxx" và n8n gửi lên tên nhóm Zalo thật → tự động cập nhật
      source = await this.prisma.zaloSource.update({
        where: { id: source.id },
        data: { sourceName: dto.source_name.trim() },
        include: { customer: true, location: true },
      });
    }

    if (
      !source.isActive ||
      (source.groupType !== 'customer_order' && source.groupType !== 'unassigned')
    ) {
      return {
        ok: true,
        status: 'ignored_source',
        should_reply: false,
      };
    }

    // 3. Lưu bản sao file gốc (nếu là ảnh / PDF / Excel) & kiểm tra trùng file_hash trong 10 phút
    let fileBackupUrl: string | null = dto.file_url?.trim() || null;
    let fileHash: string | null = null;

    if (dto.file_base64 && inputType !== 'text') {
      const saved = this.saveBackupFile(dto.file_base64, inputType, msgId, dto.file_name);
      if (saved) {
        fileBackupUrl = saved.relativeUrl;
        fileHash = saved.fileHash;

        const duplicateFile = await this.prisma.zaloChatLog.findFirst({
          where: {
            zaloSourceId,
            fileHash,
            createdAt: { gte: new Date(Date.now() - DUPLICATE_FILE_WINDOW_MS) },
            status: { notIn: ['error', 'duplicate'] },
          },
          select: { id: true, erpOrderCode: true },
        });

        if (duplicateFile) {
          await this.prisma.zaloChatLog.create({
            data: {
              msgId,
              zaloSourceId,
              sourceName: source.sourceName,
              chatType,
              senderId,
              senderName,
              inputType,
              isExplicitOrder,
              rawContent,
              fileName: dto.file_name || null,
              fileBackupUrl,
              fileHash,
              status: 'duplicate',
              errorMessage: `Trùng file vừa gửi gần đây (log #${duplicateFile.id.toString()})`,
            },
          });
          return { ok: true, duplicate: true, status: 'duplicate', should_reply: false };
        }
      }
    }

    // 4. Text thường không có từ khoá đặt đơn → lưu làm ngữ cảnh địa điểm (0 token AI!)
    if (inputType === 'text' && !isExplicitOrder) {
      await this.prisma.zaloChatLog.create({
        data: {
          msgId,
          zaloSourceId,
          sourceName: source.sourceName,
          chatType,
          senderId,
          senderName,
          inputType,
          isExplicitOrder: false,
          rawContent,
          status: 'context_only',
        },
      });
      return {
        ok: true,
        status: 'context_only',
        should_reply: false,
      };
    }

    // 5. Lưu log trạng thái queued & đẩy vào hàng đợi xử lý nền
    const log = await this.prisma.zaloChatLog.create({
      data: {
        msgId,
        zaloSourceId,
        sourceName: source.sourceName,
        chatType,
        senderId,
        senderName,
        inputType,
        isExplicitOrder,
        rawContent,
        fileName: dto.file_name || null,
        fileBackupUrl,
        fileHash,
        status: 'queued',
      },
    });

    // Nếu là ảnh không có caption và nhóm chưa gắn cố định 1 cơ sở → chờ 15s để bắt text địa điểm gửi ngay sau ảnh
    const shouldDelayForContext =
      inputType === 'image' && !rawContent && !source.locationId;

    if (shouldDelayForContext) {
      setTimeout(() => this.enqueueLog(log.id), CONTEXT_GRACE_MS);
    } else {
      this.enqueueLog(log.id);
    }

    return {
      ok: true,
      queued: true,
      log_id: log.id.toString(),
      status: 'queued',
      should_reply: false,
    };
  }

  // ============================================================================
  // 2. HÀNG ĐỢI XỬ LÝ NỀN (QUEUE WORKER) — ĐỌC 4 ĐỊNH DẠNG + GHÉP NGỮ CẢNH ±60s
  // ============================================================================

  private enqueueLog(logId: bigint): void {
    this.pendingLogIds.push(logId);
    void this.drainQueue();
  }

  private async drainQueue(): Promise<void> {
    while (this.activeWorkers < MAX_CONCURRENCY && this.pendingLogIds.length > 0) {
      const nextId = this.pendingLogIds.shift();
      if (!nextId) break;
      this.activeWorkers += 1;
      void this.processSingleLog(nextId)
        .catch((err) => {
          this.logger.error(`Lỗi xử lý Zalo log #${nextId.toString()}:`, err);
        })
        .finally(() => {
          this.activeWorkers -= 1;
          void this.drainQueue();
        });
    }
  }

  private async getRecentContextTexts(
    zaloSourceId: string,
    senderId: string,
    anchorTime: Date,
  ): Promise<string[]> {
    const from = new Date(anchorTime.getTime() - CONTEXT_WINDOW_MS);
    const to = new Date(anchorTime.getTime() + CONTEXT_WINDOW_MS);
    const rows = await this.prisma.zaloChatLog.findMany({
      where: {
        zaloSourceId,
        ...(senderId ? { senderId } : {}),
        inputType: 'text',
        status: 'context_only',
        createdAt: { gte: from, lte: to },
      },
      orderBy: { createdAt: 'asc' },
      take: 6,
      select: { rawContent: true },
    });
    return rows.map((r) => r.rawContent.trim()).filter(Boolean);
  }

  private readLocalBackupBuffer(backupUrl: string | null): Buffer | null {
    if (!backupUrl || !backupUrl.startsWith('/api/v1/zalo/files/')) return null;
    const parts = backupUrl.replace('/api/v1/zalo/files/', '').split('/');
    if (parts.length !== 2) return null;
    try {
      const fullPath = this.resolveBackupFilePath(parts[0], parts[1]);
      return fs.readFileSync(fullPath);
    } catch {
      return null;
    }
  }

  private async processSingleLog(logId: bigint): Promise<void> {
    const log = await this.prisma.zaloChatLog.findUnique({ where: { id: logId } });
    if (!log || log.status !== 'queued') return;

    await this.prisma.zaloChatLog.update({
      where: { id: logId },
      data: { status: 'processing' },
    });

    const source = await this.prisma.zaloSource.findUnique({
      where: { zaloSourceId: log.zaloSourceId },
      include: { customer: true, location: true },
    });

    if (
      !source ||
      !source.isActive ||
      (source.groupType !== 'customer_order' && source.groupType !== 'unassigned')
    ) {
      await this.prisma.zaloChatLog.update({
        where: { id: logId },
        data: { status: 'ignored_source' },
      });
      return;
    }

    try {
      const recentTexts = await this.getRecentContextTexts(
        log.zaloSourceId,
        log.senderId,
        log.createdAt,
      );

      let promptText = log.rawContent || '';
      if (recentTexts.length > 0) {
        const ctxNote = `Ngữ cảnh tin nhắn gần đây của ${log.senderName} (chỉ dùng xác định tên cơ sở/địa điểm nếu trong tin nhắn/ảnh hiện tại không ghi rõ): ${recentTexts.join(' | ')}`;
        promptText = promptText ? `${promptText}\n${ctxNote}` : ctxNote;
      }

      let imageBase64: string | undefined;
      let mimeType: string | undefined;

      if (log.inputType === 'image' || log.inputType === 'pdf' || log.inputType === 'excel') {
        const buf = this.readLocalBackupBuffer(log.fileBackupUrl);
        if (!buf) {
          throw new Error('Không đọc được file lưu trữ từ Zalo.');
        }

        if (log.inputType === 'excel') {
          const tableText = extractSpreadsheetTextFromBuffer(buf, log.fileName);
          if (!tableText) {
            throw new Error('Không trích xuất được nội dung từ file Excel (vui lòng gửi định dạng .xlsx hoặc .csv).');
          }
          promptText = [promptText, `Nội dung file Excel (${log.fileName || 'don_hang.xlsx'}):\n${tableText}`]
            .filter(Boolean)
            .join('\n\n');
        } else if (log.inputType === 'pdf') {
          imageBase64 = buf.toString('base64');
          mimeType = 'application/pdf';
        } else {
          imageBase64 = buf.toString('base64');
          const ext = path.extname(log.fileName || '').toLowerCase();
          mimeType = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
        }
      }

      const isEditIntent =
        this.looksLikeEditOrderIntent(promptText) ||
        Boolean(this.extractOrderCodeMention(promptText));
      const mentionedCode = this.extractOrderCodeMention(promptText);

      // Nếu khách nhắn sửa / huỷ đơn → không tự ghi đè & không tạo trùng, đẩy thẳng sang Telegram nhờ Admin sửa!
      if (isEditIntent) {
        await this.forwardOrderEditToTelegram({
          logId,
          log,
          source,
          mentionedCode,
        });
        return;
      }

      const isReturnExchange =
        /\b(trả\s*hàng|tra\s*hang|đổi\s*trả|doi\s*tra|hoàn\s*hàng|hoan\s*hang|đổi\s*hàng|doi\s*hang)\b/i.test(
          promptText,
        );

      // Gọi OrderAiParserService (đã tự động lọc theo customer_products & customer_locations của customerId!)
      const parsed = await this.aiParser.parseOrdersWithAi({
        text: promptText || undefined,
        imageBase64,
        mimeType,
        customerId: source.customerId ?? undefined,
        defaultLocationId: source.locationId ?? undefined,
        orderDate: this.getVietnamDateStr(0),
        isReturnExchange,
      });

      const validCards = (parsed.orders || []).filter(
        (c) => Array.isArray(c.items) && c.items.length > 0,
      );

      // Nếu không có món nào → khả năng là ảnh chat thường / meme → bỏ qua im lặng
      if (validCards.length === 0) {
        await this.prisma.zaloChatLog.update({
          where: { id: logId },
          data: {
            status: 'ignored_non_order',
            aiParsedJson: JSON.stringify(parsed),
          },
        });
        return;
      }

      const systemUserId = await this.resolveSystemUserId();
      const createdCodes: string[] = [];
      const createdEntries: Array<{ code: string; locationName: string }> = [];
      let firstOrderId: bigint | null = null;
      let unclearCards = 0;

      for (const card of validCards) {
        const created = await this.tryCreateDraftOrderFromCard(
          card,
          source.customerId,
          source.locationId,
          log.senderName,
          systemUserId,
        );
        if (created) {
          if (!firstOrderId) firstOrderId = BigInt(created.id);
          createdCodes.push(created.code);
          createdEntries.push({ code: created.code, locationName: created.locationName });
          await this.notifyTelegramDraftCreated(source.sourceName, log.senderName, created, card);
        } else {
          unclearCards += 1;
          await this.notifyTelegramNeedsReview(source.sourceName, log.senderName, card, log.fileBackupUrl);
        }
      }

      await this.prisma.zaloChatLog.update({
        where: { id: logId },
        data: {
          status: createdCodes.length > 0 ? 'draft_created' : 'error',
          aiParsedJson: JSON.stringify(parsed),
          locationResolved: createdEntries.map((e) => e.locationName).join(', ') || null,
          erpOrderId: firstOrderId,
          erpOrderCode: createdCodes.join(', ') || null,
          errorMessage:
            unclearCards > 0
              ? `Có ${unclearCards} đơn chưa khớp đủ cơ sở/sản phẩm, đã báo Telegram.`
              : null,
        },
      });

      this.realtimeEvents.emitChange({
        module: 'orders',
        method: 'POST',
        path: '/api/v1/zalo/inbound',
        message:
          createdCodes.length > 0
            ? `Đơn mới từ Zalo #${createdCodes.join(', #')}`
            : 'Cập nhật lịch sử Zalo',
      });

      if (source.autoReplyZalo && (createdEntries.length > 0 || unclearCards > 0)) {
        this.recordGroupReplyBatch(source, createdEntries, unclearCards, logId);
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      this.logger.error(`Lỗi AI/tạo đơn Zalo log #${logId.toString()}: ${errMsg}`);
      await this.prisma.zaloChatLog.update({
        where: { id: logId },
        data: {
          status: 'error',
          errorMessage: errMsg,
        },
      });
      await this.sendTelegramAlert(
        `⚠️ <b>Lỗi đọc đơn từ Zalo</b>\n• Nguồn: ${source.sourceName}\n• Người gửi: ${log.senderName}\n• Lỗi: ${errMsg}`,
      );
    }
  }

  private async forwardOrderEditToTelegram(params: {
    logId: bigint;
    log: { zaloSourceId: string; senderName: string; rawContent: string; fileBackupUrl: string | null };
    source: {
      zaloSourceId: string;
      sourceName: string;
      customerId: number | null;
    };
    mentionedCode: string | null;
  }): Promise<void> {
    const { logId, log, source, mentionedCode } = params;

    let targetOrder = mentionedCode
      ? await this.prisma.order.findFirst({
          where: {
            code: mentionedCode,
            isHidden: false,
            ...(source.customerId ? { customerId: source.customerId } : {}),
          },
          include: { location: true },
          orderBy: { id: 'desc' },
        })
      : null;

    if (!targetOrder) {
      const recentLog = await this.prisma.zaloChatLog.findFirst({
        where: {
          zaloSourceId: source.zaloSourceId,
          erpOrderId: { not: null },
          createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
        },
        orderBy: { createdAt: 'desc' },
        select: { erpOrderId: true },
      });
      if (recentLog?.erpOrderId) {
        targetOrder = await this.prisma.order.findFirst({
          where: { id: recentLog.erpOrderId, isHidden: false },
          include: { location: true },
        });
      }
    }

    const locName = targetOrder?.location?.name || null;
    const orderTag = targetOrder ? `#${targetOrder.code}${locName ? ` (${locName})` : ''}` : '(chưa rõ mã đơn)';

    await this.prisma.zaloChatLog.update({
      where: { id: logId },
      data: {
        status: 'edit_request',
        erpOrderId: targetOrder?.id ?? null,
        erpOrderCode: targetOrder?.code ?? mentionedCode ?? null,
        locationResolved: locName,
        errorMessage: 'Đã chuyển yêu cầu sửa/huỷ đơn sang Telegram cho Admin xử lý.',
      },
    });

    this.realtimeEvents.emitChange({
      module: 'zalo',
      method: 'POST',
      path: '/api/v1/zalo/inbound',
      message: `Yêu cầu sửa/huỷ đơn từ Zalo ${orderTag}`,
    });

    await this.sendTelegramAlert(
      `✏️ <b>KHÁCH NHẮN SỬA / HUỶ ĐƠN TỪ ZALO (NHỜ ADMIN SỬA)</b>\n` +
        `• Nhóm: ${source.sourceName} (${log.senderName})\n` +
        `• Đơn liên quan: <b>${orderTag}</b>\n` +
        `• Nội dung khách nhắn:\n<i>${log.rawContent || '(gửi kèm file/ảnh)'}</i>` +
        (log.fileBackupUrl ? `\n• File đính kèm: ${log.fileBackupUrl}` : '') +
        `\n\n👉 Vào mục <b>DUYỆT ĐƠN ZALO</b> trên web để chỉnh sửa trực tiếp!`,
    );
  }

  private async resolveSystemUserId(): Promise<number> {
    const admin = await this.prisma.user.findFirst({
      where: { role: 'admin', isHidden: false },
      select: { id: true },
      orderBy: { id: 'asc' },
    });
    if (admin) return admin.id;
    const anyUser = await this.prisma.user.findFirst({
      select: { id: true },
      orderBy: { id: 'asc' },
    });
    return anyUser?.id ?? 1;
  }

  private async tryCreateDraftOrderFromCard(
    card: ParsedAiOrderCard,
    fallbackCustomerId: number | null,
    fallbackLocationId: number | null,
    senderName: string,
    userId: number,
  ): Promise<{
    id: string;
    code: string;
    locationId: number;
    locationName: string;
    orderDate: string;
    itemCount: number;
  } | null> {
    const customerId = card.customerId || fallbackCustomerId;
    const locationId = card.locationId || fallbackLocationId;
    const validItems = card.items.filter(
      (it) => it.productId && (it.qty > 0 || it.returnedQty > 0),
    );

    if (!customerId || !locationId || validItems.length === 0) {
      return null;
    }

    // Luôn lấy ngày hôm nay (giờ VN) khi nhận đơn Zalo — bỏ qua ngày khách nhắn/ghi trong ảnh hoặc file
    const orderDate = this.getVietnamDateStr(0);

    const created = await this.ordersService.createOrder(
      {
        customerId,
        locationId,
        orderDate,
        deliveryAt: `${orderDate}T08:00:00+07:00`,
        shipperName: card.shipperName || undefined,
        note: `[Zalo - ${senderName}] ${card.note || ''}`.trim(),
        items: validItems.map((it) => {
          // Đảm bảo đúng quy tắc đổi trả giống Telegram: số lượng giao luôn >= số lượng trả (nếu đổi 1-1 thì giao = trả)
          const safeQtyOrdered = Math.max(it.qty, it.returnedQty);
          return {
            productId: it.productId as number,
            qtyOrdered: String(safeQtyOrdered),
            qtyReturned: it.returnedQty > 0 ? String(it.returnedQty) : undefined,
            unitPrice: it.unitPrice > 0 ? String(it.unitPrice) : undefined,
            vatRate: String(it.vatRate ?? 0),
          };
        }),
      },
      userId,
    );

    return {
      id: created.id,
      code: created.code,
      locationId,
      locationName: card.locationName || card.rawLocationText || `Cơ sở #${locationId}`,
      orderDate,
      itemCount: validItems.length,
    };
  }

  private async notifyTelegramDraftCreated(
    sourceName: string,
    senderName: string,
    created: {
      id: string;
      code: string;
      locationId: number;
      locationName: string;
      orderDate: string;
      itemCount: number;
    },
    card: ParsedAiOrderCard,
  ): Promise<void> {
    // Kiểm tra địa điểm này đã có đơn khác trong ngày hôm nay hoặc đơn Zalo đang chờ duyệt chưa
    // (không tính các đơn tạo tay cũ từ những ngày trước còn ở trạng thái pending)
    const duplicateOrders = await this.prisma.order.findMany({
      where: {
        locationId: created.locationId,
        id: { not: BigInt(created.id) },
        isHidden: false,
        kind: 'pgh',
        status: { not: 'cancelled' },
        OR: [
          { orderDate: new Date(created.orderDate) },
          {
            status: { in: ['pending', 'draft'] },
            note: { startsWith: '[Zalo' },
          },
        ],
      },
      select: { code: true },
      orderBy: { id: 'desc' },
      take: 10,
    });

    const hasDuplicate = duplicateOrders.length > 0;
    const dupCodes = duplicateOrders.map((o) => `#${o.code}`).join(', ');

    const header = hasDuplicate
      ? `🔴🚨 <b><u>CẢNH BÁO TRÙNG ĐỊA ĐIỂM — ĐƠN ZALO (#${created.code})</u></b> 🚨🔴`
      : `📥 <b>ĐƠN MỚI TỪ ZALO (CHỜ DUYỆT #${created.code})</b>`;

    const subtitle = hasDuplicate
      ? `• Nguồn: ${sourceName} (${senderName})\n<blockquote>🔴 <b>CẢNH BÁO: Địa điểm này đã có ${duplicateOrders.length} đơn khác (${dupCodes}) trong ngày / đang chờ duyệt. Vui lòng kiểm tra kỹ trước khi duyệt!</b></blockquote>`
      : `• Nguồn: ${sourceName} (${senderName})`;

    const { text } = this.telegramWorkflows.formatAiOrderCardsPreview(
      [card],
      header,
      subtitle,
    );
    await this.sendTelegramAlert(text, {
      inline_keyboard: [
        [
          {
            text: `✅ Duyệt đơn #${created.code}`,
            callback_data: `zalo_order:approve:${created.id}`,
          },
          {
            text: `❌ Huỷ đơn #${created.code}`,
            callback_data: `zalo_order:cancel:${created.id}`,
          },
        ],
      ],
    });
  }

  private async notifyTelegramNeedsReview(
    sourceName: string,
    senderName: string,
    card: ParsedAiOrderCard,
    fileBackupUrl: string | null,
  ): Promise<void> {
    await this.sendTelegramAlert(
      `⚠️ <b>Đơn Zalo chưa tạo được tự động (cần kiểm tra tay)</b>\n` +
        `• Nhóm: ${sourceName} (${senderName})\n` +
        `• Địa điểm AI đọc được: ${card.rawLocationText || '(chưa rõ)'}\n` +
        `• Số dòng sản phẩm: ${card.items.length}\n` +
        (fileBackupUrl ? `• File lưu trữ: ${fileBackupUrl}` : ''),
    );
  }

  private async sendTelegramAlert(
    htmlMessage: string,
    replyMarkup?: Record<string, unknown>,
  ): Promise<void> {
    const chatId = this.telegramAgentChatId;
    if (!chatId) return;
    try {
      await this.telegramService.sendMessage(chatId, htmlMessage, replyMarkup);
    } catch (err) {
      this.logger.warn(`Không gửi được thông báo Telegram: ${String(err)}`);
    }
  }

  // ============================================================================
  // 3. BỘ GOM XÁC NHẬN 2–3 PHÚT (TỐI ĐA 5 PHÚT) → GỌI WEBHOOK WORKFLOW 2 n8n
  // ============================================================================

  private recordGroupReplyBatch(
    source: {
      zaloSourceId: string;
      chatType: string;
      replyDelaySec: number;
      maxWaitSec: number;
    },
    entries: Array<{ code: string; locationName: string }>,
    unclearCount: number,
    logId: bigint,
  ): void {
    const key = source.zaloSourceId;
    const now = Date.now();
    let batch = this.replyBatches.get(key);
    if (!batch) {
      batch = {
        zaloSourceId: key,
        zaloType: source.chatType === 'personal' ? 0 : 1,
        entries: [],
        unclearCount: 0,
        logIds: [],
        firstAddedAt: now,
        timer: null,
      };
      this.replyBatches.set(key, batch);
    }

    batch.entries.push(...entries);
    batch.unclearCount += unclearCount;
    batch.logIds.push(logId);

    if (batch.timer) {
      clearTimeout(batch.timer);
    }

    const delayMs = Math.max(15, source.replyDelaySec || 150) * 1000;
    const maxWaitMs = Math.max(delayMs, (source.maxWaitSec || 300) * 1000);
    const elapsed = now - batch.firstAddedAt;
    const remaining = Math.max(1000, Math.min(delayMs, maxWaitMs - elapsed));

    batch.timer = setTimeout(() => {
      void this.tryFlushGroupReply(key);
    }, remaining);
  }

  private async tryFlushGroupReply(zaloSourceId: string): Promise<void> {
    const batch = this.replyBatches.get(zaloSourceId);
    if (!batch) return;

    // Nếu nhóm này vẫn còn ảnh/file đang queued/processing thì đợi thêm 10 giây
    const stillWorking = await this.prisma.zaloChatLog.count({
      where: {
        zaloSourceId,
        status: { in: ['queued', 'processing'] },
      },
    });
    if (stillWorking > 0) {
      batch.timer = setTimeout(() => {
        void this.tryFlushGroupReply(zaloSourceId);
      }, 10_000);
      return;
    }

    this.replyBatches.delete(zaloSourceId);

    const lines: string[] = [];
    if (batch.entries.length > 0) {
      lines.push(`✅ Đã tiếp nhận ${batch.entries.length} đơn hàng:`);
      batch.entries.forEach((entry, idx) => {
        lines.push(`${idx + 1}. #${entry.code} - ${entry.locationName}`);
      });
    }
    if (batch.unclearCount > 0) {
      lines.push(
        `⚠️ Có ${batch.unclearCount} ảnh chưa rõ địa điểm, bên em đang kiểm tra lại ạ.`,
      );
    }
    if (lines.length === 0) return;

    const replyText = lines.join('\n');
    const sent = await this.postToN8nReplyWebhook({
      zalo_source_id: batch.zaloSourceId,
      zalo_type: batch.zaloType,
      reply_text: replyText,
    });

    if (sent) {
      await this.prisma.zaloChatLog.updateMany({
        where: { id: { in: batch.logIds } },
        data: { repliedAt: new Date() },
      });
    }
  }

  private async postToN8nReplyWebhook(payload: {
    zalo_source_id: string;
    zalo_type: number;
    reply_text: string;
  }): Promise<boolean> {
    const url = this.n8nReplyWebhookUrl;
    if (!url) {
      this.logger.warn('Chưa cấu hình N8N_ZALO_REPLY_WEBHOOK_URL → bỏ qua gửi tin xác nhận Zalo.');
      return false;
    }

    const secret = (process.env.ZALO_WEBHOOK_SECRET || '').trim();
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(secret ? { 'x-zalo-secret': secret } : {}),
          },
          body: JSON.stringify(payload),
        });
        if (res.ok) return true;
        this.logger.warn(`Gửi webhook n8n lần ${attempt} thất bại (HTTP ${res.status})`);
      } catch (err) {
        this.logger.warn(`Gửi webhook n8n lần ${attempt} lỗi mạng: ${String(err)}`);
      }
      if (attempt < 3) {
        await new Promise((r) => setTimeout(r, attempt * 2000));
      }
    }

    await this.sendTelegramAlert(
      `⚠️ <b>Không gọi được Webhook n8n để xác nhận Zalo</b>\n• Nhóm ID: ${payload.zalo_source_id}\n• Nội dung dự kiến:\n${payload.reply_text}`,
    );
    return false;
  }

  // ============================================================================
  // 4. CRUD NGUỒN ZALO & TRA CỨU LỊCH SỬ ĐỐI CHIẾU (CHO WEB ERP)
  // ============================================================================

  async listSources(query: QueryZaloSourcesDto) {
    const rows = await this.prisma.zaloSource.findMany({
      where: {
        ...(query.customerId ? { customerId: query.customerId } : {}),
        ...(query.groupType ? { groupType: query.groupType } : {}),
      },
      include: {
        customer: { select: { id: true, name: true } },
        location: { select: { id: true, name: true } },
      },
      orderBy: [{ groupType: 'asc' }, { updatedAt: 'desc' }],
    });
    return rows;
  }

  async upsertSource(dto: UpsertZaloSourceDto) {
    const cleanId = dto.zaloSourceId.trim();
    return this.prisma.zaloSource.upsert({
      where: { zaloSourceId: cleanId },
      create: {
        zaloSourceId: cleanId,
        sourceName: dto.sourceName?.trim() || '',
        chatType: dto.chatType || 'group',
        groupType: dto.groupType || (dto.customerId ? 'customer_order' : 'unassigned'),
        customerId: dto.customerId ?? null,
        locationId: dto.locationId ?? null,
        autoReplyZalo: dto.autoReplyZalo ?? true,
        replyDelaySec: dto.replyDelaySec ?? 150,
        maxWaitSec: dto.maxWaitSec ?? 300,
        isActive: dto.isActive ?? true,
        note: dto.note ?? null,
      },
      update: {
        ...(dto.sourceName !== undefined ? { sourceName: dto.sourceName.trim() } : {}),
        ...(dto.chatType !== undefined ? { chatType: dto.chatType } : {}),
        ...(dto.groupType !== undefined ? { groupType: dto.groupType } : {}),
        ...(dto.customerId !== undefined ? { customerId: dto.customerId } : {}),
        ...(dto.locationId !== undefined ? { locationId: dto.locationId } : {}),
        ...(dto.autoReplyZalo !== undefined ? { autoReplyZalo: dto.autoReplyZalo } : {}),
        ...(dto.replyDelaySec !== undefined ? { replyDelaySec: dto.replyDelaySec } : {}),
        ...(dto.maxWaitSec !== undefined ? { maxWaitSec: dto.maxWaitSec } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        ...(dto.note !== undefined ? { note: dto.note } : {}),
      },
      include: {
        customer: { select: { id: true, name: true } },
        location: { select: { id: true, name: true } },
      },
    });
  }

  async updateSource(id: number, dto: UpdateZaloSourceDto) {
    const existing = await this.prisma.zaloSource.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException(`Không tìm thấy nguồn Zalo #${id}.`);
    return this.prisma.zaloSource.update({
      where: { id },
      data: {
        ...(dto.sourceName !== undefined ? { sourceName: dto.sourceName.trim() } : {}),
        ...(dto.chatType !== undefined ? { chatType: dto.chatType } : {}),
        ...(dto.groupType !== undefined ? { groupType: dto.groupType } : {}),
        ...(dto.customerId !== undefined ? { customerId: dto.customerId } : {}),
        ...(dto.locationId !== undefined ? { locationId: dto.locationId } : {}),
        ...(dto.autoReplyZalo !== undefined ? { autoReplyZalo: dto.autoReplyZalo } : {}),
        ...(dto.replyDelaySec !== undefined ? { replyDelaySec: dto.replyDelaySec } : {}),
        ...(dto.maxWaitSec !== undefined ? { maxWaitSec: dto.maxWaitSec } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        ...(dto.note !== undefined ? { note: dto.note } : {}),
      },
      include: {
        customer: { select: { id: true, name: true } },
        location: { select: { id: true, name: true } },
      },
    });
  }

  async deleteSource(id: number) {
    const existing = await this.prisma.zaloSource.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException(`Không tìm thấy nguồn Zalo #${id}.`);
    await this.prisma.zaloSource.delete({ where: { id } });
    return { deleted: true, id };
  }

  async listLogs(query: QueryZaloLogsDto) {
    const rows = await this.prisma.zaloChatLog.findMany({
      where: {
        ...(query.zaloSourceId ? { zaloSourceId: query.zaloSourceId } : {}),
        ...(query.status ? { status: query.status } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: query.limit || 100,
    });
    return rows.map((r) => ({
      ...r,
      id: r.id.toString(),
      erpOrderId: r.erpOrderId ? r.erpOrderId.toString() : null,
    }));
  }

  async markLogRead(idStr: string, isRead: boolean) {
    if (!/^\d+$/.test(String(idStr || '').trim())) {
      throw new BadRequestException('ID lịch sử chat không hợp lệ.');
    }
    const id = BigInt(idStr.trim());
    const existing = await this.prisma.zaloChatLog.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Không tìm thấy lịch sử chat #${idStr}.`);
    }
    const updated = await this.prisma.zaloChatLog.update({
      where: { id },
      data: { isRead: Boolean(isRead) },
    });
    return {
      id: updated.id.toString(),
      isRead: updated.isRead,
    };
  }

  async markAllLogsRead(body?: { status?: string; ids?: string[] }) {
    const where: Record<string, any> = { isRead: false };
    if (Array.isArray(body?.ids) && body.ids.length > 0) {
      const validIds = body.ids
        .filter((x) => /^\d+$/.test(String(x).trim()))
        .map((x) => BigInt(String(x).trim()));
      if (validIds.length === 0) return { updatedCount: 0 };
      where.id = { in: validIds };
    } else if (body?.status) {
      if (body.status === 'needs_check') {
        where.status = { in: ['error', 'edit_request'] };
      } else {
        where.status = body.status;
      }
    }
    const res = await this.prisma.zaloChatLog.updateMany({
      where,
      data: { isRead: true },
    });
    return { updatedCount: res.count };
  }

  async deleteLog(idStr: string) {
    if (!/^\d+$/.test(String(idStr || '').trim())) {
      throw new BadRequestException('ID lịch sử chat không hợp lệ.');
    }
    const id = BigInt(idStr.trim());
    const existing = await this.prisma.zaloChatLog.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Không tìm thấy lịch sử chat #${idStr}.`);
    }
    await this.prisma.zaloChatLog.delete({ where: { id } });
    return { deleted: true, id: idStr };
  }

  async deleteLogsBulk(params: { mode?: string; status?: string }) {
    const where: Record<string, any> = {};
    if (params.mode === 'noise') {
      where.status = { in: ['context_only', 'ignored_non_order', 'duplicate'] };
    } else if (params.mode === 'read') {
      where.isRead = true;
    } else if (params.status === 'needs_check') {
      where.status = { in: ['error', 'edit_request'] };
    } else if (params.status) {
      where.status = params.status;
    } else if (params.mode !== 'all') {
      throw new BadRequestException('Thiếu điều kiện xoá lịch sử chat.');
    }
    const res = await this.prisma.zaloChatLog.deleteMany({ where });
    return { deletedCount: res.count };
  }
}
