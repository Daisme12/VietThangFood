import type {
  MasterCustomer,
  MasterLocation,
  MasterProduct,
  MasterRegionPrice,
  MasterShipper,
} from '../../../lib/masterDataStore';

export interface ParsedOrderItem {
  rawText: string;
  productId: number | null;
  productCode: string | null;
  productName: string | null;
  unit: string | null;
  qty: number;
  unitPrice: number;
  vatRate: number;
  confidence: 'high' | 'needs_review';
  warning?: string | null;
  editedByUser?: boolean;
  initialProductId?: number | null;
  initialProductName?: string | null;
}

export interface ParsedOrderCard {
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
  warning?: string | null;
  items: ParsedOrderItem[];
  subtotal: number;
  totalVat: number;
  totalAmount: number;
  editedLocationByUser?: boolean;
  initialLocationId?: number | null;
  initialLocationName?: string | null;
  skipped?: boolean;
}

export interface RawExtractedGroup {
  rawLocationText: string;
  items: Array<{
    rawProductText: string;
    qty: number;
  }>;
}

export interface MasterCatalogBundle {
  products: MasterProduct[];
  locations: MasterLocation[];
  customers: MasterCustomer[];
  regionPrices: MasterRegionPrice[];
  shippers: MasterShipper[];
  aliases: {
    products: Array<{ phrase: string; targetId: number }>;
    locations: Array<{ phrase: string; targetId: number }>;
  };
}

export function normalizeVnText(str: string): string {
  return (str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\bo\s+long\b/g, 'olong')
    .replace(/\bnhai\b/g, 'lai')
    .replace(/\bcafe\b/g, 'ca phe')
    .replace(/\blw\s*(\d+)/g, 'longwang $1')
    .replace(/\blong\s+wang\b/g, 'longwang')
    .replace(/\btl\s*(\d+)/g, 'tianlong $1')
    .replace(/\btian\s+long\b/g, 'tianlong')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseQtyValue(val: unknown): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  const cleaned = String(val ?? '')
    .replace(/[^0-9.,]/g, '')
    .trim();
  if (!cleaned) return 0;

  // Phiếu MISA / Aladdin luôn định dạng số lượng kiểu 3 chữ số thập phân: "24,000", "25,000", "20,000"
  // (OCR đôi khi đọc nhầm "000" thành "909" / "800" / "600") → chỉ giữ .5 nếu là ,500, còn lại lấy phần nguyên!
  const threeDecMatch = cleaned.match(/^(\d+)[.,](\d{3})$/);
  if (threeDecMatch) {
    const intPart = Number(threeDecMatch[1]);
    const frac = threeDecMatch[2];
    if (frac === '500') return intPart + 0.5;
    return Number.isFinite(intPart) ? intPart : 0;
  }

  // Định dạng 2 chữ số thập phân như "10.00" hoặc "10,00"
  const twoDecMatch = cleaned.match(/^(\d+)[.,](\d{2})$/);
  if (twoDecMatch) {
    const intPart = Number(twoDecMatch[1]);
    const frac = twoDecMatch[2];
    if (frac === '50') return intPart + 0.5;
    return Number.isFinite(intPart) ? intPart : 0;
  }

  const num = Number(cleaned.replace(/,/g, '.'));
  return Number.isFinite(num) ? num : 0;
}

function isHeaderText(str: string): boolean {
  const n = normalizeVnText(str);
  if (!n) return false;
  return (
    n === 'stt' ||
    n.includes('ten dia diem') ||
    n.includes('dia diem') ||
    n.includes('ten kho') ||
    n.includes('ten san pham') ||
    n.includes('ten vat tu') ||
    n.includes('ma vat tu') ||
    n.includes('ten hang') ||
    n.includes('ten ncc') ||
    n === 'san pham' ||
    n === 'vat tu' ||
    n === 'so luong' ||
    n === 'sl' ||
    n === 'dvt' ||
    n === 'dia chi'
  );
}

function isTotalRowText(str: string): boolean {
  const n = normalizeVnText(str);
  return (
    n === 'tong' ||
    n === 'tong cong' ||
    n === 'total' ||
    n === 'cong' ||
    n.startsWith('tien hang') ||
    n === 'thue' ||
    n.startsWith('bang chu') ||
    n.startsWith('nguoi de nghi') ||
    n.startsWith('phu trach')
  );
}

function extractSlipLocationFromText(text: string): string {
  const lines = (text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  for (const line of lines) {
    // Khớp "Bộ phận: ..." / "Bộ phận   BHN01 - ..." / "Nơi nhận: ..." / "Nơi nhận   THP.02 - ..."
    const m = line.match(/^(?:b[ộo]\s*ph[ậa]n|n[ơo]i\s*nh[ậa]n)\s*[:：\-]?\s+(.+)$/i);
    if (m && m[1].trim().length >= 2) {
      return m[1].trim();
    }
  }
  return '';
}

// ============================================================================
// 1. ĐỌC FILE EXCEL (.xlsx / .xls / .csv) CÓ HỖ TRỢ Ô GỘP (MERGED CELLS)
// ============================================================================
export async function parseExcelToRawGroups(
  file: File,
  options: {
    ignoreAddressCol: boolean;
    sheetIndex?: number;
  },
): Promise<{
  sheetNames: string[];
  activeSheetIndex: number;
  groups: RawExtractedGroup[];
}> {
  const lower = file.name.toLowerCase();

  // Xử lý CSV nhanh
  if (lower.endsWith('.csv')) {
    const text = await file.text();
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.split(/[,;\t]/).map((c) => c.replace(/^"|"$/g, '').trim()))
      .filter((cells) => cells.some((c) => c !== ''));
    const groups = extractGroupsFromMatrix(lines, options.ignoreAddressCol);
    return { sheetNames: ['CSV'], activeSheetIndex: 0, groups };
  }

  const ExcelJS = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  const buf = await file.arrayBuffer();
  await wb.xlsx.load(buf);

  const sheetNames = wb.worksheets.map((w) => w.name);
  const safeIdx =
    options.sheetIndex !== undefined &&
    options.sheetIndex >= 0 &&
    options.sheetIndex < wb.worksheets.length
      ? options.sheetIndex
      : 0;
  const ws = wb.worksheets[safeIdx];
  if (!ws) {
    return { sheetNames: [], activeSheetIndex: 0, groups: [] };
  }

  const getCellText = (cell: any): string => {
    const val = cell?.value;
    if (val === null || val === undefined) return '';
    if (typeof val === 'object') {
      if ('richText' in val && Array.isArray(val.richText)) {
        return val.richText.map((r: any) => r.text ?? '').join('').trim();
      }
      if ('result' in val) {
        return String(val.result ?? '').trim();
      }
      if ('text' in val) {
        return String(val.text ?? '').trim();
      }
    }
    return String(val).trim();
  };

  // Xây dựng ma trận đã điền sẵn giá trị ô gộp dọc (merged cells)
  const maxRow = ws.rowCount;
  const maxCol = Math.min(ws.columnCount || 6, 12);
  const matrix: string[][] = [];

  for (let r = 1; r <= maxRow; r++) {
    const row = ws.getRow(r);
    const cells: string[] = [];
    for (let c = 1; c <= maxCol; c++) {
      const cell = row.getCell(c);
      // Nếu là ô con trong vùng merge, lấy giá trị từ master cell
      const targetCell = cell.isMerged && cell.master ? cell.master : cell;
      cells.push(getCellText(targetCell));
    }
    if (cells.some((x) => x !== '')) {
      matrix.push(cells);
    }
  }

  const groups = extractGroupsFromMatrix(matrix, options.ignoreAddressCol);
  return { sheetNames, activeSheetIndex: safeIdx, groups };
}

