import { Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { OrdersService } from '../../orders/orders.service';
import {
  PxkSlipScannerService,
  ScannedPxkCard,
} from '../../orders/pxk-slip-scanner.service';
import {
  escapeHtml,
  formatVnd,
  TtlDraftStore,
} from '../utils/telegram-format.util';
import { TelegramShipperWorkflow } from './telegram-shipper.workflow';
import {
  getDefaultAdminUserId,
  MAX_PHOTOS_PER_BATCH,
  normalizePhotoFileIds,
  ResolvedShipperInfo,
  runWithConcurrency,
  TelegramSenderInfo,
  TelegramTransport,
} from './telegram-workflow.shared';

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

@Injectable()
export class TelegramPxkWorkflow {
  private readonly pxkBatchStore = new TtlDraftStore<PendingPxkBatch>(30 * 60 * 1000);

  constructor(
    private readonly prisma: PrismaService,
    private readonly shipperWorkflow: TelegramShipperWorkflow,
    @Optional() private readonly ordersService?: OrdersService,
    @Optional() private readonly pxkSlipScanner?: PxkSlipScannerService,
  ) {}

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
      const userId = await getDefaultAdminUserId(this.prisma);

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

}
