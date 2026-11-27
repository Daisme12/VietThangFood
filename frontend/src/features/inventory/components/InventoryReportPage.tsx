import React, { useCallback, useMemo, useState } from 'react';
import { Select, MenuItem, FormControl } from '@mui/material';
import {
  BarChartOutlined,
  DownloadOutlined,
  SearchOutlined,
  WarningOutlined,
  ExperimentOutlined,
  FireOutlined,
  ReloadOutlined,
  CheckOutlined,
  CloseOutlined,
} from '@ant-design/icons';
import { format } from 'date-fns';
import { useQueryClient } from '@tanstack/react-query';
import {
  INVENTORY_QUERY_KEYS,
  useInventoryReport,
  useWasteLossHistory,
} from '../hooks/useInventory';
import { InventoryReportRow } from '../types/inventory.types';
import { formatQuantity, getSystemToday } from '../../../lib/formatters';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import {
  DateRangePicker,
  DateRangePickerValue,
} from '../../../components/ui/DateRangePicker';
import { httpRequest } from '../../../lib/httpClient';
import { showNotify } from '../../../lib/notify';
import {
  MASTER_KEYS,
  MasterProduct,
  refreshMasterList,
} from '../../../lib/masterDataStore';
import {
  commonSelectSx,
  commonMenuProps,
  getThisWeekRange,
} from './inventoryUiShared';