/**
 * Tự động trích xuất (Tên địa điểm/kho -> danh sách {Tên SP, SL}) từ ma trận dòng x cột.
 * Bỏ qua cột Địa chỉ (cột 2 khi có 4 cột) và bỏ qua dòng tổng cộng cuối bảng (VD: 401).
 */
export function extractGroupsFromMatrix(
  matrix: string[][],
  ignoreAddressCol = true,
  fallbackDocLocation = '',
): RawExtractedGroup[] {
  if (matrix.length === 0) return [];

  // Loại bỏ các cột hoàn toàn trống
  const maxCols = Math.max(...matrix.map((r) => r.length));
  const activeColIndices: number[] = [];
  for (let c = 0; c < maxCols; c++) {
    if (matrix.some((r) => (r[c] || '').trim() !== '')) {
      activeColIndices.push(c);
    }
  }
  const cleanRows = matrix.map((r) => activeColIndices.map((c) => (r[c] || '').trim()));

  // Quét phần đầu phiếu xem có dòng "Bộ phận" / "Nơi nhận" (mẫu KHO YÊU CẦU MUA HÀNG NCC / ĐƠN HÀNG) không
  let docLocation = fallbackDocLocation.trim();
  let headerRowIdx = -1;
  let detectedProdCol = -1;
  let detectedQtyCol = -1;
  let detectedLocCol = -1;

  for (let i = 0; i < Math.min(cleanRows.length, 15); i++) {
    const row = cleanRows[i];
    if (!docLocation) {
      for (let c = 0; c < row.length; c++) {
        const cellText = row[c] || '';
        const normCell = normalizeVnText(cellText);
        if (normCell === 'bo phan' || normCell === 'noi nhan') {
          const val = row.slice(c + 1).find((x) => x.trim() !== '');
          if (val) docLocation = val.trim();
        } else if (normCell.startsWith('bo phan ') || normCell.startsWith('noi nhan ')) {
          const extracted = extractSlipLocationFromText(cellText);
          if (extracted) docLocation = extracted;
        }
      }
    }

    // Dò dòng tiêu đề bảng có cột "Tên vật tư" / "Tên sản phẩm" + "Số lượng"
    let pCol = -1;
    let qCol = -1;
    let lCol = -1;
    for (let c = 0; c < row.length; c++) {
      const n = normalizeVnText(row[c] || '');
      if (!n) continue;
      if (
        pCol < 0 &&
        (n.includes('ten vat tu') ||
          n.includes('ten san pham') ||
          n.includes('ten hang') ||
          n === 'san pham' ||
          n === 'vat tu')
      ) {
        pCol = c;
      } else if (qCol < 0 && (n.includes('so luong') || n === 'sl')) {
        qCol = c;
      } else if (
        lCol < 0 &&
        (n.includes('ten kho') || n.includes('ten dia diem') || n.includes('dia diem') || n.includes('bo phan'))
      ) {
        lCol = c;
      }
    }
    if (pCol >= 0 && qCol >= 0) {
      headerRowIdx = i;
      detectedProdCol = pCol;
      detectedQtyCol = qCol;
      detectedLocCol = lCol;
      break;
    }
  }

  // Trường hợp bảng chuẩn phiếu mua hàng (Aladdin / MISA): có dòng tiêu đề Tên vật tư + Số lượng
  if (headerRowIdx >= 0 && detectedProdCol >= 0 && detectedQtyCol >= 0) {
    const groupMap = new Map<string, RawExtractedGroup>();
    let lastLocation = docLocation;

    for (let i = headerRowIdx + 1; i < cleanRows.length; i++) {
      const row = cleanRows[i];
      const rawLocCell = detectedLocCol >= 0 ? (row[detectedLocCol] || '').trim() : '';
      const rawProdCell = (row[detectedProdCol] || '').trim();
      const qty = parseQtyValue(row[detectedQtyCol]);

      if (rawLocCell && !isTotalRowText(rawLocCell) && !isHeaderText(rawLocCell)) {
        lastLocation = rawLocCell;
      }
      if (!rawProdCell || isTotalRowText(rawProdCell) || isHeaderText(rawProdCell)) {
        continue;
      }
      if (qty <= 0) continue;

      const groupLoc = rawLocCell || lastLocation || docLocation;
      const key = groupLoc.toLowerCase() || '__unknown__';
      let group = groupMap.get(key);
      if (!group) {
        group = { rawLocationText: groupLoc, items: [] };
        groupMap.set(key, group);
      }
      group.items.push({ rawProductText: rawProdCell, qty });
    }

    const res = Array.from(groupMap.values()).filter((g) => g.items.length > 0);
    if (res.length > 0) return res;
  }

  // Bỏ dòng tiêu đề nếu có ở dòng đầu
  const dataRows = cleanRows.filter((cells, idx) => {
    if (idx === 0 && cells.some((c) => isHeaderText(c))) return false;
    return true;
  });

  if (dataRows.length === 0) return [];

  // Phát hiện nếu cột đầu tiên là STT (toàn số 1, 2, 3...)
  let colOffset = 0;
  const col0NumericRatio =
    dataRows.filter((r) => /^\d{1,3}$/.test(r[0] || '')).length / Math.max(1, dataRows.length);
  if (activeColIndices.length >= 4 && col0NumericRatio > 0.65) {
    colOffset = 1;
  }

  const effectiveCols = activeColIndices.length - colOffset;
  // Định dạng 4 cột chuẩn như ảnh: [0]=Tên địa điểm/kho | [1]=Địa chỉ (bỏ qua) | [2]=Tên SP | [3]=SL
  // Định dạng 3 cột: [0]=Tên địa điểm/kho | [1]=Tên SP | [2]=SL
  const locCol = colOffset;
  const prodCol =
    effectiveCols >= 4 && ignoreAddressCol
      ? colOffset + 2
      : Math.max(colOffset + 1, activeColIndices.length - 2);
  const qtyCol = effectiveCols >= 4 ? colOffset + 3 : activeColIndices.length - 1;

  const groupMap = new Map<string, RawExtractedGroup>();
  let lastLocation = docLocation;

  for (const row of dataRows) {
    const rawLocCell = (row[locCol] || '').trim();
    const rawProdCell = (row[prodCol] || '').trim();
    const qty = parseQtyValue(row[qtyCol]);

    if (rawLocCell && !isTotalRowText(rawLocCell) && !isHeaderText(rawLocCell)) {
      lastLocation = rawLocCell;
    }

    // Bỏ qua dòng tổng cộng cuối bảng (không có tên sản phẩm hoặc ghi "Tổng cộng")
    if (!rawProdCell || isTotalRowText(rawProdCell) || isHeaderText(rawProdCell)) {
      continue;
    }
    if (qty <= 0) continue;

    const groupLoc =
      rawLocCell && !isTotalRowText(rawLocCell) ? rawLocCell : lastLocation || docLocation;
    const key = groupLoc.toLowerCase() || '__unknown__';

    let group = groupMap.get(key);
    if (!group) {
      group = { rawLocationText: groupLoc, items: [] };
      groupMap.set(key, group);
    }
    group.items.push({ rawProductText: rawProdCell, qty });
  }

  return Array.from(groupMap.values()).filter((g) => g.items.length > 0);
}

