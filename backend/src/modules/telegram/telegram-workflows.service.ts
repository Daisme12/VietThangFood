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
  getVnNow,
  getVnTodayIso,
  TtlDraftStore,
} from './utils/telegram-format.util';

export interface TelegramSenderInfo {
  id?: number;
  first_name?: string;
  last_name?: string;
  username?: string;
}

export interface ResolvedShipperInfo {
  id: number;
  name: string;
  feeType: 'fixed' | 'per_qty';
  unitFee: number;
  matchedBy: 'mapped' | 'name';
}

interface TelegramShipperMapEntry {
  shipperId: number;
  shipperName: string;
  telegramName: string;
  telegramUsername?: string;
  mappedAt: string;
}

const TELEGRAM_SHIPPER_MAP_KEY = 'telegram_shipper_map_v1';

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
  overrideShipper?: {
    id: number;
    name: string;
    feeType: 'fixed' | 'per_qty';
    unitFee: number;
  } | null;
  skipShippingFee?: boolean;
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
const MAX_PHOTOS_PER_BATCH = 10;

async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const runner = async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx], idx);
    }
  };
  const workers = Array.from({ length: Math.min(limit, items.length) }, () => runner());
  await Promise.all(workers);
  return results;
}

@Injectable()
export class TelegramWorkflowsService {
  private readonly aiOrdersStore = new TtlDraftStore<ParsedAiOrderCard[]>(60 * 60 * 1000);
  private readonly pxkBatchStore = new TtlDraftStore<PendingPxkBatch>(30 * 60 * 1000);
  private readonly debtReceiptStore = new TtlDraftStore<PendingDebtReceipt[]>(30 * 60 * 1000);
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

  private normalizePhotoFileIds(photoFileIds?: string | string[]): {
    ids: string[];
    truncated: number;
  } {
    const raw = Array.isArray(photoFileIds)
      ? photoFileIds.filter(Boolean)
      : photoFileIds
        ? [photoFileIds]
        : [];
    const deduped = Array.from(new Set(raw));
    if (deduped.length > MAX_PHOTOS_PER_BATCH) {
      return {
        ids: deduped.slice(0, MAX_PHOTOS_PER_BATCH),
        truncated: deduped.length - MAX_PHOTOS_PER_BATCH,
      };
    }
    return { ids: deduped, truncated: 0 };
  }

  private async getConfiguredExpenseCategories(): Promise<string[]> {
    return this.prisma.setting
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
  }

  private resolveExpenseCategory(
    rawCategory: string | null | undefined,
    configuredCategories: string[],
  ): string {
    const clean = (rawCategory || '').trim();
    if (configuredCategories.length === 0) return clean || 'Chưa phân loại';
    if (clean) {
      const exact = configuredCategories.find((c) => c.toLowerCase() === clean.toLowerCase());
      if (exact) return exact;
      const targetNorm = normalizeVnText(clean);
      const fuzzy = configuredCategories.find(
        (c) =>
          normalizeVnText(c) === targetNorm ||
          normalizeVnText(c).includes(targetNorm) ||
          targetNorm.includes(normalizeVnText(c)),
      );
      if (fuzzy) return fuzzy;
    }
    const otherCat = configuredCategories.find((c) => c.toLowerCase().includes('khác'));
    return otherCat || configuredCategories[0];
  }

  /**
   * Hàm dùng chung để format thẻ xem trước đơn AI (dùng cho cả Telegram /order và đơn đẩy từ Zalo).
   */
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

    const { ids: fileIds, truncated } = this.normalizePhotoFileIds(photoFileIds);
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

  // ===========================================================================
  // 3. PXK SCAN & BATCH CONFIRM (/pxk)
  // ===========================================================================

