import { KITCHEN_PRODUCTION_EVENT } from './kitchenProductionStore';
import { MASTER_KEYS, MasterMaterial, readMasterList } from './masterDataStore';
import { httpRequest } from './httpClient';

export interface BatchIngredientLine {
  materialCode: string;
  materialName: string;
  unit: string;
  qtyPerBatch: number;
  unitPrice: number;
}

export interface ProductBatchRecipe {
  sku: string;
  productName: string;
  unit: string;
  batchSize: number;
  roundingStep: number;
  ingredients: BatchIngredientLine[];
}

const STORAGE_KEY_BATCH_RECIPES = 'vietthang_batch_recipes_v2';
const STORAGE_KEY_BATCH_OVERRIDES = 'vietthang_batch_overrides_v3';

// Lấy danh sách nguyên vật liệu trực tiếp từ Trang Nguyên Vật Liệu (MasterMaterial)
export function getMaterialsFromMasterStore(): MasterMaterial[] {
  return readMasterList<MasterMaterial>(MASTER_KEYS.materials).filter((m) => m.active !== false);
}

function buildEmptyRecipeForProduct(sku: string, name: string, unit: string): ProductBatchRecipe {
  return {
    sku,
    productName: name,
    unit,
    batchSize: 50,
    roundingStep: 0.5,
    ingredients: [],
  };
}

function syncRecipeWithMasterMaterials(
  recipe: ProductBatchRecipe,
  materials: MasterMaterial[],
): ProductBatchRecipe {
  const matMap = new Map(materials.map((m) => [m.code, m]));
  return {
    ...recipe,
    ingredients: (recipe.ingredients ?? []).map((ing) => {
      const m = matMap.get(ing.materialCode);
      if (m) {
        return {
          ...ing,
          materialName: m.name,
          unit: m.unit,
          unitPrice: ing.unitPrice !== undefined ? ing.unitPrice : (m.price ?? 0),
        };
      }
      return ing;
    }),
  };
}

export function getAllBatchRecipes(): Record<string, ProductBatchRecipe> {
  const materials = getMaterialsFromMasterStore();
  try {
    const raw = localStorage.getItem(STORAGE_KEY_BATCH_RECIPES);
    if (raw) {
      const saved = JSON.parse(raw) as Record<string, ProductBatchRecipe>;
      const merged: Record<string, ProductBatchRecipe> = {};
      Object.keys(saved).forEach((k) => {
        merged[k] = syncRecipeWithMasterMaterials(saved[k], materials);
      });
      return merged;
    }
  } catch (err) {
    console.error('[batchConversionStore] Lỗi đọc công thức mẻ từ cache getAllBatchRecipes():', err);
  }
  return {};
}

export function getBatchRecipeForProduct(
  sku: string,
  name: string,
  unit: string,
): ProductBatchRecipe {
  const all = getAllBatchRecipes();
  if (all[sku]) return all[sku];
  return buildEmptyRecipeForProduct(sku, name, unit);
}

/**
 * Đồng bộ toàn bộ công thức 1 mẻ (BOM) từ MySQL GET /recipes về cache frontend
 * để trang Quy đổi Mẻ & Nguyên liệu luôn khớp 100% với dữ liệu BOM thật trong DB.
 */
export async function syncBatchRecipesFromBackend(): Promise<Record<string, ProductBatchRecipe>> {
  try {
    const rows = await httpRequest<
      Array<{
        productId: number;
        productCode: string;
        productName: string;
        unit: string;
        batchSize?: number;
        ingredients: Array<{
          materialCode: string;
          materialName: string;
          materialUnit: string;
          bomQtyPerProductUnit: string;
          qtyPerBatch?: string;
        }>;
      }>
    >('/recipes');

    if (!Array.isArray(rows)) return getAllBatchRecipes();

    const materials = getMaterialsFromMasterStore();
    const matPriceByCode = new Map(materials.map((m) => [m.code, m.price ?? 0]));
    const existing = getAllBatchRecipes();
    const nextMap: Record<string, ProductBatchRecipe> = { ...existing };

    for (const r of rows) {
      const sku = r.productCode;
      if (!sku) continue;
      const batchSize = Math.max(1, Number(r.batchSize || existing[sku]?.batchSize || 50));
      const ingredients: BatchIngredientLine[] = (r.ingredients ?? []).map((ing) => {
        const rawBatchQty = Number(ing.qtyPerBatch ?? 0);
        const unitQty = Number(ing.bomQtyPerProductUnit ?? 0);
        const qtyPerBatch =
          rawBatchQty > 0
            ? rawBatchQty
            : Number((unitQty * batchSize).toFixed(4));
        return {
          materialCode: ing.materialCode,
          materialName: ing.materialName,
          unit: ing.materialUnit,
          qtyPerBatch,
          unitPrice: matPriceByCode.get(ing.materialCode) ?? 0,
        };
      });

      // Bảo vệ chống mất dữ liệu: nếu MySQL đang có 0 NL nhưng local cache còn công thức NL chưa kịp đồng bộ
      // -> giữ nguyên công thức local và tự động đẩy ngược lên MySQL để khôi phục!
      const localExisting = existing[sku];
      if (
        ingredients.length === 0 &&
        localExisting &&
        localExisting.ingredients &&
        localExisting.ingredients.length > 0
      ) {
        const preserved: ProductBatchRecipe = {
          sku,
          productName: r.productName,
          unit: r.unit,
          batchSize: Math.max(1, Number(localExisting.batchSize || batchSize || 50)),
          roundingStep: localExisting.roundingStep ?? 0.5,
          ingredients: localExisting.ingredients,
        };
        nextMap[sku] = preserved;
        void pushRecipeToBackend(r.productId, preserved, materials);
      } else {
        nextMap[sku] = {
          sku,
          productName: r.productName,
          unit: r.unit,
          batchSize,
          roundingStep: localExisting?.roundingStep ?? 0.5,
          ingredients,
        };
      }
    }

    localStorage.setItem(STORAGE_KEY_BATCH_RECIPES, JSON.stringify(nextMap));
    window.dispatchEvent(new Event(KITCHEN_PRODUCTION_EVENT));
    return nextMap;
  } catch (err) {
    console.error('[batchConversionStore] Lỗi đồng bộ công thức BOM từ Backend GET /recipes:', err);
    return getAllBatchRecipes();
  }
}