// ============================================================================
// 1B. ĐỌC TEXT DÁN TRỰC TIẾP (COPY TỪ EXCEL/SHEETS HOẶC TIN NHẮN ZALO)
// ============================================================================
const UNIT_WORDS_REGEX =
  '(?:chai|c|thùng|thung|t|kg|g|gr|lít|lit|l|gói|goi|bịch|bich|hộp|hop|túi|tui|lon|lọ|lo|bình|binh|can|hũ|hu|cái|cai|bộ|bo|set|khay|túi|bó|bo|cuộn|cuon|cốc|coc|ly|suất|suat|phần|phan)';

function isNoiseTextLine(line: string): boolean {
  const n = normalizeVnText(line);
  if (!n) return true;
  if (isTotalRowText(n) || isHeaderText(n)) return true;
  if (/^(tong|tong cong|tong sl|tong so|total|tien hang|thue|bang chu)\b/.test(n)) return true;
  if (
    /^(cong ty|cty|kho yeu cau mua hang|don hang|nguoi de nghi|dien giai|nha cung cap|so phieu|phu trach)\b/.test(
      n,
    )
  ) {
    return true;
  }
  // Chỉ là số điện thoại hoặc ngày tháng
  if (
    /^(sdt|dt|lien he|lh|ngay|giao ngay|ship|dia chi|dc)\b/.test(n) &&
    !/[a-z]{3,}/.test(n.replace(/^(sdt|dt|lien he|lh|ngay|giao ngay|ship|dia chi|dc)\s*/, ''))
  ) {
    return true;
  }
  if (/^ngay\s+\d+\s+thang\s+\d+/.test(n)) return true;
  if (/^0\d{8,10}$/.test(n.replace(/\s+/g, ''))) return true;
  if (/^\d{1,2}\s+\d{1,2}(\s+\d{2,4})?$/.test(n)) return true;
  // Lời chào / kết thúc đơn không chứa số
  if (
    !/\d/.test(n) &&
    /^(em|anh|chi|shop|ben em|ben minh|gui|dat hang|order|cam on|thanks|thank|ok|oke|vang|da|nhe|nha|a)\b/.test(
      n,
    ) &&
    n.split(' ').length >= 3
  ) {
    return true;
  }
  return false;
}

function parseSingleItemPhrase(
  phrase: string,
): { rawProductText: string; qty: number } | null {
  const cleaned = phrase
    .replace(/^[\s\-*•+▪▸►✓✔]+/, '')
    .replace(/^\d+[.)]\s+/, '')
    .trim();
  if (!cleaned || isNoiseTextLine(cleaned)) return null;

  // Dạng 1: "<Số lượng> [đơn vị] <Tên món>" (VD: "25 trà dâu tằm", "25 chai trà dâu tằm", "25c dâu tằm", "25x trà chanh leo")
  const leadingQtyRe = new RegExp(
    `^(\\d+(?:[.,]\\d+)?)\\s*(?:x|\\*|${UNIT_WORDS_REGEX})?\\s+(.+)$`,
    'i',
  );
  const leadingCompactRe = new RegExp(
    `^(\\d+(?:[.,]\\d+)?)(?:x|\\*|${UNIT_WORDS_REGEX})\\s+(.+)$`,
    'i',
  );

  // Dạng 2: "<Tên món> [:|-|x|(| ] <Số lượng> [đơn vị]" (VD: "TRÀ DÂU TẰM 25", "Trà dâu tằm: 25 chai", "Trà dâu tằm - 25", "Trà dâu tằm (25)")
  const trailingQtyRe = new RegExp(
    `^(.+?)[\\s:\\-–—x*=(]+(\\d+(?:[.,]\\d+)?)\\s*(?:${UNIT_WORDS_REGEX})?\\)?$`,
    'i',
  );

  // Ưu tiên Dạng 2 nếu kết thúc bằng số lượng (tránh nhầm 500ml, 1l là số lượng)
  const trailingMatch = cleaned.match(trailingQtyRe);
  if (trailingMatch) {
    const prodPart = trailingMatch[1].replace(/[\s:\-–—x*=(]+$/, '').trim();
    const qtyVal = parseQtyValue(trailingMatch[2]);
    // Tránh trường hợp như "LONGWANG 18" hay "TIANLONG 11" (tên cơ sở có số ở cuối, không có đơn vị, chỉ 1 từ trước số)
    const isLikelyBranchNumber =
      /^(longwang|tianlong|lw|tl|kho|cs|co so|chi nhanh|cn|diem|nha hang|nh|quan|cua hang|ch|tang|so)\s*$/i.test(
        normalizeVnText(prodPart),
      );
    // Tránh trường hợp số là dung tích (500ml, 330ml, 1000ml)
    const isVolumeSuffix = /\d+\s*(ml|gr|g)$/i.test(cleaned);
    if (prodPart && qtyVal > 0 && qtyVal < 100000 && !isLikelyBranchNumber && !isVolumeSuffix) {
      return { rawProductText: prodPart, qty: qtyVal };
    }
  }

  // Thử Dạng 1 (số lượng ở đầu)
  const leadMatch = cleaned.match(leadingCompactRe) || cleaned.match(leadingQtyRe);
  if (leadMatch) {
    const qtyVal = parseQtyValue(leadMatch[1]);
    const prodPart = leadMatch[2].replace(/^[\s:\-–—x*]+/, '').trim();
    // Tránh nhầm địa chỉ nhà như "175 NGUYỄN THÁI HỌC" (số nhà thường >= 1 hoặc đi kèm đường/phố/quận)
    const looksLikeAddress =
      /\b(nguyen|tran|le|pham|hoang|vu|vo|dang|bui|do|ho|ngo|duong|pho|phuong|quan|huyen|xa|tinh|tp|ha noi|hcm|da nang|vincom|aeon|lotte|royal|smart|plaza|mall|toa|tang)\b/i.test(
        normalizeVnText(prodPart),
      );
    if (prodPart && qtyVal > 0 && qtyVal < 10000 && !looksLikeAddress) {
      return { rawProductText: prodPart, qty: qtyVal };
    }
  }

  return null;
}

