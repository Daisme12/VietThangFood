import { Injectable, Logger } from '@nestjs/common';
import * as crypto from 'crypto';

export interface CloudinaryUploadResult {
  secureUrl: string;
  publicId: string;
  bytes: number;
  format: string;
}

interface CloudinaryCredentials {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
  folder: string;
}

@Injectable()
export class CloudinaryService {
  private readonly logger = new Logger(CloudinaryService.name);

  private getCredentials(): CloudinaryCredentials | null {
    const folder = (process.env.CLOUDINARY_FOLDER || 'VietThangFoods').trim() || 'VietThangFoods';
    const rawUrl = (process.env.CLOUDINARY_URL || '').trim();
    if (rawUrl.startsWith('cloudinary://')) {
      try {
        const parsed = new URL(rawUrl);
        const cloudName = parsed.hostname;
        const apiKey = decodeURIComponent(parsed.username || '');
        const apiSecret = decodeURIComponent(parsed.password || '');
        if (cloudName && apiKey && apiSecret) {
          return { cloudName, apiKey, apiSecret, folder };
        }
      } catch (err: any) {
        this.logger.warn(`CLOUDINARY_URL không hợp lệ: ${err?.message || err}`);
      }
    }

    const cloudName = (
      process.env.CLOUDINARY_CLOUD_NAME ||
      process.env.CLOUDINARY_NAME ||
      ''
    ).trim();
    const apiKey = (process.env.CLOUDINARY_API_KEY || '').trim();
    const apiSecret = (process.env.CLOUDINARY_API_SECRET || '').trim();

    if (cloudName && apiKey && apiSecret) {
      return { cloudName, apiKey, apiSecret, folder };
    }
    return null;
  }

  isConfigured(): boolean {
    return this.getCredentials() !== null;
  }

  /**
   * Đẩy ảnh phiếu giao hàng lên Cloudinary vào thư mục "VietThangFoods",
   * tự động ép dung lượng tối thiểu (resize max 1080px, WebP, quality auto:eco).
   * Không bao giờ throw làm gián đoạn luồng tạo PXK nếu lỗi mạng hoặc chưa cấu hình.
   */
  async uploadPxkSlipImage(
    imageBase64: string,
    options?: { mimeType?: string; orderCode?: string },
  ): Promise<CloudinaryUploadResult | null> {
    const creds = this.getCredentials();
    if (!creds) {
      this.logger.warn('Chưa cấu hình CLOUDINARY_* trong .env -> bỏ qua bước lưu ảnh phiếu.');
      return null;
    }

    const trimmed = (imageBase64 || '').trim();
    if (!trimmed) return null;

    const dataUri = trimmed.startsWith('data:')
      ? trimmed
      : `data:${options?.mimeType || 'image/jpeg'};base64,${trimmed}`;

    const timestamp = Math.floor(Date.now() / 1000);
    // Ép dung lượng tối thiểu ngay lúc upload: giới hạn cạnh lớn nhất 1080px + WebP + quality auto:eco (~40-90KB)
    const transformation = 'c_limit,w_1080,h_1440,q_auto:eco,f_webp';
    const safeCode = (options?.orderCode || 'pxk').replace(/[^a-zA-Z0-9_-]/g, '');
    const publicId = `pxk_${safeCode}_${timestamp}_${Math.random().toString(36).slice(2, 6)}`;

    // Ký tham số theo chuẩn Cloudinary Signed Upload (sắp xếp theo alphabet)
    const signParams: Record<string, string | number> = {
      folder: creds.folder,
      public_id: publicId,
      timestamp,
      transformation,
    };
    const toSign =
      Object.keys(signParams)
        .sort()
        .map((k) => `${k}=${signParams[k]}`)
        .join('&') + creds.apiSecret;
    const signature = crypto.createHash('sha1').update(toSign).digest('hex');

    const form = new URLSearchParams();
    form.set('file', dataUri);
    form.set('api_key', creds.apiKey);
    form.set('timestamp', String(timestamp));
    form.set('folder', creds.folder);
    form.set('public_id', publicId);
    form.set('transformation', transformation);
    form.set('signature', signature);

    const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(creds.cloudName)}/image/upload`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20_000);

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
        signal: controller.signal,
      });
      const json: any = await res.json().catch(() => ({}));
      if (!res.ok || !json?.secure_url) {
        this.logger.warn(
          `Cloudinary upload thất bại (HTTP ${res.status}): ${json?.error?.message || 'Unknown error'}`,
        );
        return null;
      }

      this.logger.log(
        `Đã lưu ảnh PXK lên Cloudinary (${creds.folder}): ${json.secure_url} (${Math.round((Number(json.bytes) || 0) / 1024)} KB)`,
      );
      return {
        secureUrl: String(json.secure_url),
        publicId: String(json.public_id || publicId),
        bytes: Number(json.bytes) || 0,
        format: String(json.format || 'webp'),
      };
    } catch (err: any) {
      this.logger.warn(`Cloudinary upload lỗi kết nối: ${err?.message || err}`);
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
}
