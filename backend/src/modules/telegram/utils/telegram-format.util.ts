export interface ParsedDateTarget {
  isoDate: string; // YYYY-MM-DD (ngày bắt đầu)
  fromIso: string; // YYYY-MM-DD
  toIso: string; // YYYY-MM-DD
  displayDate: string; // DD/MM/YYYY hoặc DD/MM/YYYY - DD/MM/YYYY
  planDateKey: string; // DD/MM/YYYY hoặc DD/MM/YYYY_DD/MM/YYYY
  label: string;
  isRange: boolean;
  hasExplicitRange: boolean;
}

export function getVnNow(): Date {
  return new Date(Date.now() + 7 * 60 * 60 * 1000);
}

export function getVnTodayIso(): string {
  const vnNow = getVnNow();
  const y = vnNow.getUTCFullYear();
  const m = String(vnNow.getUTCMonth() + 1).padStart(2, '0');
  const d = String(vnNow.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatUtcIso(d: Date): string {
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function formatUtcDisplay(d: Date): string {
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy}`;
}

export function parseTargetDate(text: string): ParsedDateTarget {
  const lower = text.toLowerCase();
  const vnNow = getVnNow();
  const curY = vnNow.getUTCFullYear();
  const curM = vnNow.getUTCMonth();
  const curD = vnNow.getUTCDate();
  const todayUtc = new Date(Date.UTC(curY, curM, curD));

  let fromUtc = new Date(todayUtc.getTime());
  let toUtc = new Date(todayUtc.getTime());
  let label = 'HÔM NAY';
  let hasExplicitRange = false;

  // 1. Khoảng 2 ngày cụ thể: VD "01/11/2026 - 30/11/2026", "23/11 đến 29/11", "từ 01/11 tới 15/11"
  const allDates = Array.from(
    text.matchAll(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/g),
  );
  if (allDates.length >= 2) {
    const parsePart = (m: RegExpMatchArray) => {
      const dd = Number(m[1]);
      const mm = Number(m[2]);
      let yyyy = m[3] ? Number(m[3]) : curY;
      if (yyyy < 100) yyyy += 2000;
      if (dd >= 1 && dd <= 31 && mm >= 1 && mm <= 12) {
        return new Date(Date.UTC(yyyy, mm - 1, dd));
      }
      return null;
    };
    const d1 = parsePart(allDates[0]);
    const d2 = parsePart(allDates[1]);
    if (d1 && d2) {
      fromUtc = d1 <= d2 ? d1 : d2;
      toUtc = d1 <= d2 ? d2 : d1;
      label = 'KHOẢNG';
      hasExplicitRange = true;
    }
  } else if (allDates.length === 1) {
    const m = allDates[0];
    const dd = Number(m[1]);
    const mm = Number(m[2]);
    let yyyy = m[3] ? Number(m[3]) : curY;
    if (yyyy < 100) yyyy += 2000;
    if (dd >= 1 && dd <= 31 && mm >= 1 && mm <= 12) {
      fromUtc = new Date(Date.UTC(yyyy, mm - 1, dd));
      toUtc = new Date(fromUtc.getTime());
      label = 'NGÀY';
      hasExplicitRange = true;
    }
  } else if (lower.includes('tuần này') || lower.includes('tuan nay')) {
    const dayOfWeek = todayUtc.getUTCDay(); // 0=CN, 1=T2..6=T7
    const diffToMon = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    fromUtc = new Date(Date.UTC(curY, curM, curD + diffToMon));
    toUtc = new Date(Date.UTC(curY, curM, curD + diffToMon + 6));
    label = 'TUẦN NÀY';
    hasExplicitRange = true;
  } else if (lower.includes('tuần trước') || lower.includes('tuan truoc')) {
    const dayOfWeek = todayUtc.getUTCDay();
    const diffToMon = (dayOfWeek === 0 ? -6 : 1 - dayOfWeek) - 7;
    fromUtc = new Date(Date.UTC(curY, curM, curD + diffToMon));
    toUtc = new Date(Date.UTC(curY, curM, curD + diffToMon + 6));
    label = 'TUẦN TRƯỚC';
    hasExplicitRange = true;
  } else if (
    lower.includes('tuần tới') ||
    lower.includes('tuan toi') ||
    lower.includes('tuần sau') ||
    lower.includes('tuan sau')
  ) {
    const dayOfWeek = todayUtc.getUTCDay();
    const diffToMon = (dayOfWeek === 0 ? -6 : 1 - dayOfWeek) + 7;
    fromUtc = new Date(Date.UTC(curY, curM, curD + diffToMon));
    toUtc = new Date(Date.UTC(curY, curM, curD + diffToMon + 6));
    label = 'TUẦN TỚI';
    hasExplicitRange = true;
  } else if (lower.includes('tháng này') || lower.includes('thang nay')) {
    fromUtc = new Date(Date.UTC(curY, curM, 1));
    toUtc = new Date(Date.UTC(curY, curM + 1, 0));
    label = `THÁNG ${String(curM + 1).padStart(2, '0')}/${curY}`;
    hasExplicitRange = true;
  } else if (lower.includes('tháng trước') || lower.includes('thang truoc')) {
    fromUtc = new Date(Date.UTC(curY, curM - 1, 1));
    toUtc = new Date(Date.UTC(curY, curM, 0));
    label = `THÁNG ${String(fromUtc.getUTCMonth() + 1).padStart(2, '0')}/${fromUtc.getUTCFullYear()}`;
    hasExplicitRange = true;
  } else if (/(?:tháng|thang)\s*(\d{1,2})(?:[/-](\d{2,4}))?/.test(lower)) {
    const mMatch = lower.match(/(?:tháng|thang)\s*(\d{1,2})(?:[/-](\d{2,4}))?/);
    if (mMatch) {
      const mm = Number(mMatch[1]);
      let yyyy = mMatch[2] ? Number(mMatch[2]) : curY;
      if (yyyy < 100) yyyy += 2000;
      if (mm >= 1 && mm <= 12) {
        fromUtc = new Date(Date.UTC(yyyy, mm - 1, 1));
        toUtc = new Date(Date.UTC(yyyy, mm, 0));
        label = `THÁNG ${String(mm).padStart(2, '0')}/${yyyy}`;
        hasExplicitRange = true;
      }
    }
  } else if (lower.includes('ngày mai') || lower.includes('ngay mai') || /\bmai\b/.test(lower)) {
    fromUtc = new Date(Date.UTC(curY, curM, curD + 1));
    toUtc = new Date(fromUtc.getTime());
    label = 'NGÀY MAI';
    hasExplicitRange = true;
  } else if (lower.includes('hôm qua') || lower.includes('hom qua')) {
    fromUtc = new Date(Date.UTC(curY, curM, curD - 1));
    toUtc = new Date(fromUtc.getTime());
    label = 'HÔM QUA';
    hasExplicitRange = true;
  }

  const fromIso = formatUtcIso(fromUtc);
  const toIso = formatUtcIso(toUtc);
  const fromDisplay = formatUtcDisplay(fromUtc);
  const toDisplay = formatUtcDisplay(toUtc);
  const isRange = fromIso !== toIso;

  return {
    isoDate: fromIso,
    fromIso,
    toIso,
    displayDate: isRange ? `${fromDisplay} - ${toDisplay}` : fromDisplay,
    planDateKey: isRange ? `${fromDisplay}_${toDisplay}` : fromDisplay,
    label,
    isRange,
    hasExplicitRange,
  };
}

export function formatVnd(amount: number): string {
  return `${Math.round(amount).toLocaleString('vi-VN')} đ`;
}

export function escapeHtml(str: string): string {
  return (str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function formatAgentReplyHtml(rawText: string): string {
  // Escape toàn bộ HTML lạ để tránh lỗi parse_mode HTML, sau đó giữ lại các thẻ hợp lệ của Telegram + chuyển markdown **bold** / `code`
  const escaped = escapeHtml(rawText.trim());
  return escaped
    .replace(/&lt;(\/?(?:b|i|u|code))&gt;/gi, '<$1>')
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
}

/**
 * Bộ lưu trữ bản nháp tạm trong bộ nhớ có tự động dọn TTL và khoá chống bấm duyệt 2 lần.
 */
export class TtlDraftStore<T> {
  private readonly store = new Map<string, { data: T; createdAt: number }>();
  private readonly locks = new Set<string>();

  constructor(private readonly ttlMs: number) {}

  prune(): void {
    const now = Date.now();
    for (const [key, entry] of this.store.entries()) {
      if (now - entry.createdAt > this.ttlMs) {
        this.store.delete(key);
      }
    }
  }

  create(prefix: string, data: T): string {
    this.prune();
    const now = Date.now();
    const id = `${prefix}${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    this.store.set(id, { data, createdAt: now });
    return id;
  }

  get(id: string): T | undefined {
    const entry = this.store.get(id);
    if (!entry) return undefined;
    if (Date.now() - entry.createdAt > this.ttlMs) {
      this.store.delete(id);
      return undefined;
    }
    return entry.data;
  }

  delete(id: string): boolean {
    return this.store.delete(id);
  }

  isLocked(id: string): boolean {
    return this.locks.has(id);
  }

  lock(id: string): void {
    this.locks.add(id);
  }

  unlock(id: string): void {
    this.locks.delete(id);
  }
}