export function parseTextToRawGroups(
  rawText: string,
  options: { ignoreAddressCol: boolean },
): RawExtractedGroup[] {
  const trimmed = (rawText || '').trim();
  if (!trimmed) return [];

  const rawLines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim() !== '');

  if (rawLines.length === 0) return [];

  // 1. Phát hiện bảng dán từ Excel / Google Sheets (phân tách bằng Tab) hoặc Markdown/Pipe (|)
  const tabLineCount = rawLines.filter((l) => l.includes('\t')).length;
  const pipeLineCount = rawLines.filter((l) => l.includes('|')).length;

  if (tabLineCount >= Math.max(1, rawLines.length * 0.4)) {
    const matrix = rawLines.map((l) => l.split('\t').map((c) => c.trim()));
    const groups = extractGroupsFromMatrix(matrix, options.ignoreAddressCol);
    if (groups.length > 0) return groups;
  }

  if (pipeLineCount >= Math.max(1, rawLines.length * 0.4)) {
    const matrix = rawLines
      .filter((l) => !/^[\s|\-:]+$/.test(l))
      .map((l) =>
        l
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim()),
      );
    const groups = extractGroupsFromMatrix(matrix, options.ignoreAddressCol);
    if (groups.length > 0) return groups;
  }

  // 2. Đọc tin nhắn Zalo / văn bản tự do theo từng dòng
  const groupMap = new Map<string, RawExtractedGroup>();
  let currentLoc = '';

  const pushItem = (locText: string, item: { rawProductText: string; qty: number }) => {
    const cleanLoc = locText.trim();
    const key = cleanLoc.toLowerCase() || '__unknown__';
    let group = groupMap.get(key);
    if (!group) {
      group = { rawLocationText: cleanLoc, items: [] };
      groupMap.set(key, group);
    }
    group.items.push(item);
  };

  for (const lineRaw of rawLines) {
    const line = lineRaw.trim();
    if (!line) continue;

    // Ưu tiên bắt dòng "Bộ phận: ..." hoặc "Nơi nhận: ..." (mẫu phiếu Aladdin / MISA)
    const slipLoc = extractSlipLocationFromText(line);
    if (slipLoc) {
      currentLoc = slipLoc;
      continue;
    }

    if (isNoiseTextLine(line)) continue;

    // Trường hợp 1 dòng có dạng: "LONGWANG 18: trà dâu tằm 25, trà chanh leo 25"
    const colonIdx = line.indexOf(':');
    if (colonIdx > 0 && colonIdx < line.length - 1) {
      const left = line.slice(0, colonIdx).trim();
      const right = line.slice(colonIdx + 1).trim();
      // Nếu bên phải có nhiều món cách nhau dấu phẩy / chấm phẩy hoặc là 1 món có số
      const parts = right.split(/[,;]+/).map((p) => p.trim()).filter(Boolean);
      const parsedParts = parts.map(parseSingleItemPhrase).filter(Boolean) as Array<{
        rawProductText: string;
        qty: number;
      }>;
      if (parsedParts.length > 0 && !parseSingleItemPhrase(left)) {
        currentLoc = left.replace(/^[\s\-*•+]+/, '').trim();
        for (const it of parsedParts) {
          pushItem(currentLoc, it);
        }
        continue;
      }
    }

    // Trường hợp nhiều món trên 1 dòng cách nhau dấu phẩy / chấm phẩy (VD: "Trà dâu tằm 25, trà chanh leo 25")
    if (/[,;]/.test(line)) {
      const parts = line.split(/[,;]+/).map((p) => p.trim()).filter(Boolean);
      const parsedParts = parts.map(parseSingleItemPhrase).filter(Boolean) as Array<{
        rawProductText: string;
        qty: number;
      }>;
      if (parsedParts.length >= 2) {
        for (const it of parsedParts) {
          pushItem(currentLoc, it);
        }
        continue;
      }
    }

    // Trường hợp 1 dòng = 1 món hàng
    const singleItem = parseSingleItemPhrase(line);
    if (singleItem) {
      pushItem(currentLoc, singleItem);
      continue;
    }

    // Không phải dòng món hàng -> xem là dòng tiêu đề Tên kho / Địa điểm mới
    let locCandidate = line
      .replace(/^[\s\-*•+▪▸►#]+/, '')
      .replace(/[:：]+$/, '')
      .trim();

    // Nếu user bật bỏ qua địa chỉ và dòng có dạng "LONGWANG 18 - VINCOM TRẦN DUY HƯNG"
    if (options.ignoreAddressCol && /\s[-–—]\s/.test(locCandidate)) {
      const [firstPart] = locCandidate.split(/\s[-–—]\s/);
      const normFirst = normalizeVnText(firstPart);
      if (firstPart.trim().length >= 3 && normFirst !== 'longwang' && normFirst !== 'tianlong') {
        locCandidate = firstPart.trim();
      }
    }

    if (locCandidate && !isNoiseTextLine(locCandidate)) {
      currentLoc = locCandidate;
    }
  }

  return Array.from(groupMap.values()).filter((g) => g.items.length > 0);
}

// ============================================================================
// 2. ĐỌC ẢNH BẢNG CÓ KẺ KHUNG BẰNG OCR TIẾNG VIỆT MIỄN PHÍ (TESSERACT.JS — 0Đ)
// ============================================================================
let cachedOcrWorker: any = null;

async function getOcrWorker() {
  if (cachedOcrWorker) return cachedOcrWorker;
  const Tesseract = await import('tesseract.js');
  const worker = await Tesseract.createWorker('vie');
  cachedOcrWorker = worker;
  return worker;
}

function loadImageElement(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Không thể đọc dữ liệu hình ảnh.'));
    img.src = dataUrl;
  });
}

