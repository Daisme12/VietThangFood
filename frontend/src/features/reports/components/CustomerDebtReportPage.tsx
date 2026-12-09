import React, { useState, useEffect, useMemo } from 'react';
import {
  PieChartOutlined,
  SearchOutlined,
  UserOutlined,
  EnvironmentOutlined,
  AppstoreOutlined,
  FileExcelOutlined,
} from '@ant-design/icons';
import {
  DateRangePicker,
  DateRangePickerValue,
} from '../../../components/ui/DateRangePicker';
import {
  SearchableFilterSelect,
  useMasterFilterOptions,
} from '../../../components/ui/SearchableFilterSelect';
import {
  getSystemToday,
  getTodayDateStr,
  formatDisplayDate,
  parseOrderDate,
  formatSpaceNumber as fmtSpace,
} from '../../../lib/formatters';
import {
  SharedApprovedOrderRecord,
  getUnifiedOrdersList,
  syncOrdersFromBackend,
  KITCHEN_PRODUCTION_EVENT,
} from '../../../lib/kitchenProductionStore';
import {
  MASTER_KEYS,
  MasterProduct,
  readMasterList,
} from '../../../lib/masterDataStore';
import {
  getAllBatchRecipes,
  getBatchRecipeForProduct,
} from '../../../lib/batchConversionStore';
import { showNotify } from '../../../lib/notify';

type WeekTabKey = 'w_minus_4' | 'w_minus_3' | 'w_minus_2' | 'w_minus_1' | 'w_current' | 'w_next';

interface ProductProfitLossRow {
  sku: string;
  name: string;
  category: string;
  unit: string;
  pxkCount: number;
  totalPxkQty: number; // = GH - TH (cho phép âm)
  totalDeliveredQty: number; // Tổng SL giao hàng (GH)
  totalReturnedQty: number; // Tổng SL trả hàng / đổi date (TH)
  avgSellPrice: number;
  totalPxkRevenue: number; // Tổng tiền bán PXK
  unitCostPrice: number; // Giá cost / 1 SP
  totalCostAmount: number; // Tổng giá cost (= totalPxkQty * unitCostPrice)
  profitAmount: number; // Lãi / Lỗ (= totalPxkRevenue - totalCostAmount)
  profitMarginPercent: number; // % Lãi trên doanh thu
}

function getWeekRangeByOffset(weekOffset: number): { from: Date; to: Date } {
  const base = getSystemToday();
  const dayOfWeek = base.getDay();
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const monday = new Date(
    base.getFullYear(),
    base.getMonth(),
    base.getDate() + diffToMonday + weekOffset * 7,
    0,
    0,
    0,
  );
  const sunday = new Date(
    monday.getFullYear(),
    monday.getMonth(),
    monday.getDate() + 6,
    23,
    59,
    59,
  );
  return { from: monday, to: sunday };
}

