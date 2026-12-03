import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

export const DEFAULT_EXPENSE_CATEGORIES = [
  'Thiết bị / Máy móc',
  'Sửa chữa / Bảo trì',
  'Vận chuyển / Xăng xe',
  'Bao bì / Vật tư',
  'Nguyên liệu lẻ',
  'Cọc / Tạm ứng',
  'Tiếp khách / Ăn uống',
  'Khác',
] as const;

export interface CreateExpenseVoucherInput {
  expenseDate?: string; // YYYY-MM-DD
  title: string;
  category?: string;
  amount: number;
  paymentMethod?: string; // transfer | cash
  note?: string | null;
}

export interface UpdateExpenseVoucherInput {
  expenseDate?: string;
  title?: string;
  category?: string;
  amount?: number;
  paymentMethod?: string;
  note?: string | null;
}

export interface ExpenseVoucherView {
  id: number;
  code: string;
  expenseDate: string; // YYYY-MM-DD
  title: string;
  category: string;
  amount: number;
  paymentMethod: string;
  note: string | null;
  createdBy: number;
  createdByName: string;
  createdAt: string;
}

function parseIsoDateOrNull(raw?: string | null): Date | null {
  if (!raw || !raw.trim()) return null;
  const s = raw.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatDateIso(d: Date | null | undefined): string {
  if (!d) return '';
  return d.toISOString().slice(0, 10);
}

@Injectable()
export class ExpenseVouchersService {
  constructor(private readonly prisma: PrismaService) {}

  private mapVoucher(v: any): ExpenseVoucherView {
    return {
      id: v.id,
      code: v.code,
      expenseDate: formatDateIso(v.expenseDate),
      title: v.title,
      category: v.category || 'Khác',
      amount: Number(v.amount ?? 0),
      paymentMethod: v.paymentMethod || 'transfer',
      note: v.note ?? null,
      createdBy: v.createdBy,
      createdByName: v.createdByUser?.fullName || 'Admin',
      createdAt: v.createdAt?.toISOString?.() || new Date().toISOString(),
    };
  }

  async listVouchers(query?: {
    fromDate?: string;
    toDate?: string;
    category?: string;
  }): Promise<ExpenseVoucherView[]> {
    const where: Prisma.ExpenseVoucherWhereInput = { isHidden: false };

    const from = parseIsoDateOrNull(query?.fromDate);
    const to = parseIsoDateOrNull(query?.toDate);
    if (from || to) {
      where.expenseDate = {
        ...(from ? { gte: from } : {}),
        ...(to ? { lte: to } : {}),
      };
    }
    if (query?.category && query.category.trim()) {
      where.category = query.category.trim();
    }

    const rows = await this.prisma.expenseVoucher.findMany({
      where,
      include: {
        createdByUser: { select: { id: true, fullName: true } },
      },
      orderBy: [{ expenseDate: 'desc' }, { id: 'desc' }],
    });

    return rows.map((r) => this.mapVoucher(r));
  }

  async createVoucher(
    input: CreateExpenseVoucherInput,
    userId: number,
  ): Promise<ExpenseVoucherView> {
    const title = (input.title || '').trim();
    if (!title) {
      throw new BadRequestException('Vui lòng nhập tên khoản chi.');
    }
    const amount = Number(input.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('Số tiền chi phải lớn hơn 0.');
    }

    const vnNow = new Date(Date.now() + 7 * 60 * 60 * 1000);
    const defaultDateIso = vnNow.toISOString().slice(0, 10);
    const expenseDate =
      parseIsoDateOrNull(input.expenseDate) ||
      parseIsoDateOrNull(defaultDateIso)!;

    const ym = expenseDate.toISOString().slice(0, 7).replace('-', '');
    const prefix = `PC-${ym}-`;
    const latest = await this.prisma.expenseVoucher.findFirst({
      where: { code: { startsWith: prefix } },
      orderBy: { id: 'desc' },
      select: { code: true },
    });
    let nextSeq = 1;
    if (latest?.code) {
      const tail = Number(latest.code.slice(prefix.length));
      if (Number.isFinite(tail) && tail > 0) nextSeq = tail + 1;
    }
    const code = `${prefix}${String(nextSeq).padStart(3, '0')}`;

    const created = await this.prisma.expenseVoucher.create({
      data: {
        code,
        expenseDate,
        title,
        category: (input.category || '').trim() || 'Khác',
        amount: new Prisma.Decimal(amount).toDecimalPlaces(2),
        paymentMethod: input.paymentMethod === 'cash' ? 'cash' : 'transfer',
        note: input.note?.trim() || null,
        createdBy: userId,
        isHidden: false,
      },
      include: {
        createdByUser: { select: { id: true, fullName: true } },
      },
    });

    return this.mapVoucher(created);
  }

  async updateVoucher(
    id: number,
    input: UpdateExpenseVoucherInput,
  ): Promise<ExpenseVoucherView> {
    const existing = await this.prisma.expenseVoucher.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException(`Không tìm thấy phiếu chi ID #${id}.`);
    }

    const data: Prisma.ExpenseVoucherUpdateInput = {};
    if (input.title !== undefined) {
      const t = input.title.trim();
      if (!t) throw new BadRequestException('Tên khoản chi không được trống.');
      data.title = t;
    }
    if (input.category !== undefined) {
      data.category = input.category.trim() || 'Khác';
    }
    if (input.amount !== undefined) {
      const amt = Number(input.amount);
      if (!Number.isFinite(amt) || amt <= 0) {
        throw new BadRequestException('Số tiền chi phải lớn hơn 0.');
      }
      data.amount = new Prisma.Decimal(amt).toDecimalPlaces(2);
    }
    if (input.expenseDate !== undefined) {
      const parsed = parseIsoDateOrNull(input.expenseDate);
      if (parsed) data.expenseDate = parsed;
    }
    if (input.paymentMethod !== undefined) {
      data.paymentMethod = input.paymentMethod === 'cash' ? 'cash' : 'transfer';
    }
    if (input.note !== undefined) {
      data.note = input.note?.trim() || null;
    }

    const updated = await this.prisma.expenseVoucher.update({
      where: { id },
      data,
      include: {
        createdByUser: { select: { id: true, fullName: true } },
      },
    });
    return this.mapVoucher(updated);
  }

  async deleteVoucher(id: number): Promise<{ deleted: boolean; id: number }> {
    const existing = await this.prisma.expenseVoucher.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException(`Không tìm thấy phiếu chi ID #${id}.`);
    }
    await this.prisma.expenseVoucher.update({
      where: { id },
      data: { isHidden: true },
    });
    return { deleted: true, id };
  }
}
