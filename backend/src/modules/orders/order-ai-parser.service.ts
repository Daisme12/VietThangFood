import {
  BadRequestException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { ParseAiOrderDto } from './dto/ai-order.dto';

export interface AiAliasStore {
  products: Record<string, number>;
  locations: Record<string, number>;
}

export interface ParsedAiOrderLine {
  rawText: string;
  productId: number | null;
  productCode: string | null;
  productName: string | null;
  unit: string;
  qty: number;
  unitPrice: number;
  vatRate: number;
  confidence: 'high' | 'needs_review';
  warning: string | null;
}

export interface ParsedAiOrderCard {
  rawLocationText: string;
  locationId: number | null;
  locationName: string | null;
  locationAddress: string | null;
  customerId: number | null;
  customerName: string | null;
  regionId: number | null;
  regionName: string | null;
  shipperName: string | null;
  applyVat: boolean;
  orderDate: string;
  note: string;
  needsReview: boolean;
  warning: string | null;
  items: ParsedAiOrderLine[];
  subtotal: number;
  totalVat: number;
  totalAmount: number;
}

const ALIAS_SETTING_KEY = 'ai_order_aliases';

@Injectable()
export class OrderAiParserService {
  private readonly logger = new Logger(OrderAiParserService.name);
  private cachedGroqTextModel: string | null = null;
  private cachedGroqVisionModel: string | null = null;

  constructor(private readonly prisma: PrismaService) {}

  private get aiProvider(): 'auto' | 'groq' | 'gemini' {
    const raw = (process.env.AI_PROVIDER ?? 'auto').trim().toLowerCase();
    if (raw === 'groq' || raw === 'gemini') return raw;
    return 'auto';
  }

  private get groqApiKey(): string {
    return (process.env.GROQ_API_KEY ?? '').trim();
  }

  private get groqModel(): string {
    return (process.env.GROQ_MODEL ?? 'llama-3.3-70b-versatile').trim() || 'llama-3.3-70b-versatile';
  }

  private get groqVisionModel(): string {
    return (
      (process.env.GROQ_VISION_MODEL ?? 'meta-llama/llama-4-scout-17b-16e-instruct').trim() ||
      'meta-llama/llama-4-scout-17b-16e-instruct'
    );
  }

  private get geminiApiKey(): string {
    return (process.env.GEMINI_API_KEY ?? '').trim();
  }

  private get geminiModel(): string {
    const raw = (process.env.GEMINI_MODEL ?? 'gemini-3.8-flash')
      .trim()
      .replace(/^models\//i, '');
    const deprecatedModels = new Set([
      'gemini-1.5-flash',
      'gemini-2.0-flash',
      'gemini-2.5-flash',
    ]);
    if (!raw || deprecatedModels.has(raw.toLowerCase())) {
      return 'gemini-3.8-flash';
    }
    return raw;
  }

  private normalizePhrase(phrase: string): string {
    return (phrase ?? '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ');
  }

  private async fetchJsonWithTimeout(
    url: string,
    init: RequestInit,
    timeoutMs = 25_000,
  ): Promise<{ response: Response; json: any }> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, { ...init, signal: controller.signal });
      const rawBody = await response.text();
      let json: any = {};
      try {
        json = rawBody ? JSON.parse(rawBody) : {};
      } catch {
        json = { error: { message: rawBody.slice(0, 300) || `HTTP ${response.status}` } };
      }
      return { response, json };
    } finally {
      clearTimeout(timeoutId);
    }
  }

  // ============================================================================
  // LỚP 2: TỪ ĐIỂN VIẾT TẮT TỰ HỌC (LƯU VĨNH VIỄN TRONG MYSQL BẢNG settings)
  // ============================================================================

  async getAliasesRaw(): Promise<AiAliasStore> {
    const row = await this.prisma.setting.findUnique({
      where: { settingKey: ALIAS_SETTING_KEY },
    });
    if (!row?.settingValue) {
      return { products: {}, locations: {} };
    }
    try {
      const parsed = JSON.parse(row.settingValue) as Partial<AiAliasStore>;
      return {
        products: parsed?.products && typeof parsed.products === 'object' ? parsed.products : {},
        locations: parsed?.locations && typeof parsed.locations === 'object' ? parsed.locations : {},
      };
    } catch {
      return { products: {}, locations: {} };
    }
  }

  async getAliasesDetailed() {
    const [store, products, locations] = await Promise.all([
      this.getAliasesRaw(),
      this.prisma.product.findMany({
        where: { isHidden: false },
        select: { id: true, code: true, name: true, unit: true },
      }),
      this.prisma.customerLocation.findMany({
        where: { isHidden: false },
        select: { id: true, name: true, address: true },
      }),
    ]);

    const prodMap = new Map(products.map((p) => [p.id, p]));
    const locMap = new Map(locations.map((l) => [l.id, l]));

    const productAliases = Object.entries(store.products)
      .map(([phrase, targetId]) => {
        const p = prodMap.get(Number(targetId));
        if (!p) return null;
        return {
          kind: 'product' as const,
          phrase,
          targetId: p.id,
          targetCode: p.code,
          targetName: p.name,
        };
      })
      .filter(Boolean);

    const locationAliases = Object.entries(store.locations)
      .map(([phrase, targetId]) => {
        const l = locMap.get(Number(targetId));
        if (!l) return null;
        return {
          kind: 'location' as const,
          phrase,
          targetId: l.id,
          targetCode: '',
          targetName: l.name,
        };
      })
      .filter(Boolean);

    return {
      products: productAliases,
      locations: locationAliases,
    };
  }

  async saveAliases(
    entries: Array<{ kind: 'product' | 'location'; phrase: string; targetId: number }>,
  ): Promise<AiAliasStore> {
    const store = await this.getAliasesRaw();
    for (const entry of entries) {
      const key = this.normalizePhrase(entry.phrase);
      if (!key || !entry.targetId || entry.targetId <= 0) continue;
      if (entry.kind === 'product') {
        store.products[key] = Number(entry.targetId);
      } else {
        store.locations[key] = Number(entry.targetId);
      }
    }

    await this.prisma.setting.upsert({
      where: { settingKey: ALIAS_SETTING_KEY },
      update: { settingValue: JSON.stringify(store) },
      create: {
        settingKey: ALIAS_SETTING_KEY,
        settingValue: JSON.stringify(store),
        description: 'Từ điển từ viết tắt tự học cho AI tách đơn hàng (sản phẩm & địa điểm)',
      },
    });

    return store;
  }

  async deleteAlias(kind: 'product' | 'location', phrase: string): Promise<AiAliasStore> {
    const store = await this.getAliasesRaw();
    const key = this.normalizePhrase(phrase);
    if (kind === 'product') {
      delete store.products[key];
    } else {
      delete store.locations[key];
    }

    await this.prisma.setting.upsert({
      where: { settingKey: ALIAS_SETTING_KEY },
      update: { settingValue: JSON.stringify(store) },
      create: {
        settingKey: ALIAS_SETTING_KEY,
        settingValue: JSON.stringify(store),
        description: 'Từ điển từ viết tắt tự học cho AI tách đơn hàng (sản phẩm & địa điểm)',
      },
    });

    return store;
  }

  // ============================================================================
  // PHÂN TÍCH ĐƠN HÀNG ĐA NĂNG BẰNG GEMINI 2.5 FLASH + 3 LỚP KHÓA MYSQL
  // ============================================================================

  async parseOrdersWithAi(dto: ParseAiOrderDto): Promise<{
    model: string;
    orders: ParsedAiOrderCard[];
    rawSummary: string;
  }> {
    if (!this.groqApiKey && !this.geminiApiKey) {
      throw new BadRequestException(
        'Chưa cấu hình GROQ_API_KEY hoặc GEMINI_API_KEY trong file .env của Backend. Vui lòng thêm ít nhất 1 API key rồi khởi động lại server.',
      );
    }

    const cleanText = (dto.text ?? '').trim();
    const cleanImg = (dto.imageBase64 ?? '').trim();
    if (!cleanText && !cleanImg) {
      throw new BadRequestException(
        'Vui lòng dán tin nhắn, dán ảnh chụp hoặc chọn file Excel để phân tích.',
      );
    }

    const todayVn = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const defaultOrderDate = dto.orderDate?.slice(0, 10) || todayVn;

    // 1. Nạp đồng thời cả 3 lớp ngữ cảnh thật từ MySQL (~5ms)
    const [products, locations, regionPrices, aliases, recentOrders] = await Promise.all([
      this.prisma.product.findMany({
        where: { isHidden: false },
        select: {
          id: true,
          code: true,
          name: true,
          unit: true,
          price: true,
          vatRate: true,
        },
        orderBy: { id: 'asc' },
      }),
      this.prisma.customerLocation.findMany({
        where: { isHidden: false },
        include: {
          customer: { select: { id: true, name: true } },
          region: { select: { id: true, name: true } },
          shipper: { select: { id: true, name: true } },
        },
        orderBy: { id: 'asc' },
      }),
      this.prisma.productRegionPrice.findMany({
        select: { productId: true, regionId: true, unitPrice: true },
      }),
      this.getAliasesRaw(),
      // Lớp 3: Lấy 150 đơn gần nhất để tổng hợp thói quen size/món của từng địa điểm
      this.prisma.order.findMany({
        where: { isHidden: false, status: { not: 'cancelled' } },
        select: {
          locationId: true,
          items: { select: { productId: true } },
        },
        orderBy: { id: 'desc' },
        take: 150,
      }),
    ]);

    const productMap = new Map(products.map((p) => [p.id, p]));
    const locationMap = new Map(locations.map((l) => [l.id, l]));
    const regionPriceMap = new Map<string, number>();
    for (const rp of regionPrices) {
      regionPriceMap.set(`${rp.productId}_${rp.regionId}`, Number(rp.unitPrice));
    }

    // Tổng hợp thói quen món theo từng địa điểm (Lớp 3)
    const locHabitCounts = new Map<number, Map<number, number>>();
    for (const o of recentOrders) {
      let prodCounts = locHabitCounts.get(o.locationId);
      if (!prodCounts) {
        prodCounts = new Map<number, number>();
        locHabitCounts.set(o.locationId, prodCounts);
      }
      for (const it of o.items) {
        prodCounts.set(it.productId, (prodCounts.get(it.productId) ?? 0) + 1);
      }
    }

    const locationHabitsLines: string[] = [];
    for (const [locId, prodCounts] of locHabitCounts.entries()) {
      const loc = locationMap.get(locId);
      if (!loc) continue;
      const topProds = Array.from(prodCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([pid]) => {
          const p = productMap.get(pid);
          return p ? `${p.id}:${p.name}` : null;
        })
        .filter(Boolean);
      if (topProds.length > 0) {
        locationHabitsLines.push(`- Địa điểm #${loc.id} (${loc.name}) hay đặt: ${topProds.join(', ')}`);
      }
    }

    // Danh sách Lớp 1 (Khóa cứng danh mục — giữ đủ mã, đơn vị, khách hàng & địa chỉ để AI khớp chính xác khi khách chỉ nhắn địa chỉ)
    const productCatalogText = products
      .map((p) => `${p.id} | ${p.code} | ${p.name} (${p.unit})`)
      .join('\n');

    const locationCatalogText = locations
      .map(
        (l) =>
          `${l.id} | ${l.name} | KH: ${l.customer?.name ?? ''} | ĐC: ${l.address ?? ''}`,
      )
      .join('\n');

    // Danh sách Lớp 2 (Từ điển viết tắt tự học)
    const aliasLines: string[] = [];
    for (const [phrase, pid] of Object.entries(aliases.products)) {
      const p = productMap.get(Number(pid));
      if (p) aliasLines.push(`- Từ "${phrase}" => productId=${p.id} (${p.name})`);
    }
    for (const [phrase, lid] of Object.entries(aliases.locations)) {
      const l = locationMap.get(Number(lid));
      if (l) aliasLines.push(`- Địa điểm "${phrase}" => locationId=${l.id} (${l.name})`);
    }

    const defaultLoc = dto.defaultLocationId
      ? locationMap.get(Number(dto.defaultLocationId))
      : undefined;

    const systemPrompt = [
      `Bạn là trợ lý tách đơn hàng ERP chuyên nghiệp cho công ty VietThangFood (đồ uống đóng chai: trà sữa, cà phê, trà hoa quả, sữa ngô, panna cotta...).`,
      `NHIỆM VỤ: Đọc tin nhắn văn bản, dữ liệu bảng Excel hoặc hình ảnh chụp bảng đơn hàng rồi trích xuất ra danh sách các Phiếu Giao Hàng (JSON chuẩn).`,
      ``,
      `QUY TẮC BẮT BUỘC (KHÓA CỨNG DỮ LIỆU):`,
      `1. CHỈ được phép chọn productId từ DANH MỤC SẢN PHẨM bên dưới. TUYỆT ĐỐI KHÔNG tự bịa productId không có trong danh sách. Nếu không khớp chắc chắn với bất kỳ sản phẩm nào -> đặt productId = null, confidence = "needs_review", ghi rõ warning.`,
      `2. CHỈ được phép chọn locationId từ DANH MỤC ĐỊA ĐIỂM bên dưới. Nếu không tìm thấy địa điểm khớp -> đặt locationId = null (trừ khi có Địa điểm mặc định được chọn sẵn bên dưới).`,
      `3. Phải hiểu đúng các kiểu đặt hàng tự nhiên tiếng Việt:`,
      `   - Kiểu chia đều: VD "Lấy 60 trà sữa chia đều 6 loại trên + 20 cafe" => mỗi loại trong 6 loại là qty = 10, cafe là qty = 20.`,
      `   - Kiểu viết tắt / gần nghĩa: "nhài" = "lài", "ô long" = "olong", "nướng" = "trà sữa nướng", "matcha" = "trà sữa matcha", "ngô" = "sữa ngô".`,
      `   - Ảnh bảng Excel gộp ô (merged cells): 1 tên địa điểm bên trái áp dụng cho TẤT CẢ các dòng sản phẩm bên phải cho đến khi sang địa điểm tiếp theo. Mỗi địa điểm tách thành 1 phần tử riêng trong mảng "orders".`,
      `   - Ghi chú gửi hàng (VD: "GỬI NGÕ 168 KIM GIANG", "giao sáng trước 9h") đưa vào trường "note" của đơn đó.`,
      `4. Quy tắc chọn size (250ml / 330ml / 500ml / 1000ml) khi khách không ghi rõ ml:`,
      `   - Ưu tiên 1: Dùng TỪ ĐIỂN VIẾT TẮT TỰ HỌC bên dưới nếu khớp.`,
      `   - Ưu tiên 2: Dùng THÓI QUEN ĐẶT HÀNG CỦA ĐỊA ĐIỂM đó bên dưới (VD: nếu điểm đó toàn lấy 330ml thì chọn 330ml và confidence = "high").`,
      `   - Ưu tiên 3: Nếu sản phẩm có nhiều size khác nhau trong danh mục mà không có gợi ý nào rõ -> vẫn chọn 1 productId hợp lý nhất NHƯNG bắt buộc đặt confidence = "needs_review" và warning = "Thiếu dung tích (ml), vui lòng kiểm tra lại size".`,
      `5. Ngày giao mặc định nếu không nhắc đến ngày trong tin nhắn: "${defaultOrderDate}" (định dạng YYYY-MM-DD). Nếu nhắc "ngày mai" thì cộng 1 ngày so với "${todayVn}".`,
      defaultLoc
        ? `6. Người dùng đã chọn sẵn ĐỊA ĐIỂM MẶC ĐỊNH: locationId = ${defaultLoc.id} (${defaultLoc.name}). Nếu tin nhắn không nêu tên địa điểm khác, hãy dùng locationId = ${defaultLoc.id}.`
        : `6. Nếu tin nhắn không nêu tên địa điểm nào -> đặt locationId = null, rawLocationText = "".`,
      ``,
      `=== LỚP 1: DANH MỤC SẢN PHẨM THẬT (id | code | name) ===`,
      productCatalogText || '(Trống)',
      ``,
      `=== LỚP 1: DANH MỤC ĐỊA ĐIỂM GIAO HÀNG THẬT (id | name | KH | ĐC) ===`,
      locationCatalogText || '(Trống)',
      ``,
      `=== LỚP 2: TỪ ĐIỂN VIẾT TẮT TỰ HỌC CỦA SHOP ===`,
      aliasLines.length > 0 ? aliasLines.join('\n') : '(Chưa có quy ước riêng)',
      ``,
      `=== LỚP 3: THÓI QUEN ĐẶT HÀNG GẦN ĐÂY THEO ĐỊA ĐIỂM ===`,
      locationHabitsLines.length > 0
        ? locationHabitsLines.join('\n')
        : '(Chưa có lịch sử)',
      ``,
      `TRẢ VỀ DUY NHẤT 1 OBJECT JSON HỢP LỆ THEO SCHEMA SAU (không kèm markdown \`\`\`json):`,
      `{`,
      `  "rawSummary": "Tóm tắt ngắn 1 câu kết quả phân tích",`,
      `  "orders": [`,
      `    {`,
      `      "rawLocationText": "Tên địa điểm gốc trong tin nhắn/ảnh (hoặc rỗng)",`,
      `      "locationId": 8 | null,`,
      `      "orderDate": "YYYY-MM-DD",`,
      `      "note": "Ghi chú giao hàng nếu có (VD: Gửi ngõ 168 Kim Giang)",`,
      `      "warning": "Cảnh báo ở cấp đơn hàng nếu có hoặc null",`,
      `      "items": [`,
      `        {`,
      `          "rawText": "Tên món gốc khách nhắn (VD: Nướng 100)",`,
      `          "productId": 1 | null,`,
      `          "qty": 100,`,
      `          "confidence": "high" | "needs_review",`,
      `          "warning": "Lý do cần kiểm tra lại hoặc null"`,
      `        }`,
      `      ]`,
      `    }`,
      `  ]`,
      `}`,
    ].join('\n');

    const userPromptText = cleanText
      ? `Nội dung đơn hàng cần phân tích:\n${cleanText}`
      : `Hãy đọc toàn bộ hình ảnh bảng/tin nhắn đơn hàng đính kèm và tách thành danh sách đơn hàng JSON chuẩn.`;

    let resolvedMime = (dto.mimeType || 'image/jpeg').trim();
    let base64Data = cleanImg;
    if (cleanImg) {
      const dataUrlMatch = cleanImg.match(/^data:([^;]+);base64,(.+)$/s);
      if (dataUrlMatch) {
        resolvedMime = dataUrlMatch[1];
        base64Data = dataUrlMatch[2];
      }
    }

    const isTransientOverload = (status: number, msg: string) =>
      status === 503 ||
      status === 429 ||
      /high demand|overloaded|unavailable|try again later|rate limit/i.test(msg);

    const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

    const discoverBestGroqModel = async (isVision: boolean): Promise<string | null> => {
      try {
        const { response: res, json: body } = await this.fetchJsonWithTimeout(
          'https://api.groq.com/openai/v1/models',
          { headers: { Authorization: `Bearer ${this.groqApiKey}` } },
          10_000,
        );
        if (!res.ok) return null;
        const ids = ((body?.data ?? []) as Array<{ id?: string; active?: boolean }>)
          .filter((m) => m?.id && m.active !== false)
          .map((m) => String(m.id))
          .filter(
            (id) =>
              !/whisper|tts|playai|guard|safeguard|embed|moderation|orpheus|compound|audio|speech/i.test(
                id,
              ),
          );

        if (ids.length === 0) return null;
        this.logger.log(`Danh sách model Groq khả dụng trên key này: ${ids.join(', ')}`);

        const priorities = isVision
          ? [
              /llama-4.*scout/i,
              /llama-4.*maverick/i,
              /vision/i,
              /llama-4/i,
              /qwen/i,
              /gpt-oss/i,
              /llama/i,
            ]
          : [
              /llama-4.*maverick/i,
              /llama-4.*scout/i,
              /qwen.*32b|qwen/i,
              /gpt-oss-120b|gpt-oss/i,
              /kimi/i,
              /llama-3\.3/i,
              /llama-3\.1.*70b/i,
              /llama-3\.1.*8b/i,
              /llama/i,
            ];

        for (const regex of priorities) {
          const hit = ids.find((id) => regex.test(id));
          if (hit) return hit;
        }
        return ids[0];
      } catch {
        return null;
      }
    };

    const invokeGroq = async (): Promise<{ text: string; model: string }> => {
      let modelName = cleanImg
        ? this.cachedGroqVisionModel || this.groqVisionModel
        : this.cachedGroqTextModel || this.groqModel;

      const userContent: any = cleanImg
        ? [
            { type: 'text', text: userPromptText },
            {
              type: 'image_url',
              image_url: { url: `data:${resolvedMime};base64,${base64Data}` },
            },
          ]
        : userPromptText;

      const doFetch = (targetModel: string, useJsonFormat: boolean) => {
        const payload: Record<string, unknown> = {
          model: targetModel,
          temperature: 0.1,
          max_tokens: 4096,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userContent },
          ],
        };
        if (useJsonFormat) {
          payload.response_format = { type: 'json_object' };
        }
        return this.fetchJsonWithTimeout('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${this.groqApiKey}`,
          },
          body: JSON.stringify(payload),
        });
      };

      let { response, json } = await doFetch(modelName, true);

      // Nếu model không tồn tại / chưa được cấp quyền → tự quét danh sách model thật từ tài khoản Groq
      if (!response.ok) {
        const errMsg: string = json?.error?.message || `HTTP ${response.status}`;
        if (/does not exist|not found|decommissioned|do not have access/i.test(errMsg)) {
          const discovered = await discoverBestGroqModel(Boolean(cleanImg));
          if (discovered && discovered !== modelName) {
            this.logger.warn(
              `Groq model "${modelName}" không khả dụng → tự động chuyển sang "${discovered}"!`,
            );
            modelName = discovered;
            if (cleanImg) this.cachedGroqVisionModel = discovered;
            else this.cachedGroqTextModel = discovered;
            ({ response, json } = await doFetch(modelName, true));
          }
        }
      }

      if (!response.ok) {
        const errMsg: string = json?.error?.message || `HTTP ${response.status}`;
        if (/response_format|json_object/i.test(errMsg)) {
          ({ response, json } = await doFetch(modelName, false));
        } else if (isTransientOverload(response.status, errMsg)) {
          this.logger.warn(`Groq (${modelName}) quá tải tạm thời, thử lại sau 1500ms...`);
          await sleep(1500);
          ({ response, json } = await doFetch(modelName, true));
        }
      }

      if (!response.ok) {
        const errMsg: string = json?.error?.message || `HTTP ${response.status}`;
        this.logger.warn(`Groq API lỗi (${modelName}): ${errMsg}`);
        throw new Error(`Groq API lỗi: ${errMsg}`);
      }

      const content = String(json?.choices?.[0]?.message?.content ?? '').trim();
      return { text: content, model: `groq/${modelName}` };
    };

    const invokeGemini = async (): Promise<{ text: string; model: string }> => {
      const userParts: Array<Record<string, unknown>> = [{ text: userPromptText }];
      if (cleanImg) {
        userParts.push({
          inline_data: {
            mime_type: resolvedMime,
            data: base64Data,
          },
        });
      }

      const buildGeminiBody = (modelName: string, disableThinking: boolean) => {
        const generationConfig: Record<string, unknown> = {
          temperature: 0.1,
          responseMimeType: 'application/json',
          maxOutputTokens: 4096,
        };
        if (disableThinking) {
          // Gemini 3.x dùng thinkingLevel: 'minimal'; Gemini 2.5 dùng thinkingBudget: 0
          generationConfig.thinkingConfig = /^gemini-3/i.test(modelName)
            ? { thinkingLevel: 'minimal' }
            : { thinkingBudget: 0 };
        }
        return JSON.stringify({
          system_instruction: {
            parts: [{ text: systemPrompt }],
          },
          contents: [
            {
              role: 'user',
              parts: userParts,
            },
          ],
          generationConfig,
        });
      };

      let useNoThinking = true;
      const callGemini = (modelName: string) => {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(this.geminiApiKey)}`;
        return this.fetchJsonWithTimeout(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: buildGeminiBody(modelName, useNoThinking),
        });
      };

      let modelName = this.geminiModel;
      let { response, json } = await callGemini(modelName);

      // Nếu model không hỗ trợ thinkingConfig → tự bỏ thinkingConfig và thử lại ngay
      if (!response.ok) {
        const errMsg: string = json?.error?.message || `HTTP ${response.status}`;
        if (/thinking/i.test(errMsg) && useNoThinking) {
          this.logger.warn(`Gemini (${modelName}) không hỗ trợ thinkingConfig (${errMsg}), thử lại không kèm thinkingConfig...`);
          useNoThinking = false;
          ({ response, json } = await callGemini(modelName));
        }
      }

      if (!response.ok) {
        const errMsg: string = json?.error?.message || `HTTP ${response.status}`;
        const suggestedMatch = errMsg.match(/use\s+models\/([a-z0-9._-]+)/i);
        if (suggestedMatch && suggestedMatch[1] && suggestedMatch[1] !== modelName) {
          const fallbackModel = suggestedMatch[1];
          this.logger.warn(
            `Model ${modelName} không khả dụng, tự động chuyển sang ${fallbackModel}...`,
          );
          modelName = fallbackModel;
          ({ response, json } = await callGemini(modelName));
        }
      }

      if (!response.ok) {
        const errMsg: string = json?.error?.message || `HTTP ${response.status}`;
        if (isTransientOverload(response.status, errMsg)) {
          this.logger.warn(
            `Gemini (${modelName}) đang quá tải tạm thời, thử lại sau 1500ms...`,
          );
          await sleep(1500);
          ({ response, json } = await callGemini(modelName));
        }
      }

      if (!response.ok) {
        const errMsg: string = json?.error?.message || `HTTP ${response.status}`;
        this.logger.warn(`Gemini API lỗi (${modelName}): ${errMsg}`);
        if (isTransientOverload(response.status, errMsg)) {
          throw new Error(
            'Máy chủ Gemini đang quá tải tạm thời (high demand).',
          );
        }
        throw new Error(`Gemini API lỗi: ${errMsg}`);
      }

      const usage = json?.usageMetadata;
      if (usage) {
        this.logger.log(
          `Gemini (${modelName}) tokens: input=${usage.promptTokenCount ?? 0}, output=${usage.candidatesTokenCount ?? 0}, thoughts=${usage.thoughtsTokenCount ?? 0}, total=${usage.totalTokenCount ?? 0}`,
        );
      }

      const content =
        json?.candidates?.[0]?.content?.parts
          ?.map((p: any) => p?.text || '')
          .join('')
          .trim() || '';
      return { text: content, model: `gemini/${modelName}` };
    };

    // Xác định thứ tự nhà cung cấp AI (tự động fallback qua lại nếu 1 bên lỗi/quá tải):
    // - AI_PROVIDER=auto (mặc định tối ưu chi phí):
    //   + Tin nhắn chữ / Excel → Groq miễn phí (0đ) trước, lỗi mới sang Gemini
    //   + Ảnh chụp bảng đơn → Gemini trả phí (đọc ảnh chuẩn nhất), lỗi mới sang Groq Vision
    // - AI_PROVIDER=gemini → luôn Gemini trước
    // - AI_PROVIDER=groq → luôn Groq trước
    const providerOrder: Array<'groq' | 'gemini'> =
      this.aiProvider === 'gemini'
        ? ['gemini', 'groq']
        : this.aiProvider === 'groq'
          ? ['groq', 'gemini']
          : cleanImg
            ? ['gemini', 'groq']
            : ['groq', 'gemini'];
    const availableProviders = providerOrder.filter((p) =>
      p === 'groq' ? Boolean(this.groqApiKey) : Boolean(this.geminiApiKey),
    );

    let rawAiText = '';
    let activeModel = '';
    let lastErrMessage = '';

    for (let i = 0; i < availableProviders.length; i++) {
      const provider = availableProviders[i];
      try {
        const res = provider === 'groq' ? await invokeGroq() : await invokeGemini();
        rawAiText = res.text;
        activeModel = res.model;
        if (rawAiText) break;
      } catch (err: any) {
        lastErrMessage =
          err?.name === 'AbortError'
            ? `${provider.toUpperCase()} API phản hồi quá chậm (timeout 25 giây).`
            : err?.message || `Lỗi kết nối ${provider.toUpperCase()}`;
        if (i < availableProviders.length - 1) {
          this.logger.warn(
            `[${provider.toUpperCase()}] thất bại (${lastErrMessage}) → tự động chuyển sang [${availableProviders[i + 1].toUpperCase()}]...`,
          );
        }
      }
    }

    if (!rawAiText) {
      throw new BadRequestException(
        lastErrMessage ||
          'AI không trả về dữ liệu phân tích. Vui lòng thử lại với nội dung rõ hơn.',
      );
    }

    // Parse JSON an toàn (lọc bỏ markdown fence nếu model có lỡ bọc)
    let parsedJson: {
      rawSummary?: string;
      orders?: Array<{
        rawLocationText?: string;
        locationId?: number | null;
        orderDate?: string;
        note?: string;
        warning?: string | null;
        items?: Array<{
          rawText?: string;
          productId?: number | null;
          qty?: number;
          confidence?: string;
          warning?: string | null;
        }>;
      }>;
    };

    try {
      const stripped = rawAiText
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
      parsedJson = JSON.parse(stripped);
    } catch (err) {
      this.logger.warn(`Không parse được JSON từ Gemini: ${rawAiText.slice(0, 300)}`);
      throw new BadRequestException(
        'AI trả về định dạng chưa chuẩn JSON. Vui lòng thử bấm phân tích lại.',
      );
    }

    const rawOrders = Array.isArray(parsedJson.orders) ? parsedJson.orders : [];

    // 2. Hậu kiểm chặt chẽ với MySQL + fallback khớp từ khóa thông minh + tự tính giá khu vực, VAT, Shipper
    const normalizeVn = (str: string) =>
      (str || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/Đ/g, 'D')
        .toLowerCase()
        .replace(/\bo\s+long\b/g, 'olong')
        .replace(/\bnhai\b/g, 'lai')
        .replace(/\bcafe\b/g, 'ca phe')
        .replace(/\s+/g, ' ')
        .trim();

    // Đếm độ phổ biến của từng sản phẩm trong 150 đơn gần nhất để ưu tiên size bán chạy nhất khi khách không ghi ml
    const globalProdCounts = new Map<number, number>();
    for (const ord of recentOrders) {
      for (const it of ord.items) {
        globalProdCounts.set(it.productId, (globalProdCounts.get(it.productId) ?? 0) + 1);
      }
    }

    const fallbackMatchLocation = (rawLoc: string) => {
      const cleaned = normalizeVn(rawLoc);
      if (!cleaned || cleaned.length < 2) return null;
      for (const [phrase, lid] of Object.entries(aliases.locations)) {
        if (normalizeVn(phrase) === cleaned && locationMap.has(Number(lid))) {
          return locationMap.get(Number(lid))!;
        }
      }
      const candidates = locations.filter((l) => {
        const lName = normalizeVn(l.name);
        return lName.includes(cleaned) || cleaned.includes(lName);
      });
      return candidates.length === 1 ? candidates[0] : null;
    };

    const fallbackMatchProduct = (rawItemText: string, locId: number | null) => {
      const stripped = normalizeVn(
        (rawItemText || '')
          .replace(/\b\d+\s*(chai|cốc|ly|hộp|túi|bịch|kg|lít|l)?\b(?!\s*ml)/gi, ' ')
          .replace(/[+\-:,.;()×x]/g, ' '),
      );
      if (!stripped || stripped.length < 2) return null;

      // Ưu tiên 1: Khớp chính xác từ điển viết tắt (Lớp 2)
      for (const [phrase, pid] of Object.entries(aliases.products)) {
        if (normalizeVn(phrase) === stripped && productMap.has(Number(pid))) {
          return { prod: productMap.get(Number(pid))!, uncertainSize: false };
        }
      }

      const tokens = stripped.split(' ').filter((t) => t.length >= 2);
      if (tokens.length === 0) return null;

      const matches = products.filter((p) => {
        const pNorm = normalizeVn(`${p.name} ${p.code}`);
        return tokens.every((tk) => pNorm.includes(tk));
      });
      if (matches.length === 0) return null;

      const locCounts = locId ? locHabitCounts.get(locId) : undefined;
      matches.sort((a, b) => {
        const locDiff = (locCounts?.get(b.id) ?? 0) - (locCounts?.get(a.id) ?? 0);
        if (locDiff !== 0) return locDiff;
        const popDiff = (globalProdCounts.get(b.id) ?? 0) - (globalProdCounts.get(a.id) ?? 0);
        if (popDiff !== 0) return popDiff;
        return a.id - b.id;
      });

      return {
        prod: matches[0],
        uncertainSize: matches.length > 1 && !/\d+\s*ml/i.test(rawItemText),
      };
    };

    const validatedOrders: ParsedAiOrderCard[] = rawOrders
      .filter((o) => Array.isArray(o.items) && o.items.length > 0)
      .map((o) => {
        const candidateLocId =
          o.locationId !== null && o.locationId !== undefined
            ? Number(o.locationId)
            : dto.defaultLocationId
              ? Number(dto.defaultLocationId)
              : null;
        let loc =
          candidateLocId && locationMap.has(candidateLocId)
            ? locationMap.get(candidateLocId)!
            : null;
        if (!loc && o.rawLocationText) {
          loc = fallbackMatchLocation(o.rawLocationText);
        }

        const orderDate =
          o.orderDate && /^\d{4}-\d{2}-\d{2}$/.test(o.orderDate.trim())
            ? o.orderDate.trim()
            : defaultOrderDate;

        const applyVat = Boolean(loc?.applyVat);
        const regionId = loc?.regionId ?? null;

        let subtotal = 0;
        let totalVat = 0;
        let anyItemNeedsReview = false;

        const items: ParsedAiOrderLine[] = (o.items ?? [])
          .filter((it) => Number(it.qty) > 0)
          .map((it) => {
            const qty = Math.max(1, Number(it.qty) || 1);
            const candidateProdId =
              it.productId !== null && it.productId !== undefined
                ? Number(it.productId)
                : null;
            let prod =
              candidateProdId && productMap.has(candidateProdId)
                ? productMap.get(candidateProdId)!
                : null;

            let autoMatchedWarning: string | null = null;
            if (!prod && it.rawText) {
              const fallback = fallbackMatchProduct(it.rawText, loc?.id ?? null);
              if (fallback) {
                prod = fallback.prod;
                if (fallback.uncertainSize) {
                  autoMatchedWarning = 'Khớp theo tên viết tắt (thiếu ml) — vui lòng kiểm tra lại size';
                }
              }
            }

            let unitPrice = 0;
            let vatRate = 0;
            if (prod) {
              const regionalPrice =
                regionId !== null
                  ? regionPriceMap.get(`${prod.id}_${regionId}`)
                  : undefined;
              unitPrice =
                regionalPrice !== undefined ? regionalPrice : Number(prod.price);
              vatRate = applyVat ? Number(prod.vatRate ?? 0) : 0;
            }

            const lineSub = Math.round(unitPrice * qty);
            const lineVat = Math.round(lineSub * (vatRate / 100));
            subtotal += lineSub;
            totalVat += lineVat;

            const needsReview =
              !prod || it.confidence === 'needs_review' || Boolean(autoMatchedWarning);
            if (needsReview) anyItemNeedsReview = true;

            return {
              rawText: (it.rawText ?? '').trim(),
              productId: prod?.id ?? null,
              productCode: prod?.code ?? null,
              productName: prod?.name ?? null,
              unit: prod?.unit ?? 'Chai',
              qty,
              unitPrice,
              vatRate,
              confidence: needsReview ? 'needs_review' : 'high',
              warning: !prod
                ? it.warning || 'Không khớp sản phẩm trong danh mục — vui lòng chọn thủ công'
                : autoMatchedWarning || it.warning || null,
            };
          });

        const orderNeedsReview = !loc || anyItemNeedsReview;
        const orderWarning = !loc
          ? o.warning || 'Chưa nhận diện được địa điểm giao hàng — vui lòng chọn địa điểm'
          : o.warning || null;

        return {
          rawLocationText: (o.rawLocationText ?? '').trim(),
          locationId: loc?.id ?? null,
          locationName: loc?.name ?? null,
          locationAddress: loc?.address ?? null,
          customerId: loc?.customerId ?? null,
          customerName: loc?.customer?.name ?? null,
          regionId,
          regionName: loc?.region?.name ?? null,
          shipperName: loc?.shipper?.name ?? null,
          applyVat,
          orderDate,
          note: (o.note ?? '').trim(),
          needsReview: orderNeedsReview,
          warning: orderWarning,
          items,
          subtotal,
          totalVat,
          totalAmount: subtotal + totalVat,
        };
      });

    return {
      model: activeModel,
      orders: validatedOrders,
      rawSummary:
        parsedJson.rawSummary ||
        `Đã tách được ${validatedOrders.length} phiếu giao hàng.`,
    };
  }
}
