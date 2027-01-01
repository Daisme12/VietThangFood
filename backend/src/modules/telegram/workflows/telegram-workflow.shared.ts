import { PrismaService } from '../../../prisma/prisma.service';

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

export interface TelegramShipperMapEntry {
  shipperId: number;
  shipperName: string;
  telegramName: string;
  telegramUsername?: string;
  mappedAt: string;
}

export const TELEGRAM_SHIPPER_MAP_KEY = 'telegram_shipper_map_v1';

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

export const fmtIsoDate = (iso: string) => iso.split('-').reverse().join('/');
export const MAX_PHOTOS_PER_BATCH = 10;

export function normalizePhotoFileIds(photoFileIds?: string | string[]): {
  ids: string[];
  truncated: number;
} {
  const raw = Array.isArray(photoFileIds)
    ? photoFileIds.filter(Boolean)
    : photoFileIds
      ? [photoFileIds]
      : [];
  const truncated = Math.max(0, raw.length - MAX_PHOTOS_PER_BATCH);
  return { ids: raw.slice(0, MAX_PHOTOS_PER_BATCH), truncated };
}

export async function getDefaultAdminUserId(prisma: PrismaService): Promise<number> {
  const adminUser = await prisma.user.findFirst({
    where: { role: 'admin', isHidden: false },
    orderBy: { id: 'asc' },
    select: { id: true },
  });
  if (adminUser?.id) return adminUser.id;
  const anyUser = await prisma.user.findFirst({
    where: { isHidden: false },
    orderBy: { id: 'asc' },
    select: { id: true },
  });
  return anyUser?.id ?? 1;
}

export async function runWithConcurrency<T, R>(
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