export const InventoryReportPage: React.FC = () => {
  const queryClient = useQueryClient();

  const defaultDates = useMemo(() => {
    const now = getSystemToday();
    const today = format(now, 'yyyy-MM-dd');
    const firstOfMonth = `${today.slice(0, 8)}01`;
    const { from: weekFrom, to: weekTo } = getThisWeekRange();
    return {
      firstOfMonth,
      today,
      weekStart: format(weekFrom, 'yyyy-MM-dd'),
      weekEnd: format(weekTo, 'yyyy-MM-dd'),
    };
  }, []);

  const [fromDate, setFromDate] = useState<string>(defaultDates.weekStart);
  const [toDate, setToDate] = useState<string>(defaultDates.weekEnd);
  const [quickFilter, setQuickFilter] = useState<'week' | 'month' | 'today'>('week');
  const [keyword, setKeyword] = useState<string>('');
  const [filterStockStatus, setFilterStockStatus] = useState<'all' | 'low'>('all');

  // Modal ghi nhận hao hụt & chốt / reset tồn thành phẩm
  const [reconcileRow, setReconcileRow] = useState<InventoryReportRow | null>(null);
  const [wasteQtyInput, setWasteQtyInput] = useState<string>('0');
  const [targetStockInput, setTargetStockInput] = useState<string>('0');
  const [reconcileNote, setReconcileNote] = useState<string>('');
  const [isReconciling, setIsReconciling] = useState<boolean>(false);

  const reportQuery = useMemo(
    () => ({
      fromDate: fromDate || undefined,
      toDate: toDate || undefined,
      keyword: keyword.trim() || undefined,
    }),
    [fromDate, toDate, keyword],
  );

  const {
    data: reportData,
    isLoading,
    isError,
    error,
  } = useInventoryReport(reportQuery);

  const { data: wasteHistory = [] } = useWasteLossHistory(
    fromDate || undefined,
    toDate || undefined,
  );

  const filteredWasteLogs = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    if (!kw) return wasteHistory;
    return wasteHistory.filter(
      (log) =>
        log.code.toLowerCase().includes(kw) ||
        log.name.toLowerCase().includes(kw) ||
        (log.reason || '').toLowerCase().includes(kw),
    );
  }, [wasteHistory, keyword]);

  const materialRows = useMemo<InventoryReportRow[]>(() => {
    const base = reportData?.materials ?? [];
    return filterStockStatus === 'low'
      ? base.filter((r) => r.isBelowMinStock)
      : base;
  }, [reportData, filterStockStatus]);

  const productRows = useMemo<InventoryReportRow[]>(() => {
    const base = reportData?.products ?? [];
    return filterStockStatus === 'low'
      ? base.filter((r) => r.isBelowMinStock)
      : base;
  }, [reportData, filterStockStatus]);

  const lowMaterialsCount = useMemo(
    () => (reportData?.materials ?? []).filter((r) => r.isBelowMinStock).length,
    [reportData],
  );
  const lowProductsCount = useMemo(
    () => (reportData?.products ?? []).filter((r) => r.isBelowMinStock).length,
    [reportData],
  );
  const totalLowCount = lowMaterialsCount + lowProductsCount;

  const handleQuickFilter = (mode: 'week' | 'month' | 'today') => {
    setQuickFilter(mode);
    if (mode === 'today') {
      setFromDate(defaultDates.today);
      setToDate(defaultDates.today);
    } else if (mode === 'week') {
      setFromDate(defaultDates.weekStart);
      setToDate(defaultDates.weekEnd);
    } else {
      setFromDate(defaultDates.firstOfMonth);
      setToDate(defaultDates.today);
    }
  };

  const handleOpenReconcile = (row: InventoryReportRow) => {
    const closing = Number(row.closingStock) || 0;
    const produced = Number(row.productionQty) || 0;
    const delivered = Number(row.exportDeliveryQty) || 0;
    const suggestedWaste =
      closing !== 0
        ? Math.abs(closing)
        : Math.abs(produced - delivered);
    setReconcileRow(row);
    setWasteQtyInput(String(Number(suggestedWaste.toFixed(3))));
    setTargetStockInput('0');
    setReconcileNote('');
  };

  const handleSubmitReconcile = async () => {
    if (!reconcileRow || isReconciling) return;
    const wasteNum = Number(wasteQtyInput);
    const targetNum = Number(targetStockInput);
    if (Number.isNaN(wasteNum) || wasteNum < 0) {
      showNotify('warning', 'Vui lòng nhập số lượng hao hụt hợp lệ (>= 0)!');
      return;
    }
    if (Number.isNaN(targetNum)) {
      showNotify('warning', 'Vui lòng nhập số tồn chốt hợp lệ!');
      return;
    }

    try {
      setIsReconciling(true);
      const res = await httpRequest<{ message?: string }>(
        '/inventory/reconcile-product-stock',
        {
          method: 'POST',
          body: JSON.stringify({
            productId: reconcileRow.id,
            wasteQty: wasteNum,
            targetStock: targetNum,
            note: reconcileNote.trim() || undefined,
            movementDate: defaultDates.today,
          }),
        },
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: INVENTORY_QUERY_KEYS.all }),
        refreshMasterList<MasterProduct>(MASTER_KEYS.products),
      ]);
      showNotify(
        'success',
        res?.message || `Đã ghi nhận hao hụt & chốt tồn ${reconcileRow.name}!`,
      );
      setReconcileRow(null);
    } catch (err: any) {
      showNotify('error', err?.message || 'Không thể chốt tồn thành phẩm!');
    } finally {
      setIsReconciling(false);
    }
  };

  const handleResetAllProductStock = async () => {
    if (
      !window.confirm(
        'Bạn có chắc muốn ghi nhận toàn bộ phần chênh lệch thành HAO HỤT và reset tồn kho tất cả Thành phẩm về 0 không?',
      )
    ) {
      return;
    }
    try {
      setIsReconciling(true);
      const res = await httpRequest<{ message?: string }>(
        '/inventory/reconcile-product-stock',
        {
          method: 'POST',
          body: JSON.stringify({
            targetStock: 0,
            note: 'Chốt hao hụt & reset tồn toàn bộ thành phẩm về 0',
            movementDate: defaultDates.today,
          }),
        },
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: INVENTORY_QUERY_KEYS.all }),
        refreshMasterList<MasterProduct>(MASTER_KEYS.products),
      ]);
      showNotify(
        'success',
        res?.message || 'Đã ghi nhận hao hụt và reset tồn toàn bộ thành phẩm về 0!',
      );
    } catch (err: any) {
      showNotify('error', err?.message || 'Không thể reset tồn thành phẩm!');
    } finally {
      setIsReconciling(false);
    }
  };

  const handleExportExcel = useCallback(
    (kind: 'material' | 'product') => {
      const rows = kind === 'material' ? materialRows : productRows;
      if (rows.length === 0) return;

      const escapeCsvCell = (val: string | number): string => {
        const str = String(val ?? '');
        if (str.includes(',') || str.includes('"') || str.includes('\n')) {
          return `"${str.replace(/"/g, '""')}"`;
        }
        return str;
      };

      const headers =
        kind === 'material'
          ? [
              'Mã NL',
              'Tên nguyên liệu',
              'ĐVT',
              'Tồn đầu kỳ',
              'Nhập kho (+)',
              'Xuất sản xuất (-)',
              'Hao hụt / Kiểm kê',
              'Tồn cuối kỳ',
              'Tồn tối thiểu',
              'Cảnh báo',
            ]
          : [
              'Mã SP',
              'Tên thành phẩm',
              'ĐVT',
              'Đã sản xuất (+)',
              'Đã giao PXK (-)',
              'Hao hụt',
              'Tồn hiện tại',
              'Tồn an toàn',
              'Cảnh báo',
            ];

      const csvLines = [
        headers.map(escapeCsvCell).join(','),
        ...rows.map((row) =>
          (kind === 'material'
            ? [
                row.code,
                row.name,
                row.unit,
                row.openingStock,
                row.importQty,
                row.productionQty,
                Number(row.adjustmentQty) - Number(row.wasteLossQty),
                row.closingStock,
                row.minStock,
                row.isBelowMinStock ? 'Thiếu tồn' : 'Đủ tồn',
              ]
            : [
                row.code,
                row.name,
                row.unit,
                row.productionQty,
                row.exportDeliveryQty,
                row.wasteLossQty,
                row.closingStock,
                row.minStock,
                row.isBelowMinStock ? 'Thiếu tồn' : 'Đủ tồn',
              ]
          )
            .map(escapeCsvCell)
            .join(','),
        ),
      ];

      const blob = new Blob(['\uFEFF' + csvLines.join('\r\n')], {
        type: 'text/csv;charset=utf-8;',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `Bao_Cao_Ton_Kho_${kind === 'material' ? 'NGUYEN_VAT_LIEU' : 'THANH_PHAM'}_${fromDate}_${toDate}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    },
    [materialRows, productRows, fromDate, toDate],
  );

  return (
    <div className="space-y-4">
      {/* THANH ĐIỀU HÀNH & THỐNG KÊ */}
      <div className="bg-white border border-slate-200/90 rounded-2xl px-5 py-3 shadow-2xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-50 border border-blue-200/60 flex items-center justify-center text-blue-600">
              <BarChartOutlined className="text-base" />
            </div>
            <span className="text-sm font-bold text-slate-900 tracking-tight">
              Báo cáo tồn kho (Nguyên vật liệu &amp; Thành phẩm)
            </span>
          </div>

          <div className="h-4 w-px bg-slate-200 mx-0.5 hidden sm:block" />

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 font-semibold border border-amber-200/60">
              Nguyên liệu: {materialRows.length}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-semibold border border-emerald-200/60">
              Sản phẩm đã SX: {productRows.length}
            </span>
            {totalLowCount > 0 && (
              <span className="px-3 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 font-bold flex items-center gap-1">
                <WarningOutlined />
                <span>Dưới định mức: {totalLowCount}</span>
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center rounded-xl bg-slate-100 p-0.5 border border-slate-200 text-xs font-semibold shrink-0">
          <button
            type="button"
            onClick={() => handleQuickFilter('week')}
            className={`px-3 py-1 rounded-lg transition cursor-pointer ${
              quickFilter === 'week'
                ? 'bg-white text-slate-900 shadow-2xs font-bold'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            Tuần này
          </button>
          <button
            type="button"
            onClick={() => handleQuickFilter('month')}
            className={`px-3 py-1 rounded-lg transition cursor-pointer ${
              quickFilter === 'month'
                ? 'bg-white text-slate-900 shadow-2xs font-bold'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            Tháng này
          </button>
          <button
            type="button"
            onClick={() => handleQuickFilter('today')}
            className={`px-3 py-1 rounded-lg transition cursor-pointer ${
              quickFilter === 'today'
                ? 'bg-white text-slate-900 shadow-2xs font-bold'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            Hôm nay
          </button>
        </div>
      </div>

      {/* KHỐI BỘ LỌC */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-2xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
          <DateRangePicker
            value={{
              from: fromDate ? new Date(fromDate) : undefined,
              to: toDate ? new Date(toDate) : undefined,
            }}
            onChange={(range: DateRangePickerValue) => {
              if (range.from) setFromDate(format(range.from, 'yyyy-MM-dd'));
              if (range.to) setToDate(format(range.to, 'yyyy-MM-dd'));
            }}
            className="w-full"
          />

          <FormControl fullWidth size="small">
            <Select
              value={filterStockStatus}
              onChange={(e) =>
                setFilterStockStatus(e.target.value as 'all' | 'low')
              }
              displayEmpty
              renderValue={(val) => {
                if (val === 'low') {
                  return (
                    <span className="font-normal text-rose-700">
                      Cảnh báo thiếu tồn ({totalLowCount})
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
              <MenuItem value="all">Trạng thái tồn kho (Tất cả)</MenuItem>
              <MenuItem value="low">
                Cảnh báo thiếu tồn ({totalLowCount})
              </MenuItem>
            </Select>
          </FormControl>
        </div>

        <div className="relative">
          <SearchOutlined className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm" />
          <input
            type="text"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="Tìm nhanh theo mã hoặc tên nguyên vật liệu / thành phẩm..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50/60 pl-9 pr-4 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none transition"
          />
          {keyword && (
            <button
              type="button"
              onClick={() => setKeyword('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {/* ================================================================= */}
      {/* BẢNG 1: TỒN KHO NGUYÊN VẬT LIỆU (KHÔNG CÓ CỘT XUẤT GIAO THỪA)     */}
      {/* ================================================================= */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
        <div className="bg-[#0f172a] text-white px-5 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <ExperimentOutlined className="text-amber-400 text-base" />
            <span className="text-xs font-extrabold uppercase tracking-wider">
              1. BÁO CÁO TỒN KHO NGUYÊN VẬT LIỆU
            </span>
            <span className="px-2 py-0.5 rounded-lg bg-white/10 text-slate-100 text-[11px] font-bold">
              {materialRows.length} nguyên liệu
            </span>
            {lowMaterialsCount > 0 && (
              <span className="px-2 py-0.5 rounded-lg bg-rose-500/20 text-rose-200 text-[11px] font-bold flex items-center gap-1">
                <WarningOutlined />
                <span>Dưới định mức: {lowMaterialsCount}</span>
              </span>
            )}
          </div>
          <button
            type="button"
            disabled={materialRows.length === 0}
            onClick={() => handleExportExcel('material')}
            className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-[11px] font-bold transition flex items-center gap-1.5 cursor-pointer"
          >
            <DownloadOutlined />
            <span>Xuất Excel</span>
          </button>
        </div>

        {isLoading ? (
          <div className="p-6 text-center text-xs text-slate-400">Đang tải...</div>
        ) : isError ? (
          <div className="p-6 text-center text-xs text-rose-700 font-semibold">
            {error instanceof Error ? error.message : 'Lỗi tải dữ liệu.'}
          </div>
        ) : materialRows.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">
            Không có nguyên vật liệu nào khớp điều kiện lọc.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-800 text-white font-bold uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="px-3.5 py-3 w-12 text-center">STT</th>
                  <th className="px-3.5 py-3">Mã / Tên nguyên liệu</th>
                  <th className="px-3 py-3 text-center">ĐVT</th>
                  <th className="px-3.5 py-3 text-right">Tồn đầu kỳ</th>
                  <th className="px-3.5 py-3 text-right text-emerald-300">Nhập kho (+)</th>
                  <th className="px-3.5 py-3 text-right text-sky-300">Xuất sản xuất (−)</th>
                  <th className="px-3.5 py-3 text-right text-amber-300">Hao hụt / KK</th>
                  <th className="px-3.5 py-3 text-right">Tồn cuối kỳ</th>
                  <th className="px-3.5 py-3">Cảnh báo định mức</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {materialRows.map((row, idx) => {
                  const netAdj =
                    (Number(row.adjustmentQty) || 0) -
                    (Number(row.wasteLossQty) || 0);
                  return (
                    <tr
                      key={`mat-${row.id}`}
                      className={
                        row.isBelowMinStock
                          ? 'bg-rose-50/60 hover:bg-rose-50 transition'
                          : 'hover:bg-slate-50/80 transition'
                      }
                    >
                      <td className="px-3.5 py-2.5 text-center text-slate-400 font-semibold">
                        {idx + 1}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <div className="font-bold text-slate-900 uppercase">
                          {row.name}
                        </div>
                        <div className="font-mono text-[11px] text-slate-400">
                          {row.code}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-center font-medium text-slate-600">
                        {row.unit}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-medium text-slate-600">
                        {formatQuantity(row.openingStock)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-semibold text-emerald-700">
                        {Number(row.importQty) > 0
                          ? `+${formatQuantity(row.importQty)}`
                          : '0'}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-semibold text-sky-700">
                        {Number(row.productionQty) > 0
                          ? `−${formatQuantity(row.productionQty)}`
                          : '0'}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-semibold text-amber-700">
                        {Math.abs(netAdj) < 0.001
                          ? '0'
                          : `${netAdj > 0 ? '+' : ''}${formatQuantity(netAdj)}`}
                      </td>
                      <td className="px-3.5 py-2.5 text-right">
                        <span
                          className={`font-black text-sm ${
                            row.isBelowMinStock
                              ? 'text-rose-600'
                              : 'text-slate-900'
                          }`}
                        >
                          {formatQuantity(row.closingStock)}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5">
                        {row.isBelowMinStock ? (
                          <StatusBadge
                            color="red"
                            label={`Thiếu (< ${formatQuantity(row.minStock)})`}
                          />
                        ) : (
                          <StatusBadge
                            color="green"
                            label={`Đủ (>= ${formatQuantity(row.minStock)})`}
                          />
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

      {/* ================================================================= */}
      {/* BẢNG 2: TỒN SẢN PHẨM ĐÃ SẢN XUẤT + HAO HỤT & RESET TỒN            */}
      {/* ================================================================= */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
        <div className="bg-[#0f172a] text-white px-5 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <FireOutlined className="text-emerald-400 text-base" />
            <span className="text-xs font-extrabold uppercase tracking-wider">
              2. BÁO CÁO TỒN KHO SẢN PHẨM ĐÃ SẢN XUẤT
            </span>
            <span className="px-2 py-0.5 rounded-lg bg-white/10 text-slate-100 text-[11px] font-bold">
              {productRows.length} thành phẩm
            </span>
            {lowProductsCount > 0 && (
              <span className="px-2 py-0.5 rounded-lg bg-rose-500/20 text-rose-200 text-[11px] font-bold flex items-center gap-1">
                <WarningOutlined />
                <span>Dưới tồn an toàn: {lowProductsCount}</span>
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isReconciling || productRows.length === 0}
              onClick={() => void handleResetAllProductStock()}
              className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white text-[11px] font-bold transition flex items-center gap-1.5 cursor-pointer"
              title="Ghi nhận chênh lệch thành Hao hụt và đưa tồn toàn bộ thành phẩm về 0"
            >
              <ReloadOutlined />
              <span>Chốt hao hụt &amp; Reset tồn về 0</span>
            </button>
            <button
              type="button"
              disabled={productRows.length === 0}
              onClick={() => handleExportExcel('product')}
              className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-[11px] font-bold transition flex items-center gap-1.5 cursor-pointer"
            >
              <DownloadOutlined />
              <span>Xuất Excel</span>
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="p-6 text-center text-xs text-slate-400">Đang tải...</div>
        ) : productRows.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">
            Không có thành phẩm nào khớp điều kiện lọc.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-800 text-white font-bold uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="px-3.5 py-3 w-12 text-center">STT</th>
                  <th className="px-3.5 py-3">Mã / Tên thành phẩm</th>
                  <th className="px-3 py-3 text-center">ĐVT</th>
                  <th className="px-3.5 py-3 text-right text-emerald-300">Đã sản xuất (+)</th>
                  <th className="px-3.5 py-3 text-right text-indigo-300">Đã giao PXK (−)</th>
                  <th className="px-3.5 py-3 text-right text-rose-300">Hao hụt</th>
                  <th className="px-3.5 py-3 text-right">Tồn hiện tại</th>
                  <th className="px-3.5 py-3 text-center w-44">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {productRows.map((row, idx) => {
                  const produced = Number(row.productionQty) || 0;
                  const delivered = Number(row.exportDeliveryQty) || 0;
                  const waste = Number(row.wasteLossQty) || 0;
                  const closing = Number(row.closingStock) || 0;
                  const hasMismatch = produced !== delivered || closing < 0;
                  return (
                    <tr
                      key={`prod-${row.id}`}
                      className={
                        closing < 0 || row.isBelowMinStock
                          ? 'bg-rose-50/60 hover:bg-rose-50 transition'
                          : 'hover:bg-slate-50/80 transition'
                      }
                    >
                      <td className="px-3.5 py-2.5 text-center text-slate-400 font-semibold">
                        {idx + 1}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <div className="font-bold text-slate-900 uppercase">
                          {row.name}
                        </div>
                        <div className="font-mono text-[11px] text-slate-400">
                          {row.code}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-center font-medium text-slate-600">
                        {row.unit}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-semibold text-emerald-700">
                        {produced > 0 ? `+${formatQuantity(produced)}` : '0'}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-semibold text-indigo-700">
                        {delivered > 0 ? `−${formatQuantity(delivered)}` : '0'}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-bold">
                        {waste > 0 ? (
                          <span className="text-rose-600">−{formatQuantity(waste)}</span>
                        ) : (
                          <span className="text-slate-400 font-medium">0</span>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 text-right">
                        <span
                          className={`font-black text-sm ${
                            closing < 0
                              ? 'text-rose-600'
                              : closing > 0
                                ? 'text-emerald-700'
                                : 'text-slate-700'
                          }`}
                        >
                          {formatQuantity(closing)}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => handleOpenReconcile(row)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer border ${
                            hasMismatch
                              ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
                              : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                          }`}
                        >
                          Ghi hao hụt / Reset tồn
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

      {/* ================================================================= */}
      {/* BẢNG 3: DANH SÁCH PHIẾU HAO HỤT TRONG KỲ                          */}
      {/* ================================================================= */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
        <div className="bg-[#0f172a] text-white px-5 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <WarningOutlined className="text-rose-400 text-base" />
            <span className="text-xs font-extrabold uppercase tracking-wider">
              3. DANH SÁCH PHIẾU HAO HỤT TRONG KỲ
            </span>
            <span className="px-2 py-0.5 rounded-lg bg-rose-500/20 text-rose-200 text-[11px] font-bold">
              {filteredWasteLogs.length} phiếu
            </span>
          </div>
        </div>

        {filteredWasteLogs.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">
            Chưa có phiếu hao hụt nào trong khoảng thời gian đã chọn.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-800 text-white font-bold uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="px-3.5 py-3 w-12 text-center">STT</th>
                  <th className="px-3.5 py-3 w-28 text-center">Ngày</th>
                  <th className="px-3.5 py-3 w-28 text-center">Loại</th>
                  <th className="px-3.5 py-3">Mã / Tên mặt hàng</th>
                  <th className="px-3.5 py-3 text-right text-rose-300 w-32">SL Hao hụt</th>
                  <th className="px-3.5 py-3">Lý do / Ghi chú</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {filteredWasteLogs.map((log, idx) => (
                  <tr
                    key={log.id}
                    className="bg-rose-50/35 hover:bg-rose-50/70 transition"
                  >
                    <td className="px-3.5 py-2.5 text-center text-slate-400 font-semibold">
                      {idx + 1}
                    </td>
                    <td className="px-3.5 py-2.5 text-center font-semibold text-slate-700 whitespace-nowrap">
                      {log.movementDate.split('-').reverse().join('/')}
                    </td>
                    <td className="px-3.5 py-2.5 text-center whitespace-nowrap">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-[10.5px] font-bold border ${
                          log.targetType === 'product'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        {log.targetType === 'product' ? 'Thành phẩm' : 'Nguyên liệu'}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5">
                      <div className="font-bold text-slate-900 uppercase">
                        {log.name}
                      </div>
                      <div className="font-mono text-[11px] text-slate-400">
                        {log.code}
                      </div>
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-black text-rose-600 whitespace-nowrap">
                      −{formatQuantity(log.qty)} {log.unit}
                    </td>
                    <td className="px-3.5 py-2.5 text-slate-600">
                      {log.reason || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* MODAL GHI NHẬN HAO HỤT & CHỐT / RESET TỒN THÀNH PHẨM */}
      {reconcileRow && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
          onClick={() => setReconcileRow(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="bg-[#0f172a] text-white px-5 py-3.5 flex items-center justify-between">
              <div>
                <h3 className="text-xs font-black uppercase tracking-wider">
                  GHI NHẬN HAO HỤT &amp; CHỐT TỒN
                </h3>
                <p className="text-[11px] text-slate-400">
                  {reconcileRow.name} ({reconcileRow.code})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReconcileRow(null)}
                className="h-7 w-7 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 flex items-center justify-center cursor-pointer"
              >
                <CloseOutlined />
              </button>
            </header>

            <div className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 border border-slate-200 p-3 text-center">
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-400">Đã SX (+)</div>
                  <div className="text-sm font-black text-emerald-700">
                    {formatQuantity(reconcileRow.productionQty)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-400">Đã giao PXK (−)</div>
                  <div className="text-sm font-black text-indigo-700">
                    {formatQuantity(reconcileRow.exportDeliveryQty)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-400">Tồn hiện tại</div>
                  <div className="text-sm font-black text-slate-900">
                    {formatQuantity(reconcileRow.closingStock)}
                  </div>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase text-rose-700">
                  Số lượng hao hụt ghi nhận ({reconcileRow.unit})
                </label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={wasteQtyInput}
                  onChange={(e) => setWasteQtyInput(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-rose-300 bg-rose-50/40 text-sm font-black text-rose-700 focus:border-rose-500 focus:bg-white focus:outline-none"
                  autoFocus
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Nhập số lượng giao thiếu / đổ vỡ / lệch so với sản xuất (nhập 0 nếu chỉ reset tồn).
                </p>
              </div>

              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase text-slate-700">
                  Chốt / Reset tồn hiện tại về ({reconcileRow.unit})
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="1"
                    value={targetStockInput}
                    onChange={(e) => setTargetStockInput(e.target.value)}
                    className="flex-1 h-10 px-3 rounded-xl border border-slate-300 text-sm font-black text-slate-900 focus:border-blue-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setTargetStockInput('0')}
                    className="h-10 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 font-bold cursor-pointer whitespace-nowrap"
                  >
                    Reset về 0
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase text-slate-700">
                  Lý do / Ghi chú (Không bắt buộc)
                </label>
                <input
                  type="text"
                  value={reconcileNote}
                  onChange={(e) => setReconcileNote(e.target.value)}
                  placeholder="VD: Giao thiếu / đổ vỡ / chốt tồn cuối ngày..."
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>

            <footer className="bg-slate-50 border-t border-slate-200 px-5 py-3 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setReconcileRow(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={isReconciling}
                onClick={() => void handleSubmitReconcile()}
                className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <CheckOutlined />
                <span>{isReconciling ? 'Đang lưu...' : 'Xác nhận chốt tồn'}</span>
              </button>
            </footer>
          </div>
        </div>
      )}
    </div>
  );
};
