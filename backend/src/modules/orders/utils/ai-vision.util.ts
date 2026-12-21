export const DEPRECATED_GEMINI_MODELS = new Set([
  'gemini-1.5-flash',
  'gemini-1.5-flash-latest',
  'gemini-1.5-pro',
  'gemini-2.0-flash',
  'gemini-2.0-flash-lite',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-3.8-flash',
]);

export function resolveGeminiModel(
  envModel: string | undefined,
  fallback = 'gemini-3.5-flash-lite',
): string {
  const raw = (envModel ?? '').trim();
  if (!raw || DEPRECATED_GEMINI_MODELS.has(raw.toLowerCase())) {
    return fallback;
  }
  return raw;
}

export function normalizeVnText(str: string): string {
  return (str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Chuẩn hóa đa ngôn ngữ (Việt + Anh + giữ nguyên chữ Hán CJK) để khớp tên địa điểm tiếng Trung
 * VD: "LoveMini ５店" -> "lovemini 5店", "第5号店" -> "第5号店".
 */
export function normalizeMultilingualText(str: string): string {
  const halfWidth = (str || '').replace(/[\uFF01-\uFF5E]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0xfee0),
  );
  return halfWidth
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fff\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Trích xuất số cửa hàng (5店, 第5店, 5号, CS5, LM5, cơ sở 5...) để đối chiếu địa điểm song ngữ Trung - Việt.
 */
export function extractLocationSignature(str: string): {
  norm: string;
  strippedStoreWords: string;
  numbers: string[];
  cjkOnly: string;
} {
  const norm = normalizeMultilingualText(str);
  const numbers = Array.from(new Set(norm.match(/\d+/g) ?? []));
  const cjkOnly = (norm.match(/[\u4e00-\u9fff]+/g) ?? []).join('');
  const strippedStoreWords = norm
    .replace(/(?:第|号店|分店|门店|店|号|co\s*so|chi\s*nhanh|cua\s*hang|cs)\b/g, ' ')
    .replace(/[第号店分门]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return { norm, strippedStoreWords, numbers, cjkOnly };
}

export interface EnhancedImageResult {
  base64: string;
  mimeType: string;
  width: number;
  height: number;
  edgeStdev: number;
  needsHighResolution: boolean;
  reasons: string[];
}

/**
 * Tiền xử lý làm nét ảnh đơn hàng bằng sharp (chạy nội bộ 0 token, ~30-60ms):
 * - Tự phát hiện ảnh nhỏ (<900px), ảnh bảng dài (tỷ lệ >2.2) hoặc ảnh mờ (edgeStdev < 14) -> bật HIGH.
 * - Mode 'standard': xoay EXIF, cân bằng sáng, làm nét nhẹ.
 * - Mode 'strong': dùng khi retry ảnh rất mờ — chuyển xám, tăng tương phản chữ, làm nét mạnh.
 */
export async function enhanceOrderImageBase64(
  base64Data: string,
  mimeType: string,
  mode: 'standard' | 'strong' = 'standard',
): Promise<EnhancedImageResult> {
  const fallback: EnhancedImageResult = {
    base64: base64Data,
    mimeType: mimeType || 'image/jpeg',
    width: 0,
    height: 0,
    edgeStdev: 99,
    needsHighResolution: false,
    reasons: [],
  };

  let sharpLib: any;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    sharpLib = require('sharp');
  } catch {
    return fallback;
  }

  try {
    const inputBuf = Buffer.from(base64Data, 'base64');
    const rotated = sharpLib(inputBuf).rotate();
    const meta = await rotated.metadata();
    const width = Number(meta.width ?? 0);
    const height = Number(meta.height ?? 0);

    // Đo độ sắc nét cạnh bằng bộ lọc Laplacian 3x3 trên ảnh xám thu gọn (~10ms)
    let edgeStdev = 30;
    try {
      const edgeStats = await sharpLib(inputBuf)
        .rotate()
        .resize({ width: 512, withoutEnlargement: true })
        .grayscale()
        .convolve({
          width: 3,
          height: 3,
          kernel: [0, -1, 0, -1, 4, -1, 0, -1, 0],
        })
        .stats();
      edgeStdev = Number(edgeStats?.channels?.[0]?.stdev ?? 30);
    } catch {
      edgeStdev = 30;
    }

    const reasons: string[] = [];
    const minDim = Math.min(width || 9999, height || 9999);
    const maxDim = Math.max(width || 1, height || 1);
    const aspectRatio = minDim > 0 ? maxDim / minDim : 1;

    if (width > 0 && height > 0 && minDim < 900) {
      reasons.push(`low_res(${width}x${height})`);
    }
    if (aspectRatio > 2.2) {
      reasons.push(`tall_table(${aspectRatio.toFixed(1)}:1)`);
    }
    if (edgeStdev < 14) {
      reasons.push(`blurry(edge=${edgeStdev.toFixed(1)})`);
    }

    let pipeline = sharpLib(inputBuf).rotate();
    if (mode === 'strong') {
      if (width > 0 && width < 1600) {
        pipeline = pipeline.resize({ width: Math.min(1600, Math.round(width * 1.6)) });
      }
      pipeline = pipeline
        .grayscale()
        .normalize()
        .linear(1.25, -20)
        .sharpen({ sigma: 1.8 });
    } else {
      if (width > 0 && width < 1100) {
        pipeline = pipeline.resize({ width: Math.min(1500, Math.round(width * 1.4)) });
      }
      pipeline = pipeline.normalize().sharpen({ sigma: 1.2 });
    }

    const outBuf: Buffer = await pipeline
      .jpeg({ quality: mode === 'strong' ? 92 : 90, mozjpeg: false })
      .toBuffer();

    return {
      base64: outBuf.toString('base64'),
      mimeType: 'image/jpeg',
      width,
      height,
      edgeStdev,
      needsHighResolution: reasons.length > 0,
      reasons,
    };
  } catch {
    return fallback;
  }
}

export async function fetchJsonWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 25_000,
): Promise<{ response: Response; json: any }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    const text = await response.text();
    let json: any = {};
    try {
      json = text ? JSON.parse(text) : {};
    } catch {
      json = { raw: text };
    }
    return { response, json };
  } finally {
    clearTimeout(timer);
  }
}
