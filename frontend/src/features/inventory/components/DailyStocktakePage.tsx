import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Select, MenuItem, FormControl } from '@mui/material';
import {
  AuditOutlined,
  CheckCircleOutlined,
  SearchOutlined,
  WarningOutlined,
  ThunderboltOutlined,
  FireOutlined,
  CheckOutlined,
  DeleteOutlined,
  PlusOutlined,
  DownOutlined,
  RightOutlined,
} from '@ant-design/icons';
import { format } from 'date-fns';
import {
  useDailyStocktakeSheet,
  useSubmitDailyStocktakeMutation,
  useSubmitDailyProductionMutation,
} from '../hooks/useInventory';
import {
  InventoryTargetType,
  StocktakeSheetRow,
} from '../types/inventory.types';
import { formatQuantity, getSystemToday, parseOrderDate } from '../../../lib/formatters';
import {
  DateRangePicker,
  DateRangePickerValue,
} from '../../../components/ui/DateRangePicker';
import { getKitchenProductionList } from '../../../lib/kitchenProductionStore';
import { httpRequest } from '../../../lib/httpClient';
import { showNotify } from '../../../lib/notify';
import {
  MASTER_KEYS,
  MasterMaterial,
  MasterProduct,
  refreshMasterList,
} from '../../../lib/masterDataStore';
import { commonSelectSx, commonMenuProps } from './inventoryUiShared';