function clusterPositions(indices: number[], gap = 6): number[] {
  if (indices.length === 0) return [];
  const clusters: number[] = [];
  let start = indices[0];
  let prev = indices[0];
  for (let i = 1; i < indices.length; i++) {
    if (indices[i] - prev > gap) {
      clusters.push(Math.round((start + prev) / 2));
      start = indices[i];
    }
    prev = indices[i];
  }
  clusters.push(Math.round((start + prev) / 2));
  return clusters;
}

function cropCellToCanvasDataUrl(
  sourceCanvas: HTMLCanvasElement,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): string {
  const pad = 2;
  const sx = Math.max(0, x0 + pad);
  const sy = Math.max(0, y0 + pad);
  const sw = Math.max(4, x1 - x0 - pad * 2);
  const sh = Math.max(4, y1 - y0 - pad * 2);

  // Phóng to 3x cho ô nhỏ giúp Tesseract đọc nét chữ mảnh (Times New Roman / số 0) chính xác hơn hẳn
  const scale = sh < 45 ? 3 : 2;
  const border = 16;
  const out = document.createElement('canvas');
  out.width = sw * scale + border * 2;
  out.height = sh * scale + border * 2;
  const ctx = out.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(sourceCanvas, sx, sy, sw, sh, border, border, sw * scale, sh * scale);

  // Chuyển xám tăng tương phản mềm (loại bỏ nền vàng/xám Excel nhưng giữ nét anti-alias của chữ đen cho Tesseract LSTM)
  const imgData = ctx.getImageData(0, 0, out.width, out.height);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    // Nền tô màu vàng (R,G cao, B thấp) hoặc nền xám/trắng nhạt (lum > 185) → đưa về trắng tinh 255
    const isYellowBg = r > 170 && g > 140 && b < 110;
    let v: number;
    if (isYellowBg || lum > 185) {
      v = 255;
    } else if (lum < 75) {
      v = 0;
    } else {
      // Kéo giãn tương phản tuyến tính [75..185] → [0..255] để giữ nguyên độ mượt viền chữ số 0/1
      v = Math.round(((lum - 75) / 110) * 255);
    }
    d[i] = v;
    d[i + 1] = v;
    d[i + 2] = v;
    d[i + 3] = 255;
  }
  ctx.putImageData(imgData, 0, 0);
  return out.toDataURL('image/png');
}

