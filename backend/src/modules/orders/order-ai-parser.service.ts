import {
  BadRequestException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { ParseAiOrderDto } from './dto/ai-order.dto';
import {
  fetchJsonWithTimeout as sharedFetchJsonWithTimeout,
  resolveGeminiModel,
} from './utils/ai-vision.util';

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
  returnedQty: number;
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
    const cleaned = (process.env.GEMINI_MODEL ?? '').trim().replace(/^models\//i, '');
    return resolveGeminiModel(cleaned, 'gemini-3.5-flash-lite');
  }

  private normalizePhrase(phrase: string): string {
    return (phrase ?? '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ');
  }

  private fetchJsonWithTimeout(
    url: string,
    init: RequestInit,
    timeoutMs = 25_000,
  ): Promise<{ response: Response; json: any }> {
    return sharedFetchJsonWithTimeout(url, init, timeoutMs);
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
          packageSpec: true,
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

    // Nén gọn Lớp 3 theo dạng locId:[prodId1,prodId2,...] (AI đã có tên ở Lớp 1) để giảm mạnh input tokens
    const locationHabitsLines: string[] = [];
    for (const [locId, prodCounts] of Array.from(locHabitCounts.entries()).slice(0, 25)) {
      if (!locationMap.has(locId)) continue;
      const topProdIds = Array.from(prodCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
        .map(([pid]) => pid)
        .filter((pid) => productMap.has(pid));
      if (topProdIds.length > 0) {
        locationHabitsLines.push(`${locId}:[${topProdIds.join(',')}]`);
      }
    }

    // Danh sách Lớp 1 (Khóa cứng danh mục — bỏ khoảng trắng/nhãn thừa nhưng giữ đủ mã, đơn vị, quy cách đóng gói, KH & địa chỉ)
    const productCatalogText = products
      .map((p) =>
        `${p.id}|${p.code}|${p.name}(${p.unit})${p.packageSpec ? `[${p.packageSpec}]` : ''}`,
      )
      .join('\n');

    // Bỏ địa chỉ dài để giảm ~70% input tokens (từ ~9.200 xuống ~2.700 token -> nằm gọn dưới giới hạn 7.000 ITPM miễn phí của Groq)
    const locationCatalogText = locations
      .map((l) => {
        const cust = (l.customer?.name ?? '').trim();
        const showCust =
          cust && !l.name.toLowerCase().includes(cust.toLowerCase());
        return showCust ? `${l.id}|${l.name}|${cust}` : `${l.id}|${l.name}`;
      })
      .join('\n');

    // Danh sách Lớp 2 (Từ điển viết tắt tự học — định dạng gọn)
    const aliasLines: string[] = [];
    for (const [phrase, pid] of Object.entries(aliases.products)) {
      if (productMap.has(Number(pid))) aliasLines.push(`p:"${phrase}"=${pid}`);
    }
    for (const [phrase, lid] of Object.entries(aliases.locations)) {
      if (locationMap.has(Number(lid))) aliasLines.push(`l:"${phrase}"=${lid}`);
    }

    const defaultLoc = dto.defaultLocationId
      ? locationMap.get(Number(dto.defaultLocationId))
      : undefined;

    // Prompt tiếng Anh ngắn gọn để giảm ~65% token hướng dẫn (model vẫn đọc & trả warning/summary tiếng Việt chuẩn)
    const systemPrompt = [
      `ERP order parser for VietThangFood (Vietnamese bottled drinks). Extract delivery orders from text, Excel rows, or table images into minified JSON.`,
      `RULES:`,
      `1. ONLY pick productId from PRODUCTS and locationId from LOCATIONS. Never invent IDs. If uncertain -> null + confidence:"needs_review" + short Vietnamese warning.`,
      `2. Understand Vietnamese orders: even splits (e.g. "60 chia đều 6 loại" -> qty 10 each); synonyms: nhài=lài, ô long=olong, nướng=trà sữa nướng, matcha=trà sữa matcha, ngô=sữa ngô; size/type sub-headers inside an order (e.g. "Chai 250ml", "Loại 1000", "Loại 330ml", "Size 500ml") are NOT new locations — keep all items under the SAME current order/location and apply that ml size to items below it; merged table cells (col1=location/warehouse name applies to all right product rows until next location, ignore col2 address unless col1 is generic like "LONGWANG"/"TIANLONG" needing col2 to disambiguate, skip bottom total rows without product name like "401"); ERP/MISA purchase slips ("KHO YÊU CẦU MUA HÀNG NCC"/"ĐƠN HÀNG"): take location/warehouse from header "Bộ phận" or "Nơi nhận" (ignore company header & "Nhà cung cấp"/"Tên NCC"), take product from "Tên vật tư" and qty from "Số lượng" (note: "24,000"/"25,000"/"20,000" on these slips uses 3 decimal places = 24/25/20, NOT thousands; ignore "Tiền hàng/Thuế/Tổng cộng"); delivery notes (e.g. "GỬI NGÕ 168 KIM GIANG", phone numbers) -> order "note".`,
      `3. Missing size(ml) priority: (1) ALIASES, (2) HABITS for that locationId, (3) best-fit productId with confidence:"needs_review", warning:"Thiếu ml, kiểm tra size".`,
      `4. ALWAYS set orderDate="${defaultOrderDate}" (YYYY-MM-DD). IGNORE any customer order date / document date / PO date / slip date written in the message, Excel, or image (e.g. "Ngày đặt", "Ngày chứng từ", "Ngày tạo", "Ngày ...").`,
      defaultLoc
        ? `5. Default locationId=${defaultLoc.id} (${defaultLoc.name}) if no location mentioned.`
        : `5. If no location mentioned -> locationId:null, rawLocationText:"". `,
      `6. Returns / date swaps ("đổi date","trả hàng","hàng trả","gửi lại","bù date","hết date"): 1-for-1 free replacement -> "qty"=TOTAL bottles to deliver (new + replacement), "returnedQty"=returned/swapped bottles (omit if 0). Pure swap e.g. "11 macchiato, 13 hồng ts gửi lại đổi date" -> qty:11,returnedQty:11 and qty:13,returnedQty:13 (note:"Đổi date"). Mixed e.g. "20 macchiato + đổi date 5 macchiato" -> merge into qty:25,returnedQty:5.`,
      `7. Pack/case conversion ("lốc","dây","thùng"): if product has [Lốc N] or [Thùng N] and order uses packs (e.g. "2 lốc", "3 thùng"), multiply by N into unit qty (e.g. "2 lốc" + [Lốc 6] -> qty:12; "3 lốc" + [Lốc 10] -> qty:30). If ordered in bottles/plain numbers ("12 chai"/"12 nướng"), DO NOT multiply. If order says "lốc/thùng" for a product WITHOUT [Lốc/Thùng N], still output the item normally with raw number as qty, confidence:"needs_review", warning:"Chưa có quy cách đóng gói — kiểm tra lại SL".`,
      `PRODUCTS(id|code|name(unit)[pack]):`,
      productCatalogText || 'none',
      `LOCATIONS(id|name[|customer]):`,
      locationCatalogText || 'none',
      aliasLines.length > 0 ? `ALIASES(p=productId,l=locationId): ${aliasLines.join(' ')}` : '',
      locationHabitsLines.length > 0 ? `HABITS(locId:[prodIds]): ${locationHabitsLines.join(' ')}` : '',
      `OUTPUT ONLY 1-LINE MINIFIED JSON (no markdown, omit empty note/warning, omit returnedQty if 0, omit confidence if "high"; rawSummary/warning in Vietnamese):`,
      `{"rawSummary":"...","orders":[{"rawLocationText":"...","locationId":8,"orderDate":"YYYY-MM-DD","note":"...","warning":"...","items":[{"rawText":"...","productId":1,"qty":10,"returnedQty":2,"confidence":"needs_review","warning":"..."}]}]}`,
    ]
      .filter(Boolean)
      .join('\n');

    const userPromptText = cleanText
      ? `Parse orders:\n${cleanText}`
      : `Parse all orders from the attached image into minified JSON.`;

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

      const buildGeminiBody = (
        modelName: string,
        thinkingMode: 'minimal' | 'low' | 'none',
      ) => {
        const generationConfig: Record<string, unknown> = {
          temperature: 0.1,
          responseMimeType: 'application/json',
          maxOutputTokens: 4096,
        };
        if (thinkingMode !== 'none') {
          generationConfig.thinkingConfig = /^gemini-3/i.test(modelName)
            ? { thinkingLevel: thinkingMode }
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

      let modelName = this.geminiModel;
      let thinkingMode: 'minimal' | 'low' | 'none' = 'minimal';
      const callGemini = (mName: string) => {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(mName)}:generateContent?key=${encodeURIComponent(this.geminiApiKey)}`;
        return this.fetchJsonWithTimeout(
          endpoint,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: buildGeminiBody(mName, thinkingMode),
          },
          45_000,
        );
      };

      let { response, json } = await callGemini(modelName);

      // Nếu model không hỗ trợ thinkingLevel hiện tại → hạ từ minimal -> low -> none
      if (!response.ok) {
        const errMsg: string = json?.error?.message || `HTTP ${response.status}`;
        if (/thinking/i.test(errMsg)) {
          const nextMode: 'low' | 'none' = thinkingMode === 'minimal' ? 'low' : 'none';
          this.logger.warn(
            `Gemini (${modelName}) không hỗ trợ thinkingMode=${thinkingMode} (${errMsg}), thử lại với ${nextMode}...`,
          );
          thinkingMode = nextMode;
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
          returnedQty?: number;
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

    const rawOrdersInitial = Array.isArray(parsedJson.orders) ? parsedJson.orders : [];

    // Gộp lại nếu AI lỡ tách tiêu đề size (VD: "Chai 250ml", "Loại 1000ml", "Size 330") thành đơn riêng
    const isSizeSubHeader = (txt?: string) => {
      const cleaned = (txt || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[:\-.,]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (!cleaned) return false;
      return /^(?:loai|chai|size|co|binh|hu|can|ly|coc|loc|thung|hang|nhom)?\s*\d+\s*(?:ml|l|lit)?$/i.test(
        cleaned,
      );
    };

    const rawOrders: typeof rawOrdersInitial = [];
    for (const ord of rawOrdersInitial) {
      if (
        rawOrders.length > 0 &&
        !ord.locationId &&
        isSizeSubHeader(ord.rawLocationText)
      ) {
        const prev = rawOrders[rawOrders.length - 1];
        prev.items = [...(prev.items ?? []), ...(ord.items ?? [])];
        if (ord.note && !prev.note) prev.note = ord.note;
        continue;
      }
      rawOrders.push(ord);
    }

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

        // Luôn lấy ngày giao mặc định (hôm nay hoặc ngày người dùng chọn trên giao diện), bỏ qua ngày đặt ghi trên phiếu/tin nhắn của khách
        const orderDate = defaultOrderDate;

        const applyVat = Boolean(loc?.applyVat);
        const regionId = loc?.regionId ?? null;

        let subtotal = 0;
        let totalVat = 0;
        let anyItemNeedsReview = false;

        const items: ParsedAiOrderLine[] = (o.items ?? [])
          .filter((it) => Number(it.qty) > 0 || Number(it.returnedQty) > 0)
          .map((it) => {
            const returnedQty = Math.max(0, Number(it.returnedQty) || 0);
            const rawQty = Math.max(0, Number(it.qty) || 0);
            // Quy tắc đổi bù 1-1: SL giao tối thiểu bằng SL trả/đổi date
            const qty = Math.max(1, rawQty, returnedQty);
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

            const billableQty = Math.max(0, qty - returnedQty);
            const lineSub = Math.round(unitPrice * billableQty);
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
              returnedQty,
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
