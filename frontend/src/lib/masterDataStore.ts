import { useCallback, useEffect, useState } from 'react';
import { httpRequest } from './httpClient';
import { showNotify } from './notify';

export function formatUnit(unit?: string | null): string {
  const trimmed = (unit ?? '').trim();
  if (!trimmed) return '';
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1).toLowerCase();
}

export interface MasterCategory {
  id: string;
  code: string;
  name: string;
  note: string;
  active: boolean;
}

export interface MasterSupplier {
  id: string;
  code: string;
  name: string;
  contactName: string;
  phone: string;
  email: string;
  address: string;
  taxCode: string;
  note: string;
  active: boolean;
}

export interface MasterProduct {
  id: string;
  code: string;
  name: string;
  categoryId: string;
  packageSpec?: string;
  unit: string;
  costPrice?: number;
  price: number;
  vatRate?: number;
  batchSize?: number;
  safetyStock: number;
  productionQuota?: number;
  currentStock?: number;
  note: string;
  active: boolean;
}

export interface MasterCustomer {
  id: string;
  code: string;
  name: string;
  phone: string;
  taxCode: string;
  address: string;
  representative?: string;
  openingDebt?: number;
  note: string;
  allowedProductIds?: number[];
  active: boolean;
}

export interface MasterRegion {
  id: string;
  code: string;
  name: string;
  description: string;
  note: string;
  active: boolean;
}

export interface MasterRegionPrice {
  id: string;
  productId: string;
  regionId: string;
  unitPrice: number;
}

export interface MasterShipper {
  id: string;
  code: string;
  name: string;
  phone: string;
  vehicleType: string;
  feeType: 'fixed' | 'per_qty';
  unitFee: number;
  note: string;
  active: boolean;
}

export interface MasterLocation {
  id: string;
  code: string;
  name: string;
  warehouseName?: string;
  customerId: string;
  regionId?: string;
  shipperId?: string;
  salesPerson?: string;
  address: string;
  contactName: string;
  phone: string;
  copies: number;
  print: number;
  applyVat?: boolean;
  showPriceOnSlip?: boolean;
  fixedShipFee?: number;
  active: boolean;
}

export interface MasterMaterial {
  id: string;
  code: string;
  name: string;
  unit: string;
  price: number;
  minStock: number;
  currentStock: number;
  supplierId: string;
  note: string;
  active: boolean;
}

export interface MasterBomLine {
  id: string;
  productId: string;
  materialId: string;
  qtyPerUnit: number;
  active: boolean;
}

export interface MasterUser {
  id: string;
  username: string;
  fullName: string;
  email?: string;
  googleId?: string;
  avatarUrl?: string;
  role: string;
  status?: 'pending' | 'active' | 'rejected';
  phone: string;
  createdAt?: string;
  active: boolean;
}

export interface ProductionRecord {
  id: string;
  date: string;
  productId: string;
  qty: number;
  note: string;
  active: boolean;
}

const EVENT = 'vt-master-data-changed';

export const SEED_MATERIALS: MasterMaterial[] = [];

export const MASTER_KEYS = {
  categories: 'vt_master_categories_v2',
  suppliers: 'vt_master_suppliers_v2',
  products: 'vt_master_products_v2',
  customers: 'vt_master_customers_v2',
  locations: 'vt_master_locations_v2',
  regions: 'vt_master_regions_v2',
  regionPrices: 'vt_master_region_prices_v2',
  shippers: 'vt_master_shippers_v2',
  materials: 'vt_master_materials_v2',
  boms: 'vt_master_boms_v2',
  users: 'vt_master_users_v2',
  productionRecords: 'vt_production_records_v2',
} as const;

export const readMasterList = <T,>(key: string): T[] => {
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      return JSON.parse(raw) as T[];
    }
  } catch (err) {
    console.error(`[masterDataStore] Lỗi đọc cache localStorage key="${key}":`, err);
  }
  return [];
};

const writeList = <T,>(key: string, list: T[]) => {
  localStorage.setItem(key, JSON.stringify(list));
  window.dispatchEvent(new Event(EVENT));
};

export const newId = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

const SYNC_TTL_MS = 8000;
const inFlightSyncMap = new Map<string, Promise<any[] | null>>();
const lastSyncAtMap = new Map<string, number>();

function getSyncGroupKey(key: string): string {
  if (key === MASTER_KEYS.customers || key === MASTER_KEYS.locations) {
    return 'customers_and_locations';
  }
  return key;
}

