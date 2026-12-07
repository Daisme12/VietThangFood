import { useEffect, useState } from 'react';
import { httpRequest } from './httpClient';

export interface SalesPersonItem {
  id: string;
  name: string;
  phone: string;
}

export const SALES_PEOPLE_SETTING_KEY = 'vietthang_sales_people_v1';
export const UNASSIGNED_SALES_PERSON_VALUE = '__unassigned__';
const EVENT_NAME = 'sales_people_updated';

export function formatSalesPersonLabel(item: Pick<SalesPersonItem, 'name' | 'phone'>): string {
  const name = (item.name || '').trim();
  const phone = (item.phone || '').trim();
  if (!name && !phone) return '';
  return phone ? `${name} - ${phone}` : name;
}

export function parseSalesPersonLabel(raw: string): { name: string; phone: string } {
  const cleaned = (raw || '').trim();
  if (!cleaned) return { name: '', phone: '' };
  const parts = cleaned.split(/\s+[-–—]\s+/);
  if (parts.length >= 2) {
    return {
      name: parts.slice(0, -1).join(' - ').trim(),
      phone: parts[parts.length - 1].trim(),
    };
  }
  return { name: cleaned, phone: '' };
}

function normalizeList(raw: unknown): SalesPersonItem[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: SalesPersonItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const name = String((item as any).name ?? '').trim();
    const phone = String((item as any).phone ?? '').trim();
    if (!name) continue;
    const key = formatSalesPersonLabel({ name, phone }).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: String((item as any).id || `sp_${Date.now()}_${out.length}`),
      name,
      phone,
    });
  }
  return out;
}

export function getSalesPeople(): SalesPersonItem[] {
  try {
    const raw = localStorage.getItem(SALES_PEOPLE_SETTING_KEY);
    if (raw) return normalizeList(JSON.parse(raw));
  } catch {
    // ignore
  }
  return [];
}

let inFlightSync: Promise<SalesPersonItem[]> | null = null;
let lastSyncAt = 0;

export async function syncSalesPeopleFromBackend(force = false): Promise<SalesPersonItem[]> {
  if (!force && inFlightSync) return inFlightSync;
  if (!force && Date.now() - lastSyncAt < 30_000) return getSalesPeople();

  inFlightSync = (async () => {
    try {
      const data = await httpRequest<{ values?: Record<string, string> }>('/settings');
      const raw = data?.values?.[SALES_PEOPLE_SETTING_KEY];
      if (raw) {
        const parsed = normalizeList(JSON.parse(raw));
        localStorage.setItem(SALES_PEOPLE_SETTING_KEY, JSON.stringify(parsed));
        lastSyncAt = Date.now();
        window.dispatchEvent(new Event(EVENT_NAME));
        return parsed;
      }
      lastSyncAt = Date.now();
    } catch {
      // fallback local
    } finally {
      inFlightSync = null;
    }
    return getSalesPeople();
  })();

  return inFlightSync;
}

export async function saveSalesPeople(list: SalesPersonItem[]): Promise<SalesPersonItem[]> {
  const normalized = normalizeList(list);
  localStorage.setItem(SALES_PEOPLE_SETTING_KEY, JSON.stringify(normalized));
  lastSyncAt = Date.now();
  window.dispatchEvent(new Event(EVENT_NAME));
  await httpRequest('/settings', {
    method: 'PUT',
    body: JSON.stringify({
      settings: [
        {
          settingKey: SALES_PEOPLE_SETTING_KEY,
          settingValue: JSON.stringify(normalized),
        },
      ],
    }),
  });
  return normalized;
}

export function useSalesPeople() {
  const [list, setList] = useState<SalesPersonItem[]>(() => getSalesPeople());

  useEffect(() => {
    const onUpdate = () => setList(getSalesPeople());
    window.addEventListener(EVENT_NAME, onUpdate);
    void syncSalesPeopleFromBackend();
    return () => window.removeEventListener(EVENT_NAME, onUpdate);
  }, []);

  const addSalesPerson = async (name: string, phone: string) => {
    const cleanName = name.trim();
    const cleanPhone = phone.trim();
    if (!cleanName) return list;
    const next = [
      ...list,
      { id: `sp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, name: cleanName, phone: cleanPhone },
    ];
    return saveSalesPeople(next);
  };

  const updateSalesPerson = async (id: string, name: string, phone: string) => {
    const cleanName = name.trim();
    const cleanPhone = phone.trim();
    if (!cleanName) return list;
    const next = list.map((item) =>
      item.id === id ? { ...item, name: cleanName, phone: cleanPhone } : item,
    );
    return saveSalesPeople(next);
  };

  const removeSalesPerson = async (id: string) => {
    const next = list.filter((item) => item.id !== id);
    return saveSalesPeople(next);
  };

  return {
    list,
    addSalesPerson,
    updateSalesPerson,
    removeSalesPerson,
    saveAll: saveSalesPeople,
  };
}