async function pushRecipeToBackend(
  productId: number,
  normalizedRecipe: ProductBatchRecipe,
  cachedMaterials?: MasterMaterial[],
): Promise<boolean> {
  const materials = cachedMaterials ?? getMaterialsFromMasterStore();
  const safeBatchSize = Math.max(1, Number(normalizedRecipe.batchSize) || 50);

  const buildPayload = (matList: MasterMaterial[]) => {
    const mergedByMatId = new Map<number, number>();
    for (const ing of normalizedRecipe.ingredients) {
      const mat = matList.find((m) => m.code === ing.materialCode);
      const numMatId = mat ? Number(mat.id) : NaN;
      if (!Number.isNaN(numMatId) && numMatId > 0) {
        const qBatch = Math.max(0, Number(ing.qtyPerBatch) || 0);
        mergedByMatId.set(numMatId, (mergedByMatId.get(numMatId) ?? 0) + qBatch);
      }
    }
    return Array.from(mergedByMatId.entries()).map(([materialId, qBatch]) => ({
      materialId,
      qty: Number((qBatch / safeBatchSize).toFixed(4)),
      qtyPerBatch: Number(qBatch.toFixed(4)),
    }));
  };

  let itemsPayload = buildPayload(materials);

  // Nếu có dòng NL chưa tìm thấy ID số trong cache local -> gọi API /materials lấy ID thật từ MySQL
  if (itemsPayload.length < normalizedRecipe.ingredients.length) {
    try {
      const remoteMats = await httpRequest<
        Array<{ id: number; code: string; name: string; unit: string; unitPrice?: number }>
      >('/materials?includeHidden=true');
      if (Array.isArray(remoteMats) && remoteMats.length > 0) {
        const mapped: MasterMaterial[] = remoteMats.map((m) => ({
          id: String(m.id),
          code: m.code,
          name: m.name,
          unit: m.unit,
          price: Number(m.unitPrice ?? 0),
          minStock: 0,
          currentStock: 0,
          supplierId: '',
          note: '',
          active: true,
        }));
        itemsPayload = buildPayload(mapped);
      }
    } catch {
      // ignore
    }
  }

  try {
    await httpRequest(`/recipes/products/${productId}`, {
      method: 'PUT',
      body: JSON.stringify({
        batchSize: safeBatchSize,
        ingredients: itemsPayload,
      }),
    });
    return true;
  } catch (err) {
    console.error(
      `[batchConversionStore] Lỗi đồng bộ công thức mẻ lên Backend PUT /recipes/products/${productId}:`,
      err,
    );
    return false;
  }
}

async function syncNewProductRecipeWithRetry(
  normalizedRecipe: ProductBatchRecipe,
): Promise<void> {
  const delays = [400, 900, 1600, 2800];
  for (const ms of delays) {
    await new Promise((r) => setTimeout(r, ms));
    const cachedProds = readMasterList<{ id: string; code: string }>(
      MASTER_KEYS.products,
    );
    const cachedMatch = cachedProds.find((p) => p.code === normalizedRecipe.sku);
    let realId = cachedMatch ? Number(cachedMatch.id) : NaN;

    if (Number.isNaN(realId) || realId <= 0) {
      try {
        const remoteProds = await httpRequest<Array<{ id: number; code: string }>>(
          '/products?includeHidden=true',
        );
        const found = (remoteProds ?? []).find((p) => p.code === normalizedRecipe.sku);
        if (found && Number(found.id) > 0) {
          realId = Number(found.id);
        }
      } catch {
        // retry next tick
      }
    }

    if (!Number.isNaN(realId) && realId > 0) {
      await pushRecipeToBackend(realId, normalizedRecipe);
      return;
    }
  }
}

