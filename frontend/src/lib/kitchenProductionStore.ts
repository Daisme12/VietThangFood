import {
  getSystemToday,
  getTodayDateStr,
  getTomorrowDateStr,
  parseOrderDate,
  formatDisplayDate,
} from './formatters';
import { PendingOrderForApproval } from '../features/orders/types/order-approval.types';
import { httpRequest } from './httpClient';
import { MASTER_KEYS, MasterProduct, readMasterList } from './masterDataStore';

export interface SafetyBufferConfig {
  defaultPercent: number; // Tỷ lệ định mức an toàn mặc định (mặc định 10%)
  productOverrides: Record<string, number>; // Cho phép tùy biến % riêng theo từng SKU/Mã SP
}

export interface ProductionSourceOrder {
  orderCode: string;
  customerName?: string;
  locationName?: string;
  locationAddress?: string;
  contactPerson?: string;
  shipperName?: string;
  dateStr?: string;
  note?: string | null;
  kind?: string;
  qty: number;
  checkLevel?: 'green' | 'yellow' | 'red';
}

export interface KitchenProductionItem {
  id: string;
  sku: string;
  name: string;
  category: string;
  unit: string;

  // 1. TỔNG ĐƠN CẦN GIAO (Đồng bộ 100% từ danh sách đơn hàng thực tế đi giao trong ngày)
  orderDeliveryQty: number;

  // 2. TỒN KHO THỰC TẾ BUỔI SÁNG (Số đếm thực tế trong tủ / kho thành phẩm buổi sáng)
  morningStock: number;

  // Cảnh báo nếu tồn kho bị âm (< 0)
  isStockNegative: boolean;

  // NGUYÊN TẮC 1: Đưa tồn âm về 0 khi tính mẻ nấu (Quy tắc an toàn)
  effectiveStock: number; // = Math.max(0, morningStock)

  // LƯỢNG THIẾU CẦN NẤU BÙ (Trước khi tính định mức an toàn)
  shortageQty: number; // = Math.max(0, orderDeliveryQty - effectiveStock)

  // 3. ĐỊNH MỨC SẢN XUẤT (Khai báo trên từng sản phẩm)
  productionQuota?: number;
  safetyBufferPercent: number;
  safetyBufferQty: number;

  // 4. TỔNG CẦN NẤU THỰC TẾ CỦA BẾP (= Đơn cần giao - Tồn kho khả dụng + Định mức sản xuất)
  totalPlanQty: number;

  neededQty: number;
  status: 'pending' | 'cooking' | 'done';
  sourceOrders: ProductionSourceOrder[];
  dateStr: string; // DD/MM/YYYY
  note?: string;
}

export interface SharedApprovedOrderItem {
  id: string;
  sku: string;
  name: string;
  category: string;
  unit: string;
  quantity: number;
  returnedQty?: number;
  price: number;
  vatRate: number;
  note?: string;
}

export interface SharedApprovedOrderRecord {
  id: string;
  code: string;
  parentCode?: string;
  kind?: 'pgh' | 'pxk';
  dateStr: string;
  createdAt?: string;
  customerName: string;
  locationName: string;
  locationAddress: string;
  contactPerson?: string;
  salesPerson?: string;
  shipperId?: string;
  shipperName?: string;
  shipFeeType?: 'fixed' | 'per_qty' | null;
  shippingFee?: number;
  note?: string;
  slipImageUrl?: string | null;
  isDeliveryApproved?: boolean;
  hasTagE?: boolean;
  totalAmount: number;
  items: SharedApprovedOrderItem[];
}

export type PghDeliveryState = 'pending' | 'approved' | 'pxk_created';

export interface PxkCodeLookup {
  pxkCodes: Set<string>;
  pxkParentCodes: Set<string>;
}

/**
 * Tạo tập tra cứu nhanh các mã PGH đã có Phiếu Xuất Kho (PXK) tương ứng.
 */
export function buildPxkCodeLookup(
  orders: SharedApprovedOrderRecord[],
): PxkCodeLookup {
  const pxkCodes = new Set<string>();
  const pxkParentCodes = new Set<string>();
  for (const o of orders) {
    const isPXK =
      o.kind === 'pxk' || String(o.code || '').toUpperCase().startsWith('PXK');
    if (
      isPXK &&
      (o as any).isHidden !== true &&
      (o as any).status !== 'cancelled'
    ) {
      if (o.code) pxkCodes.add(o.code);
      if (o.parentCode) pxkParentCodes.add(o.parentCode);
    }
  }
  return { pxkCodes, pxkParentCodes };
}