export const CustomerDebtReportPage: React.FC = () => {
  // Mặc định chọn TUẦN NÀY đồng bộ với trang Doanh thu
  const [activeWeekTab, setActiveWeekTab] = useState<WeekTabKey | null>('w_current');
  const [selectedDayTab, setSelectedDayTab] = useState<'today' | 'tomorrow' | null>(null);
  const [dateRange, setDateRange] = useState<DateRangePickerValue>(() =>
    getWeekRangeByOffset(0),
  );

  const [filterCustomer, setFilterCustomer] = useState<string>('');
  const [filterLocation, setFilterLocation] = useState<string>('');
  const [filterCategory, setFilterCategory] = useState<string>('');
  const [searchKeyword, setSearchKeyword] = useState<string>('');

  const [allOrders, setAllOrders] = useState<SharedApprovedOrderRecord[]>(() =>
    getUnifiedOrdersList(),
  );
  const [masterProducts, setMasterProducts] = useState<MasterProduct[]>(() =>
    readMasterList<MasterProduct>(MASTER_KEYS.products),
  );
  const [batchRecipes, setBatchRecipes] = useState(() => getAllBatchRecipes());

  useEffect(() => {
    void syncOrdersFromBackend();
    const reload = () => {
      setAllOrders(getUnifiedOrdersList());
      setMasterProducts(readMasterList<MasterProduct>(MASTER_KEYS.products));
      setBatchRecipes(getAllBatchRecipes());
    };
    window.addEventListener(KITCHEN_PRODUCTION_EVENT, reload);
    window.addEventListener('vt-master-data-changed', reload);
    window.addEventListener('storage', reload);
    return () => {
      window.removeEventListener(KITCHEN_PRODUCTION_EVENT, reload);
      window.removeEventListener('vt-master-data-changed', reload);
      window.removeEventListener('storage', reload);
    };
  }, []);

  // Chỉ lấy đúng các Phiếu Xuất Kho (PXK) đang hiển thị — tuyệt đối không fallback sang PGH khi đã ẩn hết PXK
  const pxkOrders = useMemo(() => {
    return allOrders.filter(
      (o) => o.kind === 'pxk' || o.code.startsWith('PXK'),
    );
  }, [allOrders]);

  // Map tra cứu Giá Cost 1 sản phẩm từ Danh sách sản phẩm & Công thức 1 mẻ
  const costPriceMap = useMemo(() => {
    const map = new Map<string, number>();
    masterProducts.forEach((p) => {
      if (p.costPrice && p.costPrice > 0) {
        map.set(p.code, p.costPrice);
      }
    });
    Object.values(batchRecipes).forEach((rec) => {
      if (!map.has(rec.sku) && rec.batchSize > 0) {
        const batchCost = rec.ingredients.reduce(
          (s, i) => s + (Number(i.qtyPerBatch) || 0) * (Number(i.unitPrice) || 0),
          0,
        );
        if (batchCost > 0) {
          map.set(rec.sku, Math.round(batchCost / rec.batchSize));
        }
      }
    });
    return map;
  }, [masterProducts, batchRecipes]);

  // Toàn bộ danh mục Khách hàng / Địa điểm dùng chung từ Master Store
  const masterFilterOptions = useMasterFilterOptions(filterCustomer);

  const categoryOptions = useMemo(() => {
    const set = new Set<string>();
    pxkOrders.forEach((o) => {
      (o.items || []).forEach((it) => {
        if (it.category) set.add(it.category);
      });
    });
    return Array.from(set)
      .sort((a, b) => a.localeCompare(b, 'vi'))
      .map((cat) => ({ value: cat, label: cat }));
  }, [pxkOrders]);

  const handleSelectWeekTab = (key: WeekTabKey, offset: number) => {
    setActiveWeekTab(key);
    setSelectedDayTab(null);
    setDateRange(getWeekRangeByOffset(offset));
  };

  const handleSelectDayTab = (tab: 'today' | 'tomorrow') => {
    setSelectedDayTab(tab);
    setActiveWeekTab(null);
    const target = getSystemToday();
    if (tab === 'tomorrow') {
      target.setDate(target.getDate() + 1);
    }
    setDateRange({
      from: new Date(target.getFullYear(), target.getMonth(), target.getDate(), 0, 0, 0),
      to: new Date(target.getFullYear(), target.getMonth(), target.getDate(), 23, 59, 59),
    });
  };

  // Lọc phiếu PXK theo ngày, khách hàng, địa điểm
  const filteredPxkOrders = useMemo(() => {
    return pxkOrders.filter((o) => {
      if (dateRange.from || dateRange.to) {
        const d = parseOrderDate(o.dateStr);
        if (!d) return false;
        const t = d.getTime();
        if (dateRange.from) {
          const f = new Date(
            dateRange.from.getFullYear(),
            dateRange.from.getMonth(),
            dateRange.from.getDate(),
            0,
            0,
            0,
          ).getTime();
          if (t < f) return false;
        }
        if (dateRange.to) {
          const to = new Date(
            dateRange.to.getFullYear(),
            dateRange.to.getMonth(),
            dateRange.to.getDate(),
            23,
            59,
            59,
          ).getTime();
          if (t > to) return false;
        }
      }

      if (filterCustomer && o.customerName !== filterCustomer) return false;
      if (filterLocation && o.locationName !== filterLocation) return false;
      return true;
    });
  }, [pxkOrders, dateRange, filterCustomer, filterLocation]);

  // Tổng hợp bảng Lãi / Lỗ theo từng sản phẩm từ các phiếu PXK
  const profitLossRows: ProductProfitLossRow[] = useMemo(() => {
    const map = new Map<
      string,
      {
        sku: string;
        name: string;
        category: string;
        unit: string;
        pxkIds: Set<string>;
        totalPxkQty: number;
        totalDeliveredQty: number;
        totalReturnedQty: number;
        totalPxkRevenue: number;
      }
    >();

    filteredPxkOrders.forEach((ord) => {
      (ord.items || []).forEach((it) => {
        if (filterCategory && it.category !== filterCategory) return;

        const key = it.sku || it.name;
        const deliveredQty = Math.max(0, Number(it.quantity) || 0);
        const returnedQty = Math.max(0, Number(it.returnedQty) || 0);
        if (deliveredQty <= 0 && returnedQty <= 0) return;

        // Cho phép âm khi SL trả (TH) > SL giao (GH)
        const netQty = deliveredQty - returnedQty;
        const sellPrice = Number(it.price) || 0;
        const lineRevenue = netQty * sellPrice;

        const existing = map.get(key);
        if (!existing) {
          map.set(key, {
            sku: it.sku || '',
            name: it.name,
            category: it.category || 'CHẾ BIẾN',
            unit: it.unit || 'Chai',
            pxkIds: new Set([ord.id]),
            totalPxkQty: netQty,
            totalDeliveredQty: deliveredQty,
            totalReturnedQty: returnedQty,
            totalPxkRevenue: lineRevenue,
          });
        } else {
          existing.pxkIds.add(ord.id);
          existing.totalPxkQty += netQty;
          existing.totalDeliveredQty += deliveredQty;
          existing.totalReturnedQty += returnedQty;
          existing.totalPxkRevenue += lineRevenue;
        }
      });
    });

    const kw = searchKeyword.trim().toLowerCase();

    return Array.from(map.values())
      .filter((r) => {
        if (!kw) return true;
        return (
          r.sku.toLowerCase().includes(kw) ||
          r.name.toLowerCase().includes(kw) ||
          r.category.toLowerCase().includes(kw)
        );
      })
      .map((r) => {
        const avgSellPrice =
          r.totalPxkQty !== 0 ? Math.round(r.totalPxkRevenue / r.totalPxkQty) : 0;

        // Lấy Giá Cost từ sản phẩm hoặc công thức 1 mẻ
        let unitCostPrice = costPriceMap.get(r.sku) || 0;
        if (unitCostPrice <= 0) {
          const rec = getBatchRecipeForProduct(r.sku, r.name, r.unit);
          const recCost = rec.ingredients.reduce(
            (s, i) => s + (Number(i.qtyPerBatch) || 0) * (Number(i.unitPrice) || 0),
            0,
          );
          unitCostPrice =
            rec.batchSize > 0 && recCost > 0
              ? Math.round(recCost / rec.batchSize)
              : Math.round(avgSellPrice * 0.55);
        }

        // Giá vốn tính trên tổng SL thực giao (kể cả chai bù đổi date 1-1)
        const totalCostAmount = r.totalDeliveredQty * unitCostPrice;
        const profitAmount = r.totalPxkRevenue - totalCostAmount;
        const profitMarginPercent =
          r.totalPxkRevenue > 0
            ? Number(((profitAmount / r.totalPxkRevenue) * 100).toFixed(1))
            : 0;

        return {
          sku: r.sku,
          name: r.name,
          category: r.category,
          unit: r.unit,
          pxkCount: r.pxkIds.size,
          totalPxkQty: r.totalPxkQty,
          totalDeliveredQty: r.totalDeliveredQty,
          totalReturnedQty: r.totalReturnedQty,
          avgSellPrice,
          totalPxkRevenue: r.totalPxkRevenue,
          unitCostPrice,
          totalCostAmount,
          profitAmount,
          profitMarginPercent,
        };
      })
      .sort((a, b) => b.profitAmount - a.profitAmount);
  }, [filteredPxkOrders, filterCategory, searchKeyword, costPriceMap]);

  // Tổng cộng toàn bảng
  const summary = useMemo(() => {
    return profitLossRows.reduce(
      (acc, r) => {
        acc.totalQty += r.totalPxkQty;
        acc.totalDeliveredQty += r.totalDeliveredQty;
        acc.totalReturnedQty += r.totalReturnedQty;
        acc.totalRevenue += r.totalPxkRevenue;
        acc.totalCost += r.totalCostAmount;
        acc.totalProfit += r.profitAmount;
        return acc;
      },
      {
        totalQty: 0,
        totalDeliveredQty: 0,
        totalReturnedQty: 0,
        totalRevenue: 0,
        totalCost: 0,
        totalProfit: 0,
      },
    );
  }, [profitLossRows]);

  const overallMarginPercent = useMemo(() => {
    if (summary.totalRevenue <= 0) return 0;
    return Number(((summary.totalProfit / summary.totalRevenue) * 100).toFixed(1));
  }, [summary]);

  const periodBadgeLabel = useMemo(() => {
    if (selectedDayTab === 'today') return 'Hôm nay';
    if (selectedDayTab === 'tomorrow') return 'Ngày mai';
    if (activeWeekTab === 'w_current') return 'Tuần này';
    if (activeWeekTab === 'w_minus_1') return 'Tuần trước';
    if (activeWeekTab === 'w_minus_2') return '2 tuần trước';
    if (activeWeekTab === 'w_minus_3') return '3 tuần trước';
    if (activeWeekTab === 'w_minus_4') return '4 tuần trước';
    if (activeWeekTab === 'w_next') return 'Tuần tới';
    return 'Tùy chọn';
  }, [selectedDayTab, activeWeekTab]);

  const dateRangeText = useMemo(() => {
    const f = dateRange.from ? formatDisplayDate(dateRange.from) : getTodayDateStr();
    const t = dateRange.to ? formatDisplayDate(dateRange.to) : f;
    return `${f} – ${t}`;
  }, [dateRange]);

  const handleExportCsv = () => {
    const lines: string[] = [
      `BAO CAO LAI LO THEO PXK (${dateRangeText})`,
      'STT,Mã SP,Tên sản phẩm,Nhóm hàng,ĐVT,Tổng SL PXK,Giá bán (TB),Tổng tiền PXK,Giá Cost / 1 SP,Tổng Giá Cost,Lãi / Lỗ (VNĐ),Tỷ suất lãi (%)',
      ...profitLossRows.map((r, idx) =>
        [
          idx + 1,
          `"${r.sku}"`,
          `"${r.name}"`,
          `"${r.category}"`,
          `"${r.unit}"`,
          r.totalPxkQty,
          r.avgSellPrice,
          r.totalPxkRevenue,
          r.unitCostPrice,
          r.totalCostAmount,
          r.profitAmount,
          `${r.profitMarginPercent}%`,
        ].join(','),
      ),
      `,,,,TỔNG CỘNG,${summary.totalQty},,${summary.totalRevenue},,${summary.totalCost},${summary.totalProfit},${overallMarginPercent}%`,
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `BaoCao_LaiLo_PXK.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showNotify('success', 'Đã xuất file báo cáo Lãi / Lỗ thành công!');
  };

  const WEEK_BUTTONS: Array<{ key: WeekTabKey; label: string; offset: number }> = [
    { key: 'w_minus_4', label: '4 TUẦN TRƯỚC', offset: -4 },
    { key: 'w_minus_3', label: '3 TUẦN TRƯỚC', offset: -3 },
    { key: 'w_minus_2', label: '2 TUẦN TRƯỚC', offset: -2 },
    { key: 'w_minus_1', label: 'TUẦN TRƯỚC', offset: -1 },
    { key: 'w_current', label: 'TUẦN NÀY', offset: 0 },
    { key: 'w_next', label: 'TUẦN TỚI', offset: 1 },
  ];

  return (
    <div className="space-y-4">
      {/* =================================================================== */}
      {/* 1. BANNER ĐEN ĐẦU TRANG                                             */}
      {/* =================================================================== */}
      <div className="bg-[#11192e] text-white rounded-2xl px-5 py-3.5 shadow-md flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="w-8 h-8 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center text-emerald-400">
            <PieChartOutlined />
          </span>
          <span className="text-base font-extrabold uppercase tracking-wide">
            BÁO CÁO LÃI / LỖ (PXK)
          </span>
          <span className="px-3.5 py-1 rounded-full bg-slate-700/80 text-slate-200 text-xs font-bold">
            {periodBadgeLabel}
          </span>
          <span className="px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-extrabold uppercase">
            PXK {filteredPxkOrders.length}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3.5 py-1.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold uppercase flex items-center gap-1.5 cursor-pointer transition"
          >
            <FileExcelOutlined />
            <span>Xuất Excel Lãi / Lỗ</span>
          </button>

          <div className="flex items-center rounded-full bg-slate-800/90 p-1 border border-slate-700 text-xs font-bold">
            <button
              type="button"
              onClick={() => handleSelectDayTab('today')}
              className={`px-3.5 py-1 rounded-full transition cursor-pointer uppercase ${
                selectedDayTab === 'today'
                  ? 'bg-white text-slate-900 font-extrabold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              HÔM NAY
            </button>
            <button
              type="button"
              onClick={() => handleSelectDayTab('tomorrow')}
              className={`px-3.5 py-1 rounded-full transition cursor-pointer uppercase ${
                selectedDayTab === 'tomorrow'
                  ? 'bg-white text-slate-900 font-extrabold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              NGÀY MAI
            </button>
          </div>
        </div>
      </div>

      {/* =================================================================== */}
      {/* 2. KHỐI BỘ LỌC (4 Ô LỌC + 6 NÚT TUẦN)                               */}
      {/* =================================================================== */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-2xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <DateRangePicker
            value={dateRange}
            onChange={(val) => {
              setDateRange(val);
              setActiveWeekTab(null);
              setSelectedDayTab(null);
            }}
            className="w-full"
          />

          <SearchableFilterSelect
            value={filterCustomer}
            onChange={(val) => {
              setFilterCustomer(val);
              setFilterLocation('');
            }}
            options={masterFilterOptions.customers}
            placeholder="Chọn khách hàng (Tất cả)"
            searchPlaceholder="Tìm nhanh khách hàng..."
            icon={
              <div className="w-5 h-5 rounded-md bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600">
                <UserOutlined className="text-xs" />
              </div>
            }
          />

          <SearchableFilterSelect
            value={filterLocation}
            onChange={setFilterLocation}
            options={masterFilterOptions.locations}
            placeholder="Chọn địa điểm (Tất cả)"
            searchPlaceholder="Tìm nhanh địa điểm, địa chỉ..."
            icon={
              <div className="w-5 h-5 rounded-md bg-rose-50 border border-rose-100 flex items-center justify-center text-rose-500">
                <EnvironmentOutlined className="text-xs" />
              </div>
            }
          />

          <SearchableFilterSelect
            value={filterCategory}
            onChange={setFilterCategory}
            options={categoryOptions}
            placeholder="Chọn danh mục sản phẩm (Tất cả)"
            searchPlaceholder="Tìm nhanh danh mục..."
            icon={
              <div className="w-5 h-5 rounded-md bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600">
                <AppstoreOutlined className="text-xs" />
              </div>
            }
          />
        </div>

        {/* 6 Nút chọn nhanh Tuần */}
        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
          {WEEK_BUTTONS.map((btn) => {
            const isActive = activeWeekTab === btn.key;
            return (
              <button
                key={btn.key}
                type="button"
                onClick={() => handleSelectWeekTab(btn.key, btn.offset)}
                className={`h-10 rounded-xl text-xs font-extrabold uppercase tracking-wide transition cursor-pointer border ${
                  isActive
                    ? 'bg-[#11192e] text-white border-[#11192e] shadow-xs'
                    : 'bg-slate-50/80 hover:bg-slate-100 text-slate-700 border-slate-200'
                }`}
              >
                {btn.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* =================================================================== */}
      {/* 3. 4 THẺ TỔNG QUAN: TỔNG SL PXK | TIỀN PXK | GIÁ COST | LÃI / LỖ    */}
      {/* =================================================================== */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
          <div className="text-[11px] font-extrabold uppercase text-slate-500">
            TỔNG SỐ LƯỢNG PXK
          </div>
          <div className="text-lg font-black text-slate-900 mt-1">
            {fmtSpace(summary.totalQty)} SP
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            Từ {filteredPxkOrders.length} phiếu xuất kho
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-blue-200 p-4 shadow-2xs">
          <div className="text-[11px] font-extrabold uppercase text-blue-700">
            TỔNG TIỀN BÁN (PXK)
          </div>
          <div className="text-lg font-black text-blue-800 mt-1">
            {fmtSpace(summary.totalRevenue)} VNĐ
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            Doanh thu theo số lượng thực xuất PXK
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-amber-200 p-4 shadow-2xs">
          <div className="text-[11px] font-extrabold uppercase text-amber-800">
            TỔNG GIÁ COST (GIÁ VỐN)
          </div>
          <div className="text-lg font-black text-amber-900 mt-1">
            {fmtSpace(summary.totalCost)} VNĐ
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            = Tổng SL PXK × Giá Cost sản phẩm
          </div>
        </div>

        <div
          className={`rounded-2xl border p-4 shadow-2xs ${
            summary.totalProfit >= 0
              ? 'bg-emerald-50/70 border-emerald-200'
              : 'bg-rose-50/70 border-rose-200'
          }`}
        >
          <div
            className={`text-[11px] font-extrabold uppercase ${
              summary.totalProfit >= 0 ? 'text-emerald-800' : 'text-rose-700'
            }`}
          >
            LÃI / LỖ (TIỀN PXK − GIÁ COST)
          </div>
          <div
            className={`text-lg font-black mt-1 ${
              summary.totalProfit >= 0 ? 'text-emerald-700' : 'text-rose-600'
            }`}
          >
            {summary.totalProfit >= 0 ? '+' : ''}
            {fmtSpace(summary.totalProfit)} VNĐ
          </div>
          <div className="text-[11px] font-bold text-emerald-700 mt-0.5">
            Tỷ suất lợi nhuận: {overallMarginPercent}%
          </div>
        </div>
      </div>

      {/* =================================================================== */}
      {/* 4. BẢNG TÍNH LÃI / LỖ THEO TỔNG SỐ LƯỢNG PXK TRỪ ĐI GIÁ COST        */}
      {/* =================================================================== */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-900">
              BẢNG TÍNH LÃI / LỖ THEO SẢN PHẨM XUẤT KHO (PXK) ({dateRangeText})
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Công thức: <strong>Lãi / Lỗ</strong> = <strong>Tổng Tiền PXK</strong> −{' '}
              <strong>Tổng Giá Cost</strong> (Trong đó Tổng Giá Cost = Tổng SL PXK × Giá Cost 1 SP)
            </p>
          </div>

          <div className="relative w-full sm:w-72">
            <SearchOutlined className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs pointer-events-none" />
            <input
              type="text"
              placeholder="Tìm nhanh mã SP, tên sản phẩm..."
              value={searchKeyword}
              onChange={(e) => setSearchKeyword(e.target.value)}
              className="w-full h-9 pl-9 pr-7 text-xs rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-blue-500 focus:outline-none transition"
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

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-xs">
            <thead className="bg-[#0f172a] text-white font-extrabold uppercase text-[11px] tracking-wider">
              <tr>
                <th className="px-3 py-3.5 text-center w-12">STT</th>
                <th className="px-4 py-3.5 text-left">SẢN PHẨM</th>
                <th className="px-3 py-3.5 text-center">ĐVT</th>
                <th className="px-4 py-3.5 text-right">TỔNG SL PXK</th>
                <th className="px-4 py-3.5 text-right">GIÁ BÁN (TB)</th>
                <th className="px-4 py-3.5 text-right bg-blue-950/60 text-blue-200">
                  TỔNG TIỀN PXK
                </th>
                <th className="px-4 py-3.5 text-right">GIÁ COST / 1 SP</th>
                <th className="px-4 py-3.5 text-right bg-amber-950/60 text-amber-200">
                  TỔNG GIÁ COST
                </th>
                <th className="px-4 py-3.5 text-right bg-emerald-950/70 text-emerald-300">
                  LÃI / LỖ (VNĐ)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {profitLossRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-slate-400">
                    Không có dữ liệu Phiếu Xuất Kho (PXK) trong khoảng thời gian này.
                  </td>
                </tr>
              ) : (
                profitLossRows.map((row, idx) => {
                  const isProfit = row.profitAmount >= 0;
                  return (
                    <tr key={row.sku || idx} className="hover:bg-slate-50/80 transition">
                      <td className="px-3 py-3 text-center font-bold text-slate-400">
                        {idx + 1}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900 text-[13px]">
                          {row.name}
                        </div>
                        <div className="text-[10.5px] text-slate-500 mt-0.5">
                          <span className="font-mono font-bold">{row.sku}</span> • {row.category}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-center text-slate-600 font-medium">
                        {row.unit}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div
                          className={`font-black text-sm ${
                            row.totalPxkQty < 0 ? 'text-rose-600' : 'text-slate-900'
                          }`}
                        >
                          {fmtSpace(row.totalPxkQty)}
                        </div>
                        <div className="text-[10.5px] font-medium text-slate-400 mt-0.5">
                          (GH:{' '}
                          <span className="font-bold text-slate-600">
                            {fmtSpace(row.totalDeliveredQty)}
                          </span>
                          {' • '}TH:{' '}
                          <span
                            className={
                              row.totalReturnedQty > 0
                                ? 'font-bold text-rose-500'
                                : 'font-semibold text-slate-500'
                            }
                          >
                            {fmtSpace(row.totalReturnedQty)}
                          </span>
                          )
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-slate-700 whitespace-nowrap">
                        {fmtSpace(row.avgSellPrice)}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-extrabold bg-blue-50/30 whitespace-nowrap ${
                          row.totalPxkRevenue < 0 ? 'text-rose-600' : 'text-blue-700'
                        }`}
                      >
                        {fmtSpace(row.totalPxkRevenue)}
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-slate-700 whitespace-nowrap">
                        {fmtSpace(row.unitCostPrice)}
                      </td>
                      <td className="px-4 py-3 text-right font-extrabold text-amber-800 bg-amber-50/30 whitespace-nowrap">
                        {fmtSpace(row.totalCostAmount)}
                      </td>
                      <td className="px-4 py-3 text-right bg-emerald-50/30 whitespace-nowrap">
                        <div
                          className={`text-sm font-black ${
                            isProfit ? 'text-emerald-700' : 'text-rose-600'
                          }`}
                        >
                          {isProfit ? '+' : ''}
                          {fmtSpace(row.profitAmount)}
                        </div>
                        <div className="text-[10.5px] font-bold text-slate-500">
                          {row.profitMarginPercent}%
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            <tfoot className="bg-slate-900 text-white font-bold text-xs">
              <tr>
                <td colSpan={3} className="px-4 py-3.5 text-right uppercase tracking-wider">
                  TỔNG CỘNG ({profitLossRows.length} MẶT HÀNG):
                </td>
                <td className="px-4 py-3.5 text-right whitespace-nowrap">
                  <div className="text-sm font-black text-white">
                    {fmtSpace(summary.totalQty)}
                  </div>
                  <div className="text-[10.5px] font-medium text-slate-400 mt-0.5">
                    (GH: <span className="text-slate-200 font-bold">{fmtSpace(summary.totalDeliveredQty)}</span>
                    {' • '}TH:{' '}
                    <span className={summary.totalReturnedQty > 0 ? 'text-rose-300 font-bold' : 'text-slate-300'}>
                      {fmtSpace(summary.totalReturnedQty)}
                    </span>)
                  </div>
                </td>
                <td className="px-4 py-3.5 text-right text-slate-400">—</td>
                <td className="px-4 py-3.5 text-right text-sm font-black text-blue-300">
                  {fmtSpace(summary.totalRevenue)}
                </td>
                <td className="px-4 py-3.5 text-right text-slate-400">—</td>
                <td className="px-4 py-3.5 text-right text-sm font-black text-amber-300">
                  {fmtSpace(summary.totalCost)}
                </td>
                <td className="px-4 py-3.5 text-right text-sm font-black text-emerald-300">
                  {summary.totalProfit >= 0 ? '+' : ''}
                  {fmtSpace(summary.totalProfit)} VNĐ ({overallMarginPercent}%)
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
};
