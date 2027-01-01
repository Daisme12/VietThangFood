import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { normalizeVnText } from '../../orders/utils/ai-vision.util';
import {
  escapeHtml,
  formatVnd,
  getVnNow,
} from '../utils/telegram-format.util';
import {
  fmtIsoDate,
  ResolvedShipperInfo,
  TELEGRAM_SHIPPER_MAP_KEY,
  TelegramSenderInfo,
  TelegramShipperMapEntry,
  TelegramTransport,
} from './telegram-workflow.shared';

@Injectable()
export class TelegramShipperWorkflow {
  constructor(private readonly prisma: PrismaService) {}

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
