import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

export interface CreateDebtReceiptInput {
  customerId: number;
  locationId?: number | null;
  receiptDate?: string; // YYYY-MM-DD
  periodFrom?: string | null; // YYYY-MM-DD
  periodTo?: string | null; // YYYY-MM-DD
  amount: number;
  paymentMethod?: string; // transfer | cash
  note?: string | null;
}

export interface DebtReceiptView {
  id: number;
  code: string;
  customerId: number;
  customerCode: string;
  customerName: string;
  locationId: number | null;
  locationName: string | null;
  receiptDate: string; // YYYY-MM-DD
  periodFrom: string | null; // YYYY-MM-DD
  periodTo: string | null; // YYYY-MM-DD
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

function formatDateIso(d: Date | null | undefined): string | null {
  if (!d) return null;
  return d.toISOString().slice(0, 10);
}

@Injectable()
export class DebtReceiptsService {
  constructor(private readonly prisma: PrismaService) {}

  private mapReceipt(r: any): DebtReceiptView {
    return {
      id: r.id,
      code: r.code,
      customerId: r.customerId,
      customerCode: r.customer?.code || '',
      customerName: r.customer?.name || '',
      locationId: r.locationId ?? null,
      locationName: r.location?.name ?? null,
      receiptDate: formatDateIso(r.receiptDate) || '',
      periodFrom: formatDateIso(r.periodFrom),
      periodTo: formatDateIso(r.periodTo),
      amount: Number(r.amount ?? 0),
      paymentMethod: r.paymentMethod || 'transfer',
      note: r.note ?? null,
      createdBy: r.createdBy,
      createdByName: r.createdByUser?.fullName || 'Admin',
      createdAt: r.createdAt?.toISOString?.() || new Date().toISOString(),
    };
  }

  async listReceipts(query?: {
    month?: string;
    customerId?: number;
    locationId?: number;
  }): Promise<DebtReceiptView[]> {
    const where: Prisma.DebtReceiptWhereInput = { isHidden: false };

    if (query?.customerId && Number.isFinite(query.customerId)) {
      where.customerId = query.customerId;
    }
    if (query?.locationId && Number.isFinite(query.locationId)) {
      where.locationId = query.locationId;
    }
    if (query?.month && /^\d{4}-\d{2}$/.test(query.month.trim())) {
      const [y, m] = query.month.trim().split('-').map(Number);
      const start = new Date(Date.UTC(y, m - 1, 1));
      const end = new Date(Date.UTC(y, m, 1));
      where.receiptDate = { gte: start, lt: end };
    }

    const rows = await this.prisma.debtReceipt.findMany({
      where,
      include: {
        customer: { select: { id: true, code: true, name: true } },
        location: { select: { id: true, name: true } },
        createdByUser: { select: { id: true, fullName: true } },
      },
      orderBy: [{ receiptDate: 'desc' }, { id: 'desc' }],
    });

    return rows.map((r) => this.mapReceipt(r));
  }

  async createReceipt(
    input: CreateDebtReceiptInput,
    userId: number,
  ): Promise<DebtReceiptView> {
    const amount = Number(input.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('Số tiền thu phải lớn hơn 0.');
    }

    const customer = await this.prisma.customer.findUnique({
      where: { id: Number(input.customerId) },
      select: { id: true, name: true },
    });
    if (!customer) {
      throw new NotFoundException(
        `Không tìm thấy khách hàng ID #${input.customerId}.`,
      );
    }

    let locationId: number | null = null;
    if (input.locationId != null && Number(input.locationId) > 0) {
      const loc = await this.prisma.customerLocation.findFirst({
        where: { id: Number(input.locationId), customerId: customer.id },
        select: { id: true },
      });
      if (!loc) {
        throw new BadRequestException(
          'Địa điểm giao hàng không thuộc khách hàng đã chọn.',
        );
      }
      locationId = loc.id;
    }

    const vnNow = new Date(Date.now() + 7 * 60 * 60 * 1000);
    const defaultDateIso = vnNow.toISOString().slice(0, 10);
    const receiptDate =
      parseIsoDateOrNull(input.receiptDate) ||
      parseIsoDateOrNull(defaultDateIso)!;
    const periodFrom = parseIsoDateOrNull(input.periodFrom);
    const periodTo = parseIsoDateOrNull(input.periodTo);

    const ym = receiptDate.toISOString().slice(0, 7).replace('-', '');
    const prefix = `PT-${ym}-`;
    const latest = await this.prisma.debtReceipt.findFirst({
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

    const created = await this.prisma.debtReceipt.create({
      data: {
        code,
        customerId: customer.id,
        locationId,
        receiptDate,
        periodFrom,
        periodTo,
        amount: new Prisma.Decimal(amount).toDecimalPlaces(2),
        paymentMethod:
          input.paymentMethod === 'cash' ? 'cash' : 'transfer',
        note: input.note?.trim() || null,
        createdBy: userId,
        isHidden: false,
      },
      include: {
        customer: { select: { id: true, code: true, name: true } },
        location: { select: { id: true, name: true } },
        createdByUser: { select: { id: true, fullName: true } },
      },
    });

    return this.mapReceipt(created);
  }

  async deleteReceipt(id: number): Promise<{ deleted: boolean; id: number }> {
    const existing = await this.prisma.debtReceipt.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException(`Không tìm thấy phiếu thu ID #${id}.`);
    }
    await this.prisma.debtReceipt.update({
      where: { id },
      data: { isHidden: true },
    });
    return { deleted: true, id };
  }
}
