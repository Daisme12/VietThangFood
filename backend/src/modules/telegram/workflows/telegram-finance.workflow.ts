import { Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { normalizeVnText } from '../../orders/utils/ai-vision.util';
import { DebtReceiptsService } from '../../reports/debt-receipts.service';
import { ExpenseVouchersService } from '../../reports/expense-vouchers.service';
import { TelegramAgentService } from '../telegram-agent.service';
import { TelegramReportsService } from '../telegram-reports.service';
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

@Injectable()
export class TelegramFinanceWorkflow {
  private readonly debtReceiptStore = new TtlDraftStore<PendingDebtReceipt[]>(30 * 60 * 1000);
  private readonly expenseVoucherStore = new TtlDraftStore<PendingExpenseVoucherItem[]>(
    30 * 60 * 1000,
  );

  constructor(
    private readonly prisma: PrismaService,
    private readonly reportsService: TelegramReportsService,
    @Optional() private readonly telegramAgent?: TelegramAgentService,
    @Optional() private readonly debtReceiptsService?: DebtReceiptsService,
    @Optional() private readonly expenseVouchersService?: ExpenseVouchersService,
  ) {}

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

    const { ids: fileIds, truncated } = normalizePhotoFileIds(photoFileIds);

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
      const userId = await getDefaultAdminUserId(this.prisma);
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

    const { ids: fileIds, truncated } = normalizePhotoFileIds(photoFileIds);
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
      const userId = await getDefaultAdminUserId(this.prisma);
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