/**
 * Xác định trạng thái giao hàng của 1 Phiếu Giao Hàng (PGH):
 * - 'pxk_created': đã tạo PXK (ưu tiên cao nhất)
 * - 'approved': đã bấm Duyệt giao (chưa tạo PXK)
 * - 'pending': chưa duyệt giao & chưa có PXK
 */
export function getPghDeliveryState(
  order: SharedApprovedOrderRecord,
  lookup: PxkCodeLookup,
): PghDeliveryState {
  if (lookup.pxkCodes.has(order.code) || lookup.pxkParentCodes.has(order.code)) {
    return 'pxk_created';
  }
  if (order.isDeliveryApproved === true) {
    return 'approved';
  }
  return 'pending';
}

/**
 * Nếu là PGH chưa giao (chưa duyệt giao & chưa có PXK) và đã quá 3 ngày kể từ ngày lên đơn (createdAt, fallback dateStr),
 * trả về số ngày tồn chưa giao (> 3), ngược lại trả về 0.
 */
export function getOverdueUndeliveredDays(
  order: SharedApprovedOrderRecord,
  lookup: PxkCodeLookup,
): number {
  const isPXK =
    order.kind === 'pxk' || String(order.code || '').toUpperCase().startsWith('PXK');
  if (isPXK) return 0;
  if (getPghDeliveryState(order, lookup) !== 'pending') return 0;

  let createdDate: Date | null = null;
  if (order.createdAt) {
    const parsed = new Date(order.createdAt);
    if (!Number.isNaN(parsed.getTime())) createdDate = parsed;
  }
  if (!createdDate && order.dateStr) {
    const m = order.dateStr.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (m) {
      createdDate = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
    }
  }
  if (!createdDate) return 0;

  const now = new Date();
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  ).getTime();
  const startOfCreated = new Date(
    createdDate.getFullYear(),
    createdDate.getMonth(),
    createdDate.getDate(),
  ).getTime();
  const diffDays = Math.floor(
    (startOfToday - startOfCreated) / (24 * 60 * 60 * 1000),
  );
  return diffDays > 3 ? diffDays : 0;
}

const STORAGE_KEY_BUFFER = 'vietthang_safety_buffer_config_v2';
const STORAGE_KEY_MORNING_STOCK = 'vietthang_morning_stock_map_v2';
const STORAGE_KEY_DELETED_ORDERS = 'vietthang_deleted_order_ids_v2';
export const STORAGE_KEY_APPROVED_ORDERS = 'vietthang_approved_orders_v2';
export const STORAGE_KEY_EDITED_ORDERS = 'vietthang_edited_orders_v2';
const SESSION_KEY_DATE_FILTER = 'vietthang_shared_date_filter';
export const KITCHEN_PRODUCTION_EVENT = 'vietthang_kitchen_production_updated';

// Khởi tạo danh sách đơn hàng mặc định rỗng (đồng bộ trực tiếp từ Backend)
let inMemoryOrdersCache: SharedApprovedOrderRecord[] | null = null;

function persistApprovedOrdersSafely(orders: SharedApprovedOrderRecord[]) {
  inMemoryOrdersCache = orders;
  try {
    localStorage.setItem(STORAGE_KEY_APPROVED_ORDERS, JSON.stringify(orders));
  } catch {
    // Nếu localStorage chạm trần 5MB (khi có vài nghìn đơn), chỉ cache 90 ngày gần nhất vào localStorage (RAM vẫn giữ đủ 100%)
    try {
      const cutoff = Date.now() - 90 * 24 * 60 * 60 * 1000;
      const recentOnly = orders.filter((o) => {
        const dt = parseOrderDate(o.dateStr);
        return !dt || dt.getTime() >= cutoff;
      });
      localStorage.setItem(STORAGE_KEY_APPROVED_ORDERS, JSON.stringify(recentOnly));
    } catch {
      // ignore if still full
    }
  }
}

export function getInitialSharedOrders(): SharedApprovedOrderRecord[] {
  return [];
}

// Sắp xếp và gom nhóm: Đảm bảo mọi Phiếu xuất kho (PXK) luôn nằm ngay dưới Phiếu giao hàng (PGH) của thẻ đó
export function arrangeOrdersWithPXKUnderPGH<
  T extends { id?: string; code: string; parentCode?: string; kind?: string }
