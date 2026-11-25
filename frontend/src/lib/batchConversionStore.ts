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

export function saveBatchRecipeForProduct(recipe: ProductBatchRecipe): void {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_BATCH_RECIPES);
    const saved = raw ? (JSON.parse(raw) as Record<string, ProductBatchRecipe>) : {};
    saved[recipe.sku] = recipe;
    localStorage.setItem(STORAGE_KEY_BATCH_RECIPES, JSON.stringify(saved));
    window.dispatchEvent(new Event(KITCHEN_PRODUCTION_EVENT));

    // Đồng bộ công thức với Backend API /recipes nếu tìm thấy ID số của sản phẩm & nguyên liệu
    const materials = getMaterialsFromMasterStore();
    const products = readMasterList<{ id: string; code: string }>(MASTER_KEYS.products);
    const prod = products.find((p) => p.code === recipe.sku);
    const numProdId = prod ? Number(prod.id) : NaN;
    if (!Number.isNaN(numProdId) && numProdId > 0) {
      const itemsPayload = recipe.ingredients
        .map((ing) => {
          const mat = materials.find((m) => m.code === ing.materialCode);
          const numMatId = mat ? Number(mat.id) : NaN;
          if (!Number.isNaN(numMatId) && numMatId > 0) {
            return {
              materialId: numMatId,
              qty: Number((ing.qtyPerBatch / Math.max(1, recipe.batchSize)).toFixed(4)),
            };
          }
          return null;
        })
        .filter(Boolean);

      void httpRequest(`/recipes/products/${numProdId}`, {
        method: 'PUT',
        body: JSON.stringify({ ingredients: itemsPayload }),
      }).catch((err) => {
        console.error(`[batchConversionStore] Lỗi đồng bộ công thức mẻ lên Backend PUT /recipes/products/${numProdId}:`, err);
      });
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
