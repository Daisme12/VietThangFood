import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

export const ZERO_DEC = new Prisma.Decimal(0);
export const HUNDRED_DEC = new Prisma.Decimal(100);

export async function generateNextOrderCode(
  tx: Prisma.TransactionClient,
  _orderDateStr: string,
): Promise<string> {
  const existingOrders = await tx.order?.findMany?.({
    select: { code: true },
  });

  let maxSeq = 0;
  for (const row of existingOrders ?? []) {
    const baseCode = (row.code || '').split('-')[0].trim();
    if (/^\d+$/.test(baseCode)) {
      const num = parseInt(baseCode, 10);
      if (!Number.isNaN(num) && num > maxSeq) {
        maxSeq = num;
      }
    }
  }

  return String(maxSeq + 1).padStart(4, '0');
}

export async function generateNextInvoiceCode(
  tx: Prisma.TransactionClient,
  dateObj: Date,
): Promise<string> {
  const year2 = String(dateObj.getFullYear()).slice(-2);
  const month2 = String(dateObj.getMonth() + 1).padStart(2, '0');
  const ym = `${year2}${month2}`;

  const prefixRow = await tx.setting?.findUnique?.({
    where: { settingKey: 'invoice_prefix' },
  });
  const invoicePrefix = prefixRow?.settingValue?.trim() || 'PXK';
  const basePrefix = `${invoicePrefix}${ym}-`;

  const existingInvoices = await tx.order?.findMany?.({
    where: {
      deliveryCode: { startsWith: basePrefix },
    },
    select: { deliveryCode: true },
  });

  let maxSeq = 0;
  for (const row of existingInvoices ?? []) {
    if (!row.deliveryCode) continue;
    const suffix = row.deliveryCode.slice(basePrefix.length);
    const num = parseInt(suffix, 10);
    if (!Number.isNaN(num) && num > maxSeq) {
      maxSeq = num;
    }
  }

  const nextSeq = String(maxSeq + 1).padStart(4, '0');
  return `${basePrefix}${nextSeq}`;
}

export function getVnTodayIso(): string {
  const vnNow = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const yyyy = vnNow.getUTCFullYear();
  const mm = String(vnNow.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(vnNow.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yyyy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function normalizeSlipCode(code?: string | null): string {
  return (code || '')
    .trim()
    .toUpperCase()
    .replace(/^(?:PXK|PGH)[-_]?/, '');
}

export async function getShipperProductFeesMap(
  tx: Prisma.TransactionClient | PrismaService,
): Promise<Record<string, Record<string, number>>> {
  try {
    const row = await tx.setting.findUnique({
      where: { settingKey: 'shipper_product_fees_v1' },
    });
    if (!row?.settingValue) return {};
    const parsed = JSON.parse(row.settingValue);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export async function resolveOrderShippingFee(
  tx: Prisma.TransactionClient,
  params: {
    shipperId?: number | null;
    shipperName?: string | null;
    locationId: number;
    totalDeliveredQty: number;
    items?: Array<{ productId: number; qtyDelivered: number }>;
    productFeesMap?: Record<string, Record<string, number>>;
  },
): Promise<{
  shipperId: number | null;
  shipperName: string | null;
  shipFeeType: 'fixed' | 'per_qty';
  shippingFee: Prisma.Decimal;
}> {
  const location = await tx.customerLocation.findUnique({
    where: { id: params.locationId },
    include: { shipper: true },
  });

  let shipper = params.shipperId
    ? await tx.shipper.findUnique({ where: { id: params.shipperId } })
    : null;

  if (!shipper && params.shipperName?.trim()) {
    const cleanName = params.shipperName.trim();
    shipper = await tx.shipper.findFirst({
      where: { name: cleanName, isHidden: false },
    });
  }

  if (!shipper && !params.shipperName?.trim() && location?.shipper) {
    shipper = location.shipper;
  }

  const resolvedShipperId = shipper?.id ?? params.shipperId ?? null;
  const resolvedShipperName =
    params.shipperName?.trim() || shipper?.name || null;

  if (shipper?.feeType === 'per_qty') {
    const defaultUnitFee = Number(shipper.unitFee ?? 0);
    let rawFee = 0;

    if (params.items && params.items.length > 0) {
      const allFees =
        params.productFeesMap ?? (await getShipperProductFeesMap(tx));
      const shipperFees = allFees[String(shipper.id)] ?? {};
      for (const it of params.items) {
        const qty = Math.max(0, Number(it.qtyDelivered) || 0);
        if (qty <= 0) continue;
        const customRate = shipperFees[String(it.productId)];
        const rate =
          customRate !== undefined &&
          customRate !== null &&
          Number.isFinite(Number(customRate))
            ? Math.max(0, Number(customRate))
            : defaultUnitFee;
        rawFee += qty * rate;
      }
    } else {
      const qty = Math.max(0, Number(params.totalDeliveredQty) || 0);
      rawFee = defaultUnitFee * qty;
    }

    const fee = new Prisma.Decimal(rawFee).toDecimalPlaces(
      2,
      Prisma.Decimal.ROUND_HALF_UP,
    );
    return {
      shipperId: resolvedShipperId,
      shipperName: resolvedShipperName,
      shipFeeType: 'per_qty',
      shippingFee: fee,
    };
  }

  const fixedFee = new Prisma.Decimal(
    Number(location?.fixedShipFee ?? 0),
  ).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  return {
    shipperId: resolvedShipperId,
    shipperName: resolvedShipperName,
    shipFeeType: 'fixed',
    shippingFee: fixedFee,
  };
}
