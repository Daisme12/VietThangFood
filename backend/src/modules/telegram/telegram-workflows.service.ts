import { Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import {
  OrderAiParserService,
  ParsedAiOrderCard,
} from '../orders/order-ai-parser.service';
import { OrdersService } from '../orders/orders.service';
import {
  PxkSlipScannerService,
  ScannedPxkCard,
} from '../orders/pxk-slip-scanner.service';
import { normalizeVnText } from '../orders/utils/ai-vision.util';
import { DebtReceiptsService } from '../reports/debt-receipts.service';
import { ExpenseVouchersService } from '../reports/expense-vouchers.service';
import { TelegramAgentService } from './telegram-agent.service';
import { TelegramReportsService } from './telegram-reports.service';
import {
  escapeHtml,
  formatVnd,
  getVnTodayIso,
  TtlDraftStore,
} from './utils/telegram-format.util';

export interface TelegramTransport {
  sendMessage: (
    chatId: string | number,
    text: string,
    replyMarkup?: Record<string, unknown>,
  ) => Promise<boolean>;
  downloadPhotoAsBase64: (
    fileId: string,
  ) => Promise<{ base64: string; mimeType: string } | null>;
}

interface PendingPxkBatch {
  cards: ScannedPxkCard[];
  images?: Array<{ imageBase64: string; mimeType?: string; fileName?: string }>;
}

interface PendingDebtReceipt {
  customerId: number;
  customerName: string;
  locationId: number | null;
  locationName: string | null;
  receiptDate: string;
  periodFrom: string | null;
  periodTo: string | null;
  amount: number;
  paymentMethod: 'transfer' | 'cash';
  note: string | null;
}

interface PendingExpenseVoucherItem {
  title: string;
  category: string;
  amount: number;
  expenseDate: string;
  paymentMethod: 'transfer' | 'cash';
  note: string | null;
}

const fmtIsoDate = (iso: string) => iso.split('-').reverse().join('/');

@Injectable()
export class TelegramWorkflowsService {
  private readonly aiOrdersStore = new TtlDraftStore<ParsedAiOrderCard[]>(60 * 60 * 1000);
  private readonly pxkBatchStore = new TtlDraftStore<PendingPxkBatch>(30 * 60 * 1000);
  private readonly debtReceiptStore = new TtlDraftStore<PendingDebtReceipt>(30 * 60 * 1000);
  private readonly expenseVoucherStore = new TtlDraftStore<PendingExpenseVoucherItem[]>(
    30 * 60 * 1000,
  );

  constructor(
    private readonly prisma: PrismaService,
    private readonly reportsService: TelegramReportsService,
    @Optional() private readonly orderAiParser?: OrderAiParserService,
    @Optional() private readonly ordersService?: OrdersService,
    @Optional() private readonly pxkSlipScanner?: PxkSlipScannerService,
    @Optional() private readonly telegramAgent?: TelegramAgentService,
    @Optional() private readonly debtReceiptsService?: DebtReceiptsService,
    @Optional() private readonly expenseVouchersService?: ExpenseVouchersService,
  ) {}

  private async getDefaultAdminUserId(): Promise<number> {
    const adminUser = await this.prisma.user.findFirst({
      where: { role: 'admin', isHidden: false },
      orderBy: { id: 'asc' },
      select: { id: true },
    });
    if (adminUser?.id) return adminUser.id;
    const anyUser = await this.prisma.user.findFirst({
      where: { isHidden: false },
      orderBy: { id: 'asc' },
      select: { id: true },
    });
    return anyUser?.id ?? 1;
  }

  // ===========================================================================
  // 1. AI ORDER DRAFT & APPROVE (/order)
  // ===========================================================================

  async handleAiOrderFromTelegram(
    transport: TelegramTransport,
    chatId: number,
    rawBodyText: string,
    photoFileId?: string,
  ): Promise<void> {
    if (!this.orderAiParser || !this.ordersService) {
      await transport.sendMessage(chatId, '⚠️ Tính năng AI tách đơn chưa được khởi tạo.');
      return;
    }

    await transport.sendMessage(chatId, '✨ Đang phân tích đơn hàng bằng AI...');

    let imageBase64: string | undefined;
    let mimeType: string | undefined;
    if (photoFileId) {
      const downloaded = await transport.downloadPhotoAsBase64(photoFileId);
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
        await transport.sendMessage(
          chatId,
          '⚠️ AI không tìm thấy dòng sản phẩm hợp lệ nào trong tin nhắn/ảnh vừa gửi. Vui lòng thử gửi rõ hơn!',
        );
        return;
      }

      const draftId = this.aiOrdersStore.create('ai', parsed.orders);

      const lines: string[] = [
        `✨ <b>XEM TRƯỚC ĐƠN AI (${parsed.orders.length} PHIẾU)</b>`,
        '',
      ];

      let validOrderCount = 0;
      parsed.orders.forEach((ord, idx) => {
        const dateDisp = fmtIsoDate(ord.orderDate);
        const locTitle = ord.locationName
          ? `<b>${escapeHtml(ord.locationName)}</b>`
          : `⚠️ <b>Chưa rõ địa điểm</b> (${escapeHtml(ord.rawLocationText || 'trống')})`;
        lines.push(`<b>${idx + 1}. 📍 ${locTitle}</b> — Ngày: ${dateDisp}`);
        if (ord.regionName) {
          lines.push(
            `   • Khu vực giá: ${escapeHtml(ord.regionName)}${ord.applyVat ? ' (Có VAT)' : ''}`,
          );
        }
        if (ord.note) {
          lines.push(`   • Ghi chú: <i>${escapeHtml(ord.note)}</i>`);
        }

        let validItems = 0;
        ord.items.forEach((it) => {
          const retTag = it.returnedQty > 0 ? ` • 🔄 Trả/đổi date: <b>${it.returnedQty}</b>` : '';
          if (it.productId && it.productName) {
            validItems++;
            const warnTag = it.confidence === 'needs_review' ? ' ⚠️' : '';
            lines.push(
              `   - ${escapeHtml(it.productName)} × <b>${it.qty}</b> (${formatVnd(it.unitPrice)})${retTag}${warnTag}`,
            );
          } else {
            lines.push(
              `   - ⚠️ <i>${escapeHtml(it.rawText)} × ${it.qty}${it.returnedQty > 0 ? ` (Trả/đổi date: ${it.returnedQty})` : ''} (chưa khớp danh mục)</i>`,
            );
          }
        });

        lines.push(`   💰 Tạm tính: <b>${formatVnd(ord.totalAmount)}</b>`);
        if (ord.warning) {
          lines.push(`   ⚠️ <i>${escapeHtml(ord.warning)}</i>`);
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

      await transport.sendMessage(chatId, lines.join('\n'), keyboard);
    } catch (err: any) {
      await transport.sendMessage(
        chatId,
        `❌ <b>Lỗi phân tích AI:</b> ${escapeHtml(err?.message || 'Không xác định')}`,
      );
    }
  }

  async approveAiOrderDraft(draftId: string, actor: string): Promise<string> {
    const orders = this.aiOrdersStore.get(draftId);
    if (!orders) {
      return '⚠️ Đơn nháp AI đã hết hạn hoặc đã được xử lý trước đó.';
    }
    if (!this.ordersService) {
      return '⚠️ Không thể kết nối dịch vụ tạo đơn.';
    }

    this.aiOrdersStore.delete(draftId);
    const adminUser = await this.prisma.user.findFirst({
      where: { isHidden: false, status: 'active' },
      orderBy: { id: 'asc' },
      select: { id: true },
    });
    const userId = adminUser?.id ?? 1;

    const createdLines: string[] = [];
    const skippedLines: string[] = [];

    for (const ord of orders) {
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
              qtyReturned: String(it.returnedQty || 0),
              unitPrice: String(it.unitPrice),
              vatRate: String(it.vatRate),
            })),
          } as any,
          userId,
        );
        createdLines.push(
          `• <b>#${created.code}</b> — ${escapeHtml(ord.locationName || '')} (${validItems.length} món • ${formatVnd(Number(created.totalAmount ?? ord.totalAmount))})`,
        );
      } catch (err: any) {
        skippedLines.push(
          `${ord.locationName || 'Đơn lỗi'}: ${err?.message || 'Lỗi tạo đơn'}`,
        );
      }
    }

    const out: string[] = [
      `✅ <b>ĐÃ DUYỆT &amp; TẠO ${createdLines.length} PHIẾU GIAO HÀNG</b>`,
      `• Người duyệt: <b>${escapeHtml(actor)}</b>`,
      '',
      ...createdLines,
    ];
    if (skippedLines.length > 0) {
      out.push(
        '',
        `⚠️ <b>Bỏ qua ${skippedLines.length} đơn chưa đủ thông tin:</b>`,
        ...skippedLines.map((s) => `• ${escapeHtml(s)}`),
      );
    }
    return out.join('\n');
  }

  hasAiOrderDraft(draftId: string): boolean {
    return Boolean(this.aiOrdersStore.get(draftId));
  }

  cancelAiOrderDraft(draftId: string): void {
    this.aiOrdersStore.delete(draftId);
  }

  // ===========================================================================
  // 2. ALIAS COMMAND (/viettat)
  // ===========================================================================

  async handleAliasCommand(
    transport: TelegramTransport,
    chatId: number,
    rawText: string,
  ): Promise<void> {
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
            lines.push(
              `• <code>${escapeHtml(a.phrase)}</code> → <b>${escapeHtml(a.targetName)}</b>`,
            );
          });
        }
        if (detailed.locations.length > 0) {
          lines.push('', '<b>Địa điểm:</b>');
          detailed.locations.slice(0, 25).forEach((a: any) => {
            lines.push(
              `• <code>${escapeHtml(a.phrase)}</code> → <b>${escapeHtml(a.targetName)}</b>`,
            );
          });
        }
      }
      await transport.sendMessage(chatId, lines.join('\n'));
      return;
    }

    const eqIdx = body.indexOf('=');
    if (eqIdx === -1) {
      await transport.sendMessage(
        chatId,
        '⚠️ Sai cú pháp. Dùng dạng: <code>/viettat ngô = Sữa Ngô 250ml</code>',
      );
      return;
    }

    const phrase = body.slice(0, eqIdx).trim();
    const targetQuery = body.slice(eqIdx + 1).trim();
    if (!phrase || !targetQuery) {
      await transport.sendMessage(
        chatId,
        '⚠️ Vui lòng nhập đầy đủ cả từ viết tắt và tên sản phẩm/địa điểm.',
      );
      return;
    }

    const matchedProd = await this.prisma.product.findFirst({
      where: {
        isHidden: false,
        OR: [{ name: { contains: targetQuery } }, { code: { contains: targetQuery } }],
      },
      select: { id: true, name: true, code: true },
    });

    if (matchedProd) {
      await this.orderAiParser.saveAliases([
        { kind: 'product', phrase, targetId: matchedProd.id },
      ]);
      await transport.sendMessage(
        chatId,
        `✅ Đã lưu từ viết tắt vào MySQL:\n<code>${escapeHtml(phrase)}</code> → <b>${escapeHtml(matchedProd.name)}</b> (${matchedProd.code})`,
      );
      return;
    }

    const matchedLoc = await this.prisma.customerLocation.findFirst({
      where: { isHidden: false, name: { contains: targetQuery } },
      select: { id: true, name: true },
    });

    if (matchedLoc) {
      await this.orderAiParser.saveAliases([
        { kind: 'location', phrase, targetId: matchedLoc.id },
      ]);
      await transport.sendMessage(
        chatId,
        `✅ Đã lưu từ viết tắt địa điểm vào MySQL:\n<code>${escapeHtml(phrase)}</code> → <b>${escapeHtml(matchedLoc.name)}</b>`,
      );
      return;
    }

    await transport.sendMessage(
      chatId,
      `⚠️ Không tìm thấy sản phẩm hoặc địa điểm nào khớp với "<b>${escapeHtml(targetQuery)}</b>" trong MySQL.`,
    );
  }

  // ===========================================================================
  // 3. PXK SCAN & BATCH CONFIRM (/pxk)
  // ===========================================================================

  async handlePxkScanFromTelegram(
    transport: TelegramTransport,
    chatId: number,
    rawFileIds: string[],
  ): Promise<void> {
    if (!this.pxkSlipScanner || !this.ordersService) {
      await transport.sendMessage(chatId, '⚠️ Tính năng quét ảnh PXK chưa được khởi tạo.');
      return;
    }

    const fileIds = Array.from(new Set(rawFileIds)).slice(0, 25);
    if (fileIds.length === 0) {
      await transport.sendMessage(
        chatId,
        '📸 Chưa có ảnh nào để quét PXK.\nHãy gửi 1 hoặc nhiều ảnh phiếu giao hàng vào nhóm rồi gõ <code>/pxk</code> (hoặc gửi kèm caption <code>/pxk</code>).',
      );
      return;
    }

    await transport.sendMessage(
      chatId,
      `🔍 Đang tải và quét <b>${fileIds.length} ảnh</b> phiếu giao hàng bằng AI + đối soát MySQL...`,
    );

    const images: Array<{ fileName: string; imageBase64: string; mimeType: string }> = [];
    for (let i = 0; i < fileIds.length; i++) {
      const downloaded = await transport.downloadPhotoAsBase64(fileIds[i]);
      if (downloaded) {
        images.push({
          fileName: `telegram-slip-${i + 1}.jpg`,
          imageBase64: downloaded.base64,
          mimeType: downloaded.mimeType,
        });
      }
    }

    if (images.length === 0) {
      await transport.sendMessage(chatId, '⚠️ Không tải được ảnh nào từ Telegram.');
      return;
    }

    try {
      const result = await this.pxkSlipScanner.scanPxkSlips(images);
      const cards = result.results || [];
      if (cards.length === 0) {
        await transport.sendMessage(chatId, '⚠️ AI không đọc được phiếu nào từ ảnh đã gửi.');
        return;
      }

      const readyCards = cards.filter((c) => c.matchedOrderId && !c.alreadyHasPxk);
      const alreadyCards = cards.filter((c) => c.alreadyHasPxk);
      const notFoundCards = cards.filter((c) => !c.matchedOrderId);

      const lines: string[] = [
        `📋 <b>KẾT QUẢ QUÉT ${cards.length} ẢNH PHIẾU GIAO HÀNG</b>`,
        `• Sẵn sàng tạo PXK: <b>${readyCards.length}</b> | Đã có PXK: <b>${alreadyCards.length}</b> | Không khớp: <b>${notFoundCards.length}</b>`,
        '',
      ];

      cards.slice(0, 20).forEach((card, idx) => {
        const icon = card.alreadyHasPxk
          ? 'ℹ️'
          : !card.matchedOrderId
            ? '❌'
            : card.deliveryStatus === 'short'
              ? '🟡'
              : card.deliveryStatus === 'blurry'
                ? '⚠️'
                : '✅';
        const codeLabel = card.matchedOrderCode || card.detectedCode || `Ảnh #${idx + 1}`;
        const locLabel = card.locationName || card.detectedLocation || 'Chưa rõ điểm giao';
        lines.push(`${icon} <b>#${escapeHtml(codeLabel)}</b> — ${escapeHtml(locLabel)}`);

        if (card.alreadyHasPxk) {
          lines.push(
            `   ↳ Đã có PXK (#${escapeHtml(card.existingPxkCode || codeLabel)}) — tự động bỏ qua`,
          );
        } else if (!card.matchedOrderId) {
          lines.push(
            `   ↳ ${escapeHtml(card.warning || 'Không tìm thấy PGH khớp trong MySQL')}`,
          );
        } else {
          const diffs = card.items.filter(
            (it) => it.actualQty !== it.pghQty || it.returnedQty > 0,
          );
          if (diffs.length > 0) {
            for (const d of diffs.slice(0, 4)) {
              const parts: string[] = [
                `${escapeHtml(d.productName)}: giao ${d.actualQty}/${d.pghQty}`,
              ];
              if (d.returnedQty > 0) parts.push(`trả ${d.returnedQty}`);
              lines.push(`   ↳ <i>${parts.join(', ')}</i>`);
            }
          } else {
            lines.push(`   ↳ Giao đủ 100% (${formatVnd(card.totalAmount)})`);
          }
          if (card.warning) {
            lines.push(`   ↳ ⚠️ ${escapeHtml(card.warning)}`);
          }
        }
      });

      if (cards.length > 20) {
        lines.push(`... và ${cards.length - 20} phiếu khác.`);
      }

      if (readyCards.length === 0) {
        lines.push('', 'ℹ️ Không có phiếu mới nào cần tạo PXK.');
        await transport.sendMessage(chatId, lines.join('\n'));
        return;
      }

      const draftId = this.pxkBatchStore.create('pxk', { cards, images });

      lines.push('', `👇 Bấm nút bên dưới để tạo ngay <b>${readyCards.length} PXK</b>:`);

      await transport.sendMessage(chatId, lines.join('\n'), {
        inline_keyboard: [
          [
            {
              text: `✅ Duyệt & Tạo ${readyCards.length} PXK`,
              callback_data: `pxkscan:confirm:${draftId}`,
            },
            { text: '❌ Hủy', callback_data: `pxkscan:cancel:${draftId}` },
          ],
        ],
      });
    } catch (err: any) {
      await transport.sendMessage(
        chatId,
        `⚠️ Lỗi khi quét ảnh PXK: ${escapeHtml(err?.message || 'Unknown error')}`,
      );
    }
  }

  hasPxkBatchDraft(draftId: string): boolean {
    return Boolean(this.pxkBatchStore.get(draftId));
  }

  isPxkConfirmLocked(draftId: string): boolean {
    return this.pxkBatchStore.isLocked(draftId);
  }

  cancelPxkBatchDraft(draftId: string): void {
    this.pxkBatchStore.delete(draftId);
  }

  async confirmPxkBatchDraft(draftId: string, actor: string): Promise<string> {
    if (!this.ordersService) {
      return '⚠️ Hệ thống đơn hàng chưa sẵn sàng.';
    }
    const draft = this.pxkBatchStore.get(draftId);
    if (!draft) {
      return '⚠️ Lô PXK này đã hết hạn hoặc đã được duyệt trước đó.';
    }
    this.pxkBatchStore.delete(draftId);
    this.pxkBatchStore.lock(draftId);

    try {
      const userId = await this.getDefaultAdminUserId();

      const payload = draft.cards
        .filter((c) => c.matchedOrderId && !c.alreadyHasPxk)
        .map((c) => {
          const srcImg = draft.images?.[c.imageIndex];
          return {
            orderId: Number(c.matchedOrderId),
            note: c.handwrittenSummary || undefined,
            slipImageBase64: srcImg?.imageBase64,
            slipImageMimeType: srcImg?.mimeType,
            items: c.items
              .filter((it) => it.productId != null)
              .map((it) => ({
                productId: it.productId!,
                qtyDelivered: it.actualQty,
                qtyReturned: it.returnedQty,
              })),
          };
        })
        .filter((o) => Number.isFinite(o.orderId) && o.items.length > 0);

      if (payload.length === 0) {
        return 'ℹ️ Không có phiếu hợp lệ nào để tạo PXK.';
      }

      const res = await this.ordersService.createPxkBatchWithAdjustments(payload, userId);
      const out: string[] = [
        `✅ <b>ĐÃ TẠO THÀNH CÔNG ${res.createdCount} PHIẾU XUẤT KHO (PXK)</b>`,
        `• Người duyệt: <b>${escapeHtml(actor)}</b>`,
      ];
      if (res.createdCodes.length > 0) {
        out.push(
          `• Mã PXK: <b>${res.createdCodes.map((c) => `#${escapeHtml(c)}`).join(', ')}</b>`,
        );
      }
      if (res.skipped.length > 0) {
        out.push('', `⚠️ <b>Bỏ qua ${res.skipped.length} phiếu:</b>`);
        res.skipped.slice(0, 10).forEach((s) => {
          out.push(`• ${escapeHtml(s.reason)}`);
        });
      }
      return out.join('\n');
    } catch (err: any) {
      return `⚠️ Lỗi khi tạo PXK: ${escapeHtml(err?.message || 'Unknown error')}`;
    } finally {
      this.pxkBatchStore.unlock(draftId);
    }
  }

  // ===========================================================================
  // 4. DEBT RECEIPT DRAFT & CONFIRM (Phiếu thu công nợ)
  // ===========================================================================

  async handleDebtReceiptFromTelegram(
    transport: TelegramTransport,
    chatId: number,
    params: {
      customerQuery?: string;
      locationQuery?: string;
      periodFrom?: string;
      periodTo?: string;
      receiptDate?: string;
      amount?: number;
      paymentMethod?: 'transfer' | 'cash';
      noteText?: string;
    },
    rawText: string,
    photoFileId?: string,
  ): Promise<void> {
    if (!this.debtReceiptsService) {
      await transport.sendMessage(
        chatId,
        '⚠️ Tính năng lập phiếu thu công nợ chưa được khởi tạo.',
      );
      return;
    }

    let amount = Number(params.amount ?? 0);
    let receiptDate = params.receiptDate || '';
    let transferNote = '';
    let senderName = '';

    if (photoFileId && this.telegramAgent) {
      await transport.sendMessage(
        chatId,
        '🔎 Đang đọc ảnh biên lai chuyển khoản & đối chiếu công nợ...',
      );
      const downloaded = await transport.downloadPhotoAsBase64(photoFileId);
      if (downloaded) {
        const vision = await this.telegramAgent.parseTransferReceiptImage(
          downloaded.base64,
          downloaded.mimeType,
          rawText,
        );
        if ((!amount || amount <= 0) && vision.amount && vision.amount > 0) {
          amount = vision.amount;
        }
        if (!receiptDate && vision.receiptDate) {
          receiptDate = vision.receiptDate;
        }
        if (vision.transferNote) transferNote = vision.transferNote;
        if (vision.senderName) senderName = vision.senderName;
      }
    }

    if (!receiptDate || !/^\d{4}-\d{2}-\d{2}$/.test(receiptDate)) {
      receiptDate = getVnTodayIso();
    }

    const customers = await this.prisma.customer.findMany({
      where: { isHidden: false },
      include: {
        locations: {
          where: { isHidden: false },
          select: { id: true, name: true, code: true },
        },
      },
    });

    const locQueryNorm = normalizeVnText(params.locationQuery || '');
    const custQueryNorm = normalizeVnText(params.customerQuery || '');
    const combinedNorm = normalizeVnText(
      [params.customerQuery, params.locationQuery, transferNote, senderName, rawText]
        .filter(Boolean)
        .join(' '),
    );

    let matchedCustomer: (typeof customers)[number] | null = null;
    let matchedLocation: { id: number; name: string } | null = null;

    if (locQueryNorm) {
      for (const c of customers) {
        for (const loc of c.locations) {
          const ln = normalizeVnText(loc.name);
          if (ln.includes(locQueryNorm) || locQueryNorm.includes(ln)) {
            matchedCustomer = c;
            matchedLocation = { id: loc.id, name: loc.name };
            break;
          }
        }
        if (matchedCustomer) break;
      }
    }

    if (!matchedCustomer && custQueryNorm) {
      matchedCustomer =
        customers.find((c) => {
          const cn = normalizeVnText(c.name);
          return cn.includes(custQueryNorm) || custQueryNorm.includes(cn);
        }) ?? null;
    }

    if (!matchedCustomer) {
      for (const c of customers) {
        for (const loc of c.locations) {
          const ln = normalizeVnText(loc.name);
          if (ln.length >= 4 && combinedNorm.includes(ln)) {
            matchedCustomer = c;
            matchedLocation = { id: loc.id, name: loc.name };
            break;
          }
        }
        if (matchedCustomer) break;
      }
    }
    if (!matchedCustomer) {
      matchedCustomer =
        customers.find((c) => {
          const cn = normalizeVnText(c.name);
          return cn.length >= 3 && combinedNorm.includes(cn);
        }) ?? null;
    }

    if (!matchedCustomer) {
      await transport.sendMessage(
        chatId,
        `⚠️ Em chưa nhận diện được tên <b>Khách hàng</b> hoặc <b>Địa điểm</b> trong hệ thống.\nAnh nhắn rõ tên khách hàng hoặc điểm giao (VD: <i>"Thu tiền GenZ Cinema Tân Khai từ 01/11 đến 15/11"</i>) nhé!`,
      );
      return;
    }

    if (!matchedLocation && locQueryNorm) {
      const loc = matchedCustomer.locations.find((l) => {
        const ln = normalizeVnText(l.name);
        return ln.includes(locQueryNorm) || locQueryNorm.includes(ln);
      });
      if (loc) matchedLocation = { id: loc.id, name: loc.name };
    }

    if (!amount || amount <= 0) {
      await transport.sendMessage(
        chatId,
        `⚠️ Em đã nhận diện khách <b>${escapeHtml(matchedCustomer.name)}</b>${matchedLocation ? ` (${escapeHtml(matchedLocation.name)})` : ''}, nhưng chưa đọc được <b>số tiền thu</b>.\nAnh gửi kèm ảnh biên lai chuyển khoản rõ số tiền hoặc nhắn thêm số tiền giúp em nhé!`,
      );
      return;
    }

    const currentDebt = await this.reportsService.computeSingleCustomerDebt(
      matchedCustomer.id,
      Number(matchedCustomer.openingDebt ?? 0),
    );
    const afterDebt = currentDebt - amount;

    const periodFrom =
      params.periodFrom && /^\d{4}-\d{2}-\d{2}$/.test(params.periodFrom)
        ? params.periodFrom
        : null;
    const periodTo =
      params.periodTo && /^\d{4}-\d{2}-\d{2}$/.test(params.periodTo)
        ? params.periodTo
        : null;
    const finalNote =
      [params.noteText, transferNote]
        .filter((s) => Boolean(s && s.trim()))
        .join(' | ')
        .slice(0, 480) || null;

    const draftId = this.debtReceiptStore.create('pt', {
      customerId: matchedCustomer.id,
      customerName: matchedCustomer.name,
      locationId: matchedLocation?.id ?? null,
      locationName: matchedLocation?.name ?? null,
      receiptDate,
      periodFrom,
      periodTo,
      amount: Math.round(amount),
      paymentMethod: params.paymentMethod === 'cash' ? 'cash' : 'transfer',
      note: finalNote,
    });

    const lines: string[] = [
      `💰 <b>XÁC NHẬN LẬP PHIẾU THU CÔNG NỢ</b>`,
      `• Khách hàng: <b>${escapeHtml(matchedCustomer.name)}</b>`,
      `• Địa điểm: <b>${escapeHtml(matchedLocation?.name || 'Tất cả điểm (Thu chung KH)')}</b>`,
      `• Số tiền thu: <b>${formatVnd(amount)}</b>`,
      `• Ngày thu: <b>${fmtIsoDate(receiptDate)}</b> (${params.paymentMethod === 'cash' ? 'Tiền mặt' : 'Chuyển khoản'})`,
    ];
    if (periodFrom || periodTo) {
      lines.push(
        `• Kỳ công nợ: <b>${periodFrom ? fmtIsoDate(periodFrom) : '...'} → ${periodTo ? fmtIsoDate(periodTo) : '...'}</b>`,
      );
    }
    if (finalNote) {
      lines.push(`• Ghi chú: <i>${escapeHtml(finalNote)}</i>`);
    }
    lines.push(
      '',
      `📊 Công nợ hiện tại: <b>${formatVnd(currentDebt)}</b>`,
      `↳ Sau khi duyệt: <b>${afterDebt <= 0 ? '0 đ (✅ Đã hết nợ!)' : formatVnd(afterDebt)}</b>`,
      '',
      `👇 Bấm duyệt để lưu Phiếu thu vào Báo cáo tháng:`,
    );

    await transport.sendMessage(chatId, lines.join('\n'), {
      inline_keyboard: [
        [
          {
            text: `✅ Duyệt & Lưu Phiếu Thu`,
            callback_data: `debtreceipt:confirm:${draftId}`,
          },
          { text: '❌ Hủy', callback_data: `debtreceipt:cancel:${draftId}` },
        ],
      ],
    });
  }

  hasDebtReceiptDraft(draftId: string): boolean {
    return Boolean(this.debtReceiptStore.get(draftId));
  }

  isDebtReceiptLocked(draftId: string): boolean {
    return this.debtReceiptStore.isLocked(draftId);
  }

  cancelDebtReceiptDraft(draftId: string): void {
    this.debtReceiptStore.delete(draftId);
  }

  async confirmDebtReceiptDraft(draftId: string, actor: string): Promise<string> {
    if (!this.debtReceiptsService) {
      return '⚠️ Hệ thống phiếu thu chưa sẵn sàng.';
    }
    const draft = this.debtReceiptStore.get(draftId);
    if (!draft) {
      return '⚠️ Phiếu thu nháp này đã hết hạn hoặc đã được xử lý trước đó.';
    }
    this.debtReceiptStore.delete(draftId);
    this.debtReceiptStore.lock(draftId);

    try {
      const userId = await this.getDefaultAdminUserId();
      const created = await this.debtReceiptsService.createReceipt(
        {
          customerId: draft.customerId,
          locationId: draft.locationId,
          receiptDate: draft.receiptDate,
          periodFrom: draft.periodFrom,
          periodTo: draft.periodTo,
          amount: draft.amount,
          paymentMethod: draft.paymentMethod,
          note: draft.note,
        },
        userId,
      );

      return [
        `✅ <b>ĐÃ LƯU PHIẾU THU #${escapeHtml(created.code)}</b>`,
        `• Khách hàng: <b>${escapeHtml(created.customerName)}</b>`,
        `• Địa điểm: <b>${escapeHtml(created.locationName || 'Tất cả điểm')}</b>`,
        `• Số tiền: <b>${formatVnd(created.amount)}</b> (${created.paymentMethod === 'cash' ? 'Tiền mặt' : 'Chuyển khoản'})`,
        `• Ngày thu: <b>${fmtIsoDate(created.receiptDate)}</b>`,
        created.periodFrom || created.periodTo
          ? `• Kỳ công nợ: <b>${created.periodFrom ? fmtIsoDate(created.periodFrom) : '...'} → ${created.periodTo ? fmtIsoDate(created.periodTo) : '...'}</b>`
          : '',
        `• Người duyệt: <b>${escapeHtml(actor)}</b>`,
      ]
        .filter(Boolean)
        .join('\n');
    } catch (err: any) {
      return `⚠️ Lỗi khi lưu phiếu thu: ${escapeHtml(err?.message || 'Unknown error')}`;
    } finally {
      this.debtReceiptStore.unlock(draftId);
    }
  }

  // ===========================================================================
  // 5. EXPENSE VOUCHER DRAFT & CONFIRM (Phiếu chi)
  // ===========================================================================

  async handleExpenseVoucherFromTelegram(
    transport: TelegramTransport,
    chatId: number,
    rawItems: Array<{
      title?: string;
      category?: string;
      amount?: number;
      expenseDate?: string;
      paymentMethod?: 'transfer' | 'cash';
      note?: string;
    }>,
    rawText: string,
    photoFileId?: string,
  ): Promise<void> {
    if (!this.expenseVouchersService) {
      await transport.sendMessage(chatId, '⚠️ Tính năng lập phiếu chi chưa được khởi tạo.');
      return;
    }

    const inputItems = rawItems.length > 0 ? [...rawItems] : [{ title: rawText }];
    let visionAmount: number | null = null;
    let visionDate: string | null = null;
    let visionNote: string | null = null;

    if (photoFileId && this.telegramAgent) {
      await transport.sendMessage(
        chatId,
        '🔎 Đang đọc ảnh biên lai chuyển khoản để tạo phiếu chi...',
      );
      const downloaded = await transport.downloadPhotoAsBase64(photoFileId);
      if (downloaded) {
        const vision = await this.telegramAgent.parseTransferReceiptImage(
          downloaded.base64,
          downloaded.mimeType,
          rawText,
        );
        visionAmount = vision.amount;
        visionDate = vision.receiptDate;
        visionNote = vision.transferNote;
      }
    }

    const todayIso = getVnTodayIso();
    const normalizedItems: PendingExpenseVoucherItem[] = [];

    for (let i = 0; i < inputItems.length; i++) {
      const p = inputItems[i];
      let amount = Number(p.amount ?? 0);
      if ((!amount || amount <= 0) && i === 0 && visionAmount && visionAmount > 0) {
        amount = visionAmount;
      }
      if (!amount || amount <= 0) continue;

      const expenseDate =
        p.expenseDate && /^\d{4}-\d{2}-\d{2}$/.test(p.expenseDate)
          ? p.expenseDate
          : visionDate && /^\d{4}-\d{2}-\d{2}$/.test(visionDate)
            ? visionDate
            : todayIso;

      const title = (p.title || '').trim() || rawText.trim();
      if (!title) continue;

      const category = (p.category || '').trim() || 'Khác';
      const paymentMethod = p.paymentMethod === 'cash' ? 'cash' : 'transfer';
      const note =
        [p.note, i === 0 ? visionNote : null]
          .filter((s) => Boolean(s && s.trim()))
          .join(' | ')
          .slice(0, 480) || null;

      normalizedItems.push({
        title,
        category,
        amount: Math.round(amount),
        expenseDate,
        paymentMethod,
        note,
      });
    }

    if (normalizedItems.length === 0) {
      await transport.sendMessage(
        chatId,
        '⚠️ Em chưa đọc được khoản chi và số tiền hợp lệ.\nAnh nhắn rõ tên khoản chi + số tiền (VD: <i>"Cọc 1 triệu nồi đun đường"</i>) hoặc gửi kèm ảnh biên lai CK nhé!',
      );
      return;
    }

    const batchTotal = normalizedItems.reduce((s, it) => s + it.amount, 0);
    const refDate = normalizedItems[0].expenseDate;
    const [yy, mm] = refDate.slice(0, 7).split('-').map(Number);
    const monthStart = new Date(Date.UTC(yy, mm - 1, 1));
    const nextMonthStart = new Date(Date.UTC(yy, mm, 1));
    const monthAgg = await this.prisma.expenseVoucher.aggregate({
      where: {
        isHidden: false,
        expenseDate: { gte: monthStart, lt: nextMonthStart },
      },
      _sum: { amount: true },
    });
    const currentMonthSpent = Math.round(Number(monthAgg._sum.amount ?? 0));

    const draftId = this.expenseVoucherStore.create('pc', normalizedItems);

    const lines: string[] = [
      normalizedItems.length > 1
        ? `💸 <b>XÁC NHẬN LẬP ${normalizedItems.length} PHIẾU CHI</b>`
        : `💸 <b>XÁC NHẬN LẬP PHIẾU CHI</b>`,
    ];

    if (normalizedItems.length === 1) {
      const it = normalizedItems[0];
      lines.push(
        `• Khoản chi: <b>${escapeHtml(it.title)}</b>`,
        `• Loại chi: <b>${escapeHtml(it.category)}</b>`,
        `• Số tiền: <b>${formatVnd(it.amount)}</b> (${it.paymentMethod === 'cash' ? 'Tiền mặt' : 'Chuyển khoản'})`,
        `• Ngày chi: <b>${fmtIsoDate(it.expenseDate)}</b>`,
      );
      if (it.note) lines.push(`• Ghi chú: <i>${escapeHtml(it.note)}</i>`);
    } else {
      lines.push('');
      normalizedItems.forEach((it, idx) => {
        lines.push(
          `${idx + 1}. <b>${escapeHtml(it.title)}</b> — <b>${formatVnd(it.amount)}</b>`,
          `   ↳ Loại: <i>${escapeHtml(it.category)}</i> • ${fmtIsoDate(it.expenseDate)} (${it.paymentMethod === 'cash' ? 'Tiền mặt' : 'CK'})`,
        );
      });
      lines.push('', `🧾 Tổng đợt này: <b>${formatVnd(batchTotal)}</b>`);
    }

    lines.push(
      '',
      `📊 Tổng đã chi tháng ${String(mm).padStart(2, '0')}/${yy}: <b>${formatVnd(currentMonthSpent)}</b> → sau khi duyệt: <b>${formatVnd(currentMonthSpent + batchTotal)}</b>`,
      '',
      `👇 Bấm duyệt để lưu vào Báo cáo tháng:`,
    );

    const confirmLabel =
      normalizedItems.length > 1
        ? `✅ Duyệt & Lưu ${normalizedItems.length} Phiếu Chi`
        : '✅ Duyệt & Lưu Phiếu Chi';

    await transport.sendMessage(chatId, lines.join('\n'), {
      inline_keyboard: [
        [
          { text: confirmLabel, callback_data: `expensevoucher:confirm:${draftId}` },
          { text: '❌ Hủy', callback_data: `expensevoucher:cancel:${draftId}` },
        ],
      ],
    });
  }

  hasExpenseVoucherDraft(draftId: string): boolean {
    return Boolean(this.expenseVoucherStore.get(draftId));
  }

  isExpenseVoucherLocked(draftId: string): boolean {
    return this.expenseVoucherStore.isLocked(draftId);
  }

  cancelExpenseVoucherDraft(draftId: string): void {
    this.expenseVoucherStore.delete(draftId);
  }

  async confirmExpenseVoucherDraft(draftId: string, actor: string): Promise<string> {
    if (!this.expenseVouchersService) {
      return '⚠️ Hệ thống phiếu chi chưa sẵn sàng.';
    }
    const items = this.expenseVoucherStore.get(draftId);
    if (!items) {
      return '⚠️ Phiếu chi nháp này đã hết hạn hoặc đã được duyệt trước đó.';
    }
    this.expenseVoucherStore.delete(draftId);
    this.expenseVoucherStore.lock(draftId);

    try {
      const userId = await this.getDefaultAdminUserId();
      const createdList: Array<{
        code: string;
        title: string;
        category: string;
        amount: number;
        expenseDate: string;
      }> = [];

      for (const item of items) {
        const created = await this.expenseVouchersService.createVoucher(
          {
            expenseDate: item.expenseDate,
            title: item.title,
            category: item.category,
            amount: item.amount,
            paymentMethod: item.paymentMethod,
            note: item.note,
          },
          userId,
        );
        createdList.push({
          code: created.code,
          title: created.title,
          category: created.category,
          amount: created.amount,
          expenseDate: created.expenseDate,
        });
      }

      const totalSaved = createdList.reduce((s, c) => s + c.amount, 0);

      if (createdList.length === 1) {
        const c = createdList[0];
        return [
          `✅ <b>ĐÃ LƯU PHIẾU CHI #${escapeHtml(c.code)}</b>`,
          `• Khoản chi: <b>${escapeHtml(c.title)}</b>`,
          `• Loại chi: <b>${escapeHtml(c.category)}</b>`,
          `• Số tiền: <b>${formatVnd(c.amount)}</b>`,
          `• Ngày chi: <b>${fmtIsoDate(c.expenseDate)}</b>`,
          `• Người duyệt: <b>${escapeHtml(actor)}</b>`,
        ].join('\n');
      }

      return [
        `✅ <b>ĐÃ LƯU ${createdList.length} PHIẾU CHI (${formatVnd(totalSaved)})</b>`,
        `• Người duyệt: <b>${escapeHtml(actor)}</b>`,
        '',
        ...createdList.map(
          (c, i) =>
            `${i + 1}. <b>#${escapeHtml(c.code)}</b> — ${escapeHtml(c.title)} (<i>${escapeHtml(c.category)}</i>): <b>${formatVnd(c.amount)}</b>`,
        ),
      ].join('\n');
    } catch (err: any) {
      return `⚠️ Lỗi khi lưu phiếu chi: ${escapeHtml(err?.message || 'Unknown error')}`;
    } finally {
      this.expenseVoucherStore.unlock(draftId);
    }
  }
}