// Đồng bộ dữ liệu từ Backend API về Store (có chống gọi trùng In-Flight + TTL cache 8s)
async function syncFromBackend<T>(key: string, force = false): Promise<T[] | null> {
  const groupKey = getSyncGroupKey(key);
  const now = Date.now();

  if (!force) {
    const existingPromise = inFlightSyncMap.get(groupKey);
    if (existingPromise) {
      await existingPromise;
      return readMasterList<T>(key);
    }
    const lastSync = lastSyncAtMap.get(groupKey) || 0;
    if (now - lastSync < SYNC_TTL_MS) {
      return readMasterList<T>(key);
    }
  }

  const runPromise = (async (): Promise<any[] | null> => {
    let hasError = false;
    try {
      if (key === MASTER_KEYS.categories) {
      const data = await httpRequest<any[]>('/categories?includeHidden=true');
      const mapped: MasterCategory[] = (data ?? []).map((c) => ({
        id: String(c.id),
        code: c.code ?? `DM-${c.id}`,
        name: c.name,
        note: c.note ?? '',
        active: !c.isHidden,
      }));
      writeList(key, mapped);
      return mapped as unknown as T[];
    }

    if (key === MASTER_KEYS.suppliers) {
      const data = await httpRequest<any[]>('/suppliers?includeHidden=true');
      const mapped: MasterSupplier[] = (data ?? []).map((s) => ({
        id: String(s.id),
        code: s.code,
        name: s.name,
        contactName: s.contactName ?? '',
        phone: s.phone ?? '',
        email: s.email ?? '',
        address: s.address ?? '',
        taxCode: s.taxCode ?? '',
        note: s.note ?? '',
        active: !s.isHidden,
      }));
      writeList(key, mapped);
      return mapped as unknown as T[];
    }

    if (key === MASTER_KEYS.products) {
      const data = await httpRequest<any[]>('/products?includeHidden=true');
      const mapped: MasterProduct[] = (data ?? []).map((p) => ({
        id: String(p.id),
        code: p.code,
        name: p.name,
        categoryId: String(p.categoryId),
        packageSpec: p.packageSpec ?? '',
        unit: formatUnit(p.unit),
        costPrice: Number(p.costPrice ?? 0),
        price: Number(p.price ?? 0),
        vatRate: Number(p.vatRate ?? 0),
        batchSize: Number(p.batchSize ?? 50),
        safetyStock: Number(p.safetyStock ?? 0),
        productionQuota: Number(p.productionQuota ?? 0),
        currentStock: Number(p.currentStock ?? 0),
        note: p.note ?? '',
        active: !p.isHidden,
      }));
      writeList(key, mapped);
      return mapped as unknown as T[];
    }

    if (key === MASTER_KEYS.materials) {
      const data = await httpRequest<any[]>('/materials?includeHidden=true');
      const mapped: MasterMaterial[] = (data ?? []).map((m) => ({
        id: String(m.id),
        code: m.code,
        name: m.name,
        unit: formatUnit(m.unit),
        price: Number(m.unitPrice ?? 0),
        minStock: Number(m.minStock ?? 0),
        currentStock: Number(m.currentStock ?? 0),
        supplierId: m.supplierId ? String(m.supplierId) : '',
        note: m.note ?? '',
        active: !m.isHidden,
      }));
      writeList(key, mapped);
      return mapped as unknown as T[];
    }

    if (key === MASTER_KEYS.customers || key === MASTER_KEYS.locations) {
      const data = await httpRequest<any[]>('/customers?includeHidden=true');
      const customers: MasterCustomer[] = [];
      const locations: MasterLocation[] = [];

      (data ?? []).forEach((c) => {
        customers.push({
          id: String(c.id),
          code: c.code,
          name: c.name,
          phone: c.phone ?? '',
          taxCode: c.taxCode ?? '',
          address: c.address ?? '',
          representative: c.representative ?? '',
          openingDebt: Number(c.openingDebt ?? 0),
          note: c.note ?? '',
          allowedProductIds: Array.isArray(c.allowedProductIds)
            ? c.allowedProductIds
                .map((pid: any) => Number(pid))
                .filter((n: number) => Number.isInteger(n) && n > 0)
            : [],
          active: !c.isHidden,
        });
        (c.locations ?? []).forEach((loc: any) => {
          const rName = (loc.receiverName ?? '').trim();
          const rPhone = (loc.receiverPhone ?? '').trim();
          const mergedContact =
            rName && rPhone && !rName.includes(rPhone)
              ? `${rName} - ${rPhone}`
              : rName || rPhone;
          locations.push({
            id: String(loc.id),
            code: loc.code ?? `LOC-${loc.id}`,
            name: loc.name,
            warehouseName: loc.warehouseName ?? '',
            customerId: String(c.id),
            regionId: loc.regionId ? String(loc.regionId) : '',
            shipperId: loc.shipperId ? String(loc.shipperId) : '',
            salesPerson: loc.salesPerson ?? '',
            address: loc.address ?? '',
            contactName: mergedContact,
            phone: rPhone,
            copies: Number(loc.printCopies ?? 2),
            print: Number(loc.printCopies ?? 2),
            applyVat: loc.applyVat !== false,
            showPriceOnSlip: loc.showPriceOnSlip === true,
            fixedShipFee: Number(loc.fixedShipFee ?? 0),
            active: !loc.isHidden,
          });
        });
      });

      writeList(MASTER_KEYS.customers, customers);
      writeList(MASTER_KEYS.locations, locations);
      return (key === MASTER_KEYS.customers ? customers : locations) as unknown as T[];
    }

    if (key === MASTER_KEYS.regions) {
      const data = await httpRequest<any[]>('/customers/regions');
      const mapped: MasterRegion[] = (data ?? []).map((r) => ({
        id: String(r.id),
        code: r.code,
        name: r.name,
        description: r.description ?? '',
        note: r.note ?? '',
        active: !r.isHidden,
      }));
      writeList(key, mapped);
      return mapped as unknown as T[];
    }

    if (key === MASTER_KEYS.shippers) {
      const data = await httpRequest<any[]>('/customers/shippers');
      const mapped: MasterShipper[] = (data ?? []).map((s) => ({
        id: String(s.id),
        code: s.code,
        name: s.name,
        phone: s.phone ?? '',
        vehicleType: s.vehicleType ?? '',
        feeType: s.feeType === 'per_qty' ? 'per_qty' : 'fixed',
        unitFee: Number(s.unitFee ?? 0),
        note: s.note ?? '',
        active: !s.isHidden,
      }));
      writeList(key, mapped);
      return mapped as unknown as T[];
    }

    if (key === MASTER_KEYS.users) {
      const data = await httpRequest<any[]>('/users?includeHidden=true');
      const mapped: MasterUser[] = (data ?? []).map((u) => ({
        id: String(u.id),
        username: u.username,
        fullName: u.fullName,
        email: u.email ?? '',
        googleId: u.googleId ?? '',
        avatarUrl: u.avatarUrl ?? '',
        role: u.role,
        status: (u.status as 'pending' | 'active' | 'rejected') ?? 'active',
        phone: u.phone ?? '',
        createdAt: u.createdAt ?? '',
        active: !u.isHidden && u.status !== 'rejected',
      }));
      writeList(key, mapped);
      return mapped as unknown as T[];
    }

    if (key === MASTER_KEYS.regionPrices) {
      const data = await httpRequest<any[]>('/customers/region-prices');
      const mapped: MasterRegionPrice[] = (data ?? []).map((rp) => ({
        id: `${rp.regionId}_${rp.productId}`,
        productId: String(rp.productId),
        regionId: String(rp.regionId),
        unitPrice: Number(rp.unitPrice ?? 0),
      }));
      writeList(key, mapped);
      return mapped as unknown as T[];
    }
    } catch (err) {
      hasError = true;
      console.error(`[masterDataStore] Lỗi đồng bộ từ Backend syncFromBackend("${key}"):`, err);
    } finally {
      if (!hasError) {
        lastSyncAtMap.set(groupKey, Date.now());
      }
      inFlightSyncMap.delete(groupKey);
    }
    return null;
  })();

  inFlightSyncMap.set(groupKey, runPromise);
  await runPromise;
  return readMasterList<T>(key);
}