export const DailyStocktakePage: React.FC = () => {
  const todayStr = useMemo(() => format(getSystemToday(), 'yyyy-MM-dd'), []);

  // CHẾ ĐỘ HOẠT ĐỘNG:
  // 1. 'daily_production': Cuối ngày chỉ nhập tổng sản xuất hôm đấy
  // 2. 'weekly_stocktake': Cuối tuần mới kiểm kê lại kho 1 lần (ra số âm '-' là hao hụt)
  const [activeMode, setActiveMode] = useState<'daily_production' | 'weekly_stocktake'>('daily_production');

  // --- TRẠNG THÁI CHO KIỂM KÊ KHO CUỐI TUẦN ---
  const [stocktakeDate, setStocktakeDate] = useState<string>(todayStr);
  const [stocktakeCategoryTab, setStocktakeCategoryTab] = useState<'all' | InventoryTargetType>('all');
  const [stocktakeGeneralNote, setStocktakeGeneralNote] = useState<string>('');
  const [stocktakeSearchKeyword, setStocktakeSearchKeyword] = useState<string>('');
  const [actualStockInputs, setActualStockInputs] = useState<Record<string, string>>({});
  const [itemNotes, setItemNotes] = useState<Record<string, string>>({});

  // --- TRẠNG THÁI CHO NHẬP TỔNG SẢN XUẤT CUỐI NGÀY ---
  const [productionDate, setProductionDate] = useState<string>(todayStr);
  const [productionGeneralNote, setProductionGeneralNote] = useState<string>('');
  const [productionSearchKeyword, setProductionSearchKeyword] = useState<string>('');
  // Map lưu số lượng sản xuất hôm nay theo productId:
  const [productionQuantities, setProductionQuantities] = useState<Record<number, string>>({});
  const [productionNotes, setProductionNotes] = useState<Record<number, string>>({});
  // Danh sách ID thành phẩm đã xóa khỏi bảng nhập cuối ngày / đã thêm thủ công
  const [removedProductIds, setRemovedProductIds] = useState<number[]>([]);
  const [addedProductIds, setAddedProductIds] = useState<number[]>([]);
  const [selectedAddProductId, setSelectedAddProductId] = useState<string>('');

  // Danh sách Phiếu Sản Xuất đã tạo trong ngày đang chọn (hiển thị ngay phía dưới bảng nhập)
  interface DayProductionReceipt {
    id: string;
    receiptCode: string;
    productionDate: string;
    note: string | null;
    createdByName: string;
    totalQty: string;
    lines: Array<{
      id: string;
      productId: number;
      productCode: string;
      productName: string;
      unit: string;
      qty: string;
      note: string | null;
    }>;
    materialDeductions: Array<{
      materialId: number;
      materialCode: string;
      materialName: string;
      unit: string;
      qty: string;
    }>;
  }
  const [dayReceipts, setDayReceipts] = useState<DayProductionReceipt[]>([]);
  const [expandedDayReceipts, setExpandedDayReceipts] = useState<Record<string, boolean>>({});

  const loadDayReceipts = useCallback(async (targetDate: string) => {
    try {
      const data = await httpRequest<DayProductionReceipt[]>(
        `/inventory/production-receipts?fromDate=${encodeURIComponent(targetDate)}&toDate=${encodeURIComponent(targetDate)}`,
      );
      setDayReceipts(Array.isArray(data) ? data : []);
    } catch {
      setDayReceipts([]);
    }
  }, []);

  useEffect(() => {
    void loadDayReceipts(productionDate);
    setRemovedProductIds([]);
    setAddedProductIds([]);
  }, [productionDate, loadDayReceipts]);

  // Phân trang 50 / 100 / 200
  const [pageSize, setPageSize] = useState<50 | 100 | 200>(50);
  const [currentPage, setCurrentPage] = useState<number>(1);

  const activeSheetDate =
    activeMode === 'daily_production' ? productionDate : stocktakeDate;

  const {
    data: sheetData,
    isLoading,
    isError,
    error,
  } = useDailyStocktakeSheet(activeSheetDate);

  const submitStocktakeMutation = useSubmitDailyStocktakeMutation();
  const submitProductionMutation = useSubmitDailyProductionMutation();

  // Khởi tạo giá trị mặc định của ô "Tồn thực tế" bằng Tồn hệ thống khi tải dữ liệu
  useEffect(() => {
    if (!sheetData) return;
    const nextInputs: Record<string, string> = {};
    for (const p of sheetData.products) {
      nextInputs[`product-${p.targetId}`] = p.systemStock;
    }
    for (const m of sheetData.materials) {
      nextInputs[`material-${m.targetId}`] = m.systemStock;
    }
    setActualStockInputs(nextInputs);
  }, [sheetData]);

  // Danh sách dòng cho KIỂM KÊ CUỐI TUẦN
  const displayedStocktakeRows = useMemo<StocktakeSheetRow[]>(() => {
    if (!sheetData) return [];
    let base: StocktakeSheetRow[];
    if (stocktakeCategoryTab === 'product') base = sheetData.products;
    else if (stocktakeCategoryTab === 'material') base = sheetData.materials;
    else base = [...sheetData.products, ...sheetData.materials];

    const kw = stocktakeSearchKeyword.trim().toLowerCase();
    if (!kw) return base;
    return base.filter(
      (r) =>
        r.name.toLowerCase().includes(kw) ||
        r.code.toLowerCase().includes(kw) ||
        (r.categoryOrSupplierName || '').toLowerCase().includes(kw),
    );
  }, [sheetData, stocktakeCategoryTab, stocktakeSearchKeyword]);

  // Danh sách dòng cho NHẬP TỔNG SẢN XUẤT CUỐI NGÀY:
  // Mặc định chỉ lấy các sản phẩm có trong Đơn bếp hôm nay (hoặc đã có PXK / đã SX hôm nay) + các sản phẩm người dùng bấm "+ Thêm sản phẩm", trừ các dòng đã bấm Xóa
  const kitchenTodaySkuSet = useMemo(() => {
    const d = parseOrderDate(productionDate) || getSystemToday();
    const list = getKitchenProductionList({
      from: new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0),
      to: new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59),
    });
    return new Set(list.map((it) => (it.sku || '').trim().toLowerCase()));
  }, [productionDate]);

  const displayedProductionRows = useMemo<StocktakeSheetRow[]>(() => {
    if (!sheetData) return [];
    const removedSet = new Set(removedProductIds);
    const addedSet = new Set(addedProductIds);

    const base = sheetData.products.filter((p) => {
      if (removedSet.has(p.targetId)) return false;
      const inKitchen = kitchenTodaySkuSet.has((p.code || '').trim().toLowerCase());
      const hasPxk = (Number(p.todayPxkQty) || 0) > 0;
      const hasProd = (Number(p.todayProducedQty) || 0) > 0;
      const hasInput = (Number(productionQuantities[p.targetId]) || 0) > 0;
      return inKitchen || hasPxk || hasProd || addedSet.has(p.targetId) || hasInput;
    });

    const kw = productionSearchKeyword.trim().toLowerCase();
    if (!kw) return base;
    return base.filter(
      (r) =>
        r.name.toLowerCase().includes(kw) ||
        r.code.toLowerCase().includes(kw) ||
        (r.categoryOrSupplierName || '').toLowerCase().includes(kw),
    );
  }, [
    sheetData,
    removedProductIds,
    addedProductIds,
    kitchenTodaySkuSet,
    productionQuantities,
    productionSearchKeyword,
  ]);

  // Các sản phẩm chưa có trong bảng nhập cuối ngày (dùng cho nút "+ Thêm sản phẩm")
  const addableProducts = useMemo(() => {
    if (!sheetData) return [];
    const activeIds = new Set(displayedProductionRows.map((r) => r.targetId));
    return sheetData.products.filter((p) => !activeIds.has(p.targetId));
  }, [sheetData, displayedProductionRows]);

  const handleAddProductRow = () => {
    const idNum = Number(selectedAddProductId);
    if (!idNum) return;
    setRemovedProductIds((prev) => prev.filter((id) => id !== idNum));
    setAddedProductIds((prev) => (prev.includes(idNum) ? prev : [...prev, idNum]));
    setSelectedAddProductId('');
  };

  const handleRemoveProductRow = (productId: number) => {
    setRemovedProductIds((prev) => (prev.includes(productId) ? prev : [...prev, productId]));
    setAddedProductIds((prev) => prev.filter((id) => id !== productId));
    setProductionQuantities((prev) => {
      const next = { ...prev };
      delete next[productId];
      return next;
    });
  };

  const handleDeleteDayReceipt = async (receiptCode: string) => {
    if (!window.confirm(`Bạn có chắc muốn xóa Phiếu sản xuất ${receiptCode} và hoàn trả tồn kho?`)) {
      return;
    }
    try {
      await httpRequest(
        `/inventory/production-receipts?code=${encodeURIComponent(receiptCode)}`,
        { method: 'DELETE' },
      );
      await Promise.all([
        loadDayReceipts(productionDate),
        refreshMasterList<MasterProduct>(MASTER_KEYS.products),
        refreshMasterList<MasterMaterial>(MASTER_KEYS.materials),
      ]);
      showNotify('success', `Đã xóa Phiếu sản xuất ${receiptCode}!`);
    } catch (err: any) {
      showNotify('error', err?.message || `Không thể xóa phiếu ${receiptCode}.`);
    }
  };

  // Thống kê tổng sản xuất hôm nay
  const productionSummary = useMemo(() => {
    if (!sheetData) return { totalProducedQty: 0, producedItemCount: 0 };
    let totalProducedQty = 0;
    let producedItemCount = 0;
    for (const p of sheetData.products) {
      const q = Number(productionQuantities[p.targetId]) || 0;
      if (q > 0) {
        totalProducedQty += q;
        producedItemCount += 1;
      }
    }
    return { totalProducedQty, producedItemCount };
  }, [sheetData, productionQuantities]);

  // Tính toán chênh lệch (actualStock - systemStock) cho KIỂM KÊ CUỐI TUẦN
  // LƯU Ý NGHIỆP VỤ: Nếu âm (-) chính là HAO HỤT
  const diffSummary = useMemo(() => {
    const rowDiffMap = new Map<
      string,
      {
        diffNum: number;
        diffPercent: number;
        isLargeVariance: boolean;
        hasVariance: boolean;
        isLoss: boolean; // âm = hao hụt
      }
    >();

    let changedCount = 0;
    let largeVarianceCount = 0;
    let lossCount = 0;
    let surplusCount = 0;

    const allRows = sheetData
      ? [...sheetData.products, ...sheetData.materials]
      : [];

    for (const row of allRows) {
      const key = `${row.targetType}-${row.targetId}`;
      const sysNum = Number(row.systemStock) || 0;
      const actualRaw = actualStockInputs[key] ?? row.systemStock;
      const actualNum = Number(actualRaw);

      if (Number.isNaN(actualNum)) {
        rowDiffMap.set(key, {
          diffNum: 0,
          diffPercent: 0,
          isLargeVariance: false,
          hasVariance: false,
          isLoss: false,
        });
        continue;
      }

      const diffNum = Math.round((actualNum - sysNum) * 1000) / 1000;
      const hasVariance = Math.abs(diffNum) >= 0.001;
      const diffPercent =
        sysNum > 0 ? Math.abs((diffNum / sysNum) * 100) : hasVariance ? 100 : 0;

      const isLargeVariance =
        hasVariance && (Math.abs(diffNum) >= 5 || diffPercent >= 10);

      const isLoss = diffNum < 0; // Chênh lệch âm (-) chính là hao hụt

      if (hasVariance) {
        changedCount += 1;
        if (isLoss) {
          lossCount += 1;
        } else {
          surplusCount += 1;
        }
      }
      if (isLargeVariance) largeVarianceCount += 1;

      rowDiffMap.set(key, {
        diffNum,
        diffPercent,
        isLargeVariance,
        hasVariance,
        isLoss,
      });
    }

    return {
      rowDiffMap,
      changedCount,
      largeVarianceCount,
      lossCount,
      surplusCount,
    };
  }, [sheetData, actualStockInputs]);

  // Phân trang
  const currentDisplayedRows =
    activeMode === 'daily_production'
      ? displayedProductionRows
      : displayedStocktakeRows;

  useEffect(() => {
    setCurrentPage(1);
  }, [
    activeMode,
    stocktakeDate,
    productionDate,
    stocktakeCategoryTab,
    stocktakeSearchKeyword,
    productionSearchKeyword,
    pageSize,
  ]);

  const totalPages = Math.max(1, Math.ceil(currentDisplayedRows.length / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const startIndex = (safeCurrentPage - 1) * pageSize;
  const paginatedRows = useMemo(
    () => currentDisplayedRows.slice(startIndex, startIndex + pageSize),
    [currentDisplayedRows, startIndex, pageSize],
  );

  const handleActualInputChange = useCallback((key: string, value: string) => {
    setActualStockInputs((prev) => ({
      ...prev,
      [key]: value,
    }));
  }, []);

  const handleItemNoteChange = useCallback((key: string, value: string) => {
    setItemNotes((prev) => ({
      ...prev,
      [key]: value,
    }));
  }, []);

  const handleProductionQtyChange = useCallback((productId: number, val: string) => {
    setProductionQuantities((prev) => ({
      ...prev,
      [productId]: val,
    }));
  }, []);

  const handleProductionNoteChange = useCallback((productId: number, val: string) => {
    setProductionNotes((prev) => ({
      ...prev,
      [productId]: val,
    }));
  }, []);

  // Xử lý lưu KIỂM KÊ KHO CUỐI TUẦN
  const handleSubmitStocktake = useCallback(async () => {
    if (!sheetData) return;

    const allRows = [...sheetData.products, ...sheetData.materials];
    const itemsPayload = allRows.map((row) => {
      const key = `${row.targetType}-${row.targetId}`;
      const actualVal = actualStockInputs[key] ?? row.systemStock;
      return {
        targetType: row.targetType,
        targetId: row.targetId,
        actualStock: String(actualVal),
        note: itemNotes[key]?.trim() || undefined,
      };
    });

    try {
      const result = await submitStocktakeMutation.mutateAsync({
        stocktakeDate,
        generalNote: stocktakeGeneralNote.trim() || undefined,
        items: itemsPayload,
      });

      await Promise.all([
        loadDayReceipts(productionDate),
        refreshMasterList<MasterProduct>(MASTER_KEYS.products),
        refreshMasterList<MasterMaterial>(MASTER_KEYS.materials),
      ]);

      showNotify(
        'success',
        result.message ||
          `Đã lưu kiểm kê (${diffSummary.lossCount} hao hụt, ${diffSummary.surplusCount} thừa)`,
      );
    } catch (err) {
      console.error('[DailyStocktakePage] Lỗi lưu kiểm kê cuối tuần:', err);
      showNotify(
        'error',
        err instanceof Error
          ? err.message
          : 'Có lỗi xảy ra khi lưu kiểm kê cuối tuần.',
      );
    }
  }, [
    actualStockInputs,
    diffSummary.lossCount,
    diffSummary.surplusCount,
    itemNotes,
    sheetData,
    stocktakeDate,
    stocktakeGeneralNote,
    submitStocktakeMutation,
  ]);

  // Xử lý lưu TỔNG SẢN XUẤT CUỐI NGÀY
  const handleSubmitProduction = useCallback(async () => {
    if (!sheetData) return;

    const itemsPayload: Array<{
      productId: number;
      qty: number;
      note?: string;
    }> = [];

    for (const p of sheetData.products) {
      const q = Number(productionQuantities[p.targetId]) || 0;
      if (q > 0) {
        itemsPayload.push({
          productId: p.targetId,
          qty: q,
          note: productionNotes[p.targetId]?.trim() || undefined,
        });
      }
    }

    if (itemsPayload.length === 0) {
      showNotify(
        'warning',
        'Vui lòng nhập số lượng sản xuất lớn hơn 0!',
      );
      return;
    }

    try {
      const res = await submitProductionMutation.mutateAsync({
        productionDate,
        note: productionGeneralNote.trim() || undefined,
        items: itemsPayload,
      });

      await Promise.all([
        loadDayReceipts(productionDate),
        refreshMasterList<MasterProduct>(MASTER_KEYS.products),
        refreshMasterList<MasterMaterial>(MASTER_KEYS.materials),
      ]);

      showNotify(
        'success',
        res.message ||
          `Đã tạo Phiếu sản xuất (+${productionSummary.totalProducedQty} SP vào kho, tự động trừ nguyên liệu)`,
      );

      // Reset các ô nhập sau khi lưu thành công
      setProductionQuantities({});
      setProductionNotes({});
    } catch (err) {
      console.error('[DailyStocktakePage] Lỗi lưu tổng sản xuất cuối ngày:', err);
      showNotify(
        'error',
        err instanceof Error
          ? err.message
          : 'Có lỗi xảy ra khi lưu tổng sản xuất cuối ngày.',
      );
    }
  }, [
    sheetData,
    productionQuantities,
    productionNotes,
    productionDate,
    productionGeneralNote,
    submitProductionMutation,
    productionSummary.totalProducedQty,
  ]);

  const totalProducts = sheetData?.products.length ?? 0;
  const totalMaterials = sheetData?.materials.length ?? 0;
  const totalAll = totalProducts + totalMaterials;

  return (
    <div className="space-y-4">
      {/* THANH CHUYỂN ĐỔI CHẾ ĐỘ NGHIỆP VỤ RÕ RÀNG */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-2.5 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 bg-slate-100/90 p-1 rounded-xl border border-slate-200">
          <button
            type="button"
            onClick={() => setActiveMode('daily_production')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
              activeMode === 'daily_production'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
            }`}
          >
            <ThunderboltOutlined className="text-sm" />
            <span>1. Nhập tổng sản xuất (Cuối ngày)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveMode('weekly_stocktake')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
              activeMode === 'weekly_stocktake'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
            }`}
          >
            <AuditOutlined className="text-sm" />
            <span>2. Kiểm kê kho (Cuối tuần)</span>
          </button>
        </div>

        {/* Thông điệp hướng dẫn nghiệp vụ chuẩn xưởng */}
        <div className="text-xs text-slate-500 font-medium hidden md:flex items-center gap-1.5 px-2">
          {activeMode === 'daily_production' ? (
            <span>
              💡 <strong>Hàng ngày cuối ca:</strong> Chỉ nhập tổng sản xuất để cộng trực tiếp vào tồn kho thành phẩm.
            </span>
          ) : (
            <span>
              💡 <strong>Cuối tuần kiểm 1 lần:</strong> Nhập tồn thực tế, chênh lệch ra âm (<strong className="text-rose-600 font-bold">-</strong>) chính là <strong>Hao hụt</strong> trong tuần.
            </span>
          )}
        </div>
      </div>

      {/* ========================================================
          CHẾ ĐỘ 1: NHẬP TỔNG SẢN XUẤT CUỐI NGÀY
          ======================================================== */}
      {activeMode === 'daily_production' && (
        <div className="space-y-4">
          {/* BANNER THỐNG KÊ SẢN XUẤT HÔM NAY */}
          <div className="bg-white border border-slate-200/90 rounded-2xl px-5 py-3 shadow-2xs flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 flex-wrap">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-blue-50 border border-blue-200/60 flex items-center justify-center text-blue-600">
                  <FireOutlined className="text-base" />
                </div>
                <div>
                  <span className="text-sm font-bold text-slate-900 tracking-tight block">
                    Nhập tổng sản xuất cuối ngày
                  </span>
                  <span className="text-[11px] text-slate-500 font-normal">
                    Áp dụng cho các mặt hàng thành phẩm đã sản xuất trong ngày hôm nay
                  </span>
                </div>
              </div>

              <div className="h-4 w-px bg-slate-200 mx-1 hidden sm:block" />

              <div className="flex items-center gap-2 text-xs flex-wrap">
                <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold border border-slate-200/80">
                  Tổng {totalProducts} thành phẩm
                </span>
                {productionSummary.producedItemCount > 0 ? (
                  <span className="px-3 py-1 rounded-lg bg-emerald-50 text-emerald-800 font-bold border border-emerald-200">
                    Đã nhập {productionSummary.producedItemCount} món (Tổng: +{formatQuantity(productionSummary.totalProducedQty)})
                  </span>
                ) : (
                  <span className="px-2.5 py-1 rounded-lg bg-slate-50 text-slate-500 font-medium border border-slate-200/60">
                    Chưa nhập sản lượng hôm nay
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 flex-nowrap">
              <button
                type="button"
                disabled={submitProductionMutation.isPending}
                onClick={() => void handleSubmitProduction()}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold transition flex items-center gap-2 cursor-pointer shadow-xs active:scale-95"
              >
                <CheckOutlined className="text-xs font-black" />
                <span>
                  {submitProductionMutation.isPending
                    ? 'Đang cộng tồn kho...'
                    : `LƯU TỔNG SẢN XUẤT (${productionSummary.producedItemCount} MÓN)`}
                </span>
              </button>
            </div>
          </div>

          {/* BỘ LỌC NGÀY VÀ TÌM KIẾM CHO SẢN XUẤT */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-2xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
              {/* Chọn ngày sản xuất */}
              <div className="w-full">
                <DateRangePicker
                  value={(() => {
                    const d = parseOrderDate(productionDate) || getSystemToday();
                    return { from: d, to: d };
                  })()}
                  onChange={(val: DateRangePickerValue) => {
                    if (val.from) {
                      setProductionDate(format(val.from, 'yyyy-MM-dd'));
                    }
                  }}
                  className="w-full"
                />
              </div>

              {/* Ghi chú ca sản xuất */}
              <div className="w-full">
                <input
                  type="text"
                  value={productionGeneralNote}
                  onChange={(e) => setProductionGeneralNote(e.target.value)}
                  placeholder="Ghi chú ca sản xuất (VD: Ca nấu sáng 300L, ca chiều đóng chai...)"
                  className="w-full h-[42px] rounded-xl border border-slate-200 bg-white px-3.5 text-[13px] text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none transition"
                />
              </div>
            </div>

            {/* Tìm kiếm + Nút thêm sản phẩm đã tạo vào bảng cuối ngày */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
              <div className="relative">
                <SearchOutlined className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm" />
                <input
                  type="text"
                  value={productionSearchKeyword}
                  onChange={(e) => setProductionSearchKeyword(e.target.value)}
                  placeholder="Tìm nhanh mã hoặc tên thành phẩm trong bảng..."
                  className="w-full h-10 rounded-xl border border-slate-200 bg-slate-50/60 pl-9 pr-4 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none transition"
                />
                {productionSearchKeyword && (
                  <button
                    type="button"
                    onClick={() => setProductionSearchKeyword('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    ✕
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <FormControl fullWidth size="small">
                  <Select
                    displayEmpty
                    value={selectedAddProductId}
                    onChange={(e) => setSelectedAddProductId(String(e.target.value))}
                    sx={commonSelectSx}
                    MenuProps={commonMenuProps}
                    renderValue={(val) => {
                      if (!val) {
                        return (
                          <span className="text-slate-500 font-normal">
                            + Chọn sản phẩm đã tạo để thêm vào bảng...
                          </span>
                        );
                      }
                      const f = addableProducts.find((p) => String(p.targetId) === val);
                      return (
                        <span className="font-semibold text-slate-800">
                          {f ? `${f.code} — ${f.name}` : val}
                        </span>
                      );
                    }}
                  >
                    <MenuItem value="">
                      <span className="text-slate-400">-- Chọn sản phẩm --</span>
                    </MenuItem>
                    {addableProducts.map((p) => (
                      <MenuItem key={p.targetId} value={String(p.targetId)}>
                        <span className="font-semibold text-slate-800">{p.name}</span>
                        <span className="ml-1.5 text-xs text-slate-400">
                          ({p.code} • {p.unit})
                        </span>
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
                <button
                  type="button"
                  disabled={!selectedAddProductId}
                  onClick={handleAddProductRow}
                  className="h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-2xs"
                >
                  <PlusOutlined />
                  <span>Thêm</span>
                </button>
              </div>
            </div>
          </div>

          {/* BẢNG NHẬP SẢN XUẤT CUỐI NGÀY */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
            {isLoading ? (
              <div className="space-y-3 p-6">
                {[1, 2, 3, 4, 5].map((i) => (
                  <div key={i} className="h-12 w-full animate-pulse rounded-lg bg-slate-100" />
                ))}
              </div>
            ) : isError ? (
              <div className="p-8 text-center text-rose-800 font-semibold">
                {error instanceof Error ? error.message : 'Không thể tải danh sách thành phẩm.'}
              </div>
            ) : paginatedRows.length === 0 ? (
              <div className="p-12 text-center text-xs text-slate-500 font-medium">
                Không tìm thấy thành phẩm nào khớp với tìm kiếm.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                  <thead className="bg-[#0f172a] text-white font-bold uppercase tracking-wider">
                    <tr>
                      <th className="px-4 py-3.5 w-12 text-center">STT</th>
                      <th className="px-4 py-3.5 w-28">Mã TP</th>
                      <th className="px-4 py-3.5 min-w-[180px]">Tên thành phẩm</th>
                      <th className="px-3 py-3.5 text-center w-16">ĐVT</th>
                      <th className="px-3 py-3.5 text-right w-28">Đã SX hôm nay</th>
                      <th className="px-3 py-3.5 text-right w-28">PXK hôm nay</th>
                      <th className="px-3 py-3.5 text-right w-32 text-emerald-300">Tồn tức thời</th>
                      <th className="px-3 py-3.5 text-right w-28">Tồn kho</th>
                      <th className="px-4 py-3.5 text-right w-40">
                        Nhập SX thêm *
                      </th>
                      <th className="px-4 py-3.5 min-w-[160px]">Ghi chú mẻ nấu / ca</th>
                      <th className="px-3 py-3.5 w-16 text-center">Xóa</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {paginatedRows.map((row, idx) => {
                      const currentStock = Number(row.systemStock) || 0;
                      const todayProd = Number(row.todayProducedQty) || 0;
                      const todayPxk = Number(row.todayPxkQty) || 0;
                      const enteredQtyStr = productionQuantities[row.targetId] ?? '';
                      const enteredQty = Number(enteredQtyStr) || 0;
                      const instantStock = todayProd + enteredQty - todayPxk;
                      const projectedStock = currentStock + enteredQty;
                      const isEntered = enteredQty > 0;

                      return (
                        <tr
                          key={`prod-${row.targetId}`}
                          className={`transition-colors ${
                            isEntered ? 'bg-blue-50/50 hover:bg-blue-50/80' : 'hover:bg-slate-50/80'
                          }`}
                        >
                          <td className="px-4 py-3 text-center text-slate-400 font-semibold">
                            {startIndex + idx + 1}
                          </td>
                          <td className="px-4 py-3 font-mono font-bold text-blue-600">
                            {row.code}
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-bold text-slate-900 uppercase">
                              {row.name}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {row.categoryOrSupplierName}
                            </div>
                          </td>
                          <td className="px-3 py-3 text-center font-bold text-slate-600">
                            {row.unit}
                          </td>
                          <td className="px-3 py-3 text-right font-semibold text-blue-700">
                            {formatQuantity(todayProd)}
                          </td>
                          <td className="px-3 py-3 text-right font-semibold text-amber-700">
                            {formatQuantity(todayPxk)}
                          </td>
                          <td className="px-3 py-3 text-right">
                            <span
                              className={`font-black text-sm ${
                                instantStock < 0 ? 'text-rose-600' : 'text-emerald-700'
                              }`}
                            >
                              {formatQuantity(instantStock)}
                            </span>
                          </td>
                          <td className="px-3 py-3 text-right">
                            <span className="font-bold text-slate-700">
                              {formatQuantity(projectedStock)}
                            </span>
                            {isEntered && (
                              <div className="text-[10px] text-emerald-600 font-bold">
                                (+{formatQuantity(enteredQty)})
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <input
                              type="number"
                              min="0"
                              step="1"
                              placeholder="0"
                              value={enteredQtyStr}
                              onChange={(e) =>
                                handleProductionQtyChange(row.targetId, e.target.value)
                              }
                              className={`w-32 rounded-xl border px-3 py-1.5 text-right text-xs font-black focus:outline-none transition shadow-2xs ${
                                isEntered
                                  ? 'border-blue-500 bg-white text-blue-800 ring-2 ring-blue-100'
                                  : 'border-slate-300 bg-white text-slate-900 focus:border-blue-500 focus:bg-white'
                              }`}
                            />
                          </td>
                          <td className="px-4 py-3">
                            <input
                              type="text"
                              value={productionNotes[row.targetId] ?? ''}
                              onChange={(e) =>
                                handleProductionNoteChange(row.targetId, e.target.value)
                              }
                              placeholder="Số mẻ, lưu ý bảo quản..."
                              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none transition shadow-2xs"
                            />
                          </td>
                          <td className="px-3 py-3 text-center">
                            <button
                              type="button"
                              onClick={() => handleRemoveProductRow(row.targetId)}
                              title="Xóa dòng này khỏi bảng nhập sản xuất"
                              className="h-8 w-8 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition cursor-pointer"
                            >
                              <DeleteOutlined />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* DANH SÁCH PHIẾU SẢN XUẤT ĐÃ TẠO TRONG NGÀY Ở PHÍA DƯỚI */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
            <div className="bg-slate-900 text-white px-5 py-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider">
                <FireOutlined className="text-amber-400" />
                <span>
                  Danh sách Phiếu Sản Xuất ngày {productionDate.split('-').reverse().join('/')} ({dayReceipts.length} phiếu)
                </span>
              </div>
            </div>
            {dayReceipts.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                Chưa có phiếu sản xuất nào trong ngày {productionDate.split('-').reverse().join('/')}.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                  <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[11px]">
                    <tr>
                      <th className="px-3 py-2.5 w-8"></th>
                      <th className="px-4 py-2.5 w-36">Mã phiếu</th>
                      <th className="px-4 py-2.5">Thành phẩm</th>
                      <th className="px-4 py-2.5 w-28 text-right">Tổng SL</th>
                      <th className="px-3 py-2.5 w-16 text-center">Xóa</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {dayReceipts.map((r) => {
                      const isOpen = !!expandedDayReceipts[r.receiptCode];
                      return (
                        <React.Fragment key={r.receiptCode}>
                          <tr
                            onClick={() =>
                              setExpandedDayReceipts((prev) => ({
                                ...prev,
                                [r.receiptCode]: !prev[r.receiptCode],
                              }))
                            }
                            className="hover:bg-slate-50 cursor-pointer"
                          >
                            <td className="px-3 py-2.5 text-center text-slate-400">
                              {isOpen ? <DownOutlined /> : <RightOutlined />}
                            </td>
                            <td className="px-4 py-2.5 font-mono font-extrabold text-blue-700">
                              {r.receiptCode.replace(/^PSX-PXK-/, 'PSX-')}
                            </td>
                            <td className="px-4 py-2.5 font-semibold text-slate-800">
                              {r.lines
                                .map((l) => `${l.productName} (${formatQuantity(l.qty)} ${l.unit})`)
                                .join(' • ')}
                            </td>
                            <td className="px-4 py-2.5 text-right font-black text-emerald-700">
                              {formatQuantity(r.totalQty)} SP
                            </td>
                            <td
                              className="px-3 py-2.5 text-center"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={() => void handleDeleteDayReceipt(r.receiptCode)}
                                className="h-7 w-7 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                              >
                                <DeleteOutlined />
                              </button>
                            </td>
                          </tr>
                          {isOpen && (
                            <tr className="bg-slate-50/80">
                              <td colSpan={5} className="px-6 py-3 text-[11px] text-slate-600">
                                <div className="font-bold text-slate-800 mb-1">
                                  Nguyên vật liệu đã trừ ({r.materialDeductions.length} NL):
                                </div>
                                {r.materialDeductions.length === 0 ? (
                                  <span className="italic text-slate-400">
                                    Chưa có công thức BOM cho các món trong phiếu.
                                  </span>
                                ) : (
                                  <div className="flex flex-wrap gap-2">
                                    {r.materialDeductions.map((m) => (
                                      <span
                                        key={m.materialId}
                                        className="px-2 py-0.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 font-semibold"
                                      >
                                        {m.materialName}: −{formatQuantity(m.qty)} {m.unit}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================
          CHẾ ĐỘ 2: KIỂM KÊ KHO CUỐI TUẦN (HAO HỤT: ÂM '-')
          ======================================================== */}
      {activeMode === 'weekly_stocktake' && (
        <div className="space-y-4">
          {/* THANH ĐIỀU HÀNH & THỐNG KÊ KIỂM KÊ CUỐI TUẦN */}
          <div className="bg-white border border-slate-200/90 rounded-2xl px-5 py-3 shadow-2xs flex items-center justify-between gap-4 overflow-x-auto whitespace-nowrap">
            {/* Bên trái */}
            <div className="flex items-center gap-3 flex-nowrap shrink-0">
              <div className="flex items-center gap-2.5 shrink-0">
                <div className="w-8 h-8 rounded-xl bg-amber-50 border border-amber-200/60 flex items-center justify-center text-amber-600">
                  <AuditOutlined className="text-base" />
                </div>
                <div>
                  <span className="text-sm font-bold text-slate-900 tracking-tight block">
                    Kiểm kê kho (Cuối tuần)
                  </span>
                  <span className="text-[11px] text-slate-500 font-normal">
                    Kiểm kê thực tế cả kho. Chênh lệch âm (-) chính là Hao hụt trong tuần
                  </span>
                </div>
              </div>

              <div className="h-4 w-px bg-slate-200 mx-0.5" />

              <div className="flex items-center gap-2 text-xs flex-nowrap shrink-0">
                <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold border border-slate-200/80">
                  Tổng {totalAll}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-semibold border border-emerald-200/60">
                  TP {totalProducts}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 font-semibold border border-amber-200/60">
                  NL {totalMaterials}
                </span>

                {/* THỐNG KÊ HAO HỤT RÕ RÀNG */}
                {diffSummary.lossCount > 0 && (
                  <span className="px-2.5 py-1 rounded-lg bg-rose-100 text-rose-800 font-bold border border-rose-300 shadow-2xs">
                    Hao hụt (-): {diffSummary.lossCount} món
                  </span>
                )}
                {diffSummary.surplusCount > 0 && (
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 font-bold border border-emerald-300 shadow-2xs">
                    Thừa (+): {diffSummary.surplusCount} món
                  </span>
                )}
                {diffSummary.changedCount === 0 && (
                  <span className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 font-semibold border border-blue-200/60">
                    Khớp 100%
                  </span>
                )}
                {diffSummary.largeVarianceCount > 0 && (
                  <span className="px-3 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 font-bold flex items-center gap-1">
                    <WarningOutlined />
                    <span>Lệch lớn: {diffSummary.largeVarianceCount}</span>
                  </span>
                )}
              </div>
            </div>

            {/* Bên phải: Nút lưu kiểm kê & chốt sổ */}
            <div className="flex items-center gap-2 flex-nowrap shrink-0">
              <button
                type="button"
                disabled={submitStocktakeMutation.isPending}
                onClick={() => void handleSubmitStocktake()}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-2xs border border-amber-600 whitespace-nowrap active:scale-95"
              >
                <CheckCircleOutlined />
                <span>
                  {submitStocktakeMutation.isPending
                    ? 'Đang chốt sổ...'
                    : `LƯU KIỂM KÊ CUỐI TUẦN (${diffSummary.changedCount} LỆCH)`}
                </span>
              </button>

              <div className="flex items-center rounded-xl bg-slate-100 p-0.5 border border-slate-200 text-xs font-semibold shrink-0">
                <button
                  type="button"
                  onClick={() => setStocktakeDate(todayStr)}
                  className="px-3 py-1 rounded-lg bg-white text-slate-900 shadow-2xs font-bold transition cursor-pointer"
                >
                  Hôm nay ({stocktakeDate})
                </button>
              </div>
            </div>
          </div>

          {/* BẢNG CẢNH BÁO ĐỎ HAO / HỤT KHI CÓ CHÊNH LỆCH KIỂM TỒN */}
          {diffSummary.changedCount > 0 && sheetData && (
            <div className="rounded-2xl border-2 border-rose-300 bg-rose-50/90 p-4 shadow-xs space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-rose-800 font-extrabold text-xs uppercase tracking-wide">
                  <WarningOutlined className="text-base text-rose-600" />
                  <span>
                    CẢNH BÁO CHÊNH LỆCH / HAO HỤT KHO ({diffSummary.changedCount} MẶT HÀNG)
                  </span>
                </div>
                <span className="text-[11px] font-bold text-rose-700">
                  Hao hụt (−): {diffSummary.lossCount} • Thừa (+): {diffSummary.surplusCount}
                </span>
              </div>
              <div className="overflow-x-auto rounded-xl border border-rose-200 bg-white">
                <table className="min-w-full divide-y divide-rose-100 text-xs">
                  <thead className="bg-rose-100/80 text-rose-900 font-bold uppercase text-[11px]">
                    <tr>
                      <th className="px-3 py-2 text-left">Mã</th>
                      <th className="px-3 py-2 text-left">Tên mặt hàng</th>
                      <th className="px-3 py-2 text-right">Tồn hệ thống</th>
                      <th className="px-3 py-2 text-right">Thực tế kiểm đếm</th>
                      <th className="px-3 py-2 text-right">Hao / Hụt (Chênh lệch)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-rose-50">
                    {[...sheetData.products, ...sheetData.materials]
                      .filter((r) => diffSummary.rowDiffMap.get(`${r.targetType}-${r.targetId}`)?.hasVariance)
                      .map((r) => {
                        const key = `${r.targetType}-${r.targetId}`;
                        const diff = diffSummary.rowDiffMap.get(key)!;
                        const actualStr = actualStockInputs[key] ?? r.systemStock;
                        return (
                          <tr key={`warn-${key}`} className="bg-rose-50/40">
                            <td className="px-3 py-2 font-mono font-bold text-rose-800">
                              {r.code}
                            </td>
                            <td className="px-3 py-2 font-bold text-slate-900 uppercase">
                              {r.name}
                            </td>
                            <td className="px-3 py-2 text-right font-semibold text-slate-700">
                              {formatQuantity(r.systemStock)} {r.unit}
                            </td>
                            <td className="px-3 py-2 text-right font-bold text-slate-900">
                              {formatQuantity(actualStr)} {r.unit}
                            </td>
                            <td className="px-3 py-2 text-right font-black text-rose-600">
                              {diff.diffNum > 0 ? '+' : ''}
                              {formatQuantity(diff.diffNum)} {r.unit}
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* KHỐI BỘ LỌC ĐA NĂNG CHO KIỂM KÊ CUỐI TUẦN */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-2xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
              {/* Chọn ngày chốt kiểm kê */}
              <div className="w-full">
                <DateRangePicker
                  value={(() => {
                    const d = parseOrderDate(stocktakeDate) || getSystemToday();
                    return { from: d, to: d };
                  })()}
                  onChange={(val: DateRangePickerValue) => {
                    if (val.from) {
                      setStocktakeDate(format(val.from, 'yyyy-MM-dd'));
                    }
                  }}
                  className="w-full"
                />
              </div>

              {/* Chọn phân loại kho */}
              <div className="w-full">
                <FormControl fullWidth size="small">
                  <Select
                    value={stocktakeCategoryTab}
                    onChange={(e) =>
                      setStocktakeCategoryTab(e.target.value as 'all' | InventoryTargetType)
                    }
                    displayEmpty
                    renderValue={(val) => {
                      if (val === 'product') {
                        return (
                          <span className="font-normal text-slate-800">
                            Thành phẩm ({totalProducts})
                          </span>
                        );
                      }
                      if (val === 'material') {
                        return (
                          <span className="font-normal text-slate-800">
                            Nguyên vật liệu ({totalMaterials})
                          </span>
                        );
                      }
                      return (
                        <span className="text-slate-600 font-normal">
                          Tất cả phân loại kho ({totalAll})
                        </span>
                      );
                    }}
                    sx={commonSelectSx}
                    MenuProps={commonMenuProps}
                  >
                    <MenuItem value="all">
                      <span className="font-normal">
                        Tất cả phân loại kho ({totalAll})
                      </span>
                    </MenuItem>
                    <MenuItem value="product">
                      <span className="font-normal">
                        Thành phẩm ({totalProducts})
                      </span>
                    </MenuItem>
                    <MenuItem value="material">
                      <span className="font-normal">
                        Nguyên vật liệu ({totalMaterials})
                      </span>
                    </MenuItem>
                  </Select>
                </FormControl>
              </div>

              {/* Ghi chú biên bản kiểm kê cuối tuần */}
              <div className="w-full">
                <input
                  type="text"
                  value={stocktakeGeneralNote}
                  onChange={(e) => setStocktakeGeneralNote(e.target.value)}
                  placeholder="Ghi chú biên bản kiểm kê cuối tuần (VD: Kiểm kê định kỳ Chủ nhật)..."
                  className="w-full h-[42px] rounded-xl border border-slate-200 bg-white px-3.5 text-[13px] text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none transition"
                />
              </div>
            </div>

            {/* Thanh tìm kiếm */}
            <div className="relative">
              <SearchOutlined className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm" />
              <input
                type="text"
                value={stocktakeSearchKeyword}
                onChange={(e) => setStocktakeSearchKeyword(e.target.value)}
                placeholder="Tìm nhanh theo mã mặt hàng, tên thành phẩm / nguyên vật liệu, nhóm hàng..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50/60 pl-9 pr-4 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none transition"
              />
              {stocktakeSearchKeyword && (
                <button
                  type="button"
                  onClick={() => setStocktakeSearchKeyword('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>
          </div>

          {/* BẢNG KIỂM KÊ KHO CUỐI TUẦN */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
            {isLoading ? (
              <div className="space-y-3 p-6">
                {[1, 2, 3, 4, 5].map((i) => (
                  <div key={i} className="h-12 w-full animate-pulse rounded-lg bg-slate-100" />
                ))}
              </div>
            ) : isError ? (
              <div className="p-8 text-center text-rose-800 font-semibold">
                {error instanceof Error ? error.message : 'Không thể tải bảng kiểm kê.'}
              </div>
            ) : paginatedRows.length === 0 ? (
              <div className="p-12 text-center text-xs text-slate-500 font-medium">
                Không tìm thấy mặt hàng nào khớp với điều kiện lọc.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                  <thead className="bg-[#0f172a] text-white font-bold uppercase tracking-wider">
                    <tr>
                      <th className="px-4 py-3.5 w-12 text-center">STT</th>
                      <th className="px-4 py-3.5 w-28">Phân loại</th>
                      <th className="px-4 py-3.5 min-w-[220px]">Mã / Tên mặt hàng</th>
                      <th className="px-4 py-3.5 text-center w-20">ĐVT</th>
                      <th className="px-4 py-3.5 text-right w-36">
                        Tồn hệ thống (System)
                      </th>
                      <th className="px-4 py-3.5 text-right w-36">
                        Tồn thực tế (Kiểm đếm) *
                      </th>
                      <th className="px-4 py-3.5 text-right min-w-[170px]">
                        Chênh lệch (Tự tính)
                      </th>
                      <th className="px-4 py-3.5 min-w-[200px]">Ghi chú nguyên nhân lệch / Hao hụt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {paginatedRows.map((row, idx) => {
                      const key = `${row.targetType}-${row.targetId}`;
                      const actualVal = actualStockInputs[key] ?? row.systemStock;
                      const diffInfo = diffSummary.rowDiffMap.get(key) ?? {
                        diffNum: 0,
                        diffPercent: 0,
                        isLargeVariance: false,
                        hasVariance: false,
                        isLoss: false,
                      };

                      return (
                        <tr
                          key={key}
                          className={
                            diffInfo.isLargeVariance
                              ? 'bg-rose-50/70'
                              : diffInfo.hasVariance
                                ? diffInfo.isLoss
                                  ? 'bg-rose-50/40'
                                  : 'bg-emerald-50/30'
                                : 'hover:bg-slate-50/80 transition'
                          }
                        >
                          <td className="px-4 py-3 text-center text-slate-400 font-semibold">
                            {startIndex + idx + 1}
                          </td>
                          <td className="px-4 py-3">
                            {row.targetType === 'product' ? (
                              <span className="rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                                Thành phẩm
                              </span>
                            ) : (
                              <span className="rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                                Nguyên liệu
                              </span>
                            )}
                          </td>

                          <td className="px-4 py-3">
                            <div className="font-bold text-slate-900 uppercase">
                              {row.name}
                            </div>
                            <div className="font-mono text-[11px] text-slate-400">
                              {row.code} — {row.categoryOrSupplierName}
                            </div>
                          </td>

                          <td className="px-4 py-3 text-center font-bold text-slate-600">
                            {row.unit}
                          </td>

                          <td className="px-4 py-3 text-right font-bold text-slate-800 text-sm">
                            {formatQuantity(row.systemStock)}
                          </td>

                          <td className="px-4 py-3 text-right">
                            <input
                              type="number"
                              min="0"
                              step="0.001"
                              value={actualVal}
                              onChange={(e) =>
                                handleActualInputChange(key, e.target.value)
                              }
                              className={`w-32 rounded-xl border px-3 py-1.5 text-right text-xs font-black focus:outline-none transition shadow-2xs ${
                                diffInfo.isLargeVariance
                                  ? 'border-rose-500 bg-white text-rose-900 ring-2 ring-rose-200'
                                  : diffInfo.hasVariance
                                    ? diffInfo.isLoss
                                      ? 'border-rose-400 bg-white text-rose-900 ring-1 ring-rose-200'
                                      : 'border-emerald-500 bg-white text-emerald-900'
                                    : 'border-slate-300 bg-slate-50/50 text-slate-900 focus:border-blue-500 focus:bg-white'
                              }`}
                            />
                          </td>

                          {/* CỘT CHÊNH LỆCH: NẾU ÂM (-) HIỂN THỊ RÕ "HAO HỤT: -X" */}
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            {!diffInfo.hasVariance ? (
                              <span className="text-[11px] font-semibold text-slate-400">
                                0 (Khớp)
                              </span>
                            ) : (
                              <div className="inline-flex flex-col items-end">
                                <span
                                  className={`rounded-lg px-2.5 py-1 text-xs font-extrabold shadow-2xs ${
                                    diffInfo.isLargeVariance
                                      ? 'bg-rose-600 text-white shadow-xs'
                                      : diffInfo.isLoss
                                        ? 'bg-rose-100 text-rose-800 border border-rose-300'
                                        : 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                  }`}
                                >
                                  {diffInfo.isLoss
                                    ? `Hao hụt: ${formatQuantity(diffInfo.diffNum)} ${row.unit}`
                                    : `Thừa: +${formatQuantity(diffInfo.diffNum)} ${row.unit}`}
                                </span>
                                {diffInfo.isLargeVariance && (
                                  <span className="mt-0.5 text-[10px] font-bold text-rose-700">
                                    Cảnh báo lệch ({diffInfo.diffPercent.toFixed(1)}%)
                                  </span>
                                )}
                              </div>
                            )}
                          </td>

                          <td className="px-4 py-3">
                            <input
                              type="text"
                              value={itemNotes[key] ?? ''}
                              onChange={(e) =>
                                handleItemNoteChange(key, e.target.value)
                              }
                              placeholder={
                                diffInfo.hasVariance
                                  ? diffInfo.isLoss
                                    ? 'Nhập nguyên nhân hao hụt...'
                                    : 'Lý do thừa kho...'
                                  : 'Ghi chú (tùy chọn)'
                              }
                              className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-1.5 text-xs focus:border-blue-500 focus:bg-white focus:outline-none"
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================
          THANH PHÂN TRANG (50, 100, 200) DÙNG CHUNG CẢ 2 CHẾ ĐỘ
          ======================================================== */}
      <div className="bg-slate-50/90 border border-slate-200 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3 text-slate-600">
          <span>
            Hiển thị{' '}
            <strong className="text-slate-900">
              {currentDisplayedRows.length === 0 ? 0 : startIndex + 1}–
              {Math.min(startIndex + pageSize, currentDisplayedRows.length)}
            </strong>{' '}
            trên tổng <strong className="text-slate-900">{currentDisplayedRows.length}</strong>{' '}
            {activeMode === 'daily_production' ? 'thành phẩm' : 'mặt hàng kiểm kê'}
          </span>

          <span className="text-slate-300">|</span>

          <div className="flex items-center gap-1.5">
            <span className="text-slate-500 font-medium">Số dòng:</span>
            <div className="flex items-center bg-white p-0.5 rounded-lg border border-slate-200 shadow-2xs">
              {([50, 100, 200] as const).map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => {
                    setPageSize(size);
                    setCurrentPage(1);
                  }}
                  className={`px-2.5 py-1 rounded-md font-bold transition cursor-pointer ${
                    pageSize === size
                      ? 'bg-slate-900 text-white shadow-2xs'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {size}
                </button>
              ))}
            </div>
            <span className="text-slate-400">/ trang</span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={safeCurrentPage <= 1}
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 font-bold hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer shadow-2xs"
          >
            Trước
          </button>

          {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
            <button
              key={page}
              type="button"
              onClick={() => setCurrentPage(page)}
              className={`w-8 h-8 rounded-lg font-bold transition cursor-pointer flex items-center justify-center ${
                safeCurrentPage === page
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
              }`}
            >
              {page}
            </button>
          ))}

          <button
            type="button"
            disabled={safeCurrentPage >= totalPages}
            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 font-bold hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer shadow-2xs"
          >
            Sau
          </button>
        </div>
      </div>
    </div>
  );
};
