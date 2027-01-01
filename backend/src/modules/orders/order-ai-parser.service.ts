import {
  BadRequestException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { ParseAiOrderDto } from './dto/ai-order.dto';
import {
  enhanceOrderImageBase64,
  extractLocationSignature,
  fetchJsonWithTimeout as sharedFetchJsonWithTimeout,
  normalizeMultilingualText,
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
    timeoutMs = 60_000,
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

    // 1. Nạp đồng thời cả 4 lớp ngữ cảnh thật từ MySQL (~5ms)
    const [products, locations, regionPrices, aliases, recentOrders, customerProductRows] =
      await Promise.all([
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
        // Lớp 0 (Ưu tiên cao nhất): Danh mục sản phẩm riêng từng khách hàng (customer_products)
        this.prisma.customerProduct.findMany({
          select: { customerId: true, productId: true },
        }),
      ]);

    const productMap = new Map(products.map((p) => [p.id, p]));
    const locationMap = new Map(locations.map((l) => [l.id, l]));
    const regionPriceMap = new Map<string, number>();
    for (const rp of regionPrices) {
      regionPriceMap.set(`${rp.productId}_${rp.regionId}`, Number(rp.unitPrice));
    }

    // Map customerId -> Set<productId> (chỉ chứa KH có cài đặt riêng >= 1 SP active)
    const customerAllowedProducts = new Map<number, Set<number>>();
    for (const row of customerProductRows) {
      if (!productMap.has(row.productId)) continue;
      let set = customerAllowedProducts.get(row.customerId);
      if (!set) {
        set = new Set<number>();
        customerAllowedProducts.set(row.customerId, set);
      }
      set.add(row.productId);
    }

    const normalizeForDetect = (str: string) =>
      (str || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/Đ/g, 'D')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();

    const defaultLoc = dto.defaultLocationId
      ? locationMap.get(Number(dto.defaultLocationId))
      : undefined;

    // Xác định khách hàng mục tiêu (nếu người dùng chọn trước hoặc text chỉ nhắc tới đúng 1 KH)
    let lockedCustomerId: number | null = dto.customerId
      ? Number(dto.customerId)
      : defaultLoc?.customerId ?? null;

    if (!lockedCustomerId && cleanText && !cleanImg) {
      const normText = normalizeForDetect(cleanText);
      const matchedCustomerIds = new Set<number>();
      for (const l of locations) {
        const locNorm = normalizeForDetect(l.name);
        const custNorm = normalizeForDetect(l.customer?.name ?? '');
        if (
          (locNorm.length >= 4 && normText.includes(locNorm)) ||
          (custNorm.length >= 4 && normText.includes(custNorm))
        ) {
          matchedCustomerIds.add(l.customerId);
        }
      }
      if (matchedCustomerIds.size === 1) {
        lockedCustomerId = Array.from(matchedCustomerIds)[0];
      }
    }

    const lockedAllowedSet = lockedCustomerId
      ? customerAllowedProducts.get(lockedCustomerId) ?? null
      : null;

    // Nếu đã khóa 1 KH có cài bộ SP riêng -> chỉ gửi bộ SP của KH đó vào prompt (siêu chính xác & tiết kiệm token)
    const promptProducts =
      lockedAllowedSet && lockedAllowedSet.size > 0
        ? products.filter((p) => lockedAllowedSet.has(p.id))
        : products;
    const promptProductIdSet = new Set(promptProducts.map((p) => p.id));

    // Nếu người dùng chủ động chọn customerId trên UI -> lọc luôn địa điểm thuộc KH đó
    const promptLocations = dto.customerId
      ? locations.filter((l) => l.customerId === Number(dto.customerId))
      : locations;
    const effectivePromptLocations =
      promptLocations.length > 0 ? promptLocations : locations;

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
    for (const [locId, prodCounts] of Array.from(locHabitCounts.entries()).slice(0, 60)) {
      if (!locationMap.has(locId)) continue;
      if (dto.customerId && locationMap.get(locId)?.customerId !== Number(dto.customerId)) {
        continue;
      }
      const topProdIds = Array.from(prodCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
        .map(([pid]) => pid)
        .filter((pid) => promptProductIdSet.has(pid));
      if (topProdIds.length > 0) {
        locationHabitsLines.push(`${locId}:[${topProdIds.join(',')}]`);
      }
    }

    // Danh sách Lớp 1 (Khóa cứng danh mục — ưu tiên bộ SP của khách hàng nếu đã xác định)
    const productCatalogText = promptProducts
      .map((p) =>
        `${p.id}|${p.code}|${p.name}(${p.unit})${p.packageSpec ? `[${p.packageSpec}]` : ''}`,
      )
      .join('\n');

    // Gửi kèm code, warehouseName & custId để AI nhận diện chuẩn cả mã kho, tên tiếng Trung và bộ SP riêng của KH
    const hasCustomerWhitelists =
      !lockedAllowedSet && customerAllowedProducts.size > 0;
    const locationCatalogText = effectivePromptLocations
      .map((l) => {
        const code = (l.code ?? '').trim();
        const showCode = Boolean(
          code && !/^LOC-\d+$/i.test(code) && !l.name.toLowerCase().includes(code.toLowerCase()),
        );
        const wh = (l.warehouseName ?? '').trim();
        const showWh = Boolean(wh && wh.toLowerCase() !== l.name.toLowerCase());
        const cust = (l.customer?.name ?? '').trim();
        const showCust =
          cust && !l.name.toLowerCase().includes(cust.toLowerCase());
        const custTag =
          hasCustomerWhitelists && customerAllowedProducts.has(l.customerId)
            ? `c${l.customerId}`
            : '';
        return [l.id, showCode ? code : '', l.name, showWh ? wh : '', showCust ? cust : '', custTag]
          .filter(Boolean)
          .join('|');
      })
      .join('\n');

    const customerProductsLines: string[] = [];
    if (hasCustomerWhitelists) {
      for (const [custId, prodSet] of customerAllowedProducts.entries()) {
        if (prodSet.size > 0) {
          customerProductsLines.push(`c${custId}:[${Array.from(prodSet).join(',')}]`);
        }
      }
    }

    // Danh sách Lớp 2 (Từ điển viết tắt tự học — định dạng gọn)
    const aliasLines: string[] = [];
    for (const [phrase, pid] of Object.entries(aliases.products)) {
      if (promptProductIdSet.has(Number(pid))) aliasLines.push(`p:"${phrase}"=${pid}`);
    }
    for (const [phrase, lid] of Object.entries(aliases.locations)) {
      if (locationMap.has(Number(lid))) aliasLines.push(`l:"${phrase}"=${lid}`);
    }

    const returnKeywordRegex =
      /(trả\s*hàng|tra\s*hang|đổi\s*trả|doi\s*tra|đổi\s*date|doi\s*date|hàng\s*trả|hang\s*tra|thu\s*hồi|thu\s*hoi|bù\s*date|bu\s*date)/i;
    const isReturnExchange =
      Boolean(dto.isReturnExchange) || (Boolean(cleanImg) && returnKeywordRegex.test(cleanText));

    // Prompt tiếng Anh ngắn gọn để giảm ~65% token hướng dẫn (model vẫn đọc & trả warning/summary tiếng Việt chuẩn)
    const systemPrompt = [
      `ERP order parser for VietThangFood (Vietnamese bottled drinks). Extract delivery orders from text, Excel rows, or table images into minified JSON.`,
      `RULES:`,
      `1. ONLY pick productId from PRODUCTS and locationId from LOCATIONS. Never invent IDs. If uncertain -> null + confidence:"needs_review" + short Vietnamese warning.`,
      `2. Understand Vietnamese & Chinese/bilingual orders: even splits (e.g. "60 chia đều 6 loại" -> qty 10 each); synonyms: nhài=lài, ô long=olong, nướng=trà sữa nướng, matcha=trà sữa matcha, ngô=sữa ngô; Chinese/bilingual store names: match store codes, warehouse names, brand+store numbers across languages (e.g. "5店"/"第5店"/"5号店"/"LM5"/"CH5" <-> "LoveMini 5店"; "88店"/"LM88"/"CH88" <-> "LoveMini 88店"; "龙王" <-> "Long Wang"; "天龙" <-> "Tianlong"; "小龙坎" <-> "Tiểu Long Khảm"); when a table has BOTH a store/code column (e.g. CH89, LM5, LW 11) AND an address column (e.g. "39 Trung Kính..."), ALWAYS put BOTH into rawLocationText (e.g. "CH89 - 39 Trung Kính Yên Hoà Hà Nội") so backend can cross-verify by address; size/type sub-headers inside an order (e.g. "Chai 250ml", "Loại 1000", "Loại 330ml", "Size 500ml") are NOT new locations — keep all items under the SAME current order/location and apply that ml size to items below it; merged table cells (col1=location/warehouse name applies to all right product rows until next location, ignore col2 address unless col1 is generic like "LONGWANG"/"TIANLONG" needing col2 to disambiguate, skip bottom total rows without product name like "401"); ERP/MISA purchase slips ("KHO YÊU CẦU MUA HÀNG NCC"/"ĐƠN HÀNG"): take location/warehouse from header "Bộ phận" or "Nơi nhận" (ignore company header & "Nhà cung cấp"/"Tên NCC"), take product from "Tên vật tư" and qty from "Số lượng" (note: "24,000"/"25,000"/"20,000" on these slips uses 3 decimal places = 24/25/20, NOT thousands; ignore "Tiền hàng/Thuế/Tổng cộng"); delivery notes (e.g. "GỬI NGÕ 168 KIM GIANG", phone numbers) -> order "note".`,
      `3. STRICT 2-step matching: Step A -> identify locationId first (by code, name, warehouse, Chinese store name, or ALIASES). Step B -> look up that location's c<custId> tag and STRICTLY prefer products in CUSTOMER_PRODUCTS for that c<custId> (so size/SKU matches that customer's exact catalog), then ALIASES, then HABITS for that locationId, else best-fit productId with confidence:"needs_review", warning:"Thiếu ml, kiểm tra size".`,
      `4. ALWAYS set orderDate="${defaultOrderDate}" (YYYY-MM-DD). IGNORE any customer order date / document date / PO date / slip date written in the message, Excel, or image (e.g. "Ngày đặt", "Ngày chứng từ", "Ngày tạo", "Ngày ...").`,
      defaultLoc
        ? `5. Default locationId=${defaultLoc.id} (${defaultLoc.name}) if no location mentioned.`
        : `5. If no location mentioned -> locationId:null, rawLocationText:"". `,
      `6. Returns / date swaps ("đổi date","trả hàng","hàng trả","gửi lại","bù date","hết date"): 1-for-1 free replacement -> "qty"=TOTAL bottles to deliver (new + replacement), "returnedQty"=returned/swapped bottles (omit if 0). Pure swap e.g. "11 macchiato, 13 hồng ts gửi lại đổi date" -> qty:11,returnedQty:11 and qty:13,returnedQty:13 (note:"Đổi date"). Mixed e.g. "20 macchiato + đổi date 5 macchiato" -> merge into qty:25,returnedQty:5.`,
      `7. Pack/case conversion ("lốc","dây","thùng"): if product has [Lốc N] or [Thùng N] and order uses packs (e.g. "2 lốc", "3 thùng"), multiply by N into unit qty (e.g. "2 lốc" + [Lốc 6] -> qty:12; "3 lốc" + [Lốc 10] -> qty:30). If ordered in bottles/plain numbers ("12 chai"/"12 nướng"), DO NOT multiply. If order says "lốc/thùng" for a product WITHOUT [Lốc/Thùng N], still output the item normally with raw number as qty, confidence:"needs_review", warning:"Chưa có quy cách đóng gói — kiểm tra lại SL".`,
      isReturnExchange
        ? `8. RETURN/EXCHANGE MODE ACTIVE (user explicitly marked "trả hàng / đổi trả / đổi date"): Every order here is a delivery WITH return/date-exchange. If an item only shows 1 quantity (e.g. a return list or photo with 1 qty column), treat it as 1-for-1 replacement: set BOTH qty=N AND returnedQty=N, and set order note="Đổi trả hàng". If an item explicitly specifies both delivered qty and returned qty (e.g. "giao 20, trả 5"), set qty=20 and returnedQty=5.`
        : '',
      `PRODUCTS(id|code|name(unit)[pack]):`,
      productCatalogText || 'none',
      `LOCATIONS(id|name[|customer][|c<custId>]):`,
      locationCatalogText || 'none',
      customerProductsLines.length > 0
        ? `CUSTOMER_PRODUCTS(c<custId>:[allowedProdIds]): ${customerProductsLines.join(' ')}`
        : '',
      aliasLines.length > 0 ? `ALIASES(p=productId,l=locationId): ${aliasLines.join(' ')}` : '',
      locationHabitsLines.length > 0 ? `HABITS(locId:[prodIds]): ${locationHabitsLines.join(' ')}` : '',
      `OUTPUT ONLY 1-LINE MINIFIED JSON (no markdown, omit empty note/warning, omit returnedQty if 0, omit confidence if "high"; rawSummary/warning in Vietnamese):`,
      `{"rawSummary":"...","orders":[{"rawLocationText":"...","locationId":8,"orderDate":"YYYY-MM-DD","note":"...","warning":"...","items":[{"rawText":"...","productId":1,"qty":10,"returnedQty":2,"confidence":"needs_review","warning":"..."}]}]}`,
    ]
      .filter(Boolean)
      .join('\n');

    const userPromptText =
      cleanImg && cleanText
        ? `Parse ALL orders from the attached image (and combine with this user note/instruction: "${cleanText}") into minified JSON.`
        : cleanImg
          ? `Parse all orders from the attached image into minified JSON.`
          : `Parse orders:\n${cleanText}`;

    let resolvedMime = (dto.mimeType || 'image/jpeg').trim();
    let base64Data = cleanImg;
    if (cleanImg) {
      const dataUrlMatch = cleanImg.match(/^data:([^;]+);base64,(.+)$/s);
      if (dataUrlMatch) {
        resolvedMime = dataUrlMatch[1];
        base64Data = dataUrlMatch[2];
      }
    }

    // Tiền xử lý làm nét ảnh (0 token, ~40ms) + tự phát hiện ảnh nhỏ/dài/mờ để chọn MEDIUM hay HIGH
    const originalBase64 = base64Data;
    const originalMime = resolvedMime;
    let activeMediaResolution: 'MEDIA_RESOLUTION_MEDIUM' | 'MEDIA_RESOLUTION_HIGH' =
      'MEDIA_RESOLUTION_MEDIUM';
    if (cleanImg && base64Data && resolvedMime.startsWith('image/')) {
      const enhanced = await enhanceOrderImageBase64(base64Data, resolvedMime, 'standard');
      base64Data = enhanced.base64;
      resolvedMime = enhanced.mimeType;
      if (enhanced.needsHighResolution) {
        activeMediaResolution = 'MEDIA_RESOLUTION_HIGH';
        this.logger.log(
          `Ảnh đơn hàng có dấu hiệu khó đọc (${enhanced.reasons.join(', ')}) → tự động bật MEDIA_RESOLUTION_HIGH ngay lần 1.`,
        );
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

    const invokeGemini = async (
      overrideBase64?: string,
      overrideMime?: string,
      overrideResolution?: 'MEDIA_RESOLUTION_MEDIUM' | 'MEDIA_RESOLUTION_HIGH',
    ): Promise<{ text: string; model: string }> => {
      const imgB64 = overrideBase64 ?? base64Data;
      const imgMime = overrideMime ?? resolvedMime;
      const mediaRes = overrideResolution ?? activeMediaResolution;
      const userParts: Array<Record<string, unknown>> = [{ text: userPromptText }];
      if (cleanImg && imgB64) {
        userParts.push({
          inline_data: {
            mime_type: imgMime,
            data: imgB64,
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
          maxOutputTokens: 8192,
          ...(cleanImg ? { mediaResolution: mediaRes } : {}),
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
            ? `${provider.toUpperCase()} API phản hồi quá chậm (timeout 60 giây).`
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

    // Parse JSON an toàn + Hậu kiểm chặt chẽ với MySQL (đóng gói thành hàm để dùng lại khi auto-retry ảnh mờ ở HIGH)
    const parseAndValidateResponse = (aiText: string): {
      orders: ParsedAiOrderCard[];
      rawSummary: string;
    } => {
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
      const stripped = aiText
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
      parsedJson = JSON.parse(stripped);
    } catch (err) {
      this.logger.warn(`Không parse được JSON từ Gemini: ${aiText.slice(0, 300)}`);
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

    const ADDRESS_STOPWORDS = new Set([
      'so', 'duong', 'pho', 'ngo', 'ngach', 'hem', 'phuong', 'quan', 'huyen',
      'xa', 'thi', 'tran', 'thanh', 'tp', 'tinh', 'ha', 'noi', 'ho', 'chi',
      'minh', 'hcm', 'hn', 'viet', 'nam', 'khu', 'do', 'toa', 'nha', 'tang',
      'lo', 'chung', 'cu', 'p', 'q', 'tx', 'tt', 'd', 'f',
    ]);

    const extractAddressTokens = (str: string): string[] => {
      const norm = normalizeMultilingualText(str);
      return Array.from(
        new Set(
          norm
            .split(' ')
            .filter((tk) => tk.length >= 2 && !ADDRESS_STOPWORDS.has(tk)),
        ),
      );
    };

    const extractStoreCodeNumbers = (str: string): string[] => {
      const norm = normalizeMultilingualText(str);
      const hits: string[] = [];
      const re = /\b(?:ch|lm|cs|lw|tl)\s*0*(\d+)\b|(\d+)\s*店/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(norm)) !== null) {
        const num = m[1] || m[2];
        if (num) hits.push(num);
      }
      return Array.from(new Set(hits));
    };

    /**
     * Đối chiếu tổng quát theo địa chỉ thật trong MySQL (0 token, áp dụng chung cho mọi khách hàng).
     * Yêu cầu khớp cụm từ liền kề (VD: "39 trung kinh", "206 doi can", "vincom tran duy hung")
     * hoặc trùng >= 3 từ đặc trưng — TUYỆT ĐỐI không khớp nhầm kiểu số "18" + chữ rời "hung" (Longwang 18 Trần Duy Hưng != 18 Phùng Hưng).
     */
    const matchLocationByAddress = (
      rawLoc: string,
      preferredCustomerId?: number | null,
    ): (typeof locations)[number] | null => {
      const rawNorm = normalizeMultilingualText(rawLoc);
      const rawTokens = extractAddressTokens(rawLoc);
      if (rawTokens.length < 2) return null;

      const rawCodeNums = new Set(extractStoreCodeNumbers(rawLoc));
      const rawBigramSet = new Set<string>();
      for (let i = 0; i < rawTokens.length - 1; i++) {
        rawBigramSet.add(`${rawTokens[i]} ${rawTokens[i + 1]}`);
      }

      const scored: Array<{
        loc: (typeof locations)[number];
        score: number;
        overlap: number;
        bigramHits: number;
      }> = [];

      for (const l of locations) {
        const addr = (l.address ?? '').trim();
        const combinedTarget = `${l.name} ${addr}`.trim();
        if (!combinedTarget) continue;

        const addrTokens = extractAddressTokens(addr);
        const nameTokens = extractAddressTokens(l.name);
        const targetTokens = Array.from(new Set([...nameTokens, ...addrTokens]));
        if (targetTokens.length < 2) continue;
        const targetSet = new Set(targetTokens);

        // Kiểm tra khớp cụm 2 từ liền kề (bigram) trong địa chỉ hoặc tên (VD: "39 trung", "trung kinh", "tran duy", "duy hung")
        let bigramHits = 0;
        for (let i = 0; i < addrTokens.length - 1; i++) {
          if (rawBigramSet.has(`${addrTokens[i]} ${addrTokens[i + 1]}`)) {
            bigramHits++;
          }
        }
        for (let i = 0; i < nameTokens.length - 1; i++) {
          if (rawBigramSet.has(`${nameTokens[i]} ${nameTokens[i + 1]}`)) {
            bigramHits++;
          }
        }

        let overlap = 0;
        let streetNumAdjacentHit = false;
        for (const tk of rawTokens) {
          if (targetSet.has(tk)) overlap++;
        }
        // Kiểm tra xem có khớp cụm "số nhà + tên đường liền kề" trong địa chỉ không (VD: "39 trung", "206 doi", "88 nguyen")
        for (let i = 0; i < addrTokens.length - 1; i++) {
          if (/\d/.test(addrTokens[i]) && rawBigramSet.has(`${addrTokens[i]} ${addrTokens[i + 1]}`)) {
            streetNumAdjacentHit = true;
            break;
          }
        }

        // BẮT BUỘC phải khớp ít nhất 1 cụm từ liền kề (bigramHits >= 1) VÀ >= 2 từ trùng
        // (loại bỏ hoàn toàn trường hợp khớp rời rạc kiểu "18" + "hung" ở 2 đầu chuỗi!)
        if (bigramHits < 1 || overlap < 2) continue;

        const addrOverlap = addrTokens.filter((tk) => rawTokens.includes(tk)).length;
        const coverage =
          addrTokens.length > 0
            ? addrOverlap / Math.max(1, Math.min(rawTokens.length, addrTokens.length))
            : 0;

        // Nếu không khớp cụm số nhà liền kề và ít hơn 3 từ trùng thì yêu cầu coverage địa chỉ >= 0.5
        if (!streetNumAdjacentHit && overlap < 3 && coverage < 0.5) continue;

        let score = overlap * 10 + bigramHits * 15 + Math.round(coverage * 10);
        if (streetNumAdjacentHit) score += 20;

        // Kiểm tra trùng thương hiệu (bỏ khoảng trắng để "longwang" khớp "long wang")
        const rawCompact = rawNorm.replace(/\s+/g, '');
        const custCompact = normalizeMultilingualText(l.customer?.name ?? '').replace(/\s+/g, '');
        if (custCompact.length >= 4 && rawCompact.includes(custCompact)) {
          score += 18;
        }
        if (rawCodeNums.size > 0) {
          const locNums = extractLocationSignature(`${l.name} ${l.code ?? ''}`).numbers;
          if (locNums.some((n) => rawCodeNums.has(n))) {
            score += 18;
          }
        }
        if (preferredCustomerId && l.customerId === preferredCustomerId) {
          score += 3;
        }

        scored.push({ loc: l, score, overlap, bigramHits });
      }

      if (scored.length === 0) return null;
      scored.sort((a, b) => b.score - a.score);
      if (scored.length === 1) return scored[0].loc;
      // Chỉ chốt khi ứng viên #1 thắng rõ ràng ứng viên #2
      if (scored[0].score >= scored[1].score + 10) {
        return scored[0].loc;
      }
      return null;
    };

    const locationMatchesRawText = (
      loc: (typeof locations)[number],
      rawLoc: string,
    ): boolean => {
      const sig = extractLocationSignature(rawLoc);
      if (!sig.norm) return true;

      // 1. Khớp tên, mã hoặc tên kho (cả dạng bỏ khoảng trắng: "longwang" <-> "long wang")
      const lName = normalizeMultilingualText(loc.name);
      const lCode = normalizeMultilingualText(loc.code ?? '');
      const lWh = normalizeMultilingualText(loc.warehouseName ?? '');
      const rawCompact = sig.norm.replace(/\s+/g, '');
      const nameCompact = lName.replace(/\s+/g, '');
      if (
        (lCode && lCode.length >= 2 && sig.norm.includes(lCode)) ||
        (lName && (sig.norm.includes(lName) || lName.includes(sig.norm))) ||
        (nameCompact.length >= 5 && rawCompact.includes(nameCompact)) ||
        (lWh.length >= 2 && (sig.norm.includes(lWh) || lWh.includes(sig.norm)))
      ) {
        return true;
      }

      // 2. Khớp số cửa hàng (CH89 <-> LM89 / 89店)
      const rawCodeNums = extractStoreCodeNumbers(rawLoc);
      if (rawCodeNums.length > 0) {
        const locNums = extractLocationSignature(`${loc.name} ${loc.code ?? ''}`).numbers;
        if (rawCodeNums.some((n) => locNums.includes(n))) {
          return true;
        }
      }

      // 3. Khớp cụm từ liền kề (bigram) trong tên hoặc địa chỉ (VD: "vincom tran duy hung" hoặc "39 trung kinh")
      const rawTokens = extractAddressTokens(rawLoc);
      const rawBigrams = new Set<string>();
      for (let i = 0; i < rawTokens.length - 1; i++) {
        rawBigrams.add(`${rawTokens[i]} ${rawTokens[i + 1]}`);
      }
      const checkTokens = [
        ...extractAddressTokens(loc.name),
        ...extractAddressTokens(loc.address ?? ''),
      ];
      let bigramHit = false;
      for (let i = 0; i < checkTokens.length - 1; i++) {
        if (rawBigrams.has(`${checkTokens[i]} ${checkTokens[i + 1]}`)) {
          bigramHit = true;
          break;
        }
      }
      if (bigramHit) {
        const targetSet = new Set(checkTokens);
        const overlap = rawTokens.filter((tk) => targetSet.has(tk)).length;
        if (overlap >= 2) return true;
      }

      return false;
    };

    const fallbackMatchLocation = (rawLoc: string) => {
      const sig = extractLocationSignature(rawLoc);
      if (!sig.norm || sig.norm.length < 2) return null;

      // Ưu tiên 1: Khớp từ điển viết tắt (giữ nguyên chữ Hán CJK nếu có)
      for (const [phrase, lid] of Object.entries(aliases.locations)) {
        if (normalizeMultilingualText(phrase) === sig.norm && locationMap.has(Number(lid))) {
          return locationMap.get(Number(lid))!;
        }
      }

      // Ưu tiên 2: Khớp chính xác mã địa điểm (VD: LM5, LM88, LW11)
      const exactCode = locations.find(
        (l) => l.code && normalizeMultilingualText(l.code) === sig.norm,
      );
      if (exactCode) return exactCode;

      // Ưu tiên 3: Khớp trực tiếp tên địa điểm hoặc tên kho (giữ ký tự tiếng Trung như "LoveMini 5店")
      const directMatches = locations.filter((l) => {
        const lName = normalizeMultilingualText(l.name);
        const lWh = normalizeMultilingualText(l.warehouseName ?? '');
        return (
          (lName && (lName.includes(sig.norm) || sig.norm.includes(lName))) ||
          (lWh.length >= 2 && (lWh.includes(sig.norm) || sig.norm.includes(lWh)))
        );
      });
      if (directMatches.length === 1) return directMatches[0];

      // Ưu tiên 4: Khớp song ngữ Trung-Việt bằng cách bỏ chữ "店/号/第/cơ sở/CS" và so sánh tên + số cửa hàng
      if (sig.strippedStoreWords.length >= 1) {
        const bilingualMatches = locations.filter((l) => {
          const lSig = extractLocationSignature(`${l.name} ${l.code ?? ''} ${l.warehouseName ?? ''}`);
          if (sig.numbers.length > 0) {
            const sameNumber = sig.numbers.every((num) => lSig.numbers.includes(num));
            if (!sameNumber) return false;
            // Nếu có kèm chữ thương hiệu (hoặc chữ Hán) thì kiểm tra khớp thương hiệu; nếu chỉ ghi "5店" thì chỉ nhận khi duy nhất 1 điểm mang số đó
            const brandTokens = sig.strippedStoreWords
              .replace(/\d+/g, ' ')
              .split(' ')
              .filter((t) => t.length >= 2);
            if (brandTokens.length === 0) {
              return l.name.includes(`${sig.numbers[0]}店`) || lSig.numbers.includes(sig.numbers[0]);
            }
            return brandTokens.every((tk) => lSig.norm.includes(tk));
          }
          if (sig.cjkOnly.length >= 2 && lSig.cjkOnly.includes(sig.cjkOnly)) {
            return true;
          }
          return false;
        });
        if (bilingualMatches.length === 1) return bilingualMatches[0];
      }

      // Ưu tiên 5: Khớp theo địa chỉ thật trong MySQL (VD: "39 Trung Kính Yên Hoà Hà Nội" -> LoveMini 89店)
      return matchLocationByAddress(rawLoc);
    };

    const fallbackMatchProduct = (
      rawItemText: string,
      locId: number | null,
      allowedSet?: Set<number> | null,
      onlyAllowed = false,
    ) => {
      const stripped = normalizeVn(
        (rawItemText || '')
          .replace(/\b\d+\s*(chai|cốc|ly|hộp|túi|bịch|kg|lít|l)?\b(?!\s*ml)/gi, ' ')
          .replace(/[+\-:,.;()×x]/g, ' '),
      );
      if (!stripped || stripped.length < 2) return null;

      const hasAllowed = Boolean(allowedSet && allowedSet.size > 0);
      const runMatch = (pool: typeof products) => {
        const poolIds = new Set(pool.map((p) => p.id));

        // Ưu tiên 1: Khớp chính xác từ điển viết tắt (Lớp 2) trong phạm vi pool
        for (const [phrase, pid] of Object.entries(aliases.products)) {
          if (normalizeVn(phrase) === stripped && poolIds.has(Number(pid))) {
            return { prod: productMap.get(Number(pid))!, uncertainSize: false };
          }
        }

        const tokens = stripped.split(' ').filter((t) => t.length >= 2);
        if (tokens.length === 0) return null;

        const matches = pool.filter((p) => {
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

      // Ưu tiên tuyệt đối: tìm trong bộ SP riêng của khách hàng trước
      if (hasAllowed) {
        const allowedPool = products.filter((p) => allowedSet!.has(p.id));
        const hitAllowed = runMatch(allowedPool);
        if (hitAllowed) {
          return { ...hitAllowed, outsideCustomerCatalog: false };
        }
        if (onlyAllowed) return null;
      }

      const hitAll = runMatch(products);
      if (!hitAll) return null;
      return {
        ...hitAll,
        outsideCustomerCatalog: hasAllowed ? !allowedSet!.has(hitAll.prod.id) : false,
      };
    };

    const extractVolumeMl = (text: string | null | undefined): number | null => {
      const s = (text || '').toLowerCase();
      const mlMatch = s.match(/(\d{2,4})\s*ml\b/);
      if (mlMatch) return Number(mlMatch[1]);
      if (/\b1\s*(?:lít|lit|l)\b/.test(s)) return 1000;
      return null;
    };

    const findBestProductBySize = (
      rawItemText: string,
      targetMl: number,
      currentProd: (typeof products)[number] | null,
      allowedSet?: Set<number> | null,
    ) => {
      const stopWords = new Set(['tra', 'chai', 'ml', 'lit', 'moc', 'luc', 'hong', 'sua', 'nuoc', 'cot', 'huong', 'vi', 'loai']);
      const getFlavorTokens = (t: string) =>
        normalizeVn(t)
          .replace(/\b\d+\s*(ml|l|lit|chai|hop|thung)?\b/g, ' ')
          .split(' ')
          .filter((w) => w.length >= 2 && !stopWords.has(w));

      const rawTokens = getFlavorTokens(rawItemText);
      const refTokens = currentProd ? getFlavorTokens(currentProd.name) : [];
      const searchTokens = rawTokens.length > 0 ? rawTokens : refTokens;

      const scorePool = (pool: typeof products) => {
        const sameSize = pool.filter((p) => extractVolumeMl(p.name) === targetMl);
        if (sameSize.length === 0) return null;

        let best: { prod: (typeof products)[number]; score: number } | null = null;
        for (const p of sameSize) {
          const pNorm = normalizeVn(`${p.name} ${p.code}`);
          let score = 0;
          for (const tk of searchTokens) {
            if (pNorm.includes(tk)) score += 3;
          }
          for (const tk of refTokens) {
            if (pNorm.includes(tk)) score += 1;
          }
          if (score > 0 && (!best || score > best.score)) {
            best = { prod: p, score };
          }
        }
        return best ? best.prod : null;
      };

      if (allowedSet && allowedSet.size > 0) {
        const allowedHit = scorePool(products.filter((p) => allowedSet.has(p.id)));
        if (allowedHit) return allowedHit;
      }
      return scorePool(products);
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
        } else if (loc && o.rawLocationText && !locationMatchesRawText(loc, o.rawLocationText)) {
          // Hậu kiểm chéo theo địa chỉ thật trong MySQL: nếu AI chọn nhầm 1 điểm khác địa chỉ
          // trong khi có duy nhất 1 điểm khớp chính xác địa chỉ -> tự động sửa về đúng điểm!
          const addrMatch = matchLocationByAddress(o.rawLocationText, loc.customerId);
          if (addrMatch && addrMatch.id !== loc.id) {
            this.logger.log(
              `Hậu kiểm địa chỉ tự sửa "${o.rawLocationText}": ${loc.name} (#${loc.id}) → ${addrMatch.name} (#${addrMatch.id})`,
            );
            loc = addrMatch;
          }
        }

        // Luôn lấy ngày giao mặc định (hôm nay hoặc ngày người dùng chọn trên giao diện), bỏ qua ngày đặt ghi trên phiếu/tin nhắn của khách
        const orderDate = defaultOrderDate;

        const applyVat = Boolean(loc?.applyVat);
        const regionId = loc?.regionId ?? null;
        const orderCustomerId = loc?.customerId ?? lockedCustomerId ?? null;
        const orderAllowedSet = orderCustomerId
          ? customerAllowedProducts.get(orderCustomerId) ?? null
          : null;

        let subtotal = 0;
        let totalVat = 0;
        let anyItemNeedsReview = false;
        const rawItems = (o.items ?? []).filter(
          (it) => Number(it.qty) > 0 || Number(it.returnedQty) > 0,
        );
        const orderHasExplicitReturns = rawItems.some((it) => Number(it.returnedQty) > 0);
        const autoMirrorReturnAll = isReturnExchange && !orderHasExplicitReturns;

        const items: ParsedAiOrderLine[] = rawItems.map((it) => {
            const rawQty = Math.max(0, Number(it.qty) || 0);
            const rawReturned = Math.max(0, Number(it.returnedQty) || 0);
            // Quy tắc đổi bù 1-1: SL giao tối thiểu bằng SL trả/đổi date
            // Nếu chế độ đổi trả từ ảnh (isReturnExchange=true) mà ảnh chỉ có 1 cột SL -> mặc định đổi bù 1-1 (SL trả = SL giao)
            const qty = Math.max(1, rawQty, rawReturned);
            const returnedQty = autoMirrorReturnAll ? qty : rawReturned;
            const candidateProdId =
              it.productId !== null && it.productId !== undefined
                ? Number(it.productId)
                : null;
            let prod =
              candidateProdId && productMap.has(candidateProdId)
                ? productMap.get(candidateProdId)!
                : null;

            let autoMatchedWarning: string | null = null;
            // Nếu AI trả về SP nằm ngoài bộ SP của khách hàng -> thử tìm lại đúng SP trong bộ của khách hàng trước
            if (
              prod &&
              orderAllowedSet &&
              orderAllowedSet.size > 0 &&
              !orderAllowedSet.has(prod.id)
            ) {
              const corrected = it.rawText
                ? fallbackMatchProduct(it.rawText, loc?.id ?? null, orderAllowedSet, true)
                : null;
              if (corrected) {
                prod = corrected.prod;
                if (corrected.uncertainSize) {
                  autoMatchedWarning =
                    'Khớp theo danh mục KH (thiếu ml) — vui lòng kiểm tra lại size';
                }
              } else {
                autoMatchedWarning =
                  'Sản phẩm ngoài danh mục khách hàng đã cài — vui lòng kiểm tra';
              }
            }

            if (!prod && it.rawText) {
              const fallback = fallbackMatchProduct(
                it.rawText,
                loc?.id ?? null,
                orderAllowedSet,
                false,
              );
              if (fallback) {
                prod = fallback.prod;
                if (fallback.outsideCustomerCatalog) {
                  autoMatchedWarning =
                    'Sản phẩm ngoài danh mục khách hàng đã cài — vui lòng kiểm tra';
                } else if (fallback.uncertainSize) {
                  autoMatchedWarning =
                    'Khớp theo tên viết tắt (thiếu ml) — vui lòng kiểm tra lại size';
                }
              }
            }

            // Hậu kiểm dung tích (ml): nếu đơn ghi rõ 330ml / 240ml / 250ml / 1000ml
            // nhưng AI chọn nhầm sang size khác (VD: 330ml -> 1000ml) -> tự động sửa về đúng size!
            if (prod && it.rawText) {
              const rawMl = extractVolumeMl(it.rawText);
              const prodMl = extractVolumeMl(prod.name);
              if (rawMl && prodMl && rawMl !== prodMl) {
                const sizeFixed = findBestProductBySize(
                  it.rawText,
                  rawMl,
                  prod,
                  orderAllowedSet,
                );
                if (sizeFixed) {
                  this.logger.log(
                    `Hậu kiểm dung tích tự sửa "${it.rawText}": ${prod.name} (${prodMl}ml) → ${sizeFixed.name} (${rawMl}ml)`,
                  );
                  prod = sizeFixed;
                } else {
                  autoMatchedWarning = `Đơn ghi ${rawMl}ml nhưng khớp SP ${prodMl}ml — vui lòng kiểm tra lại size`;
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
          note: (o.note ?? '').trim() || (isReturnExchange ? 'Đổi trả hàng' : ''),
          needsReview: orderNeedsReview,
          warning: orderWarning,
          items,
          subtotal,
          totalVat,
          totalAmount: subtotal + totalVat,
        };
      });

      return {
        orders: validatedOrders,
        rawSummary:
          parsedJson.rawSummary ||
          `Đã tách được ${validatedOrders.length} phiếu giao hàng.`,
      };
    };

    const scoreResult = (orders: ParsedAiOrderCard[]) => {
      let totalItems = 0;
      let matchedItems = 0;
      let highConfItems = 0;
      let matchedLocations = 0;
      for (const ord of orders) {
        if (ord.locationId) matchedLocations++;
        for (const it of ord.items) {
          totalItems++;
          if (it.productId) matchedItems++;
          if (it.productId && it.confidence === 'high') highConfItems++;
        }
      }
      return {
        totalItems,
        matchedItems,
        highConfItems,
        matchedLocations,
        score: matchedLocations * 10 + matchedItems * 5 + highConfItems * 3,
      };
    };

    let finalResult = parseAndValidateResponse(rawAiText);

    // Lớp 2 tự cứu ảnh mờ: nếu lần 1 chạy ở MEDIUM mà không đọc ra món / thiếu địa điểm / >50% dòng needs_review
    // -> tự tăng tương phản & làm nét mạnh ('strong') + retry 1 lần duy nhất ở MEDIA_RESOLUTION_HIGH
    if (
      cleanImg &&
      originalBase64 &&
      this.geminiApiKey &&
      activeMediaResolution === 'MEDIA_RESOLUTION_MEDIUM'
    ) {
      const stats1 = scoreResult(finalResult.orders);
      const needsReviewRatio =
        stats1.totalItems > 0
          ? (stats1.totalItems - stats1.highConfItems) / stats1.totalItems
          : 1;
      const missingLocation = finalResult.orders.some((o) => !o.locationId);
      const shouldRetryHigh =
        finalResult.orders.length === 0 ||
        stats1.totalItems === 0 ||
        missingLocation ||
        needsReviewRatio > 0.5;

      if (shouldRetryHigh && originalMime.startsWith('image/')) {
        this.logger.warn(
          `Ảnh đọc lần 1 (MEDIUM) chưa chắc chắn (orders=${finalResult.orders.length}, highConf=${stats1.highConfItems}/${stats1.totalItems}, missingLoc=${missingLocation}) → tự làm nét mạnh & retry ở MEDIA_RESOLUTION_HIGH...`,
        );
        try {
          const strongImg = await enhanceOrderImageBase64(
            originalBase64,
            originalMime,
            'strong',
          );
          const retryRes = await invokeGemini(
            strongImg.base64,
            strongImg.mimeType,
            'MEDIA_RESOLUTION_HIGH',
          );
          if (retryRes.text) {
            const retryParsed = parseAndValidateResponse(retryRes.text);
            const stats2 = scoreResult(retryParsed.orders);
            if (stats2.score >= stats1.score) {
              finalResult = retryParsed;
              activeModel = `${retryRes.model}+high`;
            }
          }
        } catch (retryErr: any) {
          this.logger.warn(
            `Retry MEDIA_RESOLUTION_HIGH thất bại (giữ nguyên kết quả lần 1): ${retryErr?.message || retryErr}`,
          );
        }
      }
    }

    return {
      model: activeModel,
      orders: finalResult.orders,
      rawSummary: finalResult.rawSummary,
    };
  }
}