>(orderList: T[]): T[] {
  if (!orderList || orderList.length === 0) return [];

  const isPXK = (o: T) => o.kind === 'pxk' || o.code.startsWith('PXK');

  // Tập hợp tất cả các mã PGH cha có trong danh sách
  const pghCodes = new Set(
    orderList.filter((o) => !isPXK(o)).map((o) => o.code),
  );

  // Hàm xác định mã PGH cha của 1 PXK (nếu có trong danh sách)
  const findParentCode = (pxk: T): string | null => {
    // 1. Khớp chính xác parentCode
    if (pxk.parentCode && pghCodes.has(pxk.parentCode)) {
      return pxk.parentCode;
    }

    // 2. PXK trùng mã trực tiếp với PGH cha (VD: cả PGH và PXK đều là 0001)
    if (pghCodes.has(pxk.code)) {
      return pxk.code;
    }

    // 3. Chuyển PXK-xxx thành PGH-xxx (ví dụ: PXK-09617 -> PGH-09617, PXK-901-2 -> PGH-901)
    const baseCode = pxk.code.replace(/^PXK/, 'PGH').replace(/-\d+$/, '');
    if (pghCodes.has(baseCode)) {
      return baseCode;
    }

    // 4. Khớp theo phần số (ví dụ PXK-901 và PGH-901)
    const numPart = pxk.code.replace(/^PXK-?/, '').split('-')[0];
    if (numPart) {
      for (const code of pghCodes) {
        if ((code.startsWith('PGH-') || code.startsWith('PGH')) && code.endsWith(numPart)) {
          return code;
        }
      }
    }
    return null;
  };

  // Gom các PXK con vào map theo mã PGH cha
  const childrenMap = new Map<string, T[]>();
  const childPXKSet = new Set<T>();

  for (const o of orderList) {
    if (isPXK(o)) {
      const parentCode = findParentCode(o);
      if (parentCode) {
        if (!childrenMap.has(parentCode)) {
          childrenMap.set(parentCode, []);
        }
        childrenMap.get(parentCode)!.push(o);
        childPXKSet.add(o);
      }
    }
  }

  // Tạo danh sách mới: Mỗi PGH theo sau ngay lập tức bởi các PXK con của nó
  const result: T[] = [];
  for (const o of orderList) {
    if (childPXKSet.has(o)) {
      // Đã được xếp ngay dưới PGH cha nên bỏ qua vị trí trôi nổi
      continue;
    }
    result.push(o);
    const children = !isPXK(o) ? childrenMap.get(o.code) : undefined;
    if (children && children.length > 0) {
      // ĐỒNG BỘ 100% NGÀY CỦA PHIẾU XUẤT KHO THEO PHIẾU GIAO HÀNG (PGH) CHA
      const parentDate = (o as any).dateStr || (o as any).orderDate;
      const syncedChildren = children.map((c) => {
        if (!parentDate) return c;
        const synced = { ...c };
        if ((c as any).dateStr !== undefined || !(c as any).orderDate) {
          (synced as any).dateStr = parentDate;
        }
        if ((c as any).orderDate !== undefined) {
          (synced as any).orderDate = parentDate;
        }
        return synced;
      });
      result.push(...syncedChildren);
    }
  }

  return result;
}

let inFlightOrdersSync: Promise<void> | null = null;
let lastOrdersSyncAt = 0;
const ORDERS_SYNC_TTL_MS = 3000;

