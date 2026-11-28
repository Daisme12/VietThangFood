import React, { useMemo, useState } from 'react';
import { Select, MenuItem, FormControl } from '@mui/material';
import {
  DashboardOutlined,
  ExperimentOutlined,
  FireOutlined,
  ReloadOutlined,
  SearchOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import { format } from 'date-fns';
import { useQueryClient } from '@tanstack/react-query';
import {
  INVENTORY_QUERY_KEYS,
  useInventoryOverview,
  useWasteLossHistory,
} from '../hooks/useInventory';
import { InventoryTargetType } from '../types/inventory.types';
import { formatQuantity, getSystemToday } from '../../../lib/formatters';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { Button } from '../../../components/ui/Button';
import { httpRequest } from '../../../lib/httpClient';
import { showNotify } from '../../../lib/notify';
import {
  MASTER_KEYS,
  MasterMaterial,
  MasterProduct,
  refreshMasterList,
} from '../../../lib/masterDataStore';
import { commonSelectSx, commonMenuProps, getThisWeekRange } from './inventoryUiShared';

interface OverviewTableRow {
  id: number;
  key: string;
  code: string;
  name: string;
  unit: string;
  physicalQty: number;
  minOrSafetyStock: number;
  isLowStock: boolean;
}

export const InventoryOverview: React.FC = () => {
  const queryClient = useQueryClient();
  const { data, isLoading, isError, error, refetch } = useInventoryOverview();

  const [filterType, setFilterType] = useState<'all' | InventoryTargetType>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | 'low'>('all');
  const [searchKeyword, setSearchKeyword] = useState<string>('');
  const [reconcilingKey, setReconcilingKey] = useState<string | null>(null);

  const products = data?.products ?? [];
  const materials = data?.materials ?? [];

  const productRows = useMemo<OverviewTableRow[]>(() => {
    const kw = searchKeyword.trim().toLowerCase();
    return products
      .map((p) => {
        const phys = Number(p.physicalQty) || 0;
        const safety = Number(p.safetyStock) || 0;
        return {
          id: p.productId,
          key: `product-${p.productId}`,
          code: p.code,
          name: p.name,
          unit: p.unit,
          physicalQty: phys,
          minOrSafetyStock: safety,
          isLowStock: phys < 0 || phys < safety,
        };
      })
      .filter((item) => {
        if (filterStatus === 'low' && !item.isLowStock) return false;
        if (kw) {
          return (
            item.name.toLowerCase().includes(kw) ||
            item.code.toLowerCase().includes(kw)
          );
        }
        return true;
      });
  }, [products, filterStatus, searchKeyword]);

  const materialRows = useMemo<OverviewTableRow[]>(() => {
    const kw = searchKeyword.trim().toLowerCase();
    return materials
      .map((m) => {
        const phys = Number(m.physicalQty) || 0;
        const minSt = Number(m.minStock) || 0;
        return {
          id: m.materialId,
          key: `material-${m.materialId}`,
          code: m.code,
          name: m.name,
          unit: m.unit,
          physicalQty: phys,
          minOrSafetyStock: minSt,
          isLowStock: phys < 0 || phys < minSt,
        };
      })
      .filter((item) => {
        if (filterStatus === 'low' && !item.isLowStock) return false;
        if (kw) {
          return (
            item.name.toLowerCase().includes(kw) ||
            item.code.toLowerCase().includes(kw)
          );
        }
        return true;
      });
  }, [materials, filterStatus, searchKeyword]);

  const negativeProductsCount = useMemo(
    () => products.filter((p) => (Number(p.physicalQty) || 0) < 0).length,
    [products],
  );
  const negativeMaterialsCount = useMemo(
    () => materials.filter((m) => (Number(m.physicalQty) || 0) < 0).length,
    [materials],
  );
  const lowProductsCount = useMemo(
    () =>
      products.filter((p) => {
        const phys = Number(p.physicalQty) || 0;
        return phys < 0 || phys < (Number(p.safetyStock) || 0);
      }).length,
    [products],
  );
  const lowMaterialsCount = useMemo(
    () =>
      materials.filter((m) => {
        const phys = Number(m.physicalQty) || 0;
        return phys < 0 || phys < (Number(m.minStock) || 0);
      }).length,
    [materials],
  );
  const lowStockTotalCount = lowProductsCount + lowMaterialsCount;
  const totalCount = products.length + materials.length;

  const todayIso = useMemo(() => format(getSystemToday(), 'yyyy-MM-dd'), []);
  const thisWeekRange = useMemo(() => {
    const { from, to } = getThisWeekRange();
    return {
      fromDate: format(from, 'yyyy-MM-dd'),
      toDate: format(to, 'yyyy-MM-dd'),
    };
  }, []);

  const { data: wasteHistory = [] } = useWasteLossHistory(
    thisWeekRange.fromDate,
    thisWeekRange.toDate,
  );

  const filteredWasteLogs = useMemo(() => {
    const kw = searchKeyword.trim().toLowerCase();
    return wasteHistory.filter((log) => {
      if (filterType !== 'all' && log.targetType !== filterType) return false;
      if (!kw) return true;
      return (
        log.code.toLowerCase().includes(kw) ||
        log.name.toLowerCase().includes(kw) ||
        (log.reason || '').toLowerCase().includes(kw)
      );
    });
  }, [wasteHistory, searchKeyword, filterType]);

  const handleResetSingleNegative = async (
    kind: 'product' | 'material',
    item: OverviewTableRow,
  ) => {
    if (reconcilingKey !== null || item.physicalQty >= 0) return;
    const wasteQty = Math.abs(item.physicalQty);
    try {
      setReconcilingKey(item.key);
      const res = await httpRequest<{ message?: string }>(
        '/inventory/reconcile-product-stock',
        {
          method: 'POST',
          body: JSON.stringify({
            targetType: kind,
            ...(kind === 'product' ? { productId: item.id } : { materialId: item.id }),
            wasteQty,
            targetStock: 0,
            onlyNegative: true,
            note: `Chốt hao hụt (${formatQuantity(wasteQty)} ${item.unit}) & đưa tồn về 0 từ Tồn kho tức thời`,
            movementDate: todayIso,
          }),
        },
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: INVENTORY_QUERY_KEYS.all }),
        kind === 'product'
          ? refreshMasterList<MasterProduct>(MASTER_KEYS.products)
          : refreshMasterList<MasterMaterial>(MASTER_KEYS.materials),
      ]);
      showNotify(
        'success',
        res?.message || `Đã chốt hao hụt ${formatQuantity(wasteQty)} ${item.unit} "${item.name}" và đưa tồn về 0!`,
      );
    } catch (err: any) {
      showNotify('error', err?.message || 'Không thể chốt hao hụt!');
    } finally {
      setReconcilingKey(null);
    }
  };

  const handleResetAllNegative = async (kind: 'product' | 'material') => {
    const negCount = kind === 'product' ? negativeProductsCount : negativeMaterialsCount;
    const label = kind === 'product' ? 'sản phẩm' : 'nguyên vật liệu';
    if (reconcilingKey !== null || negCount === 0) return;
    if (
      !window.confirm(
        `Chốt hao hụt và đưa tồn về 0 cho ${negCount} ${label} đang âm (cảnh báo đỏ)?\n(Các ${label} đang tồn dương ≥ 0 sẽ được giữ nguyên.)`,
      )
    ) {
      return;
    }
    try {
      setReconcilingKey(`all-${kind}`);
      const res = await httpRequest<{ message?: string }>(
        '/inventory/reconcile-product-stock',
        {
          method: 'POST',
          body: JSON.stringify({
            targetType: kind,
            targetStock: 0,
            onlyNegative: true,
            note: `Chốt hao hụt & đưa tồn về 0 cho các ${label} đang âm`,
            movementDate: todayIso,
          }),
        },
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: INVENTORY_QUERY_KEYS.all }),
        kind === 'product'
          ? refreshMasterList<MasterProduct>(MASTER_KEYS.products)
          : refreshMasterList<MasterMaterial>(MASTER_KEYS.materials),
      ]);
      showNotify(
        'success',
        res?.message || `Đã chốt hao hụt & đưa tồn về 0 cho ${negCount} ${label} âm!`,
      );
    } catch (err: any) {
      showNotify('error', err?.message || 'Không thể chốt hao hụt hàng loạt!');
    } finally {
      setReconcilingKey(null);
    }
  };

  const renderStockTable = (opts: {
    kind: 'product' | 'material';
    title: string;
    icon: React.ReactNode;
    rows: OverviewTableRow[];
    lowCount: number;
    negativeCount: number;
    emptyText: string;
    codeLabel: string;
    nameLabel: string;
    thresholdLabel: string;
  }) => {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
        <div className="bg-[#0f172a] text-white px-5 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            {opts.icon}
            <span className="text-xs font-extrabold uppercase tracking-wider">
              {opts.title}
            </span>
            <span className="px-2 py-0.5 rounded-lg bg-white/10 text-slate-100 text-[11px] font-bold">
              {opts.rows.length} mặt hàng
            </span>
            {opts.lowCount > 0 && (
              <span className="px-2 py-0.5 rounded-lg bg-rose-500/20 text-rose-200 text-[11px] font-bold flex items-center gap-1">
                <WarningOutlined />
                <span>Cảnh báo: {opts.lowCount}</span>
              </span>
            )}
          </div>

          {opts.negativeCount > 0 && (
            <button
              type="button"
              disabled={reconcilingKey !== null}
              onClick={() => void handleResetAllNegative(opts.kind)}
              className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-45 text-white text-[11px] font-extrabold transition flex items-center gap-1.5 cursor-pointer"
              title="Chỉ ghi nhận hao hụt & đưa về 0 cho các mục đang âm (< 0)"
            >
              <ReloadOutlined spin={reconcilingKey === `all-${opts.kind}`} />
              <span>
                Chốt hao hụt mục âm về 0 ({opts.negativeCount})
              </span>
            </button>
          )}
        </div>

        {isLoading ? (
          <div className="space-y-3 p-6">
            {[1, 2, 3, 4].map((item) => (
              <div
                key={item}
                className="h-11 w-full animate-pulse rounded-lg bg-slate-100"
              />
            ))}
          </div>
        ) : isError ? (
          <div className="p-8 text-center">
            <p className="font-semibold text-rose-900 text-xs">
              {error instanceof Error
                ? error.message
                : 'Không thể tải dữ liệu tồn kho.'}
            </p>
            <div className="mt-3">
              <Button variant="danger" size="sm" onClick={() => void refetch()}>
                Thử lại
              </Button>
            </div>
          </div>
        ) : opts.rows.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500 font-medium">
            {opts.emptyText}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-800 text-white font-bold uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="px-4 py-3 w-12 text-center">STT</th>
                  <th className="px-4 py-3 w-40">{opts.codeLabel}</th>
                  <th className="px-4 py-3">{opts.nameLabel}</th>
                  <th className="px-4 py-3 text-center w-20">ĐVT</th>
                  <th className="px-4 py-3 text-right w-36">Tồn hiện tại</th>
                  <th className="px-4 py-3 text-right w-36">{opts.thresholdLabel}</th>
                  <th className="px-4 py-3 w-52">Trạng thái</th>
                  <th className="px-4 py-3 text-center w-44">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {opts.rows.map((item, idx) => {
                  const isNegative = item.physicalQty < 0;
                  return (
                    <tr
                      key={item.key}
                      className={
                        isNegative
                          ? 'bg-rose-50/75 hover:bg-rose-50 transition'
                          : item.isLowStock
                            ? 'bg-amber-50/40 hover:bg-amber-50/70 transition'
                            : 'hover:bg-slate-50/80 transition'
                      }
                    >
                      <td className="px-4 py-2.5 text-center text-slate-400 font-semibold">
                        {idx + 1}
                      </td>
                      <td className="px-4 py-2.5 font-mono font-semibold text-slate-600">
                        {item.code}
                      </td>
                      <td className="px-4 py-2.5 font-bold text-slate-900 uppercase">
                        {item.name}
                      </td>
                      <td className="px-4 py-2.5 text-center font-medium text-slate-600">
                        {item.unit}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <span
                          className={`font-black text-sm ${
                            isNegative
                              ? 'text-rose-600'
                              : item.physicalQty > 0
                                ? 'text-emerald-700'
                                : 'text-slate-700'
                          }`}
                        >
                          {formatQuantity(item.physicalQty)} {item.unit}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold text-slate-500">
                        {formatQuantity(item.minOrSafetyStock)} {item.unit}
                      </td>
                      <td className="px-4 py-2.5">
                        {isNegative ? (
                          <StatusBadge
                            color="red"
                            label={`Âm kho (${formatQuantity(item.physicalQty)} ${item.unit})`}
                            pulse
                          />
                        ) : item.isLowStock ? (
                          <StatusBadge
                            color="yellow"
                            label={`Dưới ngưỡng (< ${formatQuantity(item.minOrSafetyStock)})`}
                          />
                        ) : (
                          <StatusBadge
                            color="green"
                            label={`An toàn (≥ ${formatQuantity(item.minOrSafetyStock)})`}
                          />
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        {isNegative ? (
                          <button
                            type="button"
                            disabled={reconcilingKey !== null}
                            onClick={() => void handleResetSingleNegative(opts.kind, item)}
                            className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-45 text-white text-[11px] font-bold transition cursor-pointer shadow-2xs"
                            title={`Ghi nhận hao hụt ${formatQuantity(Math.abs(item.physicalQty))} ${item.unit} và đưa tồn về 0`}
                          >
                            {reconcilingKey === item.key
                              ? 'Đang chốt...'
                              : 'Chốt hao hụt về 0'}
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* THANH ĐIỀU HÀNH & THỐNG KÊ */}
      <div className="bg-white border border-slate-200/90 rounded-2xl px-5 py-3 shadow-2xs flex items-center justify-between gap-4 overflow-x-auto whitespace-nowrap">
        <div className="flex items-center gap-3 flex-nowrap shrink-0">
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="w-8 h-8 rounded-xl bg-indigo-50 border border-indigo-200/60 flex items-center justify-center text-indigo-600">
              <DashboardOutlined className="text-base" />
            </div>
            <span className="text-sm font-bold text-slate-900 tracking-tight">
              Tồn kho tức thời
            </span>
          </div>

          <div className="h-4 w-px bg-slate-200 mx-0.5" />

          <div className="flex items-center gap-2 text-xs flex-nowrap shrink-0">
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold border border-slate-200/80">
              Tổng {totalCount} món
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-semibold border border-emerald-200/60">
              Sản phẩm {products.length}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 font-semibold border border-amber-200/60">
              Nguyên liệu {materials.length}
            </span>
            {negativeProductsCount > 0 && (
              <span className="px-3 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 font-bold flex items-center gap-1">
                <WarningOutlined />
                <span>Sản phẩm âm kho: {negativeProductsCount}</span>
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 flex-nowrap shrink-0">
          <div className="flex items-center rounded-xl bg-slate-100 p-0.5 border border-slate-200 text-xs font-semibold shrink-0">
            <button
              type="button"
              onClick={() => setFilterType('all')}
              className={`px-3 py-1 rounded-lg transition cursor-pointer ${
                filterType === 'all'
                  ? 'bg-white text-slate-900 shadow-2xs font-bold'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Cả 2 bảng
            </button>
            <button
              type="button"
              onClick={() => setFilterType('product')}
              className={`px-3 py-1 rounded-lg transition cursor-pointer ${
                filterType === 'product'
                  ? 'bg-white text-slate-900 shadow-2xs font-bold'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Sản phẩm
            </button>
            <button
              type="button"
              onClick={() => setFilterType('material')}
              className={`px-3 py-1 rounded-lg transition cursor-pointer ${
                filterType === 'material'
                  ? 'bg-white text-slate-900 shadow-2xs font-bold'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Nguyên liệu
            </button>
          </div>
        </div>
      </div>

      {/* KHỐI BỘ LỌC */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-2xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
          <div className="relative">
            <SearchOutlined className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm" />
            <input
              type="text"
              value={searchKeyword}
              onChange={(e) => setSearchKeyword(e.target.value)}
              placeholder="Tìm nhanh theo mã hoặc tên sản phẩm / nguyên vật liệu..."
              className="w-full h-10 rounded-xl border border-slate-200 bg-slate-50/60 pl-9 pr-4 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none transition"
            />
            {searchKeyword && (
              <button
                type="button"
                onClick={() => setSearchKeyword('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>

          <FormControl fullWidth size="small">
            <Select
              value={filterStatus}
              onChange={(e) =>
                setFilterStatus(e.target.value as 'all' | 'low')
              }
              displayEmpty
              renderValue={(val) => {
                if (val === 'low') {
                  return (
                    <span className="font-normal text-rose-700">
                      Cảnh báo âm / dưới ngưỡng ({lowStockTotalCount})
                    </span>
                  );
                }
                return (
                  <span className="text-slate-600 font-normal">
                    Trạng thái tồn kho (Tất cả)
                  </span>
                );
              }}
              sx={commonSelectSx}
              MenuProps={commonMenuProps}
            >
              <MenuItem value="all">
                <span className="font-normal">Trạng thái tồn kho (Tất cả)</span>
              </MenuItem>
              <MenuItem value="low">
                <span className="font-normal">
                  Cảnh báo âm / dưới ngưỡng ({lowStockTotalCount})
                </span>
              </MenuItem>
            </Select>
          </FormControl>
        </div>
      </div>

      {/* BẢNG 1: TỒN SẢN PHẨM */}
      {(filterType === 'all' || filterType === 'product') &&
        renderStockTable({
          kind: 'product',
          title: '1. TỒN KHO SẢN PHẨM (THÀNH PHẨM)',
          icon: <FireOutlined className="text-emerald-400 text-base" />,
          rows: productRows,
          lowCount: lowProductsCount,
          negativeCount: negativeProductsCount,
          emptyText: 'Không có sản phẩm nào khớp với điều kiện lọc.',
          codeLabel: 'Mã SP',
          nameLabel: 'Tên sản phẩm',
          thresholdLabel: 'Tồn an toàn',
        })}

      {/* BẢNG 2: TỒN NGUYÊN VẬT LIỆU */}
      {(filterType === 'all' || filterType === 'material') &&
        renderStockTable({
          kind: 'material',
          title: '2. TỒN KHO NGUYÊN VẬT LIỆU',
          icon: <ExperimentOutlined className="text-amber-400 text-base" />,
          rows: materialRows,
          lowCount: lowMaterialsCount,
          negativeCount: negativeMaterialsCount,
          emptyText: 'Không có nguyên vật liệu nào khớp với điều kiện lọc.',
          codeLabel: 'Mã NL',
          nameLabel: 'Tên nguyên vật liệu',
          thresholdLabel: 'Tồn tối thiểu',
        })}

      {/* BẢNG 3: DANH SÁCH PHIẾU HAO HỤT (TUẦN NÀY) */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
        <div className="bg-[#0f172a] text-white px-5 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <WarningOutlined className="text-rose-400 text-base" />
            <span className="text-xs font-extrabold uppercase tracking-wider">
              3. DANH SÁCH HAO HỤT (TUẦN NÀY)
            </span>
            <span className="px-2 py-0.5 rounded-lg bg-rose-500/20 text-rose-200 text-[11px] font-bold">
              {filteredWasteLogs.length} phiếu
            </span>
          </div>
        </div>

        {filteredWasteLogs.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">
            Chưa có phiếu hao hụt nào trong tuần này.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-800 text-white font-bold uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="px-4 py-3 w-12 text-center">STT</th>
                  <th className="px-4 py-3 w-28 text-center">Ngày</th>
                  <th className="px-4 py-3 w-28 text-center">Loại</th>
                  <th className="px-4 py-3">Mã / Tên mặt hàng</th>
                  <th className="px-4 py-3 text-right text-rose-300 w-36">SL Hao hụt</th>
                  <th className="px-4 py-3">Lý do / Ghi chú</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {filteredWasteLogs.map((log, idx) => (
                  <tr
                    key={log.id}
                    className="bg-rose-50/35 hover:bg-rose-50/70 transition"
                  >
                    <td className="px-4 py-2.5 text-center text-slate-400 font-semibold">
                      {idx + 1}
                    </td>
                    <td className="px-4 py-2.5 text-center font-semibold text-slate-700 whitespace-nowrap">
                      {log.movementDate.split('-').reverse().join('/')}
                    </td>
                    <td className="px-4 py-2.5 text-center whitespace-nowrap">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-[10.5px] font-bold border ${
                          log.targetType === 'product'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        {log.targetType === 'product' ? 'Sản phẩm' : 'Nguyên liệu'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="font-bold text-slate-900 uppercase">
                        {log.name}
                      </div>
                      <div className="font-mono text-[11px] text-slate-400">
                        {log.code}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-right font-black text-rose-600 whitespace-nowrap">
                      −{formatQuantity(log.qty)} {log.unit}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">
                      {log.reason || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
