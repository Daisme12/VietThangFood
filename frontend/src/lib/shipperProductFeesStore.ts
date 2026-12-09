import { useEffect, useState } from 'react';
import { httpRequest } from './httpClient';

export const SHIPPER_PRODUCT_FEES_SETTING_KEY = 'shipper_product_fees_v1';
const EVENT_NAME = 'shipper_product_fees_updated';

/** { [shipperId]: { [productId]: unitFeeVnd } } */
export type ShipperProductFeesMap = Record<string, Record<string, number>>;

function sanitizeMap(raw: unknown): ShipperProductFeesMap {
  if (!raw || typeof raw !== 'object') return {};
  const out: ShipperProductFeesMap = {};
  for (const [shipId, prodObj] of Object.entries(raw as Record<string, unknown>)) {
    if (!prodObj || typeof prodObj !== 'object') continue;
    const cleanProds: Record<string, number> = {};
    for (const [prodId, val] of Object.entries(prodObj as Record<string, unknown>)) {
      const num = Number(val);
      if (Number.isFinite(num) && num >= 0) {
        cleanProds[String(prodId)] = Math.round(num);
      }
    }
    out[String(shipId)] = cleanProds;
  }
  return out;
}

export function getShipperProductFees(): ShipperProductFeesMap {
  try {
    const raw = localStorage.getItem(SHIPPER_PRODUCT_FEES_SETTING_KEY);
    if (raw) return sanitizeMap(JSON.parse(raw));
  } catch {
    // ignore
  }
  return {};
}

let inFlightSync: Promise<ShipperProductFeesMap> | null = null;
let lastSyncAt = 0;

export async function syncShipperProductFeesFromBackend(
  force = false,
): Promise<ShipperProductFeesMap> {
  if (!force && inFlightSync) return inFlightSync;
  if (!force && Date.now() - lastSyncAt < 30_000) return getShipperProductFees();

  inFlightSync = (async () => {
    try {
      const data = await httpRequest<{ values?: Record<string, string> }>('/settings');
      const raw = data?.values?.[SHIPPER_PRODUCT_FEES_SETTING_KEY];
      const parsed = raw ? sanitizeMap(JSON.parse(raw)) : {};
      localStorage.setItem(SHIPPER_PRODUCT_FEES_SETTING_KEY, JSON.stringify(parsed));
      lastSyncAt = Date.now();
      window.dispatchEvent(new Event(EVENT_NAME));
      return parsed;
    } catch {
      // fallback local
    } finally {
      inFlightSync = null;
    }
    return getShipperProductFees();
  })();

  return inFlightSync;
}

export async function saveShipperProductFees(
  map: ShipperProductFeesMap,
): Promise<ShipperProductFeesMap> {
  const clean = sanitizeMap(map);
  localStorage.setItem(SHIPPER_PRODUCT_FEES_SETTING_KEY, JSON.stringify(clean));
  lastSyncAt = Date.now();
  window.dispatchEvent(new Event(EVENT_NAME));
  await httpRequest('/settings', {
    method: 'PUT',
    body: JSON.stringify({
      settings: [
        {
          settingKey: SHIPPER_PRODUCT_FEES_SETTING_KEY,
          settingValue: JSON.stringify(clean),
        },
      ],
    }),
  });
  return clean;
}

export function useShipperProductFees() {
  const [map, setMap] = useState<ShipperProductFeesMap>(() => getShipperProductFees());

  useEffect(() => {
    const onUpdate = () => setMap(getShipperProductFees());
    window.addEventListener(EVENT_NAME, onUpdate);
    void syncShipperProductFeesFromBackend();
    return () => window.removeEventListener(EVENT_NAME, onUpdate);
  }, []);

  return {
    feesMap: map,
    refresh: () => syncShipperProductFeesFromBackend(true),
    save: saveShipperProductFees,
  };
}