// Nguồn dữ liệu đơn hàng duy nhất (Single Source of Truth) cho cả Danh sách đơn hàng & Tổng bếp sản xuất
export async function syncOrdersFromBackend(force = false): Promise<void> {
  const now = Date.now();
  if (!force) {
    if (inFlightOrdersSync) {
      return inFlightOrdersSync;
    }
    if (now - lastOrdersSyncAt < ORDERS_SYNC_TTL_MS) {
      return;
    }
  }

  const runPromise = (async () => {
    try {
      const apiOrders = await httpRequest<any[]>('/orders');
    if (!Array.isArray(apiOrders)) return;
    // Đơn từ Zalo đang chờ duyệt (pending/draft) chỉ hiển thị ở trang Duyệt Zalo, không lên Phiếu hàng / Tổng bếp sản xuất
    const visibleApiOrders = apiOrders.filter((o) => {
      const status = String(o.status ?? '').toLowerCase();
      const note = String(o.note ?? '').trim().toLowerCase();
      if ((status === 'pending' || status === 'draft') && note.startsWith('[zalo')) {
        return false;
      }
      return true;
    });
    const mapped: SharedApprovedOrderRecord[] = visibleApiOrders.map((o) => ({
      id: String(o.id),
      code: o.code,
      parentCode: o.parentOrderCode ?? undefined,
      kind: o.kind === 'pxk' || String(o.code).startsWith('PXK') ? 'pxk' : 'pgh',
      dateStr: o.orderDate ? formatDisplayDate(new Date(o.orderDate)) : getTodayDateStr(),
      createdAt: o.createdAt ?? undefined,
      customerName: o.customer?.name ?? o.customerName ?? '',
      locationName: o.location?.name ?? o.locationName ?? '',
      locationAddress: o.location?.address ?? o.locationAddress ?? '',
      contactPerson: o.location?.receiverName ?? '',
      salesPerson: o.salesPerson ?? o.location?.salesPerson ?? '',
      shipperId: o.shipperId ? String(o.shipperId) : '',
      shipperName: o.shipperName ?? '',
      shipFeeType: o.shipFeeType === 'per_qty' ? 'per_qty' : o.shipFeeType === 'fixed' ? 'fixed' : null,
      shippingFee: Number(o.shippingFee ?? 0),
      note: o.note ?? '',
      slipImageUrl: o.slipImageUrl ?? null,
      isDeliveryApproved: o.isDeliveryApproved === true,
      totalAmount: Number(o.totalAmount ?? 0),
      items: (o.items ?? []).map((it: any) => ({
        id: String(it.id),
        sku: it.product?.code ?? it.productCode ?? '',
        name: it.product?.name ?? it.productName ?? '',
        category: it.product?.category?.name ?? '',
        unit: it.product?.unit ?? it.unit ?? '',
        quantity: Number(it.qtyOrdered ?? 0),
        returnedQty: Number(it.qtyReturned ?? 0),
        price: Number(it.unitPrice ?? 0),
        vatRate: Number(it.vatRate ?? 0),
        note: it.note ?? '',
      })),
    }));
    // Đồng bộ trạng thái đã thu công nợ (isPaid) từ MySQL xuống đúng key STORAGE_KEY_PAID_ORDERS
    try {
      const paidMap: Record<string, boolean> = {};
      for (const o of apiOrders) {
        if (o.isPaid === true) {
          paidMap[String(o.id)] = true;
          if (o.code) paidMap[String(o.code)] = true;
        }
      }
      localStorage.setItem(STORAGE_KEY_PAID_ORDERS, JSON.stringify(paidMap));
      localStorage.removeItem('vietthang_debt_paid_map_v1');
      window.dispatchEvent(new Event(PAID_ORDERS_EVENT));
    } catch {
      // ignore
    }
      persistApprovedOrdersSafely(mapped);
      localStorage.removeItem(STORAGE_KEY_EDITED_ORDERS);
      localStorage.removeItem(STORAGE_KEY_DELETED_ORDERS);
      lastOrdersSyncAt = Date.now();
      window.dispatchEvent(new CustomEvent(KITCHEN_PRODUCTION_EVENT));
    } catch (err) {
      console.error('[kitchenProductionStore] Lỗi đồng bộ đơn hàng từ Backend syncOrdersFromBackend():', err);
    } finally {
      inFlightOrdersSync = null;
    }
  })();

  inFlightOrdersSync = runPromise;
  return runPromise;
}