export async function parseTableImageWithOcr(
  imageDataUrl: string,
  options: {
    ignoreAddressCol: boolean;
    onProgress?: (msg: string, percent: number) => void;
  },
): Promise<RawExtractedGroup[]> {
  options.onProgress?.('Đang nạp bộ nhận diện OCR tiếng Việt (lần đầu ~3-5s)...', 10);
  const [img, worker] = await Promise.all([loadImageElement(imageDataUrl), getOcrWorker()]);

  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth || img.width;
  canvas.height = img.naturalHeight || img.height;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0);

  const { width, height } = canvas;
  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;

  // Mask các điểm tối (đường kẻ bảng màu đen)
  const isDark = (x: number, y: number) => {
    const idx = (y * width + x) * 4;
    return data[idx] < 100 && data[idx + 1] < 100 && data[idx + 2] < 100;
  };

  // 0. Dò các đường kẻ ngang toàn chiều rộng bảng để xác định vùng bảng [tableTopY, tableBottomY]
  //    (hỗ trợ cả ảnh bảng toàn trang lẫn phiếu "KHO YÊU CẦU MUA HÀNG NCC" / "ĐƠN HÀNG" có phần Bộ phận ở trên)
  const fullHLineYs: number[] = [];
  for (let y = 0; y < height; y++) {
    let darkCount = 0;
    for (let x = 0; x < width; x += 2) {
      if (isDark(x, y)) darkCount++;
    }
    if (darkCount / (width / 2) > 0.5) {
      fullHLineYs.push(y);
    }
  }
  const fullHBounds = clusterPositions(fullHLineYs, 6);
  const hasDocumentHeader = fullHBounds.length >= 2 && fullHBounds[0] > height * 0.18;
  const tableTopY = hasDocumentHeader ? fullHBounds[0] : 0;
  const tableBottomY =
    hasDocumentHeader && fullHBounds[fullHBounds.length - 1] > tableTopY + 30
      ? fullHBounds[fullHBounds.length - 1]
      : height - 1;
  const tableHeight = Math.max(1, tableBottomY - tableTopY);

  // 1. Dò các đường kẻ dọc chính trong phạm vi bảng [tableTopY, tableBottomY]
  const vLineXs: number[] = [];
  for (let x = 0; x < width; x++) {
    let darkCount = 0;
    for (let y = tableTopY; y <= tableBottomY; y += 2) {
      if (isDark(x, y)) darkCount++;
    }
    if (darkCount / (tableHeight / 2) > 0.45) {
      vLineXs.push(x);
    }
  }
  let vBounds = clusterPositions(vLineXs, 8);
  if (vBounds.length === 0 || vBounds[0] > 20) vBounds = [0, ...vBounds];
  if (vBounds[vBounds.length - 1] < width - 20) vBounds = [...vBounds, width - 1];

  // Lọc bỏ các cột quá hẹp (< 3% chiều rộng ảnh)
  const colRanges: Array<[number, number]> = [];
  for (let i = 0; i < vBounds.length - 1; i++) {
    if (vBounds[i + 1] - vBounds[i] >= Math.max(20, width * 0.03)) {
      colRanges.push([vBounds[i], vBounds[i + 1]]);
    }
  }

  // CHẾ ĐỘ PHIẾU MUA HÀNG / ĐƠN HÀNG (có phần đầu Bộ phận / Nơi nhận phía trên bảng)
  if (hasDocumentHeader && colRanges.length >= 3) {
    options.onProgress?.('Đang đọc thông tin Bộ phận / Nơi nhận...', 20);
    const headerUrl = cropCellToCanvasDataUrl(canvas, 0, 0, width, tableTopY);
    const headerRes = await worker.recognize(headerUrl);
    const docLocation = extractSlipLocationFromText(String(headerRes?.data?.text || ''));

    // Xác định các hàng trong bảng từ fullHBounds (bắt đầu từ tableTopY)
    const tableRowBounds = fullHBounds.filter((y) => y >= tableTopY - 2 && y <= tableBottomY + 2);
    if (tableRowBounds[tableRowBounds.length - 1] < height - 18) {
      tableRowBounds.push(height - 1);
    }

    if (tableRowBounds.length >= 3) {
      // Đọc dòng tiêu đề đầu tiên của bảng để tìm đúng cột "Tên vật tư / Sản phẩm" và cột "Số lượng"
      const hY0 = tableRowBounds[0];
      const hY1 = tableRowBounds[1];
      let prodColIdx = -1;
      let qtyColIdx = -1;

      for (let c = 0; c < colRanges.length; c++) {
        const [cx0, cx1] = colRanges[c];
        const cellUrl = cropCellToCanvasDataUrl(canvas, cx0, hY0, cx1, hY1);
        const res = await worker.recognize(cellUrl);
        const normH = normalizeVnText(String(res?.data?.text || ''));
        if (
          prodColIdx < 0 &&
          (normH.includes('ten vat tu') ||
            normH.includes('ten san pham') ||
            normH.includes('ten hang') ||
            normH.includes('vat tu') ||
            normH.includes('san pham'))
        ) {
          prodColIdx = c;
        } else if (qtyColIdx < 0 && (normH.includes('so luong') || normH === 'sl')) {
          qtyColIdx = c;
        }
      }

      // Nếu không đọc rõ header (do icon lọc che chữ), fallback cột rộng nhất làm Tên vật tư & cột kế tiếp/thứ 5 làm SL
      if (prodColIdx < 0) {
        let maxW = 0;
        colRanges.forEach(([x0, x1], idx) => {
          if (x1 - x0 > maxW) {
            maxW = x1 - x0;
            prodColIdx = idx;
          }
        });
      }
      if (qtyColIdx < 0) {
        qtyColIdx = Math.min(colRanges.length - 1, prodColIdx + 2);
      }

      const dataRowCount = tableRowBounds.length - 2;
      const matrix: string[][] = [['Tên kho', 'Địa chỉ', 'Tên sản phẩm', 'Số lượng']];

      for (let r = 1; r < tableRowBounds.length - 1; r++) {
        const ry0 = tableRowBounds[r];
        const ry1 = tableRowBounds[r + 1];
        if (ry1 - ry0 < 12) continue;

        const [px0, px1] = colRanges[prodColIdx];
        const [qx0, qx1] = colRanges[qtyColIdx];

        const prodRes = await worker.recognize(
          cropCellToCanvasDataUrl(canvas, px0, ry0, px1, ry1),
        );
        const prodText = String(prodRes?.data?.text || '')
          .replace(/\s+/g, ' ')
          .trim();

        const qtyRes = await worker.recognize(
          cropCellToCanvasDataUrl(canvas, qx0, ry0, qx1, ry1),
        );
        const qtyText = String(qtyRes?.data?.text || '')
          .replace(/[^0-9.,]/g, '')
          .trim();

        options.onProgress?.(
          `Đang đọc dòng sản phẩm (${r}/${dataRowCount})...`,
          35 + Math.round((r / Math.max(1, dataRowCount)) * 60),
        );

        if (prodText && !isTotalRowText(prodText)) {
          matrix.push([docLocation, '', prodText, qtyText]);
        }
      }

      const slipGroups = extractGroupsFromMatrix(matrix, true, docLocation);
      if (slipGroups.length > 0) {
        options.onProgress?.('Đang so khớp với danh mục MySQL...', 98);
        return slipGroups;
      }
    }
  }

  // Nếu nhận diện được bảng >= 3 cột kẻ khung rõ ràng → cắt từng ô để OCR cực chuẩn!
  if (colRanges.length >= 3) {
    const colCount = colRanges.length;
    const locColIdx = 0;
    const prodColIdx = colCount >= 4 && options.ignoreAddressCol ? colCount - 2 : colCount - 2;
    const qtyColIdx = colCount - 1;

    const findHorizontalLinesInCol = (x0: number, x1: number): number[] => {
      const margin = Math.max(4, Math.floor((x1 - x0) * 0.08));
      const sx0 = x0 + margin;
      const sx1 = x1 - margin;
      const span = Math.max(1, sx1 - sx0);
      const ys: number[] = [];
      for (let y = 0; y < height; y++) {
        let darkCount = 0;
        for (let x = sx0; x <= sx1; x += 2) {
          if (isDark(x, y)) darkCount++;
        }
        if (darkCount / (span / 2) > 0.55) {
          ys.push(y);
        }
      }
      let lines = clusterPositions(ys, 6);
      if (lines.length === 0 || lines[0] > 18) lines = [0, ...lines];
      if (lines[lines.length - 1] < height - 18) lines = [...lines, height - 1];
      return lines;
    };

    const [locX0, locX1] = colRanges[locColIdx];
    const [prodX0, prodX1] = colRanges[prodColIdx];
    const [qtyX0, qtyX1] = colRanges[qtyColIdx];

    const locHLines = findHorizontalLinesInCol(locX0, locX1);
    const prodHLines = findHorizontalLinesInCol(prodX0, prodX1);

    // Tạo các block địa điểm theo đường kẻ ngang cột 1 (hỗ trợ ô gộp dọc chuẩn!)
    const locBlocks: Array<{ y0: number; y1: number; text: string }> = [];
    for (let i = 0; i < locHLines.length - 1; i++) {
      if (locHLines[i + 1] - locHLines[i] >= 14) {
        locBlocks.push({ y0: locHLines[i], y1: locHLines[i + 1], text: '' });
      }
    }

    const prodRows: Array<{ y0: number; y1: number }> = [];
    for (let i = 0; i < prodHLines.length - 1; i++) {
      if (prodHLines[i + 1] - prodHLines[i] >= 14) {
        prodRows.push({ y0: prodHLines[i], y1: prodHLines[i + 1] });
      }
    }

    if (prodRows.length > 0 && locBlocks.length > 0) {
      const totalSteps = locBlocks.length + prodRows.length * 2;
      let doneSteps = 0;

      // OCR từng ô địa điểm (chỉ cột 1 — bỏ qua hoàn toàn cột 2 địa chỉ!)
      for (let i = 0; i < locBlocks.length; i++) {
        const blk = locBlocks[i];
        const cellUrl = cropCellToCanvasDataUrl(canvas, locX0, blk.y0, locX1, blk.y1);
        const res = await worker.recognize(cellUrl);
        blk.text = String(res?.data?.text || '')
          .replace(/\s+/g, ' ')
          .trim();
        doneSteps++;
        options.onProgress?.(
          `Đang đọc tên địa điểm (${i + 1}/${locBlocks.length})...`,
          15 + Math.round((doneSteps / totalSteps) * 80),
        );
      }

      // OCR từng dòng sản phẩm (cột 3) + số lượng (cột 4)
      const matrix: string[][] = [];
      for (let r = 0; r < prodRows.length; r++) {
        const pr = prodRows[r];
        const midY = (pr.y0 + pr.y1) / 2;
        const ownerLoc = locBlocks.find((b) => midY >= b.y0 - 4 && midY <= b.y1 + 4);

        const prodUrl = cropCellToCanvasDataUrl(canvas, prodX0, pr.y0, prodX1, pr.y1);
        const prodRes = await worker.recognize(prodUrl);
        const prodText = String(prodRes?.data?.text || '')
          .replace(/\s+/g, ' ')
          .trim();
        doneSteps++;

        const qtyUrl = cropCellToCanvasDataUrl(canvas, qtyX0, pr.y0, qtyX1, pr.y1);
        const qtyRes = await worker.recognize(qtyUrl);
        const qtyText = String(qtyRes?.data?.text || '')
          .replace(/[^0-9.,]/g, '')
          .trim();
        doneSteps++;

        options.onProgress?.(
          `Đang đọc dòng sản phẩm (${r + 1}/${prodRows.length})...`,
          15 + Math.round((doneSteps / totalSteps) * 80),
        );

        matrix.push([ownerLoc?.text || '', '', prodText, qtyText]);
      }

      options.onProgress?.('Đang so khớp với danh mục MySQL...', 98);
      return extractGroupsFromMatrix(matrix, true);
    }
  }

  // Fallback nếu ảnh không có đường kẻ khung rõ: OCR toàn ảnh rồi tách dòng
  options.onProgress?.('Không thấy khung bảng rõ — đang OCR toàn ảnh...', 50);
  const fullRes = await worker.recognize(imageDataUrl);
  const lines = String(fullRes?.data?.text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const fallbackGroups: RawExtractedGroup[] = [];
  let currentGroup: RawExtractedGroup = { rawLocationText: '', items: [] };
  for (const line of lines) {
    const qtyMatch = line.match(/^(.*?)[\s|:\-]+(\d+(?:[.,]\d+)?)\s*$/);
    if (qtyMatch && qtyMatch[1].trim().length >= 2) {
      const qty = parseQtyValue(qtyMatch[2]);
      if (qty > 0 && !isTotalRowText(qtyMatch[1])) {
        currentGroup.items.push({ rawProductText: qtyMatch[1].trim(), qty });
      }
    } else if (line.length >= 3 && !isHeaderText(line) && !isTotalRowText(line)) {
      if (currentGroup.items.length > 0) {
        fallbackGroups.push(currentGroup);
      }
      currentGroup = { rawLocationText: line, items: [] };
    }
  }
  if (currentGroup.items.length > 0) {
    fallbackGroups.push(currentGroup);
  }
  return fallbackGroups;
}