// Đẩy thay đổi Tạo / Sửa từ Frontend lên Backend API
async function pushUpsertToBackend(
  key: string,
  item: any,
  isUpdate: boolean,
  skipSync = false,
): Promise<void> {
  const numId = Number(item.id);
  const hasValidNumId = isUpdate && !Number.isNaN(numId) && numId > 0;
  const hiddenPatch = hasValidNumId ? { isHidden: !item.active } : {};

  try {
    if (key === MASTER_KEYS.categories) {
      const payload = {
        code: item.code,
        name: item.name,
        note: item.note,
        ...hiddenPatch,
      };
      if (hasValidNumId) {
        await httpRequest(`/categories/${numId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await httpRequest('/categories', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
    } else if (key === MASTER_KEYS.products) {
      const payload = {
        categoryId: Number(item.categoryId) || 1,
        code: item.code,
        name: item.name,
        packageSpec: (item.packageSpec ?? '').trim(),
        unit: formatUnit(item.unit),
        costPrice: Number(item.costPrice ?? 0),
        price: Number(item.price ?? 0),
        vatRate: Number(item.vatRate ?? 0),
        batchSize: Number(item.batchSize ?? 50),
        safetyStock: Number(item.safetyStock ?? 0),
        productionQuota: Number(item.productionQuota ?? 0),
        currentStock: Number(item.currentStock ?? 0),
        note: item.note,
        ...hiddenPatch,
      };
      if (hasValidNumId) {
        await httpRequest(`/products/${numId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        // Nếu giá bán mặc định mới trùng với giá riêng khu vực đã lưu -> tự gỡ bản ghi trùng để quy về giá mặc định
        const curRegionPrices = readMasterList<MasterRegionPrice>(MASTER_KEYS.regionPrices);
        const filteredRp = curRegionPrices.filter(
          (rp) =>
            !(
              String(rp.productId) === String(item.id) &&
              Number(rp.unitPrice) === Number(item.price ?? 0)
            ),
        );
        if (filteredRp.length !== curRegionPrices.length) {
          writeList(MASTER_KEYS.regionPrices, filteredRp);
        }
      } else {
        await httpRequest('/products', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
    } else if (key === MASTER_KEYS.materials) {
      const payload = {
        code: item.code,
        name: item.name,
        packageSpec: (item.packageSpec ?? '').trim(),
        unit: formatUnit(item.unit),
        unitPrice: Number(item.price ?? 0),
        minStock: Number(item.minStock ?? 0),
        currentStock: Number(item.currentStock ?? 0),
        supplierId: item.supplierId ? Number(item.supplierId) || null : null,
        note: item.note,
        ...hiddenPatch,
      };
      if (hasValidNumId) {
        await httpRequest(`/materials/${numId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await httpRequest('/materials', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
    } else if (key === MASTER_KEYS.suppliers) {
      const payload = {
        code: item.code,
        name: item.name,
        contactName: item.contactName ?? '',
        phone: item.phone,
        email: item.email ?? '',
        taxCode: item.taxCode ?? '',
        address: item.address,
        note: item.note ?? '',
        ...hiddenPatch,
      };
      if (hasValidNumId) {
        await httpRequest(`/suppliers/${numId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await httpRequest('/suppliers', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
    } else if (key === MASTER_KEYS.customers) {
      const payload = {
        code: item.code,
        name: item.name,
        phone: item.phone,
        taxCode: item.taxCode,
        address: item.address,
        representative: item.representative ?? '',
        openingDebt: Number(item.openingDebt ?? 0) || 0,
        note: item.note,
        ...hiddenPatch,
      };
      if (hasValidNumId) {
        await httpRequest(`/customers/${numId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await httpRequest('/customers', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
    } else if (key === MASTER_KEYS.locations) {
      const payload = {
        code: item.code,
        name: item.name,
        warehouseName: item.warehouseName ?? '',
        address: item.address,
        receiverName: item.contactName,
        receiverPhone: '',
        salesPerson: item.salesPerson ?? '',
        regionId: item.regionId ? Number(item.regionId) : null,
        shipperId: item.shipperId ? Number(item.shipperId) : null,
        printCopies: Number(item.print ?? item.copies ?? 2),
        applyVat: item.applyVat !== false,
        showPriceOnSlip: item.showPriceOnSlip === true,
        fixedShipFee: Math.max(0, Number(item.fixedShipFee ?? 0) || 0),
        ...hiddenPatch,
      };
      if (hasValidNumId) {
        await httpRequest(`/customers/locations/${numId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            ...payload,
            ...(item.customerId && Number(item.customerId) > 0
              ? { customerId: Number(item.customerId) }
              : {}),
          }),
        });
      } else if (item.customerId) {
        await httpRequest(`/customers/${Number(item.customerId)}/locations`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
    } else if (key === MASTER_KEYS.regions) {
      const payload = {
        code: item.code,
        name: item.name,
        description: item.description,
        note: item.note,
        ...hiddenPatch,
      };
      if (hasValidNumId) {
        await httpRequest(`/customers/regions/${numId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await httpRequest('/customers/regions', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
    } else if (key === MASTER_KEYS.shippers) {
      const payload = {
        code: item.code,
        name: item.name,
        phone: item.phone,
        vehicleType: item.vehicleType,
        feeType: item.feeType === 'per_qty' ? 'per_qty' : 'fixed',
        unitFee: Math.max(0, Number(item.unitFee ?? 0) || 0),
        note: item.note,
        ...hiddenPatch,
      };
      if (hasValidNumId) {
        await httpRequest(`/customers/shippers/${numId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await httpRequest('/customers/shippers', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
    } else if (key === MASTER_KEYS.users) {
      const roleMap: Record<string, string> = {
        Admin: 'admin',
        'Quản lý': 'manager',
        'Bếp / Kho': 'kitchen',
        'Nhân viên': 'staff',
        admin: 'admin',
        manager: 'manager',
        kitchen: 'kitchen',
        staff: 'staff',
      };
      const normalizedRole = roleMap[String(item.role || '')] || 'staff';
      const payload = {
        username: item.username,
        fullName: item.fullName,
        phone: item.phone ?? '',
        role: normalizedRole,
        ...(item.status ? { status: item.status } : {}),
        ...hiddenPatch,
      };
      if (hasValidNumId) {
        await httpRequest(`/users/${numId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await httpRequest('/users', {
          method: 'POST',
          body: JSON.stringify({
            ...payload,
            password: item.password || '123456',
          }),
        });
      }
    }
    if (!skipSync) {
      await syncFromBackend(key, true);
    }
  } catch (err: any) {
    console.error(`[masterDataStore] Lỗi đẩy dữ liệu lên Backend pushUpsertToBackend("${key}"):`, err, item);
    if (!skipSync) {
      showNotify('error', err?.message || 'Không lưu được dữ liệu lên cơ sở dữ liệu!');
      void syncFromBackend(key, true);
    }
  }
}

export async function refreshMasterList<T>(key: string): Promise<T[] | null> {
  return syncFromBackend<T>(key, true);
}

export function useMasterList<T extends { id: string }>(key: string) {
  const [list, setList] = useState<T[]>(() => readMasterList<T>(key));

  useEffect(() => {
    const reload = () => setList(readMasterList<T>(key));
    const forceSync = () => {
      void syncFromBackend<T>(key, true);
    };
    window.addEventListener(EVENT, reload);
    window.addEventListener('storage', reload);
    window.addEventListener('vietthang_app_global_refresh', forceSync);
    void syncFromBackend<T>(key);
    return () => {
      window.removeEventListener(EVENT, reload);
      window.removeEventListener('storage', reload);
      window.removeEventListener('vietthang_app_global_refresh', forceSync);
    };
  }, [key]);

  const upsert = useCallback(
    (item: T) => {
      const cur = readMasterList<T>(key);
      const idx = cur.findIndex((x) => x.id === item.id);
      const isUpdate = idx >= 0;
      if (isUpdate) cur[idx] = item;
      else cur.unshift(item);
      writeList(key, cur);
      void pushUpsertToBackend(key, item, isUpdate);
    },
    [key],
  );

  const remove = useCallback(
    (id: string) => {
      const cur = readMasterList<T>(key);
      const found = cur.find((x) => x.id === id);
      writeList(
        key,
        cur.filter((x) => x.id !== id),
      );
      if (found) {
        void pushUpsertToBackend(key, { ...found, active: false }, true);
      }
    },
    [key],
  );

  const upsertMany = useCallback(
    async (items: T[]) => {
      if (items.length === 0) return;
      const cur = readMasterList<T>(key);
      const tasks: Array<{ item: T; isUpdate: boolean }> = [];
      for (const item of items) {
        const idx = cur.findIndex((x) => x.id === item.id);
        const isUpdate = idx >= 0;
        if (isUpdate) cur[idx] = item;
        else cur.unshift(item);
        tasks.push({ item, isUpdate });
      }
      writeList(key, cur);
      for (const t of tasks) {
        await pushUpsertToBackend(key, t.item, t.isUpdate, true);
      }
      await syncFromBackend(key, true);
    },
    [key],
  );

  return { list, upsert, upsertMany, remove };
}

export async function saveRegionPricesBatch(
  regionId: string,
  items: Array<{ productId: string; unitPrice: number | null }>,
): Promise<boolean> {
  // 1. Cập nhật ngay lập tức vào localStorage để đồng bộ tức thì
  const cur = readMasterList<MasterRegionPrice>(MASTER_KEYS.regionPrices).filter(
    (rp) => rp.regionId !== String(regionId),
  );
  for (const it of items) {
    if (it.unitPrice !== null && it.unitPrice !== undefined && !Number.isNaN(Number(it.unitPrice))) {
      cur.push({
        id: `${regionId}_${it.productId}`,
        regionId: String(regionId),
        productId: String(it.productId),
        unitPrice: Number(it.unitPrice),
      });
    }
  }
  writeList(MASTER_KEYS.regionPrices, cur);

  // 2. Đẩy lên Backend MySQL
  const numRegionId = Number(regionId);
  if (!Number.isNaN(numRegionId) && numRegionId > 0) {
    try {
      await httpRequest(`/customers/regions/${numRegionId}/prices`, {
        method: 'POST',
        body: JSON.stringify({
          items: items.map((it) => ({
            productId: Number(it.productId),
            unitPrice: it.unitPrice,
          })),
        }),
      });
      await syncFromBackend(MASTER_KEYS.regionPrices, true);
    } catch (err) {
      console.error('[masterDataStore] Lỗi lưu bảng giá khu vực lên Backend:', err);
    }
  }
  return true;
}

/**
 * Tạo bộ tra cứu Khách hàng chuẩn hoá theo ID ưu tiên -> tên lowercase (dùng chung cho Báo cáo Doanh thu & Báo cáo Tháng)
 */
export function createCustomerResolver(masterCustomers: MasterCustomer[]) {
  const custById = new Map<number, MasterCustomer>();
  const custByName = new Map<string, MasterCustomer>();
  masterCustomers.forEach((c) => {
    const idNum = Number(c.id);
    if (Number.isFinite(idNum) && idNum > 0) custById.set(idNum, c);
    custByName.set(c.name.trim().toLowerCase(), c);
  });

  const resolveCustomerName = (
    custId?: number | null,
    custName?: string | null,
  ): string => {
    if (custId && custById.has(Number(custId))) {
      return custById.get(Number(custId))!.name;
    }
    const clean = (custName || 'Khách lẻ').trim();
    const matched = custByName.get(clean.toLowerCase());
    return matched ? matched.name : clean;
  };

  return { custById, custByName, resolveCustomerName };
}

/**
 * Lưu danh sách sản phẩm khách hàng được phép sử dụng (bảng customer_products)
 * và đồng bộ tức thời vào store local.
 */
export async function saveCustomerAllowedProducts(
  customerId: string,
  productIds: number[],
): Promise<number[]> {
  const numId = Number(customerId);
  if (!Number.isInteger(numId) || numId <= 0) {
    throw new Error('ID khách hàng không hợp lệ.');
  }

  const normalized = Array.from(
    new Set(
      productIds
        .map((id) => Number(id))
        .filter((id) => Number.isInteger(id) && id > 0),
    ),
  ).sort((a, b) => a - b);

  const res = await httpRequest<{ productIds?: number[] }>(`/customers/${numId}/products`, {
    method: 'PUT',
    body: JSON.stringify({ productIds: normalized }),
  });

  const savedIds = Array.isArray(res?.productIds) ? res.productIds : normalized;

  const currentCustomers = readMasterList<MasterCustomer>(MASTER_KEYS.customers);
  const updatedCustomers = currentCustomers.map((c) =>
    c.id === String(customerId) ? { ...c, allowedProductIds: savedIds } : c,
  );
  writeList(MASTER_KEYS.customers, updatedCustomers);

  return savedIds;
}

/**
 * Lấy danh sách ID sản phẩm khách hàng đã từng mua trong lịch sử đơn hàng.
 */
export async function fetchCustomerPurchasedProductIds(
  customerId: string,
): Promise<{ productIds: number[]; count: number }> {
  const numId = Number(customerId);
  if (!Number.isInteger(numId) || numId <= 0) {
    return { productIds: [], count: 0 };
  }

  const res = await httpRequest<{ productIds?: number[]; count?: number }>(
    `/customers/${numId}/purchased-products`,
  );
  const productIds = Array.isArray(res?.productIds)
    ? res.productIds.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0)
    : [];
  return { productIds, count: productIds.length };
}