export function getUnifiedOrdersList(): SharedApprovedOrderRecord[] {
  try {
    const storedEdited = JSON.parse(localStorage.getItem(STORAGE_KEY_EDITED_ORDERS) || '{}');
    const newlyApproved: SharedApprovedOrderRecord[] =
      inMemoryOrdersCache ??
      JSON.parse(localStorage.getItem(STORAGE_KEY_APPROVED_ORDERS) || '[]');
    const deletedIds: string[] = JSON.parse(
      localStorage.getItem(STORAGE_KEY_DELETED_ORDERS) || '[]'
    );
    const deletedSet = new Set(deletedIds);

    const baseOrders = getInitialSharedOrders().map(
      (o) => storedEdited[o.id] || storedEdited[o.code] || o,
    );
    const combined = [
      ...newlyApproved.map((o) => {
        const item = storedEdited[o.id] || storedEdited[o.code] || o;
        return { ...item, code: (item.code || '').replace('20261110-', '') };
      }),
      ...baseOrders,
    ];

    const seen = new Set<string>();
    const deduplicated = combined.filter((o) => {
      const key = o.id || o.code;
      if (deletedSet.has(o.id) || deletedSet.has(o.code)) return false;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    const arranged = arrangeOrdersWithPXKUnderPGH(deduplicated);

    try {
      let hasDateFix = false;
      const updatedNewlyApproved = newlyApproved.map((item) => {
        if (item.kind === 'pxk' || item.code?.startsWith('PXK')) {
          const matchArranged = arranged.find((a) => a.code === item.code);
          if (matchArranged && matchArranged.dateStr && matchArranged.dateStr !== item.dateStr) {
            hasDateFix = true;
            return { ...item, dateStr: matchArranged.dateStr };
          }
        }
        return item;
      });
      if (hasDateFix) {
        localStorage.setItem(STORAGE_KEY_APPROVED_ORDERS, JSON.stringify(updatedNewlyApproved));
      }
    } catch (err) {
      console.error('[kitchenProductionStore] Lỗi cập nhật ngày PXK trong cache:', err);
    }

    return arranged;
  } catch (err) {
    console.error('[kitchenProductionStore] Lỗi đọc danh sách đơn hàng getUnifiedOrdersList():', err);
    return arrangeOrdersWithPXKUnderPGH(getInitialSharedOrders());
  }
}

export function unmarkOrderDeletedByCode(orderCode?: string): void {
  if (!orderCode) return;
  try {
    const deletedIds: string[] = JSON.parse(
      localStorage.getItem(STORAGE_KEY_DELETED_ORDERS) || '[]'
    );
    const next = deletedIds.filter((x) => x !== orderCode);
    if (next.length !== deletedIds.length) {
      localStorage.setItem(STORAGE_KEY_DELETED_ORDERS, JSON.stringify(next));
    }
  } catch (e) {
    console.error('[kitchenProductionStore] Lỗi unmarkOrderDeletedByCode:', e);
  }
}

export async function markOrderDeleted(orderId: string, orderCode?: string): Promise<void> {
  // Đẩy lệnh ẩn phiếu (is_hidden = 1) lên MySQL DB trước; lỗi thì ném ra ngoài, không xoá giả ở local
  const numId = Number(orderId);
  if (!Number.isNaN(numId) && numId > 0) {
    await httpRequest(`/orders/${numId}/hide`, {
      method: 'PATCH',
    });
  }

  try {
    const newlyApproved: SharedApprovedOrderRecord[] =
      inMemoryOrdersCache ??
      JSON.parse(localStorage.getItem(STORAGE_KEY_APPROVED_ORDERS) || '[]');
    const nextApproved = newlyApproved.filter(
      (o) => o.id !== orderId && o.code !== orderCode
    );
    localStorage.setItem(STORAGE_KEY_APPROVED_ORDERS, JSON.stringify(nextApproved));
    window.dispatchEvent(new CustomEvent(KITCHEN_PRODUCTION_EVENT));
  } catch (e) {
    console.error('[kitchenProductionStore] Lỗi cập nhật cache sau khi ẩn phiếu:', e);
  }

  if (!Number.isNaN(numId) && numId > 0) {
    await syncOrdersFromBackend(true);
  }
}

// Đồng bộ bộ lọc Ngày giữa trang Danh sách đơn hàng và trang Tổng bếp sản xuất
export interface SharedDateFilterState {
  fromIso: string;
  toIso: string;
  selectedDayTab: 'today' | 'tomorrow' | null;
}

export function getSharedDateFilter(): {
  from: Date;
  to: Date;
  selectedDayTab: 'today' | 'tomorrow' | null;
} {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY_DATE_FILTER);
    if (raw) {
      const parsed: SharedDateFilterState = JSON.parse(raw);
      const from = new Date(parsed.fromIso);
      const to = new Date(parsed.toIso);
      if (!isNaN(from.getTime()) && !isNaN(to.getTime())) {
        const fromStr = formatDisplayDate(from);
        const toStr = formatDisplayDate(to);
        const todayStr = getTodayDateStr();
        const tomorrowStr = getTomorrowDateStr();
        const computedDayTab: 'today' | 'tomorrow' | null =
          fromStr === todayStr && toStr === todayStr
            ? 'today'
            : fromStr === tomorrowStr && toStr === tomorrowStr
            ? 'tomorrow'
            : null;
        return {
          from,
          to,
          selectedDayTab: computedDayTab,
        };
      }
    }
  } catch (e) {
    console.error('[kitchenProductionStore] Lỗi đọc bộ lọc ngày getSharedDateFilter():', e);
  }

  const today = getSystemToday();
  return {
    from: new Date(today.getFullYear(), today.getMonth(), today.getDate(), 0, 0, 0),
    to: new Date(today.getFullYear(), today.getMonth(), today.getDate(), 23, 59, 59),
    selectedDayTab: 'today',
  };
}

export function saveSharedDateFilter(
  from?: Date | null,
  to?: Date | null,
  selectedDayTab?: 'today' | 'tomorrow' | null
): void {
  if (!from || !to) return;
  try {
    const payload: SharedDateFilterState = {
      fromIso: from.toISOString(),
      toIso: to.toISOString(),
      selectedDayTab: selectedDayTab ?? null,
    };
    sessionStorage.setItem(SESSION_KEY_DATE_FILTER, JSON.stringify(payload));
  } catch (e) {
    console.error('[kitchenProductionStore] Lỗi lưu bộ lọc ngày saveSharedDateFilter():', e);
  }
}

// 1. Cấu hình định mức an toàn
export function getSafetyBufferConfig(): SafetyBufferConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_BUFFER);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        defaultPercent: typeof parsed.defaultPercent === 'number' ? parsed.defaultPercent : 10,
        productOverrides: parsed.productOverrides || {},
      };
    }
  } catch (e) {
    console.error('Error reading safety buffer config:', e);
  }
  return {
    defaultPercent: 10,
    productOverrides: {},
  };
}