  async handlePxkScanFromTelegram(
    transport: TelegramTransport,
    chatId: number,
    rawFileIds: string[],
    options?: {
      overrideShipper?: ResolvedShipperInfo | null;
      skipShippingFee?: boolean;
      senderLabel?: string;
      isShipGroup?: boolean;
    },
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

    const shipperBanner = options?.overrideShipper
      ? ` (Ship: <b>${escapeHtml(options.overrideShipper.name)}</b>)`
      : options?.skipShippingFee
        ? ` (Admin / Tự giao — không tính ship)`
        : '';
    await transport.sendMessage(
      chatId,
      `🔍 Đang tải và quét <b>${fileIds.length} ảnh</b> phiếu giao hàng${shipperBanner} bằng AI + đối soát MySQL...`,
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

      const overrideShipper = options?.overrideShipper ?? null;
      let estimatedShipFee = 0;
      if (overrideShipper && readyCards.length > 0) {
        if (overrideShipper.feeType === 'per_qty') {
          let shipperProdFees: Record<string, number> = {};
          try {
            const feeRow = await this.prisma.setting.findUnique({
              where: { settingKey: 'shipper_product_fees_v1' },
            });
            if (feeRow?.settingValue) {
              const allFees = JSON.parse(feeRow.settingValue);
              if (allFees && typeof allFees === 'object') {
                shipperProdFees = allFees[String(overrideShipper.id)] ?? {};
              }
            }
          } catch {
            // ignore
          }
          estimatedShipFee = Math.round(
            readyCards.reduce(
              (sum, c) =>
                sum +
                c.items.reduce((s, it) => {
                  const qty = Math.max(0, Number(it.actualQty) || 0);
                  const customRate =
                    it.productId != null
                      ? shipperProdFees[String(it.productId)]
                      : undefined;
                  const rate =
                    customRate !== undefined &&
                    customRate !== null &&
                    Number.isFinite(Number(customRate))
                      ? Math.max(0, Number(customRate))
                      : overrideShipper.unitFee;
                  return s + qty * rate;
                }, 0),
              0,
            ),
          );
        } else {
          const orderIds = readyCards
            .map((c) => Number(c.matchedOrderId))
            .filter((id) => Number.isFinite(id) && id > 0)
            .map((id) => BigInt(id));
          if (orderIds.length > 0) {
            const matchedOrders = await this.prisma.order.findMany({
              where: { id: { in: orderIds } },
              select: { id: true, location: { select: { fixedShipFee: true } } },
            });
            const feeByOrder = new Map(
              matchedOrders.map((o) => [
                o.id.toString(),
                Number(o.location?.fixedShipFee ?? 0),
              ]),
            );
            estimatedShipFee = Math.round(
              readyCards.reduce(
                (sum, c) => sum + (feeByOrder.get(String(c.matchedOrderId)) ?? 0),
                0,
              ),
            );
          }
        }
      }

      const lines: string[] = [
        `📋 <b>KẾT QUẢ QUÉT ${cards.length} ẢNH PHIẾU GIAO HÀNG</b>`,
        ...(overrideShipper
          ? [
              `🚚 Shipper ghi nhận: <b>${escapeHtml(overrideShipper.name)}</b>${
                readyCards.length > 0
                  ? ` • Tiền ship dự kiến: <b>${formatVnd(estimatedShipFee)}</b>`
                  : ''
              }`,
            ]
          : options?.skipShippingFee
            ? [
                `👤 Người gửi: <b>${escapeHtml(options.senderLabel || 'Admin')}</b> — <b>Không tính tiền ship (0 đ)</b>`,
                `ℹ️ <i>Nếu đây là Shipper mới chưa liên kết, gõ <code>/mapship TênShip</code> trước khi gửi ảnh.</i>`,
              ]
            : []),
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

      const draftId = this.pxkBatchStore.create('pxk', {
        cards,
        images,
        overrideShipper: overrideShipper
          ? {
              id: overrideShipper.id,
              name: overrideShipper.name,
              feeType: overrideShipper.feeType,
              unitFee: overrideShipper.unitFee,
            }
          : null,
        skipShippingFee: Boolean(options?.skipShippingFee && !overrideShipper),
      });

      const confirmBtnLabel = overrideShipper
        ? `✅ Duyệt & Tạo ${readyCards.length} PXK (${overrideShipper.name})`
        : options?.skipShippingFee
          ? `✅ Duyệt & Tạo ${readyCards.length} PXK (Không tính ship)`
          : `✅ Duyệt & Tạo ${readyCards.length} PXK`;

      lines.push('', `👇 Bấm nút bên dưới để tạo ngay <b>${readyCards.length} PXK</b>:`);

      await transport.sendMessage(chatId, lines.join('\n'), {
        inline_keyboard: [
          [
            {
              text: confirmBtnLabel,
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
            shipperId: draft.overrideShipper?.id,
            skipShippingFee: draft.skipShippingFee,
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
      if (draft.overrideShipper) {
        out.push(`• Shipper: <b>${escapeHtml(draft.overrideShipper.name)}</b>`);
      } else if (draft.skipShippingFee) {
        out.push(`• Tiền ship: <b>0 đ</b> (Admin / Tự giao — không tính ship)`);
      }
      if (res.totalShippingFee > 0) {
        out.push(`• Tiền ship ghi nhận: <b>${formatVnd(res.totalShippingFee)}</b>`);
      }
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
    photoFileIds?: string | string[],
  ): Promise<void> {
    if (!this.debtReceiptsService) {
      await transport.sendMessage(
        chatId,
        '⚠️ Tính năng lập phiếu thu công nợ chưa được khởi tạo.',
      );
      return;
    }

    const { ids: fileIds, truncated } = this.normalizePhotoFileIds(photoFileIds);

    const customers = await this.prisma.customer.findMany({
      where: { isHidden: false },
      include: {
        locations: {
          where: { isHidden: false },
          select: { id: true, name: true, code: true },
        },
      },
    });

    const matchCustomerAndLocation = (
      custQuery: string,
      locQuery: string,
      extraText: string,
    ) => {
      const locQueryNorm = normalizeVnText(locQuery);
      const custQueryNorm = normalizeVnText(custQuery);
      const combinedNorm = normalizeVnText([custQuery, locQuery, extraText].filter(Boolean).join(' '));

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
      if (matchedCustomer && !matchedLocation && locQueryNorm) {
        const loc = matchedCustomer.locations.find((l) => {
          const ln = normalizeVnText(l.name);
          return ln.includes(locQueryNorm) || locQueryNorm.includes(ln);
        });
        if (loc) matchedLocation = { id: loc.id, name: loc.name };
      }

      return { matchedCustomer, matchedLocation };
    };

    const periodFrom =
      params.periodFrom && /^\d{4}-\d{2}-\d{2}$/.test(params.periodFrom)
        ? params.periodFrom
        : null;
    const periodTo =
      params.periodTo && /^\d{4}-\d{2}-\d{2}$/.test(params.periodTo)
        ? params.periodTo
        : null;
    const todayIso = getVnTodayIso();

    // Đọc 0, 1 hoặc nhiều ảnh biên lai chuyển khoản (tối đa 10 ảnh/lượt)
    const visionEntries: Array<{
      index: number;
      amount: number | null;
      receiptDate: string | null;
      transferNote: string | null;
      senderName: string | null;
    }> = [];

    if (fileIds.length > 0 && this.telegramAgent) {
      const truncTag =
        truncated > 0
          ? ` (tối đa ${MAX_PHOTOS_PER_BATCH} ảnh/lượt, bỏ qua ${truncated} ảnh dư)`
          : '';
      await transport.sendMessage(
        chatId,
        fileIds.length > 1
          ? `🔎 Đang đọc <b>${fileIds.length} ảnh</b> biên lai chuyển khoản &amp; đối chiếu công nợ...${truncTag}`
          : '🔎 Đang đọc ảnh biên lai chuyển khoản & đối chiếu công nợ...',
      );

      const parsedPhotos = await runWithConcurrency(fileIds, 3, async (fid, idx) => {
        const downloaded = await transport.downloadPhotoAsBase64(fid);
        if (!downloaded) {
          return {
            index: idx + 1,
            amount: null,
            receiptDate: null,
            transferNote: null,
            senderName: null,
          };
        }
        const v = await this.telegramAgent!.parseTransferReceiptImage(
          downloaded.base64,
          downloaded.mimeType,
          rawText,
        );
        return {
          index: idx + 1,
          amount: v.amount,
          receiptDate: v.receiptDate,
          transferNote: v.transferNote,
          senderName: v.senderName,
        };
      });
      visionEntries.push(...parsedPhotos);
    }

    const drafts: PendingDebtReceipt[] = [];
    const skippedNotes: string[] = [];

    if (visionEntries.length <= 1) {
      const v = visionEntries[0];
      let amount = Number(params.amount ?? 0);
      if ((!amount || amount <= 0) && v?.amount && v.amount > 0) {
        amount = v.amount;
      }
      const receiptDate =
        params.receiptDate && /^\d{4}-\d{2}-\d{2}$/.test(params.receiptDate)
          ? params.receiptDate
          : v?.receiptDate && /^\d{4}-\d{2}-\d{2}$/.test(v.receiptDate)
            ? v.receiptDate
            : todayIso;

      const { matchedCustomer, matchedLocation } = matchCustomerAndLocation(
        params.customerQuery || '',
        params.locationQuery || '',
        [v?.transferNote, v?.senderName, rawText].filter(Boolean).join(' '),
      );

      if (!matchedCustomer) {
        await transport.sendMessage(
          chatId,
          `⚠️ Em chưa nhận diện được tên <b>Khách hàng</b> hoặc <b>Địa điểm</b> trong hệ thống.\nAnh nhắn rõ tên khách hàng hoặc điểm giao (VD: <i>"Thu tiền GenZ Cinema Tân Khai từ 01/11 đến 15/11"</i>) nhé!`,
        );
        return;
      }
      if (!amount || amount <= 0) {
        await transport.sendMessage(
          chatId,
          `⚠️ Em đã nhận diện khách <b>${escapeHtml(matchedCustomer.name)}</b>${matchedLocation ? ` (${escapeHtml(matchedLocation.name)})` : ''}, nhưng chưa đọc được <b>số tiền thu</b>.\nAnh gửi kèm ảnh biên lai chuyển khoản rõ số tiền hoặc nhắn thêm số tiền giúp em nhé!`,
        );
        return;
      }

      const finalNote =
        [params.noteText, v?.transferNote]
          .filter((s) => Boolean(s && s.trim()))
          .join(' | ')
          .slice(0, 480) || null;

      drafts.push({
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
    } else {
      for (const v of visionEntries) {
        if (!v.amount || v.amount <= 0) {
          skippedNotes.push(`Ảnh #${v.index}: chưa đọc được số tiền`);
          continue;
        }
        const { matchedCustomer, matchedLocation } = matchCustomerAndLocation(
          params.customerQuery || '',
          params.locationQuery || '',
          [v.transferNote, v.senderName, rawText].filter(Boolean).join(' '),
        );
        if (!matchedCustomer) {
          skippedNotes.push(
            `Ảnh #${v.index} (${formatVnd(v.amount)}): chưa khớp tên khách hàng (${escapeHtml(v.senderName || v.transferNote || 'không rõ')})`,
          );
          continue;
        }
        const receiptDate =
          v.receiptDate && /^\d{4}-\d{2}-\d{2}$/.test(v.receiptDate)
            ? v.receiptDate
            : params.receiptDate && /^\d{4}-\d{2}-\d{2}$/.test(params.receiptDate)
              ? params.receiptDate
              : todayIso;
        const finalNote =
          [v.transferNote, params.noteText && params.noteText !== rawText ? params.noteText : null]
            .filter((s) => Boolean(s && s.trim()))
            .join(' | ')
            .slice(0, 480) || null;

        drafts.push({
          customerId: matchedCustomer.id,
          customerName: matchedCustomer.name,
          locationId: matchedLocation?.id ?? null,
          locationName: matchedLocation?.name ?? null,
          receiptDate,
          periodFrom,
          periodTo,
          amount: Math.round(v.amount),
          paymentMethod: params.paymentMethod === 'cash' ? 'cash' : 'transfer',
          note: finalNote,
        });
      }
    }

    if (drafts.length === 0) {
      const reasonText =
        skippedNotes.length > 0 ? `\n\n<b>Chi tiết:</b>\n• ${skippedNotes.join('\n• ')}` : '';
      await transport.sendMessage(
        chatId,
        `⚠️ Em chưa khớp được phiếu thu hợp lệ nào từ ${fileIds.length} ảnh vừa gửi.${reasonText}\n\nAnh thử ghi kèm tên khách hàng giúp em nhé!`,
      );
      return;
    }

    const draftId = this.debtReceiptStore.create('pt', drafts);
    const lines: string[] = [];

    if (drafts.length === 1) {
      const d = drafts[0];
      const matchedCus = customers.find((c) => c.id === d.customerId);
      const currentDebt = await this.reportsService.computeSingleCustomerDebt(
        d.customerId,
        Number(matchedCus?.openingDebt ?? 0),
      );
      const afterDebt = currentDebt - d.amount;

      lines.push(
        `💰 <b>XÁC NHẬN LẬP PHIẾU THU CÔNG NỢ</b>`,
        `• Khách hàng: <b>${escapeHtml(d.customerName)}</b>`,
        `• Địa điểm: <b>${escapeHtml(d.locationName || 'Tất cả điểm (Thu chung KH)')}</b>`,
        `• Số tiền thu: <b>${formatVnd(d.amount)}</b>`,
        `• Ngày thu: <b>${fmtIsoDate(d.receiptDate)}</b> (${d.paymentMethod === 'cash' ? 'Tiền mặt' : 'Chuyển khoản'})`,
      );
      if (d.periodFrom || d.periodTo) {
        lines.push(
          `• Kỳ công nợ: <b>${d.periodFrom ? fmtIsoDate(d.periodFrom) : '...'} → ${d.periodTo ? fmtIsoDate(d.periodTo) : '...'}</b>`,
        );
      }
      if (d.note) {
        lines.push(`• Ghi chú: <i>${escapeHtml(d.note)}</i>`);
      }
      lines.push(
        '',
        `📊 Công nợ hiện tại: <b>${formatVnd(currentDebt)}</b>`,
        `↳ Sau khi duyệt: <b>${afterDebt <= 0 ? '0 đ (✅ Đã hết nợ!)' : formatVnd(afterDebt)}</b>`,
      );
    } else {
      const totalBatch = drafts.reduce((s, d) => s + d.amount, 0);
      lines.push(
        `💰 <b>XÁC NHẬN LẬP ${drafts.length} PHIẾU THU CÔNG NỢ (TỪ ${fileIds.length} ẢNH)</b>`,
        '',
      );
      drafts.forEach((d, idx) => {
        lines.push(
          `${idx + 1}. <b>${escapeHtml(d.customerName)}</b>${d.locationName ? ` (${escapeHtml(d.locationName)})` : ''} — <b>${formatVnd(d.amount)}</b>`,
          `   ↳ Ngày: ${fmtIsoDate(d.receiptDate)}${d.note ? ` • <i>${escapeHtml(d.note.slice(0, 90))}</i>` : ''}`,
        );
      });
      lines.push('', `🧾 Tổng thu đợt này: <b>${formatVnd(totalBatch)}</b>`);
    }

    if (skippedNotes.length > 0) {
      lines.push('', `⚠️ <b>Ảnh chưa khớp (${skippedNotes.length}):</b>`);
      skippedNotes.forEach((n) => lines.push(`• ${n}`));
    }

    lines.push('', `👇 Bấm duyệt để lưu vào Báo cáo tháng:`);

    const confirmLabel =
      drafts.length > 1
        ? `✅ Duyệt & Lưu ${drafts.length} Phiếu Thu`
        : '✅ Duyệt & Lưu Phiếu Thu';

    await transport.sendMessage(chatId, lines.join('\n'), {
      inline_keyboard: [
        [
          {
            text: confirmLabel,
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
    const drafts = this.debtReceiptStore.get(draftId);
    if (!drafts || drafts.length === 0) {
      return '⚠️ Phiếu thu nháp này đã hết hạn hoặc đã được xử lý trước đó.';
    }
    this.debtReceiptStore.delete(draftId);
    this.debtReceiptStore.lock(draftId);

    try {
      const userId = await this.getDefaultAdminUserId();
      const createdList: Array<{
        code: string;
        customerName: string;
        locationName: string | null;
        amount: number;
        paymentMethod: string;
        receiptDate: string;
        periodFrom: string | null;
        periodTo: string | null;
      }> = [];

      for (const draft of drafts) {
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
        createdList.push(created);
      }

      if (createdList.length === 1) {
        const created = createdList[0];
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
      }

      const totalSaved = createdList.reduce((s, c) => s + Number(c.amount ?? 0), 0);
      const lines = [
        `✅ <b>ĐÃ LƯU ${createdList.length} PHIẾU THU CÔNG NỢ</b>`,
        `• Người duyệt: <b>${escapeHtml(actor)}</b>`,
        '',
        ...createdList.map(
          (c, i) =>
            `${i + 1}. <b>#${escapeHtml(c.code)}</b> — ${escapeHtml(c.customerName)}${c.locationName ? ` (${escapeHtml(c.locationName)})` : ''}: <b>${formatVnd(c.amount)}</b>`,
        ),
        '',
        `🧾 Tổng đã lưu: <b>${formatVnd(totalSaved)}</b>`,
      ];
      return lines.join('\n');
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
    photoFileIds?: string | string[],
  ): Promise<void> {
    if (!this.expenseVouchersService) {
      await transport.sendMessage(chatId, '⚠️ Tính năng lập phiếu chi chưa được khởi tạo.');
      return;
    }

    const { ids: fileIds, truncated } = this.normalizePhotoFileIds(photoFileIds);
    const configuredCategories = await this.getConfiguredExpenseCategories();
    const todayIso = getVnTodayIso();
    const normalizedItems: PendingExpenseVoucherItem[] = [];
    const failedImages: number[] = [];

    if (fileIds.length > 1 && this.telegramAgent) {
      const truncTag =
        truncated > 0
          ? ` (tối đa ${MAX_PHOTOS_PER_BATCH} ảnh/lượt, bỏ qua ${truncated} ảnh dư)`
          : '';
      await transport.sendMessage(
        chatId,
        `🔎 Đang đọc <b>${fileIds.length} ảnh</b> biên lai / hóa đơn để lập phiếu chi...${truncTag}`,
      );

      const visionList = await runWithConcurrency(fileIds, 3, async (fid, idx) => {
        const downloaded = await transport.downloadPhotoAsBase64(fid);
        if (!downloaded) return { idx: idx + 1, vision: null };
        const vision = await this.telegramAgent!.parseTransferReceiptImage(
          downloaded.base64,
          downloaded.mimeType,
          rawText,
          configuredCategories,
        );
        return { idx: idx + 1, vision };
      });

      const defaultCategoryFromArgs = rawItems[0]?.category;
      const defaultMethod: 'transfer' | 'cash' =
        rawItems[0]?.paymentMethod === 'cash' ? 'cash' : 'transfer';

      for (const entry of visionList) {
        const v = entry.vision;
        if (!v || !v.amount || v.amount <= 0) {
          failedImages.push(entry.idx);
          continue;
        }
        const expenseDate =
          v.receiptDate && /^\d{4}-\d{2}-\d{2}$/.test(v.receiptDate)
            ? v.receiptDate
            : todayIso;
        const title =
          (v.transferNote || '').trim() ||
          (v.recipientName ? `Chuyển khoản ${v.recipientName.trim()}` : '') ||
          rawText.trim() ||
          `Khoản chi (Ảnh #${entry.idx})`;
        const category = this.resolveExpenseCategory(
          v.suggestedCategory || defaultCategoryFromArgs,
          configuredCategories,
        );
        const note =
          [v.recipientName ? `Người nhận: ${v.recipientName}` : null, rawText.trim() || null]
            .filter(Boolean)
            .join(' | ')
            .slice(0, 480) || null;

        normalizedItems.push({
          title,
          category,
          amount: Math.round(v.amount),
          expenseDate,
          paymentMethod: defaultMethod,
          note,
        });
      }
    } else {
      const inputItems = rawItems.length > 0 ? [...rawItems] : [{ title: rawText }];
      let visionAmount: number | null = null;
      let visionDate: string | null = null;
      let visionNote: string | null = null;
      let visionCategory: string | null = null;

      if (fileIds.length === 1 && this.telegramAgent) {
        await transport.sendMessage(
          chatId,
          '🔎 Đang đọc ảnh biên lai chuyển khoản để tạo phiếu chi...',
        );
        const downloaded = await transport.downloadPhotoAsBase64(fileIds[0]);
        if (downloaded) {
          const vision = await this.telegramAgent.parseTransferReceiptImage(
            downloaded.base64,
            downloaded.mimeType,
            rawText,
            configuredCategories,
          );
          visionAmount = vision.amount;
          visionDate = vision.receiptDate;
          visionNote = vision.transferNote;
          visionCategory = vision.suggestedCategory;
        }
      }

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

        const title = (p.title || '').trim() || visionNote || rawText.trim();
        if (!title) continue;

        const category = this.resolveExpenseCategory(
          p.category || (i === 0 ? visionCategory : null),
          configuredCategories,
        );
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
    }

    if (normalizedItems.length === 0) {
      await transport.sendMessage(
        chatId,
        '⚠️ Em chưa đọc được khoản chi và số tiền hợp lệ.\nAnh nhắn rõ tên khoản chi + số tiền (VD: <i>"Cọc 1 triệu nồi đun đường"</i>) hoặc gửi kèm 1–10 ảnh biên lai CK rõ số tiền nhé!',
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

    if (failedImages.length > 0) {
      lines.push(
        '',
        `⚠️ <i>Không đọc được số tiền ở ảnh số: ${failedImages.join(', ')}.</i>`,
      );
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

  // ===========================================================================
  // 6. NHÓM TELEGRAM SHIP: MAP SHIPPER & TRA LƯƠNG SHIP (/mapship, /ds_ship, /luongship)
  // ===========================================================================

  private formatTelegramSenderName(sender?: TelegramSenderInfo): string {
    const full = [sender?.first_name, sender?.last_name]
      .filter((s) => Boolean(s && s.trim()))
      .join(' ')
      .trim();
    if (full) return full;
    if (sender?.username) return `@${sender.username}`;
    return sender?.id ? `User #${sender.id}` : 'Không rõ';
  }

  private async getTelegramShipperMap(): Promise<Record<string, TelegramShipperMapEntry>> {
    try {
      const row = await this.prisma.setting.findUnique({
        where: { settingKey: TELEGRAM_SHIPPER_MAP_KEY },
      });
      if (!row?.settingValue) return {};
      const parsed = JSON.parse(row.settingValue);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  private async saveTelegramShipperMap(
    map: Record<string, TelegramShipperMapEntry>,
  ): Promise<void> {
    const json = JSON.stringify(map);
    await this.prisma.setting.upsert({
      where: { settingKey: TELEGRAM_SHIPPER_MAP_KEY },
      update: { settingValue: json },
      create: {
        settingKey: TELEGRAM_SHIPPER_MAP_KEY,
        settingValue: json,
        description: 'Liên kết Telegram User ID với Shipper trong ERP',
      },
    });
  }

  /**
   * Chỉ nhận diện Shipper khi tài khoản Telegram đã được liên kết rõ ràng bằng /mapship (theo Telegram User ID).
   * KHÔNG tự đoán theo tên để tránh trường hợp Admin (tên Telegram trùng chữ với shipper) bị tính nhầm vào tiền ship.
   */
  async resolveTelegramSenderShipper(
    sender?: TelegramSenderInfo,
  ): Promise<ResolvedShipperInfo | null> {
    if (!sender?.id) return null;

    const map = await this.getTelegramShipperMap();
    const entry = map[String(sender.id)];
    if (!entry) return null;

    const found = await this.prisma.shipper.findFirst({
      where: { id: entry.shipperId, isHidden: false },
    });
    if (!found) return null;

    return {
      id: found.id,
      name: found.name,
      feeType: found.feeType === 'per_qty' ? 'per_qty' : 'fixed',
      unitFee: Number(found.unitFee ?? 0),
      matchedBy: 'mapped',
    };
  }

  async handleMapShipCommand(
    transport: TelegramTransport,
    chatId: number,
    text: string,
    sender?: TelegramSenderInfo,
    repliedSender?: TelegramSenderInfo,
  ): Promise<void> {
    const query = text.replace(/^\/mapship(?:@\w+)?\s*/i, '').trim();
    const targetUser = repliedSender?.id ? repliedSender : sender;
    if (!targetUser?.id) {
      await transport.sendMessage(
        chatId,
        '⚠️ Không xác định được Telegram ID người dùng để liên kết.',
      );
      return;
    }

    const shippers = await this.prisma.shipper.findMany({
      where: { isHidden: false },
      orderBy: { name: 'asc' },
    });

    if (!query) {
      const listText =
        shippers.length > 0
          ? shippers.map((s) => `• <b>${escapeHtml(s.name)}</b>`).join('\n')
          : '• <i>Chưa có Shipper nào trong danh mục ERP</i>';
      await transport.sendMessage(
        chatId,
        [
          `🚚 <b>LIÊN KẾT TÀI KHOẢN TELEGRAM VỚI SHIPPER</b>`,
          `Cú pháp: <code>/mapship TênShipper</code> (hoặc reply tin nhắn của shipper rồi gõ <code>/mapship TênShipper</code>).`,
          `Hủy liên kết: <code>/mapship huy</code>`,
          '',
          `<b>Danh sách Shipper trong ERP:</b>`,
          listText,
        ].join('\n'),
      );
      return;
    }

    const map = await this.getTelegramShipperMap();
    const targetName = this.formatTelegramSenderName(targetUser);

    if (/^(huy|hủy|xoa|xóa|remove|clear)$/i.test(query)) {
      if (map[String(targetUser.id)]) {
        const oldName = map[String(targetUser.id)].shipperName;
        delete map[String(targetUser.id)];
        await this.saveTelegramShipperMap(map);
        await transport.sendMessage(
          chatId,
          `✅ Đã hủy liên kết <b>${escapeHtml(targetName)}</b> khỏi Shipper <b>${escapeHtml(oldName)}</b>.`,
        );
      } else {
        await transport.sendMessage(
          chatId,
          `ℹ️ Tài khoản <b>${escapeHtml(targetName)}</b> chưa được liên kết Shipper nào.`,
        );
      }
      return;
    }

    const qNorm = normalizeVnText(query);
    const matched =
      shippers.find((s) => normalizeVnText(s.name) === qNorm) ??
      shippers.find((s) => {
        const sn = normalizeVnText(s.name);
        return sn.includes(qNorm) || qNorm.includes(sn);
      });

    if (!matched) {
      const listText = shippers.map((s) => `• <b>${escapeHtml(s.name)}</b>`).join('\n');
      await transport.sendMessage(
        chatId,
        `⚠️ Không tìm thấy Shipper nào khớp với "<b>${escapeHtml(query)}</b>".\n\n<b>Danh sách Shipper hiện có:</b>\n${listText}`,
      );
      return;
    }

    map[String(targetUser.id)] = {
      shipperId: matched.id,
      shipperName: matched.name,
      telegramName: targetName,
      telegramUsername: targetUser.username,
      mappedAt: new Date().toISOString(),
    };
    await this.saveTelegramShipperMap(map);

    const feeDesc =
      matched.feeType === 'per_qty'
        ? `Theo SL giao (${formatVnd(Number(matched.unitFee ?? 0))}/chai)`
        : 'Khoán theo điểm giao';

    await transport.sendMessage(
      chatId,
      [
        `✅ <b>ĐÃ LIÊN KẾT SHIPPER THÀNH CÔNG</b>`,
        `• Tài khoản Telegram: <b>${escapeHtml(targetName)}</b>`,
        `• Shipper ERP: <b>${escapeHtml(matched.name)}</b>`,
        `• Cách tính ship: <i>${feeDesc}</i>`,
        '',
        `Từ giờ cứ gửi ảnh phiếu giao hàng vào nhóm này, bot sẽ tự gán Ship <b>${escapeHtml(matched.name)}</b> và tính tiền ship tự động!`,
      ].join('\n'),
    );
  }

  async handleListMappedShippers(
    transport: TelegramTransport,
    chatId: number,
  ): Promise<void> {
    const [shippers, map] = await Promise.all([
      this.prisma.shipper.findMany({
        where: { isHidden: false },
        orderBy: { name: 'asc' },
      }),
      this.getTelegramShipperMap(),
    ]);

    if (shippers.length === 0) {
      await transport.sendMessage(chatId, 'ℹ️ Chưa có Shipper nào trong danh mục ERP.');
      return;
    }

    const byShipperId = new Map<number, TelegramShipperMapEntry[]>();
    for (const entry of Object.values(map)) {
      const arr = byShipperId.get(entry.shipperId) ?? [];
      arr.push(entry);
      byShipperId.set(entry.shipperId, arr);
    }

    const lines: string[] = [`🚚 <b>DANH SÁCH LIÊN KẾT SHIPPER</b>`, ''];
    for (const s of shippers) {
      const linked = byShipperId.get(s.id) ?? [];
      const feeTag =
        s.feeType === 'per_qty'
          ? `${formatVnd(Number(s.unitFee ?? 0))}/chai`
          : 'Khoán điểm';
      if (linked.length > 0) {
        const names = linked.map((e) => escapeHtml(e.telegramName)).join(', ');
        lines.push(`✅ <b>${escapeHtml(s.name)}</b> (${feeTag}) → ${names}`);
      } else {
        lines.push(`⚪ <b>${escapeHtml(s.name)}</b> (${feeTag}) → <i>Chưa liên kết</i>`);
      }
    }
    lines.push('', `Gõ <code>/mapship TênShipper</code> để liên kết tài khoản.`);
    await transport.sendMessage(chatId, lines.join('\n'));
  }

  async handleShipperSalaryCommand(
    transport: TelegramTransport,
    chatId: number,
    sender: TelegramSenderInfo | undefined,
    text: string,
  ): Promise<void> {
    const resolved = await this.resolveTelegramSenderShipper(sender);
    if (!resolved) {
      await transport.sendMessage(
        chatId,
        `⚠️ Tài khoản của bạn chưa liên kết Shipper.\nGõ <code>/mapship TênShip</code> (VD: <code>/mapship Doãn</code>) trước rồi gõ <code>/luongship</code> nhé!`,
      );
      return;
    }

    const arg = text
      .replace(/^(?:\/luongship(?:@\w+)?|lương\s*ship|luong\s*ship)\s*/i, '')
      .trim();
    const argNorm = normalizeVnText(arg);
    const vnNow = getVnNow();
    let y = vnNow.getUTCFullYear();
    let m = vnNow.getUTCMonth() + 1; // 1..12
    let startUtc: Date;
    let endUtc: Date;
    let periodLabel: string;

    const dmyMatch = argNorm.match(/^(\d{1,2})[-/](\d{1,2})(?:[-/](\d{4}))?$/);
    if (argNorm.includes('hom nay') || argNorm === 'today') {
      const d = vnNow.getUTCDate();
      startUtc = new Date(Date.UTC(y, m - 1, d, 0, 0, 0));
      endUtc = new Date(Date.UTC(y, m - 1, d, 23, 59, 59, 999));
      periodLabel = `hôm nay (${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y})`;
    } else if (argNorm.includes('hom qua')) {
      const prev = new Date(Date.UTC(y, m - 1, vnNow.getUTCDate() - 1));
      startUtc = new Date(Date.UTC(prev.getUTCFullYear(), prev.getUTCMonth(), prev.getUTCDate(), 0, 0, 0));
      endUtc = new Date(Date.UTC(prev.getUTCFullYear(), prev.getUTCMonth(), prev.getUTCDate(), 23, 59, 59, 999));
      periodLabel = `hôm qua (${String(prev.getUTCDate()).padStart(2, '0')}/${String(prev.getUTCMonth() + 1).padStart(2, '0')}/${prev.getUTCFullYear()})`;
    } else if (dmyMatch && Number(dmyMatch[2]) >= 1 && Number(dmyMatch[2]) <= 12 && Number(dmyMatch[1]) >= 1 && Number(dmyMatch[1]) <= 31 && !/^\d{1,2}[-/]\d{4}$/.test(argNorm)) {
      const d = Number(dmyMatch[1]);
      const mm = Number(dmyMatch[2]);
      const yy = dmyMatch[3] ? Number(dmyMatch[3]) : y;
      startUtc = new Date(Date.UTC(yy, mm - 1, d, 0, 0, 0));
      endUtc = new Date(Date.UTC(yy, mm - 1, d, 23, 59, 59, 999));
      periodLabel = `ngày ${String(d).padStart(2, '0')}/${String(mm).padStart(2, '0')}/${yy}`;
    } else {
      const myMatch = argNorm.match(/^(\d{1,2})[-/](\d{4})$/);
      const mOnlyMatch = argNorm.match(/^(?:thang\s*)?(\d{1,2})$/);
      if (myMatch) {
        m = Number(myMatch[1]);
        y = Number(myMatch[2]);
      } else if (mOnlyMatch) {
        m = Number(mOnlyMatch[1]);
      } else if (argNorm.includes('thang truoc')) {
        m -= 1;
        if (m === 0) {
          m = 12;
          y -= 1;
        }
      }
      if (m < 1 || m > 12) {
        await transport.sendMessage(
          chatId,
          `⚠️ Thời gian không hợp lệ. Cú pháp: <code>/luongship</code>, <code>/luongship hôm nay</code>, <code>/luongship 09/12/2026</code>, <code>/luongship tháng trước</code> hoặc <code>/luongship 11/2026</code>.`,
        );
        return;
      }
      startUtc = new Date(Date.UTC(y, m - 1, 1, 0, 0, 0));
      endUtc = new Date(Date.UTC(y, m, 0, 23, 59, 59, 999));
      periodLabel = `tháng ${String(m).padStart(2, '0')}/${y}`;
    }

    // Đọc bảng giá ship theo từng sản phẩm (shipper_product_fees_v1) để áp dụng Cách A cho PXK cũ đang 0 đ
    let shipperProdFees: Record<string, number> = {};
    try {
      const feeRow = await this.prisma.setting.findUnique({
        where: { settingKey: 'shipper_product_fees_v1' },
      });
      if (feeRow?.settingValue) {
        const allFees = JSON.parse(feeRow.settingValue);
        if (allFees && typeof allFees === 'object') {
          shipperProdFees = allFees[String(resolved.id)] ?? {};
        }
      }
    } catch {
      // ignore
    }

    const pxks = await this.prisma.order.findMany({
      where: {
        kind: 'pxk',
        isHidden: false,
        status: { not: 'cancelled' },
        shipperId: resolved.id,
        orderDate: { gte: startUtc, lte: endUtc },
      },
      include: {
        items: true,
        location: { select: { fixedShipFee: true } },
      },
      orderBy: [{ orderDate: 'asc' }, { id: 'asc' }],
    });

    let totalQty = 0;
    let totalFee = 0;
    const byDate = new Map<string, { trips: number; qty: number; fee: number }>();

    for (const o of pxks) {
      // Chỉ tính trên SL giao (qtyOrdered), không tính hàng trả
      const qty = o.items.reduce(
        (s, it) => s + Math.max(0, Number(it.qtyOrdered ?? 0)),
        0,
      );
      let fee = Number(o.shippingFee ?? 0);
      if (fee <= 0) {
        if (resolved.feeType === 'per_qty') {
          fee = Math.round(
            o.items.reduce((s, it) => {
              const q = Math.max(0, Number(it.qtyOrdered ?? 0));
              const customRate = shipperProdFees[String(it.productId)];
              const rate =
                customRate !== undefined &&
                customRate !== null &&
                Number.isFinite(Number(customRate))
                  ? Math.max(0, Number(customRate))
                  : resolved.unitFee;
              return s + q * rate;
            }, 0),
          );
        } else {
          fee = Number(o.location?.fixedShipFee ?? 0);
        }
      }

      totalQty += qty;
      totalFee += fee;
      const dKey = o.orderDate.toISOString().slice(0, 10);
      const cur = byDate.get(dKey) ?? { trips: 0, qty: 0, fee: 0 };
      cur.trips += 1;
      cur.qty += qty;
      cur.fee += fee;
      byDate.set(dKey, cur);
    }

    const lines: string[] = [
      `🚚 <b>LƯƠNG SHIP — ${escapeHtml(resolved.name.toUpperCase())}</b>`,
      `📅 Kỳ: <b>${periodLabel}</b> (${resolved.feeType === 'per_qty' ? 'Theo SL sản phẩm' : 'Khoán theo điểm'})`,
      `• Tổng số phiếu đã giao: <b>${pxks.length} phiếu</b>`,
      `• Tổng SL giao: <b>${Math.round(totalQty).toLocaleString('vi-VN')} chai</b>`,
      `• 💰 <b>TỔNG LƯƠNG SHIP: ${formatVnd(totalFee)}</b>`,
    ];

    if (byDate.size > 0) {
      lines.push('', `<b>📆 Chi tiết từng ngày (${byDate.size} ngày):</b>`);
      for (const [iso, v] of byDate.entries()) {
        lines.push(
          `• <b>${fmtIsoDate(iso)}</b>: ${v.trips} phiếu • ${Math.round(v.qty).toLocaleString('vi-VN')} chai → <b>${formatVnd(v.fee)}</b>`,
        );
      }
      lines.push('', `👉 <b>TỔNG CỘNG: ${formatVnd(totalFee)}</b>`);
    }

    await transport.sendMessage(chatId, lines.join('\n'));
  }
}
