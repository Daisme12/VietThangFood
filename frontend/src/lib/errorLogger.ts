import { getApiBaseUrl } from './httpClient';

export interface CapturedRuntimeLog {
  time: string;
  source: 'api' | 'runtime' | 'console' | 'promise';
  message: string;
  detail?: string;
}

export interface AdminErrorReport {
  id: string;
  createdAt: string;
  userNote: string;
  userName: string;
  route: string;
  userAgent: string;
  logs: CapturedRuntimeLog[];
  status: 'open' | 'resolved';
  resolvedAt?: string;
}

const BUFFER_KEY = 'vt_runtime_error_buffer_v1';
const UNREAD_KEY = 'vt_runtime_error_unread_v1';
const LOCAL_REPORTS_KEY = 'vt_admin_error_reports_local_v1';
export const ERROR_LOG_UPDATED_EVENT = 'vt-error-log-updated';

let initialized = false;

export function getRecentErrorLogs(): CapturedRuntimeLog[] {
  try {
    const raw = localStorage.getItem(BUFFER_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function getUnreadErrorCount(): number {
  try {
    const val = Number(localStorage.getItem(UNREAD_KEY) || '0');
    return Number.isNaN(val) ? 0 : val;
  } catch {
    return 0;
  }
}

let notifyTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleErrorLogUpdatedEvent(): void {
  if (typeof window === 'undefined') return;
  if (notifyTimer) return;
  notifyTimer = setTimeout(() => {
    notifyTimer = null;
    window.dispatchEvent(new CustomEvent(ERROR_LOG_UPDATED_EVENT));
  }, 0);
}

export function markErrorsRead(): void {
  try {
    localStorage.setItem(UNREAD_KEY, '0');
    scheduleErrorLogUpdatedEvent();
  } catch {
    // ignore
  }
}

export function clearRecentErrorLogs(): void {
  try {
    localStorage.setItem(BUFFER_KEY, '[]');
    localStorage.setItem(UNREAD_KEY, '0');
    scheduleErrorLogUpdatedEvent();
  } catch {
    // ignore
  }
}

export function captureErrorLog(
  source: CapturedRuntimeLog['source'],
  message: string,
  detail?: string,
): void {
  try {
    const cleanMsg = String(message || 'Lỗi không xác định').slice(0, 600);
    const cleanDetail = detail ? String(detail) : '';
    // Bỏ qua lỗi từ tiện ích mở rộng trình duyệt (Chrome/Safari/Firefox Extension) không phải lỗi hệ thống
    if (
      cleanMsg.includes('chrome-extension://') ||
      cleanDetail.includes('chrome-extension://') ||
      cleanDetail.includes('moz-extension://') ||
      cleanDetail.includes('safari-extension://') ||
      cleanDetail.includes('safari-web-extension://')
    ) {
      return;
    }
    // Bỏ qua lỗi tạm thời của Vite Hot Reload (HMR) khi thêm/bớt React Hook lúc đang sửa code
    if (
      cleanMsg.includes('Should have a queue') ||
      cleanMsg.includes('change in the order of Hooks') ||
      cleanMsg.includes('Cannot update a component')
    ) {
      return;
    }

    const current = getRecentErrorLogs();
    const latest = current[0];
    // Chống ghi lặp nhiều dòng giống hệt nhau trong cùng vài giây
    if (
      latest &&
      latest.source === source &&
      latest.message === cleanMsg &&
      Date.now() - new Date(latest.time).getTime() < 3000
    ) {
      return;
    }

    const entry: CapturedRuntimeLog = {
      time: new Date().toISOString(),
      source,
      message: cleanMsg,
      ...(detail ? { detail: String(detail).slice(0, 1200) } : {}),
    };
    const next = [entry, ...current].slice(0, 30);
    localStorage.setItem(BUFFER_KEY, JSON.stringify(next));
    localStorage.setItem(UNREAD_KEY, String(getUnreadErrorCount() + 1));
    scheduleErrorLogUpdatedEvent();
  } catch {
    // ignore storage quota errors
  }
}

export function initGlobalErrorLogger(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  window.addEventListener('error', (event) => {
    captureErrorLog(
      'runtime',
      event.message || 'Lỗi JavaScript trên trình duyệt',
      event.error?.stack || `${event.filename || ''}:${event.lineno || ''}`,
    );
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    const msg =
      reason instanceof Error
        ? reason.message
        : typeof reason === 'string'
          ? reason
          : 'Lỗi Promise chưa được xử lý';
    captureErrorLog(
      'promise',
      msg,
      reason instanceof Error ? reason.stack : undefined,
    );
  });

  const origConsoleError = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    origConsoleError(...args);
    try {
      const formatted = args
        .map((a) => {
          if (a instanceof Error) return `${a.message}${a.stack ? `\n${a.stack}` : ''}`;
          if (typeof a === 'object' && a !== null) {
            try {
              return JSON.stringify(a);
            } catch {
              return String(a);
            }
          }
          return String(a);
        })
        .join(' ');
      // Tránh ghi lặp nếu chính httpClient đã gọi captureErrorLog
      if (!formatted.includes('/settings/error-logs')) {
        captureErrorLog('console', formatted.slice(0, 500));
      }
    } catch {
      // ignore
    }
  };
}

function readLocalReports(): AdminErrorReport[] {
  try {
    const raw = localStorage.getItem(LOCAL_REPORTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalReports(reports: AdminErrorReport[]): void {
  try {
    localStorage.setItem(LOCAL_REPORTS_KEY, JSON.stringify(reports.slice(0, 100)));
  } catch {
    // ignore
  }
}

export async function submitErrorReportToAdmin(params: {
  userNote: string;
  userName: string;
  route: string;
}): Promise<AdminErrorReport> {
  const logsSnapshot = getRecentErrorLogs();
  const payload = {
    userNote: params.userNote.trim(),
    userName: params.userName,
    route: params.route,
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
    logs: logsSnapshot,
  };

  try {
    const res = await fetch(`${getApiBaseUrl()}/settings/error-logs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (res.ok && json?.success && json?.data) {
      const saved = json.data as AdminErrorReport;
      writeLocalReports([saved, ...readLocalReports()]);
      markErrorsRead();
      return saved;
    }
  } catch {
    // Fallback lưu local nếu mất kết nối backend
  }

  const localEntry: AdminErrorReport = {
    id: `err_local_${Date.now().toString(36)}`,
    createdAt: new Date().toISOString(),
    ...payload,
    status: 'open',
  };
  writeLocalReports([localEntry, ...readLocalReports()]);
  markErrorsRead();
  return localEntry;
}

export async function fetchAdminErrorLogs(): Promise<AdminErrorReport[]> {
  try {
    const res = await fetch(`${getApiBaseUrl()}/settings/error-logs`);
    const json = await res.json();
    if (res.ok && json?.success && Array.isArray(json?.data)) {
      const serverList = json.data as AdminErrorReport[];
      // Giữ lại các báo lỗi chỉ lưu local (gửi lúc Backend lỗi/mất mạng) để không bị ghi đè mất
      const serverIds = new Set(serverList.map((r) => r.id));
      const localOnly = readLocalReports().filter(
        (r) => r.id.startsWith('err_local_') && !serverIds.has(r.id),
      );
      const merged = [...localOnly, ...serverList].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );
      writeLocalReports(merged);
      return merged;
    }
  } catch {
    // fallback local
  }
  return readLocalReports();
}

export async function resolveAdminErrorLog(id: string): Promise<void> {
  const updatedLocal = readLocalReports().map((r) =>
    r.id === id ? { ...r, status: 'resolved' as const, resolvedAt: new Date().toISOString() } : r,
  );
  writeLocalReports(updatedLocal);
  try {
    await fetch(`${getApiBaseUrl()}/settings/error-logs/${encodeURIComponent(id)}/resolve`, {
      method: 'PATCH',
    });
  } catch {
    // ignore
  }
}

export async function clearAdminErrorLogs(): Promise<void> {
  writeLocalReports([]);
  try {
    await fetch(`${getApiBaseUrl()}/settings/error-logs`, {
      method: 'DELETE',
    });
  } catch {
    // ignore
  }
}