// ============================================================================
// 3. BỘ SO KHỚP NỘI BỘ VỚI MYSQL (0Đ — DÙNG CHUNG TỪ ĐIỂN VIẾT TẮT LỚP 2)
// ============================================================================
function normalizeNumToken(t: string): string {
  if (/^\d+$/.test(t)) return String(Number(t));
  const mlMatch = t.match(/^0*(\d+)ml$/);
  if (mlMatch) {
    // OCR hay rơi 1 số 0 ở "1000ml" thành "100ml"
    const ml = mlMatch[1] === '100' ? '1000' : mlMatch[1];
    return `${ml}ml`;
  }
  return t;
}

function scoreTextMatch(rawNorm: string, targetNorm: string): number {
  if (!rawNorm || !targetNorm) return 0;
  if (rawNorm === targetNorm) return 1000;
  if (targetNorm.includes(rawNorm)) return 750 + rawNorm.length;
  if (rawNorm.includes(targetNorm)) return 700 + targetNorm.length;

  const rawTokens = rawNorm.split(' ').filter((t) => t.length >= 1);
  const targetTokens = targetNorm.split(' ').filter((t) => t.length >= 1);
  if (rawTokens.length === 0 || targetTokens.length === 0) return 0;

  // Kiểm tra số quan trọng (VD: 18 trong LONGWANG 18, 01=1 trong Bò tơ Hà Nội 01, hoặc 250ml/1000ml)
  const rawNums = rawTokens
    .filter((t) => /^\d+(?:ml)?$/.test(t))
    .map(normalizeNumToken);
  const targetNums = targetTokens
    .filter((t) => /^\d+(?:ml)?$/.test(t))
    .map(normalizeNumToken);
  for (const rn of rawNums) {
    if (targetNums.length > 0 && !targetNums.includes(rn)) {
      // Lệch số cơ sở (VD 18 vs 11) hoặc lệch ml (250ml vs 1000ml) → phạt rất nặng!
      return 0;
    }
  }
  for (const tn of targetNums) {
    if (rawNums.length > 0 && !rawNums.includes(tn)) {
      return 0;
    }
  }

  let rawMatched = 0;
  for (const tk of rawTokens) {
    const tkNorm = normalizeNumToken(tk);
    if (
      targetTokens.some((tt) => {
        const ttNorm = normalizeNumToken(tt);
        return ttNorm === tkNorm || (tkNorm.length >= 3 && ttNorm.includes(tkNorm));
      })
    ) {
      rawMatched++;
    }
  }

  let targetMatched = 0;
  for (const tt of targetTokens) {
    const ttNorm = normalizeNumToken(tt);
    if (
      rawTokens.some((tk) => {
        const tkNorm = normalizeNumToken(tk);
        return tkNorm === ttNorm || (ttNorm.length >= 3 && tkNorm.includes(ttNorm));
      })
    ) {
      targetMatched++;
    }
  }

  if (rawMatched === 0 && targetMatched === 0) return 0;
  const rawRatio = rawMatched / rawTokens.length;
  const targetRatio = targetMatched / targetTokens.length;
  const bestRatio = Math.max(rawRatio, targetRatio);
  if (bestRatio < 0.5) return 0;
  return Math.round(bestRatio * 500 + Math.max(rawMatched, targetMatched) * 25);
}