export function saveSafetyBufferConfig(config: SafetyBufferConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY_BUFFER, JSON.stringify(config));
    window.dispatchEvent(new CustomEvent(KITCHEN_PRODUCTION_EVENT));
  } catch (e) {
    console.error('Error saving safety buffer config:', e);
  }
}

// 2. Quản lý Tồn kho buổi sáng theo từng Mã SP (SKU)
const DEFAULT_MORNING_STOCK_MAP: Record<string, number> = {};

function getMorningStockMap(): Record<string, number> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_MORNING_STOCK);
    if (raw) {
      return { ...DEFAULT_MORNING_STOCK_MAP, ...JSON.parse(raw) };
    }
  } catch (e) {
    console.error('[kitchenProductionStore] Lỗi đọc tồn kho buổi sáng getMorningStockMap():', e);
  }
  return { ...DEFAULT_MORNING_STOCK_MAP };
}

export function updateMorningStock(itemIdOrSku: string, newStock: number): void {
  try {
    const map = getMorningStockMap();
    map[itemIdOrSku] = newStock;
    localStorage.setItem(STORAGE_KEY_MORNING_STOCK, JSON.stringify(map));
    window.dispatchEvent(new CustomEvent(KITCHEN_PRODUCTION_EVENT));
  } catch (e) {
    console.error(e);
  }
}

// Quy tắc chống cộng trùng PGH & PXK:
// - Nếu 1 phiếu PGH đã tạo phiếu PXK đi kèm: Ưu tiên lấy số lượng thực xuất trên PXK (bỏ qua PGH gốc để không bị nhân đôi, đồng thời nếu chỉ sửa PXK mà không sửa PGH thì số lượng vẫn chuẩn 100%).
// - Nếu phiếu PGH chưa có PXK: Lấy theo PGH.
export function getEffectiveOrdersForProduction<
  T extends { code: string; parentCode?: string; kind?: 'pgh' | 'pxk' }
>(ordersList: T[]): T[] {
  const pghCodesWithPXK = new Set<string>();
  ordersList.forEach((o) => {
    const isPXK = o.kind === 'pxk' || o.code.startsWith('PXK');
    if (isPXK) {
      if (o.parentCode) {
        pghCodesWithPXK.add(o.parentCode);
      } else {
        const basePGHCode = o.code.replace(/^PXK/, 'PGH').replace(/-\d+$/, '');
        pghCodesWithPXK.add(basePGHCode);
      }
    }
  });

  return ordersList.filter((o) => {
    const isPXK = o.kind === 'pxk' || o.code.startsWith('PXK');
    if (!isPXK && pghCodesWithPXK.has(o.code)) {
      // Đã có PXK con -> Lấy theo PXK con, bỏ qua PGH gốc để tránh nhân đôi
      return false;
    }
    return true;
  });
}

// Lọc danh sách đơn hàng theo ngày hoặc khoảng ngày
export function getDateFilteredOrders(
  dateFilterOrRange?: string | { from?: Date | null; to?: Date | null }
): SharedApprovedOrderRecord[] {
  const allOrders = getUnifiedOrdersList();
  if (!dateFilterOrRange || dateFilterOrRange === 'all') return allOrders;

  return allOrders.filter((o) => {
    if (typeof dateFilterOrRange === 'string') {
      return formatDisplayDate(o.dateStr) === dateFilterOrRange;
    }

    if (dateFilterOrRange.from && dateFilterOrRange.to) {
      const ordDate = parseOrderDate(o.dateStr);
      if (ordDate) {
        const fromDate = new Date(dateFilterOrRange.from);
        fromDate.setHours(0, 0, 0, 0);
        const toDate = new Date(dateFilterOrRange.to);
        toDate.setHours(23, 59, 59, 999);
        if (ordDate < fromDate || ordDate > toDate) {
          return false;
        }
      }
    }
    return true;
  });
}

