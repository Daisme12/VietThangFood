import { createHmac } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';

/**
 * Lấy userId thực tế từ JWT Bearer token trong header Authorization.
 * Nếu không có token hợp lệ, tự động lấy user đang hoạt động đầu tiên trong DB
 * (tránh lỗi Foreign Key `created_by` khi user ID #1 không tồn tại).
 */
export async function resolveActorUserId(
  prisma: PrismaService,
  authHeader?: string,
): Promise<number> {
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const parts = token.split('.');
    if (parts.length === 3) {
      try {
        const [headerB64, payloadB64, signature] = parts;
        const jwtSecret =
          process.env.JWT_SECRET ?? 'vietthangfood-erp-secret-key-2026';
        const expectedSig = createHmac('sha256', jwtSecret)
          .update(`${headerB64}.${payloadB64}`)
          .digest('base64url');
        if (signature === expectedSig) {
          const payload = JSON.parse(
            Buffer.from(payloadB64, 'base64url').toString('utf8'),
          ) as { sub?: number; exp?: number };
          const nowSec = Math.floor(Date.now() / 1000);
          if (
            payload.sub &&
            (!payload.exp || payload.exp >= nowSec)
          ) {
            const exists = await prisma.user.findUnique({
              where: { id: Number(payload.sub) },
              select: { id: true },
            });
            if (exists) return exists.id;
          }
        }
      } catch {
        // Fallback bên dưới
      }
    }
  }

  const fallbackUser = await prisma.user.findFirst({
    orderBy: [{ isHidden: 'asc' }, { id: 'asc' }],
    select: { id: true },
  });
  return fallbackUser?.id ?? 1;
}