export function matchRawGroupsToOrders(
  rawGroups: RawExtractedGroup[],
  catalog: MasterCatalogBundle,
  orderDate: string,
  defaultLocationId?: number | null,
): ParsedOrderCard[] {
  const { products, locations, customers, regionPrices, shippers, aliases } = catalog;
  const activeProducts = products.filter((p) => p.active !== false);
  const activeLocations = locations.filter((l) => l.active !== false);

  const custMap = new Map(customers.map((c) => [String(c.id), c]));
  const shipMap = new Map(shippers.map((s) => [String(s.id), s]));
  const prodAliasMap = new Map(
    aliases.products.map((a) => [normalizeVnText(a.phrase), Number(a.targetId)]),
  );
  const locAliasMap = new Map(
    aliases.locations.map((a) => [normalizeVnText(a.phrase), Number(a.targetId)]),
  );

  const matchLocation = (rawLoc: string): MasterLocation | null => {
    const norm = normalizeVnText(rawLoc);
    if (!norm) {
      return defaultLocationId
        ? activeLocations.find((l) => Number(l.id) === Number(defaultLocationId)) || null
        : null;
    }

    // Ưu tiên 1: Từ điển viết tắt MySQL (Lớp 2)
    const aliasId = locAliasMap.get(norm);
    if (aliasId) {
      const hit = activeLocations.find((l) => Number(l.id) === aliasId);
      if (hit) return hit;
    }

    // Ưu tiên 2: Chấm điểm khớp theo tên địa điểm
    let best: MasterLocation | null = null;
    let bestScore = 0;
    for (const loc of activeLocations) {
      const score = scoreTextMatch(norm, normalizeVnText(loc.name));
      if (score > bestScore) {
        bestScore = score;
        best = loc;
      }
    }
    if (best && bestScore >= 300) return best;

    return defaultLocationId
      ? activeLocations.find((l) => Number(l.id) === Number(defaultLocationId)) || null
      : null;
  };

  const matchProduct = (
    rawProd: string,
  ): { product: MasterProduct | null; warning: string | null } => {
    const norm = normalizeVnText(rawProd);
    if (!norm) return { product: null, warning: 'Không đọc được tên sản phẩm' };

    // Ưu tiên 1: Từ điển viết tắt MySQL (Lớp 2)
    const aliasId = prodAliasMap.get(norm);
    if (aliasId) {
      const hit = activeProducts.find((p) => Number(p.id) === aliasId);
      if (hit) return { product: hit, warning: null };
    }

    // Ưu tiên 2: Chấm điểm khớp với danh mục sản phẩm thật
    const scored = activeProducts
      .map((p) => ({
        product: p,
        score: scoreTextMatch(norm, normalizeVnText(`${p.name} ${p.code}`)),
      }))
      .filter((x) => x.score >= 250)
      .sort((a, b) => b.score - a.score);

    if (scored.length === 0) {
      return {
        product: null,
        warning: 'Chưa khớp sản phẩm trong danh mục — vui lòng chọn thủ công',
      };
    }

    const hasMl = /\d+\s*ml/i.test(rawProd);
    const sameTopScoreCount = scored.filter((s) => s.score === scored[0].score).length;
    const warning =
      !hasMl && sameTopScoreCount > 1
        ? 'Thiếu dung tích (ml) — vui lòng kiểm tra lại size'
        : null;

    return { product: scored[0].product, warning };
  };

  return rawGroups.map((g) => {
    const loc = matchLocation(g.rawLocationText);
    const cust = loc ? custMap.get(String(loc.customerId)) || null : null;
    const ship = loc?.shipperId ? shipMap.get(String(loc.shipperId)) || null : null;
    const applyVat = Boolean(loc?.applyVat);
    const regionId = loc?.regionId ? Number(loc.regionId) : null;

    let subtotal = 0;
    let totalVat = 0;
    let anyNeedsReview = false;

    const items: ParsedOrderItem[] = g.items.map((rawIt) => {
      const { product: prod, warning } = matchProduct(rawIt.rawProductText);
      let unitPrice = 0;
      let vatRate = 0;
      if (prod) {
        unitPrice = Number(prod.price) || 0;
        if (regionId !== null) {
          const rp = regionPrices.find(
            (r) =>
              String(r.productId) === String(prod.id) &&
              String(r.regionId) === String(regionId),
          );
          if (rp && Number(rp.unitPrice) > 0) {
            unitPrice = Number(rp.unitPrice);
          }
        }
        vatRate = applyVat ? Number(prod.vatRate ?? 0) : 0;
      }

      const lineSub = Math.round(unitPrice * rawIt.qty);
      const lineVat = Math.round(lineSub * (vatRate / 100));
      subtotal += lineSub;
      totalVat += lineVat;

      const needsReview = !prod || Boolean(warning);
      if (needsReview) anyNeedsReview = true;

      return {
        rawText: rawIt.rawProductText,
        productId: prod ? Number(prod.id) : null,
        productCode: prod?.code ?? null,
        productName: prod?.name ?? null,
        unit: prod?.unit ?? 'Chai',
        qty: rawIt.qty,
        unitPrice,
        vatRate,
        confidence: needsReview ? 'needs_review' : 'high',
        warning,
        initialProductId: prod ? Number(prod.id) : null,
        initialProductName: prod?.name ?? null,
      };
    });

    return {
      rawLocationText: g.rawLocationText,
      locationId: loc ? Number(loc.id) : null,
      locationName: loc?.name ?? null,
      locationAddress: loc?.address ?? null,
      customerId: loc ? Number(loc.customerId) : null,
      customerName: cust?.name ?? null,
      regionId,
      regionName: null,
      shipperName: ship?.name ?? null,
      applyVat,
      orderDate,
      note: '',
      needsReview: !loc || anyNeedsReview,
      warning: !loc ? 'Chưa khớp địa điểm — vui lòng chọn thủ công' : null,
      items,
      subtotal,
      totalVat,
      totalAmount: subtotal + totalVat,
      initialLocationId: loc ? Number(loc.id) : null,
      initialLocationName: loc?.name ?? null,
      skipped: false,
    };
  });
}
