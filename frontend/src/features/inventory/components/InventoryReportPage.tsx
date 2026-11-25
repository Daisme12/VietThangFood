import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Select, MenuItem, FormControl } from '@mui/material';
import {
  BarChartOutlined,
  DownloadOutlined,
  SearchOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import { format } from 'date-fns';
import { useInventoryReport } from '../hooks/useInventory';
import {
  InventoryReportRow,
  InventoryTargetType,
} from '../types/inventory.types';
import { formatQuantity, getSystemToday } from '../../../lib/formatters';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import {
  DateRangePicker,
  DateRangePickerValue,
} from '../../../components/ui/DateRangePicker';
import { commonSelectSx, commonMenuProps } from './inventoryUiShared';

export const InventoryReportPage: React.FC = () => {
  const defaultDates = useMemo(() => {
    const now = getSystemToday();
    const today = format(now, 'yyyy-MM-dd');
    const firstOfMonth = `${today.slice(0, 8)}01`;
    return { firstOfMonth, today };
  }, []);

  const [activeTab, setActiveTab] =
    useState<InventoryTargetType>('material');
  const [fromDate, setFromDate] = useState<string>(defaultDates.firstOfMonth);
  const [toDate, setToDate] = useState<string>(defaultDates.today);
  const [quickFilter, setQuickFilter] = useState<'month' | 'today'>('month');
  const [keyword, setKeyword] = useState<string>('');
  const [filterStockStatus, setFilterStockStatus] = useState<'all' | 'low'>('all');

  // Phân trang 50 / 100 / 200
  const [pageSize, setPageSize] = useState<50 | 100 | 200>(50);
  const [currentPage, setCurrentPage] = useState<number>(1);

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

  const activeRows = useMemo<InventoryReportRow[]>(() => {
    if (!reportData) return [];
    const base =
      activeTab === 'product'
        ? reportData.products
        : reportData.materials;
    if (filterStockStatus === 'low') {
      return base.filter((r) => r.isBelowMinStock);
    }
    return base;
  }, [reportData, activeTab, filterStockStatus]);

  // Đếm số lượng nguyên liệu/thành phẩm có tồn cuối kỳ < min_stock
  const lowStockCount = useMemo(() => {
    if (!reportData) return 0;
    const base =
      activeTab === 'product'
        ? reportData.products
        : reportData.materials;
    return base.filter((r) => r.isBelowMinStock).length;
  }, [reportData, activeTab]);

  // Phân trang
  useEffect(() => {
    setCurrentPage(1);
  }, [fromDate, toDate, activeTab, keyword, filterStockStatus, pageSize]);

  const totalPages = Math.max(1, Math.ceil(activeRows.length / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const startIndex = (safeCurrentPage - 1) * pageSize;
  const paginatedRows = useMemo(
    () => activeRows.slice(startIndex, startIndex + pageSize),
    [activeRows, startIndex, pageSize],
  );

  const handleQuickFilter = (mode: 'month' | 'today') => {
    setQuickFilter(mode);
    if (mode === 'today') {
      setFromDate(defaultDates.today);
      setToDate(defaultDates.today);
    } else {
      setFromDate(defaultDates.firstOfMonth);
      setToDate(defaultDates.today);
    }
  };

  // Xuất báo cáo ra file Excel (.csv chuẩn UTF-8 BOM mở trực tiếp trên Microsoft Excel)
  const handleExportExcel = useCallback(() => {
    if (activeRows.length === 0) return;

    const tabTitle =
      activeTab === 'product' ? 'THANH_PHAM' : 'NGUYEN_VAT_LIEU';
    const headers = [
      'Mã mặt hàng',
      'Tên mặt hàng',
      'ĐVT',
      'Định mức tối thiểu (min_stock)',
      'Tồn đầu kỳ',
      'Nhập trong kỳ',
      activeTab === 'product'
        ? 'Sản xuất (Nhập TP)'
        : 'Sản xuất (Xuất NL BOM)',
      'Xuất giao hàng',
      'Hủy / Hao hụt',
      'Điều chỉnh kiểm kê',
      'Tồn cuối kỳ',
      'Cảnh báo tồn kho',
    ];

    const escapeCsvCell = (val: string | number): string => {
      const str = String(val ?? '');
      if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const csvLines = [
      headers.map(escapeCsvCell).join(','),
      ...activeRows.map((row) =>
        [
          row.code,
          row.name,
          row.unit,
          row.minStock,
          row.openingStock,
          row.importQty,
          row.productionQty,
          row.exportDeliveryQty,
          row.wasteLossQty,
          row.adjustmentQty,
          row.closingStock,
          row.isBelowMinStock
            ? 'CẢNH BÁO: Dưới định mức tối thiểu'
            : 'Đủ định mức',
        ]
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
    link.download = `Bao_Cao_Ton_Kho_${tabTitle}_${fromDate}_${toDate}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, [activeRows, activeTab, fromDate, toDate]);

  const totalMaterialsCount = reportData?.materials.length ?? 0;
  const totalProductsCount = reportData?.products.length ?? 0;

  return (
    <div className="space-y-4">
      {/* THANH ĐIỀU HÀNH & THỐNG KÊ (THIẾT KẾ HIỆN ĐẠI, TINH TẾ) */}
      <div className="bg-white border border-slate-200/90 rounded-2xl px-5 py-3 shadow-2xs flex items-center justify-between gap-4 overflow-x-auto whitespace-nowrap">
        {/* Bên trái */}
        <div className="flex items-center gap-3 flex-nowrap shrink-0">
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="w-8 h-8 rounded-xl bg-blue-50 border border-blue-200/60 flex items-center justify-center text-blue-600">
              <BarChartOutlined className="text-base" />
            </div>
            <span className="text-sm font-bold text-slate-900 tracking-tight">
              Báo cáo nhập - xuất - tồn
            </span>
          </div>

          <div className="h-4 w-px bg-slate-200 mx-0.5" />

          <div className="flex items-center gap-2 text-xs flex-nowrap shrink-0">
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold border border-slate-200/80">
              Tổng {activeRows.length} món
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 font-semibold border border-amber-200/60">
              Nguyên liệu {totalMaterialsCount}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-semibold border border-emerald-200/60">
              Thành phẩm {totalProductsCount}
            </span>
            {lowStockCount > 0 && (
              <span className="px-3 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 font-bold flex items-center gap-1">
                <WarningOutlined />
                <span>Dưới định mức: {lowStockCount}</span>
              </span>
            )}
          </div>
        </div>

        {/* Bên phải */}
        <div className="flex items-center gap-2 flex-nowrap shrink-0">
          <button
            type="button"
            disabled={activeRows.length === 0}
            onClick={handleExportExcel}
            className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer shadow-2xs border border-emerald-600 whitespace-nowrap"
          >
            <DownloadOutlined />
            <span>Xuất Excel (.csv)</span>
          </button>

          <div className="flex items-center rounded-xl bg-slate-100 p-0.5 border border-slate-200 text-xs font-semibold shrink-0">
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
      </div>

      {/* KHỐI BỘ LỌC ĐA NĂNG ĐỒNG BỘ */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-2xs">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
          {/* Kỳ báo cáo */}
          <div className="w-full">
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
          </div>

          {/* Chọn phân loại kho (MUI Select chuẩn) */}
          <div className="w-full">
            <FormControl fullWidth size="small">
              <Select
                value={activeTab}
                onChange={(e) =>
                  setActiveTab(e.target.value as InventoryTargetType)
                }
                displayEmpty
                renderValue={(val) => {
                  if (val === 'product') {
                    return (
                      <span className="font-normal text-slate-800">
                        Báo cáo Thành phẩm ({totalProductsCount})
                      </span>
                    );
                  }
                  return (
                    <span className="font-normal text-slate-800">
                      Báo cáo Nguyên vật liệu ({totalMaterialsCount})
                    </span>
                  );
                }}
                sx={commonSelectSx}
                MenuProps={commonMenuProps}
              >
                <MenuItem value="material">
                  <span className="font-normal">
                    Báo cáo Nguyên vật liệu ({totalMaterialsCount})
                  </span>
                </MenuItem>
                <MenuItem value="product">
                  <span className="font-normal">
                    Báo cáo Thành phẩm ({totalProductsCount})
                  </span>
                </MenuItem>
              </Select>
            </FormControl>
          </div>

          {/* Lọc trạng thái định mức tồn */}
          <div className="w-full">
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
                        Cảnh báo thiếu tồn ({lowStockCount})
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
                  <span className="font-normal">
                    Trạng thái tồn kho (Tất cả)
                  </span>
                </MenuItem>
                <MenuItem value="low">
                  <span className="font-normal">
                    Cảnh báo thiếu tồn ({lowStockCount})
                  </span>
                </MenuItem>
              </Select>
            </FormControl>
          </div>
        </div>

        {/* Thanh tìm kiếm full-width */}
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

      {/* BẢNG BÁO CÁO NHẬP - XUẤT - TỒN KHO */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
        {isLoading ? (
          <div className="space-y-3 p-6">
            {[1, 2, 3, 4, 5].map((r) => (
              <div
                key={r}
                className="h-12 w-full animate-pulse rounded-lg bg-slate-100"
              />
            ))}
          </div>
        ) : isError ? (
          <div className="p-8 text-center">
            <p className="font-semibold text-rose-800">
              {error instanceof Error
                ? error.message
                : 'Không thể tải báo cáo tồn kho.'}
            </p>
          </div>
        ) : activeRows.length === 0 ? (
          <div className="p-12 text-center text-xs text-slate-500 font-medium">
            Không có dữ liệu mặt hàng khớp với điều kiện lọc.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-[#0f172a] text-white font-bold uppercase tracking-wider">
                <tr>
                  <th className="px-3.5 py-3.5 w-12 text-center">STT</th>
                  <th className="px-3.5 py-3.5">Mã / Tên mặt hàng</th>
                  <th className="px-3 py-3.5 text-center">ĐVT</th>
                  <th className="px-3.5 py-3.5 text-right">Tồn đầu kỳ</th>
                  <th className="px-3.5 py-3.5 text-right text-emerald-300">
                    Nhập kho
                  </th>
                  <th className="px-3.5 py-3.5 text-right text-sky-300">
                    {activeTab === 'product'
                      ? 'Sản xuất (+TP)'
                      : 'Sản xuất (-NL)'}
                  </th>
                  <th className="px-3.5 py-3.5 text-right text-indigo-300">
                    Xuất giao
                  </th>
                  <th className="px-3.5 py-3.5 text-right text-rose-300">
                    Hủy / Hao hụt
                  </th>
                  <th className="px-3.5 py-3.5 text-right text-amber-300">
                    Điều chỉnh KK
                  </th>
                  <th className="px-3.5 py-3.5 text-right">Tồn cuối kỳ</th>
                  <th className="px-3.5 py-3.5">Cảnh báo định mức</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {paginatedRows.map((row, idx) => {
                  const adjNum = Number(row.adjustmentQty) || 0;
                  return (
                    <tr
                      key={`${row.targetType}-${row.id}`}
                      className={
                        row.isBelowMinStock
                          ? 'bg-rose-50/50 hover:bg-rose-50 transition'
                          : 'hover:bg-slate-50/80 transition'
                      }
                    >
                      <td className="px-3.5 py-3 text-center text-slate-400 font-semibold">
                        {startIndex + idx + 1}
                      </td>
                      <td className="px-3.5 py-3">
                        <div className="font-bold text-slate-900 uppercase">
                          {row.name}
                        </div>
                        <div className="font-mono text-[11px] text-slate-400">
                          {row.code}
                        </div>
                      </td>

                      <td className="px-3 py-3 text-center font-medium text-slate-600">
                        {row.unit}
                      </td>

                      <td className="px-3.5 py-3 text-right font-semibold text-slate-700">
                        {formatQuantity(row.openingStock)}
                      </td>

                      <td className="px-3.5 py-3 text-right font-bold text-emerald-700">
                        +{formatQuantity(row.importQty)}
                      </td>

                      <td className="px-3.5 py-3 text-right font-bold text-sky-700">
                        {activeTab === 'product' ? '+' : '-'}
                        {formatQuantity(row.productionQty)}
                      </td>

                      <td className="px-3.5 py-3 text-right font-bold text-indigo-700">
                        -{formatQuantity(row.exportDeliveryQty)}
                      </td>

                      <td className="px-3.5 py-3 text-right font-bold text-rose-700">
                        -{formatQuantity(row.wasteLossQty)}
                      </td>

                      <td className="px-3.5 py-3 text-right font-bold text-amber-700">
                        {adjNum > 0 ? '+' : ''}
                        {formatQuantity(row.adjustmentQty)}
                      </td>

                      <td className="px-3.5 py-3 text-right text-sm font-extrabold text-slate-900">
                        {formatQuantity(row.closingStock)} {row.unit}
                      </td>

                      <td className="px-3.5 py-3">
                        {row.isBelowMinStock ? (
                          <StatusBadge
                            color="red"
                            label={`Thiếu tồn (< ${formatQuantity(row.minStock)} ${row.unit})`}
                            pulse
                          />
                        ) : (
                          <StatusBadge
                            color="green"
                            label={`Đủ định mức (≥ ${formatQuantity(row.minStock)})`}
                          />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {/* THANH PHÂN TRANG (50, 100, 200) */}
            <div className="bg-slate-50/90 border-t border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-3 text-slate-600">
                <span>
                  Hiển thị{' '}
                  <strong className="text-slate-900">
                    {activeRows.length === 0 ? 0 : startIndex + 1}–
                    {Math.min(startIndex + pageSize, activeRows.length)}
                  </strong>{' '}
                  trên tổng{' '}
                  <strong className="text-slate-900">{activeRows.length}</strong> mặt hàng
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
        )}
      </div>
    </div>
  );
};
