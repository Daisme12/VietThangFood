import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Select, MenuItem, FormControl, ListSubheader } from '@mui/material';
import { commonSelectSx, commonMenuProps } from '../../styles/commonUiTheme';
import {
  PrinterOutlined,
  SearchOutlined,
  ArrowLeftOutlined,
  AppstoreOutlined,
  ExperimentOutlined,
  ReloadOutlined,
  EditOutlined,
  DeleteOutlined,
  PlusOutlined,
  PlusCircleOutlined,
  CheckCircleOutlined,
  FireOutlined,
  DownOutlined,
  RightOutlined,
} from '@ant-design/icons';
import {
  getSystemToday,
  getTodayDateStr,
  getTomorrowDateStr,
  formatDisplayDate,
} from '../../lib/formatters';
import {
  DateRangePicker,
  DateRangePickerValue,
} from '../../components/ui/DateRangePicker';
import {
  KitchenProductionItem,
  getKitchenProductionList,
  getSharedDateFilter,
  saveSharedDateFilter,
  syncOrdersFromBackend,
  KITCHEN_PRODUCTION_EVENT,
} from '../../lib/kitchenProductionStore';
import {
  ProductBatchRecipe,
  BatchIngredientLine,
  getAllBatchRecipes,
  getBatchRecipeForProduct,
  calculateSuggestedBatches,
  syncBatchRecipesFromBackend,
} from '../../lib/batchConversionStore';
import {
  MASTER_KEYS,
  MasterCategory,
  MasterProduct,
  refreshMasterList,
  useMasterList,
} from '../../lib/masterDataStore';
import { httpRequest } from '../../lib/httpClient';
import { showNotify } from '../../lib/notify';

interface KitchenBatchPlanResponse {
  dateKey: string;
  overrides: Record<string, number>;
  hiddenSkus: string[];
  addedItems: KitchenProductionItem[];
}

export interface EnrichedBatchRow {
  item: KitchenProductionItem;
  recipe: ProductBatchRecipe;
  exactBatches: number;
  suggestedBatches: number;
  finalBatches: number;
  isOverridden: boolean;
  actualProducedQty: number;
  totalIngredients: Array<BatchIngredientLine & { totalQty: number }>;
}

export interface AggregatedMaterialRow {
  materialCode: string;
  materialName: string;
  unit: string;
  totalQtyAllBatches: number;
  usedByProducts: Array<{
    sku: string;
    name: string;
    batches: number;
    qtyPerBatch: number;
    totalQty: number;
  }>;
}