// 3. Tính toán trực tiếp danh sách sản xuất bếp từ chính danh sách đơn hàng thực tế đi giao!
// Đảm bảo Tổng Đơn Cần Giao trên trang Bếp khớp 100% với popup Xem Tổng Đơn Hàng!
export function getKitchenProductionList(
  dateFilterOrRange?: string | { from?: Date | null; to?: Date | null }
): KitchenProductionItem[] {
  const masterProducts = readMasterList<MasterProduct>(MASTER_KEYS.products);
  const quotaBySku = new Map<string, number>();
  const quotaByName = new Map<string, number>();
  const dbStockBySku = new Map<string, number>();
  const dbStockByName = new Map<string, number>();
  masterProducts.forEach((p) => {
    const q = Math.max(0, Number(p.productionQuota ?? 0));
    const st = Number(p.currentStock ?? 0);
    if (p.code) {
      const key = p.code.trim().toLowerCase();
      quotaBySku.set(key, q);
      dbStockBySku.set(key, st);
    }
    if (p.name) {
      const key = p.name.trim().toLowerCase();
      quotaByName.set(key, q);
      dbStockByName.set(key, st);
    }
  });

  // Lọc đơn hàng theo khoảng ngày hoặc chuỗi ngày (giống hệt DeliverySlipListPage)
  const dateFilteredOrders = getDateFilteredOrders(dateFilterOrRange);

  // Áp dụng quy tắc ưu tiên PXK (chống cộng trùng PGH + PXK)
  const matchingOrders = getEffectiveOrdersForProduction(dateFilteredOrders);

  // Gom nhóm sản phẩm giống hệt 100% logic của kitchenSummary trong DeliverySlipListPage
  const productMap = new Map<
    string,
    {
      sku: string;
      name: string;
      category: string;
      unit: string;
      orderDeliveryQty: number;
      sourceOrders: ProductionSourceOrder[];
      dateStr: string;
    }
  >();

  const displayDateStr =
    typeof dateFilterOrRange === 'string' && dateFilterOrRange !== 'all'
      ? dateFilterOrRange
      : typeof dateFilterOrRange === 'object' && dateFilterOrRange?.from
      ? formatDisplayDate(dateFilterOrRange.from)
      : getTodayDateStr();

  matchingOrders.forEach((order) => {
    order.items.forEach((it) => {
      const key = it.sku || it.name;
      // Bếp vẫn phải nấu đủ tổng SL giao đi (bao gồm cả chai bù đổi date 1-1)
      const effectiveQty = Math.max(0, Number(it.quantity) || 0);
      if (effectiveQty <= 0) return;

      if (!productMap.has(key)) {
        productMap.set(key, {
          sku: it.sku,
          name: it.name,
          category: it.category || 'SẢN XUẤT CHUNG',
          unit: it.unit,
          orderDeliveryQty: effectiveQty,
          sourceOrders: [
            {
              orderCode: order.code,
              customerName: order.customerName,
              locationName: order.locationName,
              locationAddress: order.locationAddress,
              contactPerson: order.contactPerson,
              shipperName: order.shipperName,
              dateStr: order.dateStr,
              note: order.note,
              kind: order.kind,
              qty: effectiveQty,
            },
          ],
          dateStr: displayDateStr,
        });
      } else {
        const existing = productMap.get(key)!;
        existing.orderDeliveryQty += effectiveQty;
        existing.sourceOrders.push({
          orderCode: order.code,
          customerName: order.customerName,
          locationName: order.locationName,
          locationAddress: order.locationAddress,
          contactPerson: order.contactPerson,
          shipperName: order.shipperName,
          dateStr: order.dateStr,
          note: order.note,
          kind: order.kind,
          qty: effectiveQty,
        });
      }
    });
  });

  // Sắp xếp giảm dần theo số lượng đơn cần giao (giống hệt popup Xem Tổng Đơn Hàng)
  const sortedEntries = Array.from(productMap.values()).sort(
    (a, b) => b.orderDeliveryQty - a.orderDeliveryQty
  );

  return sortedEntries.map((entry) => {
    const sku = entry.sku;
    const skuLower = (sku || '').trim().toLowerCase();
    const nameLower = (entry.name || '').trim().toLowerCase();
    const morningStock =
      dbStockBySku.get(skuLower) ??
      dbStockByName.get(nameLower) ??
      getMorningStockMap()[sku] ??
      0;
    const isStockNegative = morningStock < 0;

    // Nguyên tắc 1: Đưa tồn âm về 0 khi tính mẻ nấu
    const effectiveStock = Math.max(0, morningStock);
    const shortageQty = Math.max(0, entry.orderDeliveryQty - effectiveStock);

    // Định mức sản xuất lấy trực tiếp từ danh mục sản phẩm
    const productionQuota =
      quotaBySku.get((sku || '').trim().toLowerCase()) ??
      quotaByName.get((entry.name || '').trim().toLowerCase()) ??
      0;
    const totalPlanQty = shortageQty + productionQuota;

    return {
      id: sku, // Dùng trực tiếp SKU làm ID để updateMorningStock(item.id) luôn khớp
      sku,
      name: entry.name,
      category: entry.category,
      unit: entry.unit,
      orderDeliveryQty: entry.orderDeliveryQty,
      morningStock,
      isStockNegative,
      effectiveStock,
      shortageQty,
      neededQty: shortageQty,
      productionQuota,
      safetyBufferPercent: 0,
      safetyBufferQty: productionQuota,
      totalPlanQty,
      status: totalPlanQty === 0 ? 'done' : 'pending',
      sourceOrders: entry.sourceOrders,
      dateStr: entry.dateStr,
      note: `${entry.sourceOrders.length} đơn hàng`,
    };
  });
}

