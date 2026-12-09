import { useEffect, useState } from 'react';
import { httpRequest } from './httpClient';

export const PACKAGE_SPECS_SETTING_KEY = 'vietthang_package_specs_v1';
const EVENT_NAME = 'package_specs_updated';

export const DEFAULT_PACKAGE_SPECS = ['Lốc 6', 'Lốc 10', 'Lốc 12', 'Thùng 24'];

function normalizeSpecs(raw: unknown): string[] {
  const arr = Array.isArray(raw) ? raw : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of arr) {
    const clean = String(item ?? '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out.length > 0 ? out : [...DEFAULT_PACKAGE_SPECS];
}

export function getPackageSpecs(): string[] {
  try {
    const raw = localStorage.getItem(PACKAGE_SPECS_SETTING_KEY);
    if (raw) return normalizeSpecs(JSON.parse(raw));
  } catch {
    // ignore
  }
  return [...DEFAULT_PACKAGE_SPECS];
}

let inFlightSync: Promise<string[]> | null = null;
let lastSyncAt = 0;

export async function syncPackageSpecsFromBackend(force = false): Promise<string[]> {
  if (!force && inFlightSync) return inFlightSync;
  if (!force && Date.now() - lastSyncAt < 30_000) return getPackageSpecs();

  inFlightSync = (async () => {
    try {
      const data = await httpRequest<{ values?: Record<string, string> }>('/settings');
      const raw = data?.values?.[PACKAGE_SPECS_SETTING_KEY];
      if (raw) {
        const parsed = normalizeSpecs(JSON.parse(raw));
        localStorage.setItem(PACKAGE_SPECS_SETTING_KEY, JSON.stringify(parsed));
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
    return getPackageSpecs();
  })();

  return inFlightSync;
}

export async function savePackageSpecs(list: string[]): Promise<string[]> {
  const normalized = normalizeSpecs(list);
  localStorage.setItem(PACKAGE_SPECS_SETTING_KEY, JSON.stringify(normalized));
  lastSyncAt = Date.now();
  window.dispatchEvent(new Event(EVENT_NAME));
  await httpRequest('/settings', {
    method: 'PUT',
    body: JSON.stringify({
      settings: [
        {
          settingKey: PACKAGE_SPECS_SETTING_KEY,
          settingValue: JSON.stringify(normalized),
        },
      ],
    }),
  });
  return normalized;
}

export function usePackageSpecs() {
  const [list, setList] = useState<string[]>(() => getPackageSpecs());

  useEffect(() => {
    const onUpdate = () => setList(getPackageSpecs());
    window.addEventListener(EVENT_NAME, onUpdate);
    void syncPackageSpecsFromBackend();
    return () => window.removeEventListener(EVENT_NAME, onUpdate);
  }, []);

  const addSpec = async (label: string) => {
    const clean = label.trim();
    if (!clean) return list;
    return savePackageSpecs([...list, clean]);
  };

  const removeSpec = async (label: string) => {
    const key = label.trim().toLowerCase();
    const next = list.filter((s) => s.toLowerCase() !== key);
    if (next.length === 0) return list;
    return savePackageSpecs(next);
  };

  return { list, addSpec, removeSpec };
}
