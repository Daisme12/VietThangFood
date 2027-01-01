import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { OrderStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { ScanPxkSlipImageDto } from './dto/scan-pxk-slip.dto';
import {
  fetchJsonWithTimeout,
  normalizeVnText,
  resolveGeminiModel,
} from './utils/ai-vision.util';

export interface ScannedPxkLine {
  orderItemId: string | null;
  productId: number | null;
  productCode: string | null;
  productName: string;
  unit: string;
  pghQty: number;
  actualQty: number;
  returnedQty: number;
  diffQty: number; // actualQty - pghQty (< 0: giao thiếu)
  unitPrice: number;
  vatRate: number;
  handwrittenNote: string | null;
}

export interface ScannedPxkCard {
  imageIndex: number;
  fileName: string;
  detectedCode: string;
  detectedLocation: string;
  detectedDate: string;
  matchedOrderId: string | null;
  matchedOrderCode: string | null;
  matchedOrderDate: string | null;
  customerName: string | null;
  locationName: string | null;
  shipperName: string | null;
  alreadyHasPxk: boolean;
  existingPxkCode: string | null;
  deliveryStatus: 'full' | 'short' | 'blurry' | 'not_found';
  warning: string | null;
  handwrittenSummary: string | null;
  model: string;
  items: ScannedPxkLine[];
  totalAmount: number;
}

interface RawAiSlipResponse {
  code?: string | null;
  loc?: string | null;
  date?: string | null;
  status?: 'full' | 'short' | 'blurry';
  note?: string | null;
  items?: Array<{
    stt?: number | null;
    name?: string | null;
    pQty?: number | null;
    aQty?: number | null;
    rQty?: number | null;
    note?: string | null;
  }>;
}

function normalizeCodeKey(code: string): string {
  const digits = (code || '').replace(/[^0-9]/g, '');
  if (digits) return String(Number(digits));
  return (code || '').trim().toLowerCase();
}

@Injectable()
export class PxkSlipScannerService {
  private readonly logger = new Logger(PxkSlipScannerService.name);

  constructor(private readonly prisma: PrismaService) {}

  private get geminiApiKey(): string {
    return (process.env.GEMINI_API_KEY ?? '').trim();
  }

  private get geminiModel(): string {
    return resolveGeminiModel(process.env.GEMINI_MODEL, 'gemini-3.5-flash-lite');
  }

  private get groqApiKey(): string {
    return (process.env.GROQ_API_KEY ?? '').trim();
  }

  /**
   * Prompt siêu gọn (~135 token) chuyên đọc ảnh Phiếu Giao Hàng (PGH):
   * - Mẫu mới có cột "SL THỰC" (số lượng thực nhận viết tay): nếu có số -> đó là aQty (không phải trả); nếu trống/tích ✓ -> aQty = pQty.
   * - Vẫn tương thích mẫu cũ có cột "SL TRẢ": số trong cột "SL TRẢ" -> rQty.
   */
  private buildCompactPrompt(): string {
    return [
      `Read Vietnamese delivery slip ("PHIẾU GIAO HÀNG", usually printed in black & white with handwritten pen edits, may be blurry). Ignore signatures.`,
      `Extract:`,
      `- code: bold slip number directly below "PHIẾU GIAO HÀNG" (printed in black/gray or red, e.g. "0148").`,
      `- loc: bold store/location name below "Ngày tạo phiếu" (next to shop icon).`,
      `- date: YYYY-MM-DD from "Ngày tạo phiếu: DD/MM/YYYY" (use handwritten corrected date if edited).`,
      `- items: table columns are [STT | TÊN SẢN PHẨM | ĐVT | SL GIAO | SL THỰC | GHI CHÚ] (older slips may also have MÃ SẢN PHẨM, SL TRẢ, or GIÁ/VAT/THÀNH TIỀN). Return each row as {stt, name, pQty: printed "SL GIAO", aQty: actual delivered/received qty, rQty: returned qty (0 unless written under "SL TRẢ" or note says "trả X"), note: short Vietnamese handwritten note from "GHI CHÚ" column or margin if any}.`,
      `CRITICAL HANDWRITING & COLUMN RULE: Photos may be rotated 90°/180°/270° — always trace each row strictly along its printed grid lines from STT & TÊN SẢN PHẨM across to SL GIAO, SL THỰC, and GHI CHÚ without shifting rows. Look carefully for pen marks on each row: (1) STRIKETHROUGH = NOT DELIVERED: if a row (or its product name / SL GIAO) is crossed out with a horizontal pen line WITHOUT a replacement number written nearby, that item was NOT delivered -> set aQty=0, rQty=0, note="Gạch bỏ - không giao"; (2) HANDWRITTEN ZERO IN SL THỰC: a handwritten "0" (even if open-looped like "C"/"O", hooked, "Ø", or dash "-") means NOT delivered -> set aQty=0, rQty=0 (NEVER fallback to pQty); (3) SUBTRACTION FORMULA IN SL THỰC / GHI CHÚ (e.g. "3 - 1 = 2", "2 - 2 = 0", "4 - 1"): the first number X is actual delivered qty (aQty = X) and the subtracted number Y is returned/damaged qty (rQty = Y); put the formula in note. NEVER set aQty = Z together with rQty = Y (would double-subtract since ERP bills aQty - rQty); (4) PLAIN HANDWRITTEN NUMBER IN SL THỰC: if "SL THỰC" has a single handwritten number (e.g. "2", "3", "4"), that number IS aQty (rQty=0 unless a return note applies to this row); (5) If printed "SL GIAO" is crossed out AND replaced by a handwritten number nearby, that number IS aQty; (6) If SL THỰC is completely blank or has a checkmark ✓ (not crossed out), aQty = pQty; (7) RETURNED / DATE-SWAP / FOOTER NOTE RULE: If the column header is "SL TRẢ", or a handwritten note in GHI CHÚ or at the bottom/margin says returned/swap/damaged (e.g. "Trả 4 chai Hồng Trà Sữa", "Đổi date 4 Matcha", "Trả 2 chai hỏng", or "Trả 4" on a 1-item slip), MATCH that product row in items[] and set its rQty = X (NEVER subtract rQty from aQty — keep aQty as written in SL THỰC or pQty if blank/✓) AND include it in that row's note.`,
      `- status: "full" (all aQty==pQty and rQty==0), "short" (any aQty!=pQty, rQty>0, or shortage note), or "blurry" (unreadable).`,
      `- note: any overall handwritten delivery note.`,
      `OUTPUT ONLY 1-LINE MINIFIED JSON (no markdown, omit null/empty fields):`,
      `{"code":"0148","loc":"...","date":"YYYY-MM-DD","status":"full","note":"...","items":[{"stt":1,"name":"...","pQty":24,"aQty":24,"rQty":0,"note":"..."}]}`,
    ].join('\n');
  }

  private extractJsonObject(raw: string): RawAiSlipResponse {
    const cleaned = (raw || '')
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/```$/i, '')
      .trim();
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start === -1 || end <= start) {
      return { status: 'blurry', note: 'AI không trả về dữ liệu JSON hợp lệ' };
    }
    try {
      return JSON.parse(cleaned.slice(start, end + 1)) as RawAiSlipResponse;
    } catch {
      return { status: 'blurry', note: 'Không đọc được JSON từ ảnh này' };
    }
  }

  private async callVisionAi(
    imageBase64: string,
    mimeType: string,
  ): Promise<{ parsed: RawAiSlipResponse; model: string }> {
    const pureBase64 = imageBase64.includes(',')
      ? imageBase64.split(',')[1]
      : imageBase64;
    const prompt = this.buildCompactPrompt();

    if (this.geminiApiKey) {
      let modelName = this.geminiModel;
      const callGemini = async (mName: string) => {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          mName,
        )}:generateContent?key=${encodeURIComponent(this.geminiApiKey)}`;
        const isGemini3 = /^gemini-3/i.test(mName);
        return fetchJsonWithTimeout(
          endpoint,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [
                {
                  role: 'user',
                  parts: [
                    { text: prompt },
                    {
                      inlineData: {
                        mimeType: mimeType || 'image/jpeg',
                        data: pureBase64,
                      },
                    },
                  ],
                },
              ],
              generationConfig: {
                temperature: 0.1,
                maxOutputTokens: 2048,
                responseMimeType: 'application/json',
                mediaResolution: 'MEDIA_RESOLUTION_HIGH',
                ...(isGemini3 ? { thinkingConfig: { thinkingLevel: 'low' } } : {}),
              },
            }),
          },
          45_000,
        );
      };

      let { response, json } = await callGemini(modelName);
      if (!response.ok) {
        const errMsg: string = json?.error?.message || `HTTP ${response.status}`;
        const suggestedMatch = errMsg.match(/use\s+models\/([a-z0-9._-]+)/i);
        if (suggestedMatch?.[1] && suggestedMatch[1] !== modelName) {
          modelName = suggestedMatch[1];
          ({ response, json } = await callGemini(modelName));
        }
      }

      if (response.ok) {
        const usage = json?.usageMetadata;
        if (usage) {
          this.logger.log(
            `PXK-Scan Gemini (${modelName}) tokens: in=${usage.promptTokenCount ?? 0}, out=${usage.candidatesTokenCount ?? 0}, thoughts=${usage.thoughtsTokenCount ?? 0}`,
          );
        }
        const text =
          json?.candidates?.[0]?.content?.parts
            ?.map((p: any) => p?.text || '')
            .join('')
            .trim() || '';
        return {
          parsed: this.extractJsonObject(text),
          model: `gemini/${modelName}`,
        };
      }
      this.logger.warn(
        `PXK-Scan Gemini lỗi (${modelName}): ${json?.error?.message || response.status}`,
      );
    }

    // Fallback sang Groq Vision nếu Gemini lỗi hoặc chưa cấu hình
    if (this.groqApiKey) {
      const visionModel =
        process.env.GROQ_VISION_MODEL?.trim() ||
        'meta-llama/llama-4-scout-17b-16e-instruct';
      const dataUrl = imageBase64.startsWith('data:')
        ? imageBase64
        : `data:${mimeType || 'image/jpeg'};base64,${pureBase64}`;
      const { response, json } = await fetchJsonWithTimeout(
        'https://api.groq.com/openai/v1/chat/completions',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${this.groqApiKey}`,
          },
          body: JSON.stringify({
            model: visionModel,
            temperature: 0.1,
            max_tokens: 2048,
            response_format: { type: 'json_object' },
            messages: [
              {
                role: 'user',
                content: [
                  { type: 'text', text: prompt },
                  { type: 'image_url', image_url: { url: dataUrl } },
                ],
              },
            ],
          }),
        },
        30_000,
      );
      if (response.ok) {
        const text = json?.choices?.[0]?.message?.content?.trim() || '';
        return {
          parsed: this.extractJsonObject(text),
          model: `groq/${visionModel}`,
        };
      }
      throw new BadRequestException(
        `Groq Vision lỗi: ${json?.error?.message || response.status}`,
      );
    }

    throw new BadRequestException(
      'Chưa cấu hình GEMINI_API_KEY hoặc GROQ_API_KEY để đọc ảnh phiếu giao hàng.',
    );
  }

  /**
   * Đọc hàng loạt ảnh PGH (chạy song song từng cụm 3 ảnh) rồi đối chiếu thẳng với MySQL.
   */
  async scanPxkSlips(images: ScanPxkSlipImageDto[]): Promise<{
    results: ScannedPxkCard[];
    model: string;
  }> {
    if (!images || images.length === 0) {
      throw new BadRequestException('Vui lòng chọn hoặc dán ít nhất 1 ảnh phiếu giao hàng.');
    }

    // Nạp danh sách PGH đang hiển thị, PGH đã ẩn (do CLONE PGH) và PXK trong 30 ngày gần nhất (~5ms, 0 token)
    const sinceDate = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const [recentPghs, recentHiddenPghs, recentPxks] = await Promise.all([
      this.prisma.order.findMany({
        where: {
          kind: 'pgh',
          isHidden: false,
          status: { not: OrderStatus.cancelled },
          orderDate: { gte: sinceDate },
        },
        include: {
          customer: { select: { id: true, name: true } },
          location: { select: { id: true, name: true } },
          items: {
            include: { product: { select: { id: true, code: true, name: true, unit: true } } },
            orderBy: { id: 'asc' },
          },
        },
        orderBy: [{ orderDate: 'desc' }, { id: 'desc' }],
      }),
      this.prisma.order.findMany({
        where: {
          kind: 'pgh',
          isHidden: true,
          status: { not: OrderStatus.cancelled },
          orderDate: { gte: sinceDate },
        },
        select: {
          id: true,
          code: true,
          locationId: true,
          orderDate: true,
          items: { select: { productId: true, qtyOrdered: true } },
        },
        orderBy: [{ orderDate: 'desc' }, { id: 'desc' }],
      }),
      this.prisma.order.findMany({
        where: {
          kind: 'pxk',
          isHidden: false,
          status: { not: OrderStatus.cancelled },
          orderDate: { gte: sinceDate },
        },
        select: { id: true, code: true, parentOrderId: true },
      }),
    ]);

    const pxkByParentId = new Map<string, string>();
    const pxkByCode = new Map<string, string>();
    for (const pxk of recentPxks) {
      if (pxk.parentOrderId) pxkByParentId.set(pxk.parentOrderId.toString(), pxk.code);
      if (pxk.code) pxkByCode.set(normalizeCodeKey(pxk.code), pxk.code);
    }

    const hasExistingPxk = (p: (typeof recentPghs)[number]) =>
      pxkByParentId.has(p.id.toString()) || pxkByCode.has(normalizeCodeKey(p.code));

    const findMatchingPgh = (
      ai: RawAiSlipResponse,
    ): {
      order: (typeof recentPghs)[number] | null;
      clonedFromNotice: string | null;
    } => {
      const codeKey = normalizeCodeKey(ai.code || '');

      // Lớp 1: Khớp chính xác mã phiếu trong danh sách PGH đang hiển thị
      if (codeKey) {
        const byCode = recentPghs.find((p) => normalizeCodeKey(p.code) === codeKey);
        if (byCode) return { order: byCode, clonedFromNotice: null };

        // Lớp 2: Nếu mã trên giấy thuộc PGH cũ đã bị ẩn (do CLONE PGH sang ngày mới)
        // → tự lần sang PGH mới nhất đang hiển thị, chưa có PXK, cùng locationId & ngày >= ngày cũ
        const hiddenOld = recentHiddenPghs.find(
          (hp) => normalizeCodeKey(hp.code) === codeKey,
        );
        if (hiddenOld) {
          const oldDateMs = hiddenOld.orderDate.getTime();
          const oldItemMap = new Map(
            hiddenOld.items.map((it) => [it.productId, Number(it.qtyOrdered ?? 0)]),
          );

          const sameLocCandidates = recentPghs.filter(
            (p) =>
              p.locationId === hiddenOld.locationId &&
              p.orderDate.getTime() >= oldDateMs &&
              !hasExistingPxk(p),
          );

          if (sameLocCandidates.length > 0) {
            // Chấm điểm độ giống tập sản phẩm & số lượng so với phiếu cũ (ưu tiên ngày mới nhất nếu hòa)
            const scored = sameLocCandidates
              .map((cand) => {
                let score = 0;
                for (const ci of cand.items) {
                  const oldQty = oldItemMap.get(ci.productId);
                  if (oldQty !== undefined) {
                    score += 10;
                    if (Math.abs(oldQty - Number(ci.qtyOrdered ?? 0)) < 0.01) {
                      score += 5;
                    }
                  }
                }
                return { cand, score };
              })
              .sort(
                (a, b) =>
                  b.score - a.score ||
                  b.cand.orderDate.getTime() - a.cand.orderDate.getTime(),
              );

            const best = scored[0].cand;
            const oldDisp = hiddenOld.orderDate
              .toISOString()
              .slice(0, 10)
              .split('-')
              .reverse()
              .join('/');
            const newDisp = best.orderDate
              .toISOString()
              .slice(0, 10)
              .split('-')
              .reverse()
              .join('/');
            return {
              order: best,
              clonedFromNotice: `Phiếu giấy mã cũ #${hiddenOld.code} (${oldDisp}) đã được chuyển sang PGH #${best.code} (${newDisp}) — tự động khớp vào #${best.code}`,
            };
          }
        }
      }

      // Lớp 3 (dự phòng ảnh mờ mã): Khớp theo tên địa điểm (ưu tiên PGH chưa có PXK gần nhất)
      const locNorm = normalizeVnText(ai.loc || '');
      if (locNorm && locNorm.length >= 3) {
        const candidates = recentPghs.filter((p) => {
          const pLoc = normalizeVnText(p.location?.name || '');
          return pLoc.includes(locNorm) || locNorm.includes(pLoc);
        });
        if (candidates.length > 0) {
          const unfulfilledFirst = [
            ...candidates.filter((c) => !hasExistingPxk(c)),
            ...candidates.filter((c) => hasExistingPxk(c)),
          ];
          if (ai.date && /^\d{4}-\d{2}-\d{2}$/.test(ai.date)) {
            const sameDate = unfulfilledFirst.find(
              (c) => c.orderDate.toISOString().slice(0, 10) === ai.date,
            );
            if (sameDate) return { order: sameDate, clonedFromNotice: null };
          }
          return { order: unfulfilledFirst[0], clonedFromNotice: null };
        }
      }
      return { order: null, clonedFromNotice: null };
    };

    const results: ScannedPxkCard[] = new Array(images.length);
    let lastModel = '';
    const concurrency = 3;

    const processOne = async (idx: number) => {
      const img = images[idx];
      const fileName = img.fileName || `Ảnh #${idx + 1}`;
      try {
        const { parsed, model } = await this.callVisionAi(
          img.imageBase64,
          img.mimeType || 'image/jpeg',
        );
        lastModel = model;

        const { order: matched, clonedFromNotice } = findMatchingPgh(parsed);
        if (!matched) {
          const aiItems: ScannedPxkLine[] = (parsed.items || []).map((it) => {
            const pQty = Math.max(0, Number(it.pQty) || 0);
            const aQty = it.aQty !== undefined && it.aQty !== null ? Math.max(0, Number(it.aQty) || 0) : pQty;
            const rQty = Math.max(0, Number(it.rQty) || 0);
            return {
              orderItemId: null,
              productId: null,
              productCode: null,
              productName: String(it.name || 'Sản phẩm'),
              unit: 'Chai',
              pghQty: pQty,
              actualQty: aQty,
              returnedQty: rQty,
              diffQty: Number((aQty - pQty).toFixed(3)),
              unitPrice: 0,
              vatRate: 0,
              handwrittenNote: it.note ? String(it.note) : null,
            };
          });
          results[idx] = {
            imageIndex: idx,
            fileName,
            detectedCode: String(parsed.code || ''),
            detectedLocation: String(parsed.loc || ''),
            detectedDate: String(parsed.date || ''),
            matchedOrderId: null,
            matchedOrderCode: null,
            matchedOrderDate: null,
            customerName: null,
            locationName: null,
            shipperName: null,
            alreadyHasPxk: false,
            existingPxkCode: null,
            deliveryStatus: parsed.status === 'blurry' ? 'blurry' : 'not_found',
            warning:
              parsed.status === 'blurry'
                ? 'Ảnh bị mờ — vui lòng kiểm tra và chọn PGH thủ công'
                : `Không tìm thấy PGH mã "${parsed.code || '?'}" trong 30 ngày gần nhất — chọn PGH thủ công`,
            handwrittenSummary: parsed.note ? String(parsed.note) : null,
            model,
            items: aiItems,
            totalAmount: 0,
          };
          return;
        }

        const existingPxkCode =
          pxkByParentId.get(matched.id.toString()) ||
          pxkByCode.get(normalizeCodeKey(matched.code)) ||
          null;

        const aiItemsRaw = Array.isArray(parsed.items) ? parsed.items : [];
        let hasShortageOrReturn = false;
        let totalAmount = 0;

        const alignedItems: ScannedPxkLine[] = matched.items.map((dbItem, dbIdx) => {
          const pghQty = Math.max(0, Number(dbItem.qtyOrdered ?? 0));
          const dbNameNorm = normalizeVnText(dbItem.product?.name || '');

          // Khớp dòng AI theo tên hoặc STT
          const aiHit =
            aiItemsRaw.find((ai) => {
              const aiNorm = normalizeVnText(ai.name || '');
              return aiNorm && (dbNameNorm.includes(aiNorm) || aiNorm.includes(dbNameNorm));
            }) || aiItemsRaw.find((ai) => Number(ai.stt) === dbIdx + 1);

          let actualQty = pghQty;
          // Tự động kế thừa hàng trả / đổi date đã gắn sẵn trên PGH gốc
          let returnedQty = Math.max(0, Number(dbItem.qtyReturned ?? 0));
          let handwrittenNote: string | null = null;

          if (aiHit) {
            if (aiHit.aQty !== undefined && aiHit.aQty !== null && Number.isFinite(Number(aiHit.aQty))) {
              actualQty = Math.max(0, Number(aiHit.aQty));
            }
            if (aiHit.rQty !== undefined && aiHit.rQty !== null && Number.isFinite(Number(aiHit.rQty))) {
              const aiRet = Math.max(0, Number(aiHit.rQty));
              if (aiRet > 0) returnedQty = aiRet;
            }
            if (aiHit.note) handwrittenNote = String(aiHit.note);

            // Chống lỗi AI tự trừ kép (vừa giảm aQty vừa đặt rQty > 0 khi chỉ có ghi chú "Trả X chai"):
            // Nếu rQty > 0 và aQty + rQty == pghQty (và không phải gạch bỏ không giao) -> khôi phục aQty = pghQty
            if (
              returnedQty > 0 &&
              actualQty < pghQty &&
              Math.abs(actualQty + returnedQty - pghQty) < 0.001 &&
              !/gạch bỏ|không giao/i.test(handwrittenNote || '')
            ) {
              actualQty = pghQty;
            }
          }

          const diffQty = Number((actualQty - pghQty).toFixed(3));
          if (diffQty !== 0 || returnedQty > 0) {
            hasShortageOrReturn = true;
          }

          const unitPrice = Number(dbItem.unitPrice ?? 0);
          const vatRate = Number(dbItem.vatRate ?? 0);
          const netQty = actualQty - returnedQty;
          const lineBefore = netQty * unitPrice;
          const lineTotal = lineBefore + Math.round((lineBefore * vatRate) / 100);
          totalAmount += lineTotal;

          return {
            orderItemId: dbItem.id.toString(),
            productId: dbItem.productId,
            productCode: dbItem.product?.code ?? null,
            productName: dbItem.product?.name ?? 'Sản phẩm',
            unit: dbItem.product?.unit ?? 'Chai',
            pghQty,
            actualQty,
            returnedQty,
            diffQty,
            unitPrice,
            vatRate,
            handwrittenNote,
          };
        });

        let deliveryStatus: ScannedPxkCard['deliveryStatus'] = 'full';
        let warning: string | null = null;

        if (parsed.status === 'blurry') {
          deliveryStatus = 'blurry';
          warning = 'Ảnh chụp hơi mờ — kiểm tra lại số lượng trước khi tạo PXK';
        } else if (hasShortageOrReturn || parsed.status === 'short') {
          deliveryStatus = 'short';
          warning = 'Phát hiện giao thiếu / sửa SL viết tay / có hàng trả — vui lòng kiểm tra';
        }

        if (existingPxkCode) {
          warning = `PGH #${matched.code} đã tạo PXK (#${existingPxkCode}) trước đó — tự động bỏ qua để tránh trùng`;
        } else if (clonedFromNotice) {
          warning = warning ? `${clonedFromNotice}. ${warning}` : clonedFromNotice;
        }

        results[idx] = {
          imageIndex: idx,
          fileName,
          detectedCode: String(parsed.code || matched.code),
          detectedLocation: String(parsed.loc || matched.location?.name || ''),
          detectedDate: String(parsed.date || matched.orderDate.toISOString().slice(0, 10)),
          matchedOrderId: matched.id.toString(),
          matchedOrderCode: matched.code,
          matchedOrderDate: matched.orderDate.toISOString().slice(0, 10),
          customerName: matched.customer?.name ?? null,
          locationName: matched.location?.name ?? null,
          shipperName: matched.shipperName ?? null,
          alreadyHasPxk: Boolean(existingPxkCode),
          existingPxkCode,
          deliveryStatus,
          warning,
          handwrittenSummary: parsed.note ? String(parsed.note) : null,
          model,
          items: alignedItems,
          totalAmount: Math.round(totalAmount),
        };
      } catch (err: any) {
        results[idx] = {
          imageIndex: idx,
          fileName,
          detectedCode: '',
          detectedLocation: '',
          detectedDate: '',
          matchedOrderId: null,
          matchedOrderCode: null,
          matchedOrderDate: null,
          customerName: null,
          locationName: null,
          shipperName: null,
          alreadyHasPxk: false,
          existingPxkCode: null,
          deliveryStatus: 'blurry',
          warning: err?.message || 'Lỗi khi phân tích ảnh này',
          handwrittenSummary: null,
          model: lastModel,
          items: [],
          totalAmount: 0,
        };
      }
    };

    // Chạy từng cụm 3 ảnh song song để đọc 10-15 ảnh siêu nhanh (~5-8s)
    for (let i = 0; i < images.length; i += concurrency) {
      const batch = [];
      for (let j = i; j < Math.min(i + concurrency, images.length); j++) {
        batch.push(processOne(j));
      }
      await Promise.all(batch);
    }

    return { results, model: lastModel };
  }
}
