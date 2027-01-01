import { Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  OrderAiParserService,
  ParsedAiOrderCard,
} from '../../orders/order-ai-parser.service';
import { OrdersService } from '../../orders/orders.service';
import {
  escapeHtml,
  formatVnd,
  getVnTodayIso,
  TtlDraftStore,
} from '../utils/telegram-format.util';
import {
  fmtIsoDate,
  getDefaultAdminUserId,
  MAX_PHOTOS_PER_BATCH,
  normalizePhotoFileIds,
  runWithConcurrency,
  TelegramTransport,
} from './telegram-workflow.shared';

@Injectable()
export class TelegramOrderWorkflow {
  private readonly aiOrdersStore = new TtlDraftStore<ParsedAiOrderCard[]>(60 * 60 * 1000);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly orderAiParser?: OrderAiParserService,
    @Optional() private readonly ordersService?: OrdersService,
  ) {}

  formatAiOrderCardsPreview(
    allOrders: ParsedAiOrderCard[],
    headerTitle: string,
    extraSubHeader?: string,
  ): { text: string; validOrderCount: number } {
    const lines: string[] = [headerTitle];
    if (extraSubHeader) lines.push(extraSubHeader);
    lines.push('');

    let validOrderCount = 0;
    allOrders.forEach((ord, idx) => {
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
        const retTag = it.returnedQty > 0 ? ` • 🔄 Trả/đổi: <b>${it.returnedQty}</b>` : '';
        if (it.productId && it.productName) {
          validItems++;
          const warnTag = it.confidence === 'needs_review' ? ' ⚠️' : '';
          lines.push(
            `   - ${escapeHtml(it.productName)} × <b>${it.qty}</b> (${formatVnd(it.unitPrice)})${retTag}${warnTag}`,
          );
        } else {
          lines.push(
            `   - ⚠️ <i>${escapeHtml(it.rawText)} × ${it.qty}${it.returnedQty > 0 ? ` (Trả/đổi: ${it.returnedQty})` : ''} (chưa khớp danh mục)</i>`,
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

    return { text: lines.join('\n'), validOrderCount };
  }

  async handleAiOrderFromTelegram(
    transport: TelegramTransport,
    chatId: number,
    rawBodyText: string,
    photoFileIds?: string | string[],
    options?: { isReturnExchange?: boolean },
  ): Promise<void> {
    if (!this.orderAiParser || !this.ordersService) {
      await transport.sendMessage(chatId, '⚠️ Tính năng AI tách đơn chưa được khởi tạo.');
      return;
    }

    const { ids: fileIds, truncated } = normalizePhotoFileIds(photoFileIds);
    const returnRegex =
      /(trả\s*hàng|tra\s*hang|đổi\s*trả|doi\s*tra|đổi\s*date|doi\s*date|hàng\s*trả|hang\s*tra|thu\s*hồi|thu\s*hoi|bù\s*date|bu\s*date)/i;
    const isReturnExchange =
      Boolean(options?.isReturnExchange) || returnRegex.test(rawBodyText || '');

    const modeTag = isReturnExchange ? ' (giao kèm đổi trả)' : '';
    const truncTag =
      truncated > 0 ? ` (tối đa ${MAX_PHOTOS_PER_BATCH} ảnh/lượt, bỏ qua ${truncated} ảnh dư)` : '';
    await transport.sendMessage(
      chatId,
      fileIds.length > 1
        ? `✨ Đang phân tích <b>${fileIds.length} ảnh</b> đơn hàng${modeTag} bằng AI...${truncTag}`
        : `✨ Đang phân tích đơn hàng${modeTag} bằng AI...`,
    );

    try {
      const allOrders: ParsedAiOrderCard[] = [];
      const failedImages: number[] = [];

      if (fileIds.length === 0) {
        const parsed = await this.orderAiParser.parseOrdersWithAi({
          text: rawBodyText || undefined,
          isReturnExchange,
        });
        allOrders.push(...(parsed.orders || []));
      } else {
        const batchResults = await runWithConcurrency(fileIds, 3, async (fid, idx) => {
          const downloaded = await transport.downloadPhotoAsBase64(fid);
          if (!downloaded) {
            return { idx, orders: [] as ParsedAiOrderCard[], failed: true };
          }
          try {
            const parsed = await this.orderAiParser!.parseOrdersWithAi({
              text: rawBodyText || undefined,
              imageBase64: downloaded.base64,
              mimeType: downloaded.mimeType,
              isReturnExchange,
            });
            return { idx, orders: parsed.orders || [], failed: false };
          } catch {
            return { idx, orders: [] as ParsedAiOrderCard[], failed: true };
          }
        });

        for (const r of batchResults) {
          if (r.failed) failedImages.push(r.idx + 1);
          else allOrders.push(...r.orders);
        }
      }

      if (allOrders.length === 0) {
        await transport.sendMessage(
          chatId,
          '⚠️ AI không tìm thấy dòng sản phẩm hợp lệ nào trong tin nhắn/ảnh vừa gửi. Vui lòng thử gửi rõ hơn!',
        );
        return;
      }

      const draftId = this.aiOrdersStore.create('ai', allOrders);

      const headerTitle = isReturnExchange
        ? `🔄 <b>XEM TRƯỚC ĐƠN GIAO KÈM ĐỔI TRẢ (${allOrders.length} PHIẾU${fileIds.length > 1 ? ` TỪ ${fileIds.length} ẢNH` : ''})</b>`
        : `✨ <b>XEM TRƯỚC ĐƠN AI (${allOrders.length} PHIẾU${fileIds.length > 1 ? ` TỪ ${fileIds.length} ẢNH` : ''})</b>`;

      const { text: previewBody, validOrderCount } = this.formatAiOrderCardsPreview(
        allOrders,
        headerTitle,
      );
      const lines: string[] = [previewBody];

      if (failedImages.length > 0) {
        lines.push(
          `⚠️ <i>Không đọc được ảnh số: ${failedImages.join(', ')} (ảnh mờ hoặc lỗi kết nối AI).</i>`,
          '',
        );
      }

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

}