// Giữ hàm này để tương thích khi tạo đơn mới (thông báo sự kiện cập nhật cho Bếp)
export function addOrderToKitchenProduction(_order: PendingOrderForApproval): {
  added: boolean;
  addedItemCount: number;
  totalQtyAdded: number;
} {
  window.dispatchEvent(new CustomEvent(KITCHEN_PRODUCTION_EVENT));
  return {
    added: true,
    addedItemCount: _order.items?.length || 0,
    totalQtyAdded: 0,
  };
}

export const STORAGE_KEY_PAID_ORDERS = 'vietthang_revenue_paid_order_ids_v1';
export const PAID_ORDERS_EVENT = 'vt-paid-orders-changed';

export interface OrderMoneyTotals {
  beforeVat: number;
  vat: number;
  afterVat: number;
}

/**
 * Tính tiền trước VAT, thuế VAT và tổng sau VAT từ danh sách món của đơn hàng
 */
export function calcOrderTotals(order: {
  totalAmount?: number;
  items?: Array<{
    quantity?: number;
    returnedQty?: number;
    price?: number;
    vatRate?: number;
  }>;
}): OrderMoneyTotals {
  if (!order.items || order.items.length === 0) {
    const total = Number(order.totalAmount) || 0;
    return { beforeVat: total, vat: 0, afterVat: total };
  }
  let beforeVat = 0;
  let vat = 0;
  order.items.forEach((it) => {
    const netQty = (Number(it.quantity) || 0) - (Number(it.returnedQty) || 0);
    const lineBefore = netQty * (Number(it.price) || 0);
    const lineVat = Math.round((lineBefore * (Number(it.vatRate) || 0)) / 100);
    beforeVat += lineBefore;
    vat += lineVat;
  });
  return {
    beforeVat,
    vat,
    afterVat: beforeVat + vat,
  };
}

export function readPaidOrdersMap(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PAID_ORDERS);
    return raw ? JSON.parse(raw) : {};
  } catch (err) {
    console.error('[kitchenProductionStore] Lỗi đọc trạng thái thu tiền từ cache:', err);
    return {};
  }
}

export function savePaidOrdersMap(next: Record<string, boolean>): void {
  try {
    localStorage.setItem(STORAGE_KEY_PAID_ORDERS, JSON.stringify(next));
    window.dispatchEvent(new Event(PAID_ORDERS_EVENT));
  } catch (err) {
    console.error('[kitchenProductionStore] Lỗi lưu trạng thái thu tiền vào cache:', err);
  }
}

/**
 * Tìm tất cả ID & mã phiếu liên quan giữa PGH cha và các PXK con để đồng bộ thu tiền 2 chiều
 */
export function getRelatedOrderKeys(
  allOrders: SharedApprovedOrderRecord[],
  targetIdOrCode: string,
): string[] {
  const keys = new Set<string>([targetIdOrCode]);
  const target = allOrders.find(
    (o) => o.id === targetIdOrCode || o.code === targetIdOrCode,
  );
  if (!target) return Array.from(keys);

  keys.add(target.id);
  keys.add(target.code);

  const pghCode =
    target.kind === 'pxk' || target.code.startsWith('PXK')
      ? target.parentCode ||
        target.code.replace(/^PXK/, 'PGH').replace(/-\d+$/, '')
      : target.code;

  keys.add(pghCode);
  allOrders.forEach((o) => {
    const oIsPxk = o.kind === 'pxk' || o.code.startsWith('PXK');
    const oPghCode = oIsPxk
      ? o.parentCode || o.code.replace(/^PXK/, 'PGH').replace(/-\d+$/, '')
      : o.code;
    if (o.code === pghCode || oPghCode === pghCode) {
      keys.add(o.id);
      keys.add(o.code);
    }
  });

  return Array.from(keys);
}

export function isOrderPaidSynced(
  allOrders: SharedApprovedOrderRecord[],
  paidOrderIds: Record<string, boolean>,
  ord: SharedApprovedOrderRecord,
): boolean {
  return getRelatedOrderKeys(allOrders, ord.id).some((k) => !!paidOrderIds[k]);
}

export function updateProductionItemStatus(
  _itemId: string,
  _newStatus: 'pending' | 'cooking' | 'done'
): void {
  window.dispatchEvent(new CustomEvent(KITCHEN_PRODUCTION_EVENT));
}
