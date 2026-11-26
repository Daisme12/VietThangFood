import { StandardApiEnvelope } from '../types/common.types';
import { mockErpStore } from './mockStore';
import { captureErrorLog } from './errorLogger';
import {
  CreatePurchaseReceiptPayload,
  RecordWasteLossPayload,
  SubmitDailyStocktakePayload,
} from '../features/inventory/types/inventory.types';
import { RevenueDimension } from '../features/reports/types/reports.types';

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? '/api/v1';

export const NETWORK_LOADING_EVENT = 'vt-network-loading';

const CLIENT_ID_KEY = 'vt_realtime_client_id';
let memoryClientId = '';

export function getApiBaseUrl(): string {
  return API_BASE_URL;
}

export function getRealtimeClientId(): string {
  if (memoryClientId) return memoryClientId;
  try {
    const existing = sessionStorage.getItem(CLIENT_ID_KEY);
    if (existing) {
      memoryClientId = existing;
      return existing;
    }
    const created = `cli_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    sessionStorage.setItem(CLIENT_ID_KEY, created);
    memoryClientId = created;
    return created;
  } catch {
    memoryClientId = `cli_${Date.now().toString(36)}`;
    return memoryClientId;
  }
}

let activeNetworkRequests = 0;

function notifyNetworkLoading(delta: 1 | -1) {
  activeNetworkRequests = Math.max(0, activeNetworkRequests + delta);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(NETWORK_LOADING_EVENT, {
        detail: {
          isLoading: activeNetworkRequests > 0,
          count: activeNetworkRequests,
        },
      }),
    );
  }
}

function resolveMockFallback<T>(endpoint: string, options?: RequestInit): T {
  const method = (options?.method ?? 'GET').toUpperCase();
  const bodyObj =
    typeof options?.body === 'string'
      ? (JSON.parse(options.body) as Record<string, unknown>)
      : undefined;

  if (endpoint.startsWith('/inventory/catalogs')) {
    return mockErpStore.getCatalogs() as unknown as T;
  }
  if (endpoint.startsWith('/inventory/overview')) {
    return mockErpStore.getOverview() as unknown as T;
  }
  if (endpoint.startsWith('/inventory/purchases')) {
    if (method === 'POST' && bodyObj) {
      return mockErpStore.createPurchase(
        bodyObj as unknown as CreatePurchaseReceiptPayload,
      ) as unknown as T;
    }
    if (method === 'PUT' && bodyObj) {
      const url = new URL(`http://localhost${endpoint}`);
      const code = url.searchParams.get('code') || (bodyObj as any).receiptCode;
      return mockErpStore.updatePurchase(
        code,
        bodyObj as unknown as CreatePurchaseReceiptPayload,
      ) as unknown as T;
    }
    if (method === 'DELETE') {
      const url = new URL(`http://localhost${endpoint}`);
      const code = url.searchParams.get('code');
      return mockErpStore.deletePurchase(code || '') as unknown as T;
    }
    return mockErpStore.getPurchases() as unknown as T;
  }
  if (endpoint.startsWith('/inventory/stocktake-sheet')) {
    return mockErpStore.getStocktakeSheet() as unknown as T;
  }
  if (endpoint.startsWith('/inventory/stocktake') && method === 'POST' && bodyObj) {
    return mockErpStore.submitStocktake(
      bodyObj as unknown as SubmitDailyStocktakePayload,
    ) as unknown as T;
  }
  if (endpoint.startsWith('/inventory/daily-production') && method === 'POST' && bodyObj) {
    return (mockErpStore as any).submitDailyProduction(
      bodyObj as any,
    ) as unknown as T;
  }
  if (endpoint.startsWith('/inventory/waste-loss')) {
    if (method === 'POST' && bodyObj) {
      return mockErpStore.recordWasteLoss(
        bodyObj as unknown as RecordWasteLossPayload,
      ) as unknown as T;
    }
    return mockErpStore.getWasteLossHistory() as unknown as T;
  }
  if (endpoint.startsWith('/inventory/report')) {
    return mockErpStore.getInventoryReport() as unknown as T;
  }
  if (endpoint.startsWith('/reports/catalogs')) {
    return mockErpStore.getReportCatalogs() as unknown as T;
  }
  if (endpoint.startsWith('/reports/revenue')) {
    const url = new URL(`http://localhost${endpoint}`);
    const dim = (url.searchParams.get('dimension') ??
      'customer') as RevenueDimension;
    return mockErpStore.getRevenueReport(dim) as unknown as T;
  }
  if (
    endpoint.startsWith('/reports/customer-debts') ||
    endpoint.startsWith('/reports/debts')
  ) {
    const url = new URL(`http://localhost${endpoint}`);
    const groupBy = (url.searchParams.get('groupBy') ?? 'location') as
      | 'customer'
      | 'location';
    return mockErpStore.getCustomerDebtReport(groupBy) as unknown as T;
  }

  if (endpoint.startsWith('/customers/region-prices')) {
    try {
      const raw = localStorage.getItem('vt_master_region_prices_v2');
      return (raw ? JSON.parse(raw) : []) as unknown as T;
    } catch {
      return [] as unknown as T;
    }
  }

  throw new Error(`Endpoint không khả dụng: ${endpoint}`);
}

export async function httpRequest<T>(
  endpoint: string,
  options?: RequestInit,
): Promise<T> {
  const token = localStorage.getItem('vtf_access_token');
  const headers: HeadersInit = {
    'Content-Type': 'application/json',
    'X-Client-Id': getRealtimeClientId(),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options?.headers ?? {}),
  };

  notifyNetworkLoading(1);
  try {
    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...options,
      headers,
    });

    const payload = (await response.json()) as StandardApiEnvelope<T>;

    if (!response.ok || !payload.success) {
      const serverErr = new Error(
        payload.message || `Lỗi kết nối máy chủ (HTTP ${response.status})`,
      ) as Error & { status?: number };
      serverErr.status = response.status;
      throw serverErr;
    }

    return payload.data;
  } catch (err: any) {
    const method = (options?.method ?? 'GET').toUpperCase();
    console.error(`[httpClient] Lỗi gọi API ${method} ${API_BASE_URL}${endpoint}:`, err);
    if (!endpoint.includes('/settings/error-logs')) {
      captureErrorLog(
        'api',
        `${method} ${endpoint}: ${err?.message || 'Lỗi kết nối'}`,
      );
    }
    // Nếu máy chủ trả về lỗi nghiệp vụ / dữ liệu (400, 401, 403, 409, 422) thì trả thẳng thông báo lỗi từ Backend, không gọi mockFallback
    if (err?.status && err.status >= 400 && err.status < 500 && err.status !== 404) {
      throw err;
    }
    // API xác thực không có dữ liệu giả lập -> trả thẳng lỗi thật để người dùng biết
    if (endpoint.startsWith('/auth/')) {
      if (!err?.status) {
        throw new Error('Không kết nối được máy chủ Backend');
      }
      throw err;
    }
    // Mọi thao tác ghi dữ liệu (POST/PUT/PATCH/DELETE) bắt buộc báo lỗi khi không đẩy được lên DB, không lưu tạm giả lập
    if (method !== 'GET') {
      if (!err?.status) {
        throw new Error(
          'Không kết nối được máy chủ cơ sở dữ liệu. Dữ liệu CHƯA được lưu!',
        );
      }
      throw err;
    }
    return resolveMockFallback<T>(endpoint, options);
  } finally {
    notifyNetworkLoading(-1);
  }
}