export function saveBatchRecipeForProduct(recipe: ProductBatchRecipe): void {
  try {
    // Tự động gộp các dòng trùng cùng materialCode (cộng dồn định lượng/mẻ) trước khi lưu
    const mergedIngMap = new Map<string, BatchIngredientLine>();
    for (const ing of recipe.ingredients || []) {
      const key = (ing.materialCode || ing.materialName || '').trim();
      if (!key) continue;
      const existing = mergedIngMap.get(key);
      if (existing) {
        existing.qtyPerBatch = Number(
          ((Number(existing.qtyPerBatch) || 0) + (Number(ing.qtyPerBatch) || 0)).toFixed(4),
        );
      } else {
        mergedIngMap.set(key, { ...ing });
      }
    }
    const normalizedRecipe: ProductBatchRecipe = {
      ...recipe,
      ingredients: Array.from(mergedIngMap.values()),
    };

    const raw = localStorage.getItem(STORAGE_KEY_BATCH_RECIPES);
    const saved = raw ? (JSON.parse(raw) as Record<string, ProductBatchRecipe>) : {};
    saved[normalizedRecipe.sku] = normalizedRecipe;
    localStorage.setItem(STORAGE_KEY_BATCH_RECIPES, JSON.stringify(saved));
    window.dispatchEvent(new Event(KITCHEN_PRODUCTION_EVENT));

    // Đồng bộ công thức với Backend API /recipes:
    // - Sản phẩm đã có ID số -> PUT ngay
    // - Sản phẩm vừa tạo mới (ID tạm "p_...") -> tự động chờ POST /products xong lấy ID thật từ MySQL rồi PUT công thức!
    const products = readMasterList<{ id: string; code: string }>(MASTER_KEYS.products);
    const prod = products.find((p) => p.code === normalizedRecipe.sku);
    const numProdId = prod ? Number(prod.id) : NaN;
    if (!Number.isNaN(numProdId) && numProdId > 0) {
      void pushRecipeToBackend(numProdId, normalizedRecipe);
    } else {
      void syncNewProductRecipeWithRetry(normalizedRecipe);
    }
  } catch (e) {
    console.error('[batchConversionStore] Lỗi lưu công thức mẻ saveBatchRecipeForProduct():', e);
  }
}

export function getBatchOverrides(dateKey: string): Record<string, number> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_BATCH_OVERRIDES);
    if (!raw) return {};
    const all = JSON.parse(raw) as Record<string, Record<string, number>>;
    return all[dateKey] ?? {};
  } catch (err) {
    console.error(`[batchConversionStore] Lỗi đọc số mẻ ghi đè getBatchOverrides("${dateKey}"):`, err);
    return {};
  }
}

export function saveBatchOverride(dateKey: string, sku: string, batchCount: number): void {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_BATCH_OVERRIDES);
    const all = raw ? (JSON.parse(raw) as Record<string, Record<string, number>>) : {};
    if (!all[dateKey]) all[dateKey] = {};
    all[dateKey][sku] = Math.max(0, batchCount);
    localStorage.setItem(STORAGE_KEY_BATCH_OVERRIDES, JSON.stringify(all));
    window.dispatchEvent(new Event(KITCHEN_PRODUCTION_EVENT));
  } catch (e) {
    console.error('Error saving batch override:', e);
  }
}

export function clearBatchOverride(dateKey: string, sku: string): void {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_BATCH_OVERRIDES);
    if (!raw) return;
    const all = JSON.parse(raw) as Record<string, Record<string, number>>;
    if (all[dateKey]) {
      delete all[dateKey][sku];
      localStorage.setItem(STORAGE_KEY_BATCH_OVERRIDES, JSON.stringify(all));
      window.dispatchEvent(new Event(KITCHEN_PRODUCTION_EVENT));
    }
  } catch (err) {
    console.error(`[batchConversionStore] Lỗi xoá số mẻ ghi đè clearBatchOverride("${dateKey}", "${sku}"):`, err);
  }
}

export function calculateSuggestedBatches(
  requiredQty: number,
  batchSize: number,
  step = 0.5,
): number {
  if (requiredQty <= 0 || batchSize <= 0) return 0;
  const exact = requiredQty / batchSize;
  const safeStep = step > 0 ? step : 0.5;
  return Number((Math.ceil(exact / safeStep) * safeStep).toFixed(2));
}