export const KitchenBatchConversionPage: React.FC = () => {
  const navigate = useNavigate();

  // Đồng bộ ngày lọc với trang Tổng bếp sản xuất
  const [selectedDayTab, setSelectedDayTab] = useState<'today' | 'tomorrow' | null>(
    () => getSharedDateFilter().selectedDayTab,
  );
  const [dateRange, setDateRange] = useState<DateRangePickerValue>(() => {
    const shared = getSharedDateFilter();
    return {
      from: shared.from,
      to: shared.to,
    };
  });

  useEffect(() => {
    saveSharedDateFilter(dateRange.from, dateRange.to, selectedDayTab);
  }, [dateRange, selectedDayTab]);

  const [searchKeyword, setSearchKeyword] = useState<string>('');

  // Lưu trạng thái mở xem nguyên vật liệu khi ấn vào dòng sản phẩm
  const [expandedSkus, setExpandedSkus] = useState<Record<string, boolean>>({});
  // Lưu trạng thái mở xem danh sách sản phẩm khi ấn vào dòng nguyên vật liệu (Bảng 2)
  const [expandedMaterials, setExpandedMaterials] = useState<Record<string, boolean>>({});

  const [items, setItems] = useState<KitchenProductionItem[]>(() =>
    getKitchenProductionList(dateRange),
  );
  const [recipesMap, setRecipesMap] = useState<Record<string, ProductBatchRecipe>>(() =>
    getAllBatchRecipes(),
  );

  const activeDateStr = useMemo(() => {
    if (selectedDayTab === 'today') return getTodayDateStr();
    if (selectedDayTab === 'tomorrow') return getTomorrowDateStr();
    if (dateRange.from) return formatDisplayDate(dateRange.from);
    return getTodayDateStr();
  }, [selectedDayTab, dateRange.from]);

  const planDateKey = useMemo(() => {
    if (selectedDayTab === 'today') return getTodayDateStr();
    if (selectedDayTab === 'tomorrow') return getTomorrowDateStr();
    const fromStr = dateRange.from ? formatDisplayDate(dateRange.from) : getTodayDateStr();
    const toStr = dateRange.to ? formatDisplayDate(dateRange.to) : fromStr;
    return fromStr === toStr ? fromStr : `${fromStr}_${toStr}`;
  }, [selectedDayTab, dateRange.from, dateRange.to]);

  const [overridesMap, setOverridesMap] = useState<Record<string, number>>({});
  const [hiddenSkus, setHiddenSkus] = useState<string[]>([]);
  const [addedItems, setAddedItems] = useState<KitchenProductionItem[]>([]);
  const productsMaster = useMasterList<MasterProduct>(MASTER_KEYS.products);
  const categoriesMaster = useMasterList<MasterCategory>(MASTER_KEYS.categories);

  const [isAddRowOpen, setIsAddRowOpen] = useState(false);
  const [selectedAddProductId, setSelectedAddProductId] = useState<string>('');
  const [addProductSearch, setAddProductSearch] = useState<string>('');

  const loadBatchPlanFromDb = useCallback(async (dateKey: string) => {
    try {
      const data = await httpRequest<KitchenBatchPlanResponse>(
        `/settings/kitchen-batch-plan?dateKey=${encodeURIComponent(dateKey)}`,
      );
      setOverridesMap(data?.overrides ?? {});
      setHiddenSkus(Array.isArray(data?.hiddenSkus) ? data.hiddenSkus : []);
      setAddedItems(Array.isArray(data?.addedItems) ? data.addedItems : []);
    } catch (err) {
      console.error('[KitchenBatchConversionPage] Lỗi tải kế hoạch mẻ từ MySQL:', err);
    }
  }, []);

  const persistBatchPlan = useCallback(
    async (next: {
      overrides: Record<string, number>;
      hiddenSkus: string[];
      addedItems: KitchenProductionItem[];
    }): Promise<boolean> => {
      try {
        await httpRequest('/settings/kitchen-batch-plan', {
          method: 'PUT',
          body: JSON.stringify({
            dateKey: planDateKey,
            overrides: next.overrides,
            hiddenSkus: next.hiddenSkus,
            addedItems: next.addedItems,
          }),
        });
        setOverridesMap(next.overrides);
        setHiddenSkus(next.hiddenSkus);
        setAddedItems(next.addedItems);
        return true;
      } catch (err: any) {
        console.error('[KitchenBatchConversionPage] Lỗi lưu kế hoạch mẻ lên MySQL:', err);
        showNotify(
          'error',
          `Không lưu được kế hoạch mẻ lên cơ sở dữ liệu: ${err?.message || 'Lỗi kết nối máy chủ'}`,
        );
        return false;
      }
    },
    [planDateKey],
  );

  useEffect(() => {
    // Dọn các key localStorage cũ nếu từng tồn tại trên trình duyệt
    try {
      localStorage.removeItem('vt_batch_hidden_skus_v1');
      localStorage.removeItem('vt_batch_added_items_v1');
      localStorage.removeItem('vietthang_batch_overrides_v3');
    } catch {
      // ignore
    }
    void syncOrdersFromBackend();
    void syncBatchRecipesFromBackend().then((synced) => {
      setRecipesMap(synced);
    });
  }, []);

  useEffect(() => {
    void loadBatchPlanFromDb(planDateKey);
  }, [planDateKey, loadBatchPlanFromDb]);

  useEffect(() => {
    const reloadOrders = () => {
      setItems(getKitchenProductionList(dateRange));
      setRecipesMap(getAllBatchRecipes());
    };
    const handleGlobalRefresh = () => {
      reloadOrders();
      void loadBatchPlanFromDb(planDateKey);
    };
    reloadOrders();
    window.addEventListener(KITCHEN_PRODUCTION_EVENT, reloadOrders);
    window.addEventListener('vt-master-data-changed', reloadOrders);
    window.addEventListener('vietthang_app_global_refresh', handleGlobalRefresh);
    return () => {
      window.removeEventListener(KITCHEN_PRODUCTION_EVENT, reloadOrders);
      window.removeEventListener('vt-master-data-changed', reloadOrders);
      window.removeEventListener('vietthang_app_global_refresh', handleGlobalRefresh);
    };
  }, [dateRange, planDateKey, loadBatchPlanFromDb]);

  const mergedItems = useMemo(() => {
    const hiddenSet = new Set(hiddenSkus);
    const baseVisible = items.filter((it) => !hiddenSet.has(it.sku));
    const existingSkus = new Set(baseVisible.map((it) => it.sku));
    const extraVisible = addedItems.filter(
      (it) => !hiddenSet.has(it.sku) && !existingSkus.has(it.sku),
    );
    return [...baseVisible, ...extraVisible];
  }, [items, hiddenSkus, addedItems]);

  const activeTableSkuSet = useMemo(
    () => new Set(mergedItems.map((it) => it.sku)),
    [mergedItems],
  );

  const availableProductsToAdd = useMemo(
    () => productsMaster.list.filter((p) => p.active !== false),
    [productsMaster.list],
  );

  const filteredAddProducts = useMemo(() => {
    const kw = addProductSearch.trim().toLowerCase();
    if (!kw) return availableProductsToAdd;
    return availableProductsToAdd.filter(
      (p) =>
        p.code.toLowerCase().includes(kw) ||
        p.name.toLowerCase().includes(kw),
    );
  }, [availableProductsToAdd, addProductSearch]);

  const handleToggleDay = (tab: 'today' | 'tomorrow') => {
    setSelectedDayTab(tab);
    const target = getSystemToday();
    if (tab === 'tomorrow') {
      target.setDate(target.getDate() + 1);
    }
    setDateRange({
      from: new Date(target.getFullYear(), target.getMonth(), target.getDate(), 0, 0, 0),
      to: new Date(target.getFullYear(), target.getMonth(), target.getDate(), 23, 59, 59),
    });
  };

  // Tính toán quy đổi từ Tổng Bếp sang Số Mẻ
  const batchRows: EnrichedBatchRow[] = useMemo(() => {
    return mergedItems
      .filter((it) => {
        if (searchKeyword.trim()) {
          const kw = searchKeyword.toLowerCase();
          const recipe = recipesMap[it.sku] || getBatchRecipeForProduct(it.sku, it.name, it.unit);
          const matchSku = it.sku.toLowerCase().includes(kw);
          const matchName = it.name.toLowerCase().includes(kw);
          const matchCat = (it.category || '').toLowerCase().includes(kw);
          const matchIng = recipe.ingredients.some(
            (ing) =>
              ing.materialName.toLowerCase().includes(kw) ||
              ing.materialCode.toLowerCase().includes(kw),
          );
          if (!matchSku && !matchName && !matchCat && !matchIng) return false;
        }
        return true;
      })
      .map((it) => {
        const recipe = recipesMap[it.sku] || getBatchRecipeForProduct(it.sku, it.name, it.unit);
        const batchSize = Math.max(1, recipe.batchSize || 50);
        const exactBatches = it.totalPlanQty > 0 ? it.totalPlanQty / batchSize : 0;
        const suggestedBatches = calculateSuggestedBatches(it.totalPlanQty, batchSize, 0.5);
        const hasOverride = overridesMap[it.sku] !== undefined;
        const finalBatches = hasOverride ? overridesMap[it.sku] : suggestedBatches;
        const actualProducedQty = Math.round(finalBatches * batchSize);

        const totalIngredients = recipe.ingredients.map((ing) => ({
          ...ing,
          totalQty: Number((ing.qtyPerBatch * finalBatches).toFixed(2)),
        }));

        return {
          item: it,
          recipe,
          exactBatches,
          suggestedBatches,
          finalBatches,
          isOverridden: hasOverride,
          actualProducedQty,
          totalIngredients,
        };
      });
  }, [mergedItems, searchKeyword, recipesMap, overridesMap]);

  // Chia danh sách làm 2 cột song song khi IN RA SẢN XUẤT (Chỉ gồm Số mẻ & Số lượng)
  const { printLeftRows, printRightRows } = useMemo(() => {
    const mid = Math.ceil(batchRows.length / 2);
    return {
      printLeftRows: batchRows.slice(0, mid),
      printRightRows: batchRows.slice(mid),
    };
  }, [batchRows]);

  // Cộng gộp tổng nguyên vật liệu cần xuất cho toàn bộ các mẻ
  const aggregatedMaterials: AggregatedMaterialRow[] = useMemo(() => {
    const map = new Map<string, AggregatedMaterialRow>();

    batchRows.forEach((row) => {
      if (row.finalBatches <= 0) return;
      row.recipe.ingredients.forEach((ing) => {
        const key = ing.materialCode;
        const totalForProduct = Number((ing.qtyPerBatch * row.finalBatches).toFixed(2));
        const existing = map.get(key);

        if (!existing) {
          map.set(key, {
            materialCode: ing.materialCode,
            materialName: ing.materialName,
            unit: ing.unit,
            totalQtyAllBatches: totalForProduct,
            usedByProducts: [
              {
                sku: row.item.sku,
                name: row.item.name,
                batches: row.finalBatches,
                qtyPerBatch: ing.qtyPerBatch,
                totalQty: totalForProduct,
              },
            ],
          });
        } else {
          existing.totalQtyAllBatches = Number(
            (existing.totalQtyAllBatches + totalForProduct).toFixed(2),
          );
          existing.usedByProducts.push({
            sku: row.item.sku,
            name: row.item.name,
            batches: row.finalBatches,
            qtyPerBatch: ing.qtyPerBatch,
            totalQty: totalForProduct,
          });
        }
      });
    });

    return Array.from(map.values());
  }, [batchRows]);

  const summary = useMemo(() => {
    return batchRows.reduce(
      (acc, r) => {
        acc.totalItems += 1;
        acc.totalPlanQty += r.item.totalPlanQty || 0;
        acc.totalBatches = Number((acc.totalBatches + (r.finalBatches || 0)).toFixed(2));
        acc.totalActualProduced += r.actualProducedQty || 0;
        return acc;
      },
      {
        totalItems: 0,
        totalPlanQty: 0,
        totalBatches: 0,
        totalActualProduced: 0,
      },
    );
  }, [batchRows]);

  const handleAdjustBatch = async (sku: string, newBatchCount: number) => {
    const safeVal = Math.max(0, Number(newBatchCount.toFixed(2)));
    const nextOverrides = { ...overridesMap, [sku]: safeVal };
    await persistBatchPlan({
      overrides: nextOverrides,
      hiddenSkus,
      addedItems,
    });
  };

  const handleResetBatch = async (sku: string) => {
    const nextOverrides = { ...overridesMap };
    delete nextOverrides[sku];
    const ok = await persistBatchPlan({
      overrides: nextOverrides,
      hiddenSkus,
      addedItems,
    });
    if (ok) {
      showNotify('success', `Đã đặt lại số mẻ mặc định cho ${sku}`);
    }
  };

  const handleDeleteRow = async (item: KitchenProductionItem) => {
    const nextAdded = addedItems.filter((it) => it.sku !== item.sku);
    const nextHidden = Array.from(new Set([...hiddenSkus, item.sku]));
    const nextOverrides = { ...overridesMap };
    delete nextOverrides[item.sku];
    const ok = await persistBatchPlan({
      overrides: nextOverrides,
      hiddenSkus: nextHidden,
      addedItems: nextAdded,
    });
    if (ok) {
      showNotify('success', `Đã xoá "${item.name}"`);
    }
  };

  const handleAddRow = async () => {
    const prod = availableProductsToAdd.find((p) => p.id === selectedAddProductId);
    if (!prod) {
      showNotify('warning', 'Vui lòng chọn sản phẩm cần thêm!');
      return;
    }

    const alreadyInTable = activeTableSkuSet.has(prod.code);
    if (alreadyInTable) {
      const existingRow = batchRows.find((r) => r.item.sku === prod.code);
      const currentBatches = existingRow ? existingRow.finalBatches : 0;
      const nextOverrides = {
        ...overridesMap,
        [prod.code]: Number((currentBatches + 1).toFixed(2)),
      };
      const ok = await persistBatchPlan({
        overrides: nextOverrides,
        hiddenSkus,
        addedItems,
      });
      if (ok) {
        setSelectedAddProductId('');
        setIsAddRowOpen(false);
        showNotify('success', `Đã tăng thêm +1 mẻ cho "${prod.name}"`);
      }
      return;
    }

    // Nếu sản phẩm từng bị xoá khỏi danh sách -> khôi phục lại
    const nextHidden = hiddenSkus.filter((s) => s !== prod.code);

    // Nếu sản phẩm chưa có trong danh sách đơn -> thêm vào addedItems với 1 mẻ mặc định
    let nextAdded = addedItems;
    if (!items.some((it) => it.sku === prod.code) && !addedItems.some((it) => it.sku === prod.code)) {
      const catName =
        categoriesMaster.list.find((c) => c.id === prod.categoryId)?.name || 'Sản phẩm';
      const newItem: KitchenProductionItem = {
        id: `batch_manual_${prod.id}_${Date.now()}`,
        sku: prod.code,
        name: prod.name,
        category: catName,
        unit: prod.unit || 'Chai',
        orderDeliveryQty: 0,
        morningStock: 0,
        isStockNegative: false,
        effectiveStock: 0,
        shortageQty: 0,
        safetyBufferPercent: 0,
        safetyBufferQty: 0,
        totalPlanQty: 0,
        neededQty: 0,
        status: 'pending',
        sourceOrders: [],
        dateStr: activeDateStr,
      };
      nextAdded = [...addedItems, newItem];
    }

    const nextOverrides = { ...overridesMap, [prod.code]: 1 };
    const ok = await persistBatchPlan({
      overrides: nextOverrides,
      hiddenSkus: nextHidden,
      addedItems: nextAdded,
    });
    if (ok) {
      setSelectedAddProductId('');
      setIsAddRowOpen(false);
      showNotify('success', `Đã thêm "${prod.name}" (1 mẻ)`);
    }
  };

  const hasCustomBatchChanges =
    hiddenSkus.length > 0 ||
    addedItems.length > 0 ||
    Object.keys(overridesMap).length > 0;

  const handleRestoreDefaultBatchList = async () => {
    try {
      await httpRequest(
        `/settings/kitchen-batch-plan?dateKey=${encodeURIComponent(planDateKey)}`,
        { method: 'DELETE' },
      );
      setHiddenSkus([]);
      setAddedItems([]);
      setOverridesMap({});
      setIsAddRowOpen(false);
      showNotify('success', `Đã khôi phục mặc định (${activeDateStr})!`);
    } catch (err: any) {
      console.error('[KitchenBatchConversionPage] Lỗi khôi phục mặc định trên MySQL:', err);
      showNotify(
        'error',
        `Không khôi phục được trên cơ sở dữ liệu: ${err?.message || 'Lỗi kết nối máy chủ'}`,
      );
    }
  };

  const toggleExpandRow = (sku: string) => {
    setExpandedSkus((prev) => ({
      ...prev,
      [sku]: !prev[sku],
    }));
  };

  // Mở trang sửa sản phẩm để chỉnh công thức 1 mẻ
  const handleGoToEditProductRecipe = (sku: string) => {
    const found = productsMaster.list.find((p) => p.code === sku);
    if (found) {
      navigate(`/catalog/products?edit=${found.id}`);
    } else {
      navigate('/catalog/products');
    }
  };

  return (
    <div className="space-y-3 pb-16">
      {/* SUB-HEADER ĐIỀU HƯỚNG NHANH (ĐỒNG BỘ VỚI TRANG TỔNG BẾP SẢN XUẤT) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 print:hidden">
        <div className="flex items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => navigate('/kitchen/production')}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-700 hover:text-blue-600 hover:border-blue-300 font-bold shadow-2xs transition cursor-pointer"
          >
            <ArrowLeftOutlined />
            <span>Quay lại Tổng bếp sản xuất</span>
          </button>
          <span className="text-slate-400">/</span>
          <span className="font-extrabold text-slate-800 uppercase tracking-wide">
            QUY ĐỔI MẺ SẢN XUẤT &amp; NGUYÊN LIỆU
          </span>
        </div>

        {/* Cụm điều hướng nhanh: Danh sách đơn hàng - Tổng bếp sản xuất - Quy đổi Mẻ & Nguyên liệu - Tạo phiếu mới */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-slate-200/80 p-1 rounded-xl text-xs border border-slate-300/60 overflow-x-auto whitespace-nowrap">
            <button
              type="button"
              onClick={() => navigate('/orders/list')}
              className="h-8 px-3.5 rounded-lg text-slate-600 hover:text-slate-900 text-xs font-semibold hover:bg-white/60 transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <CheckCircleOutlined className="text-emerald-600" />
              <span>Danh sách đơn hàng</span>
            </button>

            <button
              type="button"
              onClick={() => navigate('/kitchen/production')}
              className="h-8 px-3.5 rounded-lg text-slate-600 hover:text-slate-900 text-xs font-semibold hover:bg-white/60 transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <FireOutlined className="text-rose-500" />
              <span>Tổng bếp sản xuất</span>
            </button>

            <button
              type="button"
              className="h-8 px-3.5 rounded-lg bg-white text-slate-900 text-xs font-bold shadow-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition"
            >
              <AppstoreOutlined className="text-blue-600" />
              <span>Quy đổi Mẻ &amp; Nguyên liệu</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => navigate('/orders/add')}
            className="h-10 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs whitespace-nowrap"
          >
            <PlusCircleOutlined />
            <span>Tạo phiếu hàng</span>
          </button>
        </div>
      </div>

      {/* THANH TIÊU ĐỀ ĐEN GỌN GÀNG - KHÔNG TRÀN NGANG */}
      <div className="bg-[#0b1329] border border-slate-800 rounded-2xl px-5 py-3 shadow-md flex flex-wrap items-center justify-between gap-3 text-white print:hidden">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2">
            <AppstoreOutlined className="text-amber-400 text-base" />
            <span className="text-sm font-extrabold text-white uppercase tracking-wider">
              Quy đổi Mẻ Sản Xuất ({activeDateStr})
            </span>
          </div>

          <span className="px-2.5 py-1 rounded-lg bg-white/10 text-slate-100 text-xs font-bold">
            {summary.totalItems} món
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-rose-500/15 text-rose-200 text-xs font-bold">
            Tổng Bếp cần: <strong>{summary.totalPlanQty.toLocaleString('vi-VN')} SP</strong>
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-200 text-xs font-bold">
            Quy đổi: <strong>{summary.totalBatches.toLocaleString('vi-VN')} MẺ</strong>
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-200 text-xs font-bold">
            Thực nấu: <strong>{summary.totalActualProduced.toLocaleString('vi-VN')} SP</strong>
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold transition flex items-center gap-1.5 cursor-pointer shadow-xs border border-emerald-500 uppercase tracking-wide"
          >
            <PrinterOutlined />
            <span>In ra sản xuất</span>
          </button>

          <div className="flex items-center rounded-xl bg-slate-800 p-0.5 border border-slate-700 text-xs font-semibold">
            <button
              type="button"
              onClick={() => handleToggleDay('today')}
              className={`px-3 py-1 rounded-lg transition cursor-pointer uppercase ${
                selectedDayTab === 'today'
                  ? 'bg-white text-slate-900 font-extrabold'
                  : 'text-slate-300 hover:text-white font-bold'
              }`}
            >
              Hôm nay
            </button>
            <button
              type="button"
              onClick={() => handleToggleDay('tomorrow')}
              className={`px-3 py-1 rounded-lg transition cursor-pointer uppercase ${
                selectedDayTab === 'tomorrow'
                  ? 'bg-white text-slate-900 font-extrabold'
                  : 'text-slate-300 hover:text-white font-bold'
              }`}
            >
              Ngày mai
            </button>
          </div>
        </div>
      </div>

      {/* BỘ LỌC ĐƠN GIẢN (NGÀY + TÌM KIẾM) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs print:hidden">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
          <DateRangePicker
            value={dateRange}
            onChange={(val) => {
              setDateRange(val);
              const todayStr = getTodayDateStr();
              const tomorrowStr = getTomorrowDateStr();
              const fromStr = val.from ? formatDisplayDate(val.from) : '';
              const toStr = val.to ? formatDisplayDate(val.to) : '';
              if (fromStr === todayStr && toStr === todayStr) {
                setSelectedDayTab('today');
              } else if (fromStr === tomorrowStr && toStr === tomorrowStr) {
                setSelectedDayTab('tomorrow');
              } else {
                setSelectedDayTab(null);
              }
            }}
            className="w-full"
          />

          <div className="relative">
            <SearchOutlined className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm pointer-events-none" />
            <input
              type="text"
              placeholder="Tìm mã SP, tên món, nguyên vật liệu..."
              value={searchKeyword}
              onChange={(e) => setSearchKeyword(e.target.value)}
              className="w-full h-10 pl-9 pr-8 text-xs rounded-xl border border-slate-200 bg-white text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none transition"
            />
            {searchKeyword && (
              <button
                type="button"
                onClick={() => setSearchKeyword('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 text-xs font-bold cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* BẢN IN A4 NGANG 2 CỘT SONG SONG: CHỈ GỒM SỐ MẺ & SỐ LƯỢNG              */}
      {/* ===================================================================== */}
      <style>{`
        @media print {
          @page {
            size: A4 landscape;
            margin: 6mm 8mm;
          }
          .print-hidden,
          .print\\:hidden {
            display: none !important;
          }
          body, html {
            background: #fff !important;
            color: #000 !important;
          }
        }
      `}</style>
      <div className="hidden print:block w-full">
        <div className="border-b-2 border-slate-900 pb-1.5 mb-2.5 flex items-center justify-between">
          <div className="flex items-baseline gap-3">
            <h1 className="text-base font-black uppercase text-slate-900">
              TỔNG LƯỢNG SẢN XUẤT NGÀY HÔM NAY
            </h1>
            <span className="text-xs font-bold text-slate-700">
              Ngày: <strong className="text-slate-900">{activeDateStr}</strong>
            </span>
          </div>
          <div className="text-xs font-bold text-slate-900">
            Tổng: <strong>{batchRows.length} món</strong> •{' '}
            <strong>{summary.totalBatches.toLocaleString('vi-VN')} mẻ</strong> •{' '}
            <strong>{summary.totalActualProduced.toLocaleString('vi-VN')} SP</strong>
          </div>
        </div>

        {/* 2 CỘT SONG SONG: CHỈ CẦN SỐ MẺ VÀ SỐ LƯỢNG */}
        <div className="grid grid-cols-2 gap-4 items-start">
          {[
            { rows: printLeftRows, offset: 0 },
            { rows: printRightRows, offset: printLeftRows.length },
          ].map((col, colIdx) => (
            <table
              key={colIdx}
              className="w-full border-collapse border border-slate-800 text-[11px]"
            >
              <thead>
                <tr className="bg-slate-200 text-slate-900 font-extrabold uppercase">
                  <th className="border border-slate-800 px-1.5 py-1 text-center w-8">STT</th>
                  <th className="border border-slate-800 px-2 py-1 text-left">SẢN PHẨM</th>
                  <th className="border border-slate-800 px-2 py-1 text-center w-20">SỐ MẺ</th>
                  <th className="border border-slate-800 px-2 py-1 text-right w-24">SỐ LƯỢNG</th>
                </tr>
              </thead>
              <tbody>
                {col.rows.map((r, i) => (
                  <tr key={r.item.id}>
                    <td className="border border-slate-800 px-1.5 py-1 text-center font-bold">
                      {col.offset + i + 1}
                    </td>
                    <td className="border border-slate-800 px-2 py-1">
                      <span className="font-bold text-slate-900">{r.item.name}</span>
                    </td>
                    <td className="border border-slate-800 px-2 py-1 text-center font-black text-xs">
                      {r.finalBatches.toLocaleString('vi-VN')} mẻ
                    </td>
                    <td className="border border-slate-800 px-2 py-1 text-right font-black text-xs">
                      {r.actualProducedQty.toLocaleString('vi-VN')} {r.item.unit}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
        </div>
      </div>

      {/* ===================================================================== */}
      {/* BẢNG 1 (WEB): BẢNG QUY ĐỔI MẺ GỌN GÀNG - ẤN VÀO DÒNG HIỆN NGUYÊN LIỆU */}
      {/* ===================================================================== */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden print:hidden">
        <div className="bg-slate-50 border-b border-slate-200 px-5 py-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
            1. BẢNG QUY ĐỔI TỪ TỔNG BẾP SANG SỐ MẺ SẢN XUẤT
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!hasCustomBatchChanges}
              onClick={handleRestoreDefaultBatchList}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 px-3.5 py-1.5 text-xs font-extrabold text-slate-700 shadow-2xs transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              title="Khôi phục toàn bộ danh sách món và số mẻ về mặc định theo Tổng bếp"
            >
              <ReloadOutlined />
              <span>Lấy lại mặc định</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (!isAddRowOpen && productsMaster.list.length === 0) {
                  void refreshMasterList<MasterProduct>(MASTER_KEYS.products);
                }
                setIsAddRowOpen((prev) => !prev);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0d5c46] hover:bg-[#0a4837] px-3.5 py-1.5 text-xs font-extrabold text-white shadow-2xs transition cursor-pointer"
            >
              <PlusOutlined />
              <span>Thêm dòng</span>
            </button>
          </div>
        </div>

        {isAddRowOpen && (
          <div className="bg-emerald-50/80 border-b border-emerald-200 px-5 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 flex-1 min-w-0">
              <span className="text-xs font-extrabold text-emerald-950 whitespace-nowrap">
                Chọn sản phẩm thêm vào mẻ ({activeDateStr}):
              </span>
              <FormControl size="small" sx={{ minWidth: 320, maxWidth: 440, flex: '1 1 320px' }}>
                <Select
                  displayEmpty
                  value={selectedAddProductId}
                  onChange={(e) => {
                    setSelectedAddProductId(String(e.target.value));
                    setAddProductSearch('');
                  }}
                  onClose={() => setAddProductSearch('')}
                  sx={commonSelectSx}
                  MenuProps={{
                    ...commonMenuProps,
                    autoFocus: false,
                  }}
                >
                  <ListSubheader
                    sx={{
                      bgcolor: '#ffffff',
                      pt: 1,
                      pb: 1,
                      px: 1.5,
                      borderBottom: '1px solid #e2e8f0',
                      lineHeight: 'normal',
                    }}
                    onKeyDown={(e) => e.stopPropagation()}
                  >
                    <div className="relative flex items-center">
                      <SearchOutlined className="absolute left-2.5 text-slate-400 text-xs pointer-events-none" />
                      <input
                        type="text"
                        value={addProductSearch}
                        onChange={(e) => setAddProductSearch(e.target.value)}
                        onKeyDown={(e) => e.stopPropagation()}
                        placeholder="Tìm nhanh mã hoặc tên sản phẩm..."
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-7 pr-6 py-1.5 text-xs font-semibold text-slate-800 focus:bg-white focus:border-emerald-600 focus:outline-none"
                        autoFocus
                      />
                      {addProductSearch && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setAddProductSearch('');
                          }}
                          className="absolute right-2 text-[11px] text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  </ListSubheader>
                  <MenuItem value="">
                    <em className="text-slate-400 not-italic">-- Chọn sản phẩm cần nấu thêm --</em>
                  </MenuItem>
                  {filteredAddProducts.length === 0 ? (
                    <MenuItem disabled value="__empty__">
                      <span className="text-xs text-slate-400 italic">
                        Không tìm thấy sản phẩm phù hợp
                      </span>
                    </MenuItem>
                  ) : (
                    filteredAddProducts.map((p) => {
                      const inTable = activeTableSkuSet.has(p.code);
                      return (
                        <MenuItem key={p.id} value={p.id}>
                          <span>
                            {p.code} — {p.name} ({p.unit})
                          </span>
                          {inTable && (
                            <span className="ml-2 rounded-md bg-emerald-100 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-700">
                              Đã có trong bảng (+1 mẻ)
                            </span>
                          )}
                        </MenuItem>
                      );
                    })
                  )}
                </Select>
              </FormControl>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleAddRow}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0d5c46] hover:bg-[#0a4837] px-4 py-2 text-xs font-extrabold text-white shadow-2xs cursor-pointer"
              >
                <PlusOutlined /> Thêm vào bảng
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsAddRowOpen(false);
                  setSelectedAddProductId('');
                  setAddProductSearch('');
                }}
                className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-[#0f172a] text-white font-bold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="px-3 py-3 text-center w-12">STT</th>
                <th className="px-4 py-3">Sản Phẩm</th>
                <th className="px-4 py-3 text-right">Cần Nấu (Tổng Bếp)</th>
                <th className="px-4 py-3 text-center">1 Mẻ Chuẩn</th>
                <th className="px-4 py-3 text-center bg-amber-950/60 text-amber-300">
                  Số Mẻ Nấu (Sửa Được)
                </th>
                <th className="px-4 py-3 text-right bg-emerald-950/60 text-emerald-300">
                  Thực Nấu Ra Lò
                </th>
                <th className="px-3 py-3 text-center w-24">Thao tác</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-200 bg-white">
              {batchRows.map((row, idx) => {
                const {
                  item,
                  recipe,
                  exactBatches,
                  finalBatches,
                  isOverridden,
                  actualProducedQty,
                  totalIngredients,
                } = row;
                const isExpanded = !!expandedSkus[item.sku];

                return (
                  <React.Fragment key={item.id}>
                    <tr
                      onClick={() => toggleExpandRow(item.sku)}
                      className={`hover:bg-blue-50/40 transition cursor-pointer select-none ${
                        isExpanded ? 'bg-blue-50/30' : finalBatches === 0 ? 'opacity-60 bg-slate-50/40' : ''
                      }`}
                      title="Ấn vào dòng để xem nguyên vật liệu"
                    >
                      {/* STT */}
                      <td className="px-3 py-3.5 text-center font-bold text-slate-400">
                        {idx + 1}
                      </td>

                      {/* Sản phẩm */}
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2">
                          <span className="text-slate-400 text-[10px]">
                            {isExpanded ? <DownOutlined /> : <RightOutlined />}
                          </span>
                          <div>
                            <div className="font-extrabold text-slate-900 text-[13.5px]">
                              {item.name}
                            </div>
                            <div className="flex items-center gap-2 mt-0.5">
                              <span className="font-mono font-bold text-[11px] text-slate-500">
                                {item.sku}
                              </span>
                              <span className="text-[10.5px] text-slate-400">
                                • {item.category}
                              </span>
                              <span className="text-[10.5px] text-blue-600 font-semibold">
                                • {recipe.ingredients.length} nguyên liệu
                              </span>
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Cần nấu từ Tổng Bếp */}
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <div className="text-sm font-black text-rose-600">
                          {item.totalPlanQty.toLocaleString('vi-VN')} {item.unit}
                        </div>
                        <div className="text-[10.5px] text-slate-500">
                          Đơn {item.orderDeliveryQty} | Tồn {Math.max(0, item.morningStock)} | ĐM +
                          {item.productionQuota ?? item.safetyBufferQty}
                        </div>
                      </td>

                      {/* 1 Mẻ chuẩn */}
                      <td className="px-4 py-3.5 text-center whitespace-nowrap">
                        <span className="inline-block px-3 py-1 rounded-lg bg-slate-100 border border-slate-200 font-bold text-slate-800">
                          {recipe.batchSize} {item.unit}/mẻ
                        </span>
                      </td>

                      {/* SỐ MẺ NẤU (CHO PHÉP SỬA TRỰC TIẾP) */}
                      <td
                        onClick={(e) => e.stopPropagation()}
                        className="px-4 py-3.5 text-center bg-amber-50/40 whitespace-nowrap cursor-default"
                      >
                        <div className="inline-flex items-center gap-1 bg-white border border-amber-300 rounded-xl p-1 shadow-2xs">
                          <button
                            type="button"
                            onClick={() =>
                              handleAdjustBatch(item.sku, Math.max(0, finalBatches - 0.5))
                            }
                            className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-amber-100 text-slate-800 font-black text-sm flex items-center justify-center cursor-pointer transition"
                            title="Giảm 0.5 mẻ"
                          >
                            −
                          </button>
                          <input
                            type="number"
                            step="0.5"
                            min={0}
                            value={finalBatches}
                            onChange={(e) =>
                              handleAdjustBatch(item.sku, parseFloat(e.target.value) || 0)
                            }
                            className="w-16 text-center text-sm font-black text-amber-900 focus:outline-none"
                          />
                          <span className="text-[11px] font-bold text-amber-700 pr-1">Mẻ</span>
                          <button
                            type="button"
                            onClick={() => handleAdjustBatch(item.sku, finalBatches + 0.5)}
                            className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-amber-100 text-slate-800 font-black text-sm flex items-center justify-center cursor-pointer transition"
                            title="Tăng 0.5 mẻ"
                          >
                            +
                          </button>
                        </div>

                        <div className="text-[10.5px] text-slate-500 mt-1 flex items-center justify-center gap-1">
                          <span>Tự tính: {exactBatches.toFixed(2)} mẻ</span>
                          {isOverridden && (
                            <button
                              type="button"
                              onClick={() => handleResetBatch(item.sku)}
                              className="text-blue-600 hover:underline font-bold inline-flex items-center gap-0.5 cursor-pointer"
                              title="Đặt lại theo số mẻ gợi ý tự động"
                            >
                              <ReloadOutlined className="text-[10px]" />
                            </button>
                          )}
                        </div>
                      </td>

                      {/* THỰC NẤU RA LÒ */}
                      <td className="px-4 py-3.5 text-right bg-emerald-50/30 whitespace-nowrap">
                        <span className="text-base font-black text-emerald-700">
                          {actualProducedQty.toLocaleString('vi-VN')} {item.unit}
                        </span>
                      </td>

                      {/* NÚT SỬA CÔNG THỨC & XOÁ DÒNG */}
                      <td
                        onClick={(e) => e.stopPropagation()}
                        className="px-3 py-3.5 text-center whitespace-nowrap"
                      >
                        <div className="inline-flex items-center justify-center gap-1.5">
                          <div className="relative group inline-block">
                            <button
                              type="button"
                              onClick={() => handleGoToEditProductRecipe(item.sku)}
                              title="Sửa công thức"
                              className="w-8 h-8 rounded-xl border border-slate-200 bg-white hover:bg-blue-50 hover:border-blue-300 text-slate-500 hover:text-blue-600 inline-flex items-center justify-center transition cursor-pointer shadow-2xs"
                            >
                              <EditOutlined />
                            </button>
                            <span className="pointer-events-none absolute right-full mr-2 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-bold whitespace-nowrap opacity-0 group-hover:opacity-100 transition shadow-md z-10">
                              Sửa công thức
                            </span>
                          </div>
                          <div className="relative group inline-block">
                            <button
                              type="button"
                              onClick={() => handleDeleteRow(item)}
                              title="Xoá dòng"
                              className="w-8 h-8 rounded-xl border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-300 text-slate-500 hover:text-rose-600 inline-flex items-center justify-center transition cursor-pointer shadow-2xs"
                            >
                              <DeleteOutlined />
                            </button>
                            <span className="pointer-events-none absolute right-full mr-2 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-bold whitespace-nowrap opacity-0 group-hover:opacity-100 transition shadow-md z-10">
                              Xoá dòng
                            </span>
                          </div>
                        </div>
                      </td>
                    </tr>

                    {/* DÒNG XỔ XUỐNG HIỂN THỊ NGUYÊN VẬT LIỆU KHI ẤN VÀO DÒNG SẢN PHẨM */}
                    {isExpanded && (
                      <tr className="bg-slate-50/90">
                        <td colSpan={7} className="px-6 py-4 border-t border-slate-200/80">
                          <div className="rounded-xl border border-blue-200 bg-white overflow-hidden shadow-2xs">
                            <div className="bg-blue-50/80 px-4 py-2.5 border-b border-blue-100 flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs font-extrabold uppercase text-blue-900">
                                ĐỊNH MỨC NGUYÊN VẬT LIỆU: {item.name} ({finalBatches} MẺ ={' '}
                                {actualProducedQty} {item.unit})
                              </span>
                              <span className="text-[11px] font-semibold text-slate-600">
                                Quy cách: 1 Mẻ = {recipe.batchSize} {item.unit}
                              </span>
                            </div>

                            <table className="min-w-full divide-y divide-slate-100 text-xs">
                              <thead className="bg-slate-100/80 text-slate-700 font-extrabold uppercase text-[11px]">
                                <tr>
                                  <th className="px-4 py-2 text-center w-12">STT</th>
                                  <th className="px-4 py-2 text-left">Mã NL</th>
                                  <th className="px-4 py-2 text-left">Tên Nguyên Vật Liệu</th>
                                  <th className="px-4 py-2 text-center">ĐVT</th>
                                  <th className="px-4 py-2 text-right">Định Lượng (1 Mẻ)</th>
                                  <th className="px-4 py-2 text-right text-blue-700">
                                    Tổng Nguyên Liệu ({finalBatches} Mẻ)
                                  </th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {totalIngredients.map((ing, i) => (
                                  <tr key={`${ing.materialCode}-${i}`} className="hover:bg-slate-50">
                                    <td className="px-4 py-2 text-center font-bold text-slate-400">
                                      {i + 1}
                                    </td>
                                    <td className="px-4 py-2 font-mono font-bold text-slate-600">
                                      {ing.materialCode}
                                    </td>
                                    <td className="px-4 py-2 font-bold text-slate-900">
                                      {ing.materialName}
                                    </td>
                                    <td className="px-4 py-2 text-center text-slate-600">
                                      {ing.unit}
                                    </td>
                                    <td className="px-4 py-2 text-right font-semibold text-slate-800">
                                      {ing.qtyPerBatch.toLocaleString('vi-VN')} {ing.unit}
                                    </td>
                                    <td className="px-4 py-2 text-right font-black text-blue-700 text-sm">
                                      {ing.totalQty.toLocaleString('vi-VN')} {ing.unit}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>

            <tfoot className="bg-slate-900 text-white font-bold text-xs">
              <tr>
                <td colSpan={2} className="px-4 py-3 text-right uppercase">
                  TỔNG CỘNG ({batchRows.length} MÓN):
                </td>
                <td className="px-4 py-3 text-right text-sm font-black text-rose-300">
                  {summary.totalPlanQty.toLocaleString('vi-VN')} SP
                </td>
                <td className="px-4 py-3 text-center">—</td>
                <td className="px-4 py-3 text-center text-sm font-black text-amber-300">
                  {summary.totalBatches.toLocaleString('vi-VN')} MẺ
                </td>
                <td className="px-4 py-3 text-right text-sm font-black text-emerald-300">
                  {summary.totalActualProduced.toLocaleString('vi-VN')} SP
                </td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* BẢNG 2: TỔNG HỢP NGUYÊN VẬT LIỆU CẦN XUẤT KHO CHO TOÀN BỘ MẺ          */}
      {/* ===================================================================== */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden print:hidden">
        <div className="bg-[#0f172a] text-white px-5 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ExperimentOutlined className="text-emerald-400 text-sm" />
            <span className="text-xs font-extrabold uppercase tracking-wider">
              2. BẢNG TỔNG HỢP NGUYÊN VẬT LIỆU CẦN XUẤT CHO TOÀN BỘ {summary.totalBatches} MẺ NẤU ({activeDateStr})
            </span>
          </div>
          <span className="text-xs font-bold text-emerald-300">
            {aggregatedMaterials.length} nguyên vật liệu
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-slate-100 text-slate-800 font-extrabold uppercase text-[11px]">
              <tr>
                <th className="px-4 py-3 text-center w-12">STT</th>
                <th className="px-4 py-3 w-36">Mã NL</th>
                <th className="px-4 py-3">Tên Nguyên Vật Liệu</th>
                <th className="px-4 py-3 text-center w-40">Tóm Tắt</th>
                <th className="px-4 py-3 text-right w-44">Tổng SL Cần Xuất</th>
                <th className="px-4 py-3 text-center w-24">ĐVT</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {aggregatedMaterials.map((mat, idx) => {
                const totalMatBatches = Number(
                  mat.usedByProducts.reduce((s, u) => s + u.batches, 0).toFixed(2),
                );
                const isMatExpanded = Boolean(expandedMaterials[mat.materialCode]);
                return (
                  <React.Fragment key={mat.materialCode}>
                    <tr
                      onClick={() =>
                        setExpandedMaterials((prev) => ({
                          ...prev,
                          [mat.materialCode]: !prev[mat.materialCode],
                        }))
                      }
                      className={`cursor-pointer transition ${
                        isMatExpanded ? 'bg-blue-50/50 hover:bg-blue-50/70' : 'hover:bg-slate-50'
                      }`}
                      title="Ấn để xem chi tiết các sản phẩm sử dụng nguyên vật liệu này"
                    >
                      <td className="px-4 py-2.5 text-center font-bold text-slate-400">
                        <span className="inline-flex items-center gap-1.5">
                          {isMatExpanded ? (
                            <DownOutlined className="text-[10px] text-blue-600" />
                          ) : (
                            <RightOutlined className="text-[10px] text-slate-400" />
                          )}
                          <span>{idx + 1}</span>
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-mono font-extrabold text-blue-700">
                        {mat.materialCode}
                      </td>
                      <td className="px-4 py-2.5 font-bold text-slate-900 text-[13px]">
                        {mat.materialName}
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        <span className="inline-block px-2.5 py-0.5 rounded-lg bg-slate-100 border border-slate-200 text-[11px] font-bold text-slate-600">
                          {mat.usedByProducts.length} món ({totalMatBatches} mẻ)
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <span className="inline-block px-3 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-black text-sm">
                          {mat.totalQtyAllBatches.toLocaleString('vi-VN')}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-center font-bold text-slate-700">
                        {mat.unit}
                      </td>
                    </tr>

                    {isMatExpanded && (
                      <tr className="bg-slate-50/90">
                        <td colSpan={6} className="px-6 py-3">
                          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-2xs">
                            <div className="bg-slate-100/90 px-4 py-2 border-b border-slate-200 flex items-center justify-between text-[11px]">
                              <span className="font-extrabold uppercase text-slate-800">
                                DANH SÁCH SẢN PHẨM DÙNG {mat.materialName} ({mat.materialCode})
                              </span>
                              <span className="font-bold text-emerald-700">
                                Tổng xuất: {mat.totalQtyAllBatches.toLocaleString('vi-VN')} {mat.unit}
                              </span>
                            </div>
                            <table className="min-w-full divide-y divide-slate-100 text-xs">
                              <thead className="bg-slate-50 text-slate-600 font-extrabold uppercase text-[10.5px]">
                                <tr>
                                  <th className="px-4 py-2 text-center w-12">STT</th>
                                  <th className="px-4 py-2 text-left w-40">Mã SP</th>
                                  <th className="px-4 py-2 text-left">Tên Sản Phẩm</th>
                                  <th className="px-4 py-2 text-center w-28">Số Mẻ</th>
                                  <th className="px-4 py-2 text-right w-36">Định Mức / Mẻ</th>
                                  <th className="px-4 py-2 text-right w-40 text-emerald-700">
                                    SL Cần Xuất
                                  </th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {mat.usedByProducts.map((u, uIdx) => (
                                  <tr key={`${mat.materialCode}-${u.sku}-${uIdx}`} className="hover:bg-slate-50/70">
                                    <td className="px-4 py-2 text-center font-bold text-slate-400">
                                      {uIdx + 1}
                                    </td>
                                    <td className="px-4 py-2 font-mono font-bold text-slate-600">
                                      {u.sku}
                                    </td>
                                    <td className="px-4 py-2 font-bold text-slate-900">
                                      {u.name}
                                    </td>
                                    <td className="px-4 py-2 text-center font-bold text-amber-700">
                                      {u.batches.toLocaleString('vi-VN')} mẻ
                                    </td>
                                    <td className="px-4 py-2 text-right font-semibold text-slate-700">
                                      {u.qtyPerBatch.toLocaleString('vi-VN')} {mat.unit}
                                    </td>
                                    <td className="px-4 py-2 text-right font-black text-emerald-700 text-sm">
                                      {u.totalQty.toLocaleString('vi-VN')} {mat.unit}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
