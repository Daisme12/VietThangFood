import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Select, MenuItem, FormControl } from '@mui/material';
import {
  DeleteOutlined,
  PlusCircleOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import { format } from 'date-fns';
import {
  useInventoryCatalogs,
  useInventoryOverview,
  useRecordWasteLossMutation,
  useWasteLossHistory,
} from '../hooks/useInventory';
import { InventoryTargetType } from '../types/inventory.types';
import { formatQuantity, getSystemToday } from '../../../lib/formatters';
import { showNotify } from '../../../lib/notify';
import { Button } from '../../../components/ui/Button';
import { Modal } from '../../../components/ui/Modal';
import {
  DateRangePicker,
  DateRangePickerValue,
} from '../../../components/ui/DateRangePicker';
import { commonSelectSx, commonMenuProps } from './inventoryUiShared';

export const WasteLossPage: React.FC = () => {
  const todayStr = useMemo(() => format(getSystemToday(), 'yyyy-MM-dd'), []);

  // State cho Modal ghi nhận Hủy & Hao hụt
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [movementDate, setMovementDate] = useState<string>(todayStr);
  const [targetType, setTargetType] =
    useState<InventoryTargetType>('material');
  const [targetId, setTargetId] = useState<number>(0);
  const [qty, setQty] = useState<string>('');
  const [reason, setReason] = useState<string>('');

  // Bộ lọc lịch sử hủy
  const [dateRange, setDateRange] = useState<DateRangePickerValue>({});
  const [quickFilter, setQuickFilter] = useState<'all' | 'today' | 'month'>('all');
  const [filterTargetType, setFilterTargetType] = useState<
    'all' | InventoryTargetType
  >('all');
  const [searchKeyword, setSearchKeyword] = useState<string>('');

  // Phân trang 50 / 100 / 200
  const [pageSize, setPageSize] = useState<50 | 100 | 200>(50);
  const [currentPage, setCurrentPage] = useState<number>(1);

  const fromDateStr = useMemo(
    () => (dateRange.from ? format(dateRange.from, 'yyyy-MM-dd') : undefined),
    [dateRange.from],
  );
  const toDateStr = useMemo(
    () => (dateRange.to ? format(dateRange.to, 'yyyy-MM-dd') : undefined),
    [dateRange.to],
  );

  const { data: catalogs } = useInventoryCatalogs();
  const { data: overview } = useInventoryOverview();
  const {
    data: historyLogs = [],
    isLoading,
  } = useWasteLossHistory(fromDateStr, toDateStr);

  const recordWasteMutation = useRecordWasteLossMutation();

  // Chuyển nhanh thời gian trên Banner
  const handleQuickFilter = (mode: 'all' | 'today' | 'month') => {
    setQuickFilter(mode);
    const now = getSystemToday();
    if (mode === 'all') {
      setDateRange({});
    } else if (mode === 'today') {
      setDateRange({
        from: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0),
        to: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59),
      });
    } else if (mode === 'month') {
      setDateRange({
        from: new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0),
        to: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59),
      });
    }
  };

  // Lọc danh sách lịch sử hủy theo Loại & Từ khóa
  const filteredLogs = useMemo(() => {
    const kw = searchKeyword.trim().toLowerCase();
    return historyLogs.filter((log) => {
      if (filterTargetType !== 'all' && log.targetType !== filterTargetType) {
        return false;
      }
      if (kw) {
        const match =
          log.name.toLowerCase().includes(kw) ||
          log.code.toLowerCase().includes(kw) ||
          (log.reason || '').toLowerCase().includes(kw) ||
          (log.createdByName || '').toLowerCase().includes(kw);
        if (!match) return false;
      }
      return true;
    });
  }, [historyLogs, filterTargetType, searchKeyword]);

  // Phân trang
  useEffect(() => {
    setCurrentPage(1);
  }, [fromDateStr, toDateStr, filterTargetType, searchKeyword, pageSize]);

  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const startIndex = (safeCurrentPage - 1) * pageSize;
  const paginatedLogs = useMemo(
    () => filteredLogs.slice(startIndex, startIndex + pageSize),
    [filteredLogs, startIndex, pageSize],
  );

  const selectableItems = useMemo(() => {
    if (targetType === 'product') {
      const stockMap = new Map(
        (overview?.products ?? []).map((p) => [p.productId, p.physicalQty]),
      );
      return (catalogs?.products ?? []).map((p) => ({
        id: p.id,
        code: p.code,
        name: p.name,
        unit: p.unit,
        currentStock: stockMap.get(p.id) ?? '0.000',
      }));
    }

    const stockMap = new Map(
      (overview?.materials ?? []).map((m) => [m.materialId, m.physicalQty]),
    );
    return (catalogs?.materials ?? []).map((m) => ({
      id: m.id,
      code: m.code,
      name: m.name,
      unit: m.unit,
      currentStock: stockMap.get(m.id) ?? '0.000',
    }));
  }, [catalogs, overview, targetType]);

  const selectedItemInfo = useMemo(
    () => selectableItems.find((i) => i.id === targetId) ?? null,
    [selectableItems, targetId],
  );

  const handleTargetTypeChange = useCallback((type: InventoryTargetType) => {
    setTargetType(type);
    setTargetId(0);
  }, []);

  const handleOpenCreateModal = useCallback(() => {
    setMovementDate(todayStr);
    setTargetType('material');
    setTargetId(0);
    setQty('');
    setReason('');
    setIsModalOpen(true);
  }, [todayStr]);

  const handleSubmitWasteLoss = useCallback(async () => {
    if (!targetId) {
      showNotify(
        'error',
        'Vui lòng chọn mặt hàng cần ghi nhận hủy / hao hụt!',
      );
      return;
    }

    const qtyNum = Number(qty);
    if (Number.isNaN(qtyNum) || qtyNum <= 0) {
      showNotify('error', 'Số lượng hủy phải lớn hơn 0!');
      return;
    }

    if (!reason.trim()) {
      showNotify('error', 'Vui lòng nhập lý do hủy / hao hụt!');
      return;
    }

    try {
      const res = await recordWasteMutation.mutateAsync({
        movementDate,
        targetType,
        targetId,
        qty: String(qty),
        reason: reason.trim(),
      });

      setQty('');
      setReason('');
      setIsModalOpen(false);
      showNotify('success', res.message || 'Đã ghi nhận hủy hàng thành công!');
    } catch (err) {
      console.error('[WasteLossPage] Lỗi ghi nhận phiếu hủy hàng:', err);
      showNotify(
        'error',
        err instanceof Error
          ? err.message
          : 'Không thể ghi nhận phiếu hủy hàng.',
      );
    }
  }, [movementDate, qty, reason, recordWasteMutation, targetId, targetType]);

  const productLogCount = useMemo(
    () => filteredLogs.filter((l) => l.targetType === 'product').length,
    [filteredLogs],
  );
  const materialLogCount = useMemo(
    () => filteredLogs.filter((l) => l.targetType === 'material').length,
    [filteredLogs],
  );

  return (
    <div className="space-y-4">
      {/* THANH ĐIỀU HÀNH & THỐNG KÊ (THIẾT KẾ HIỆN ĐẠI, TINH TẾ) */}
      <div className="bg-white border border-slate-200/90 rounded-2xl px-5 py-3 shadow-2xs flex items-center justify-between gap-4 overflow-x-auto whitespace-nowrap">
        {/* Bên trái */}
        <div className="flex items-center gap-3 flex-nowrap shrink-0">
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="w-8 h-8 rounded-xl bg-rose-50 border border-rose-200/60 flex items-center justify-center text-rose-600">
              <DeleteOutlined className="text-base" />
            </div>
            <span className="text-sm font-bold text-slate-900 tracking-tight">
              Hủy &amp; hao hụt kho
            </span>
          </div>

          <div className="h-4 w-px bg-slate-200 mx-0.5" />

          <div className="flex items-center gap-2 text-xs flex-nowrap shrink-0">
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold border border-slate-200/80">
              Tổng {filteredLogs.length} bản ghi
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 font-semibold border border-amber-200/60">
              Nguyên liệu {materialLogCount}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-semibold border border-emerald-200/60">
              Thành phẩm {productLogCount}
            </span>
          </div>
        </div>

        {/* Bên phải */}
        <div className="flex items-center gap-2 flex-nowrap shrink-0">
          <button
            type="button"
            onClick={handleOpenCreateModal}
            className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer shadow-2xs border border-rose-600 whitespace-nowrap"
          >
            <PlusCircleOutlined />
            <span>Ghi nhận hủy / hao hụt</span>
          </button>

          <div className="flex items-center rounded-xl bg-slate-100 p-0.5 border border-slate-200 text-xs font-semibold shrink-0">
            <button
              type="button"
              onClick={() => handleQuickFilter('all')}
              className={`px-3 py-1 rounded-lg transition cursor-pointer ${
                quickFilter === 'all'
                  ? 'bg-white text-slate-900 shadow-2xs font-bold'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Tất cả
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
          </div>
        </div>
      </div>

      {/* KHỐI BỘ LỌC ĐA NĂNG ĐỒNG BỘ */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-2xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
          {/* Lọc theo khoảng ngày */}
          <div className="w-full">
            <DateRangePicker
              value={dateRange}
              onChange={(val) => {
                setDateRange(val);
                setQuickFilter('all');
              }}
              className="w-full"
            />
          </div>

          {/* Lọc theo Phân loại mặt hàng hủy (MUI Select chuẩn) */}
          <div className="w-full">
            <FormControl fullWidth size="small">
              <Select
                value={filterTargetType}
                onChange={(e) =>
                  setFilterTargetType(
                    e.target.value as 'all' | InventoryTargetType,
                  )
                }
                displayEmpty
                renderValue={(val) => {
                  if (val === 'material') {
                    return (
                      <span className="font-normal text-slate-800">
                        Nguyên vật liệu - BOM ({materialLogCount})
                      </span>
                    );
                  }
                  if (val === 'product') {
                    return (
                      <span className="font-normal text-slate-800">
                        Thành phẩm ({productLogCount})
                      </span>
                    );
                  }
                  return (
                    <span className="text-slate-600 font-normal">
                      Chọn phân loại mặt hàng hủy (Tất cả)
                    </span>
                  );
                }}
                sx={commonSelectSx}
                MenuProps={commonMenuProps}
              >
                <MenuItem value="all">
                  <span className="font-normal">
                    Chọn phân loại mặt hàng hủy (Tất cả)
                  </span>
                </MenuItem>
                <MenuItem value="material">
                  <span className="font-normal">
                    Nguyên vật liệu - BOM ({materialLogCount})
                  </span>
                </MenuItem>
                <MenuItem value="product">
                  <span className="font-normal">
                    Thành phẩm ({productLogCount})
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
            value={searchKeyword}
            onChange={(e) => setSearchKeyword(e.target.value)}
            placeholder="Tìm nhanh theo mã, tên nguyên liệu / thành phẩm, lý do hủy, người ghi nhận..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50/60 pl-9 pr-4 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none transition"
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
      </div>

      {/* BẢNG NHẬT KÝ HỦY & HAO HỤT KHO */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
        {isLoading ? (
          <div className="space-y-3 p-6">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-12 w-full animate-pulse rounded-lg bg-slate-100"
              />
            ))}
          </div>
        ) : filteredLogs.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-bold text-slate-700">
              Chưa có bản ghi hủy / hao hụt nào khớp với bộ lọc
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Nhấn nút &quot;+ GHI NHẬN HỦY / HAO HỤT&quot; trên thanh công cụ để trừ tồn kho khi có hàng hỏng hoặc hao hụt.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-[#0f172a] text-white font-bold uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3.5 w-12 text-center">STT</th>
                  <th className="px-4 py-3.5">Ngày hủy</th>
                  <th className="px-4 py-3.5">Phân loại</th>
                  <th className="px-4 py-3.5">Mã / Tên mặt hàng</th>
                  <th className="px-4 py-3.5 text-right">Số lượng hủy</th>
                  <th className="px-4 py-3.5">Lý do hủy / hao hụt</th>
                  <th className="px-4 py-3.5">Người ghi nhận</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {paginatedLogs.map((log, idx) => (
                  <tr key={log.id} className="hover:bg-slate-50/80 transition">
                    <td className="px-4 py-3 text-center text-slate-400 font-semibold">
                      {startIndex + idx + 1}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-700 whitespace-nowrap">
                      {log.movementDate}
                    </td>
                    <td className="px-4 py-3">
                      {log.targetType === 'product' ? (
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
                        {log.name}
                      </div>
                      <div className="font-mono text-[11px] text-slate-400">
                        {log.code}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-extrabold text-rose-700 text-sm whitespace-nowrap">
                      -{formatQuantity(log.qty)} {log.unit}
                    </td>
                    <td className="px-4 py-3 text-slate-700 font-medium">
                      {log.reason}
                    </td>
                    <td className="px-4 py-3 text-slate-500 font-medium whitespace-nowrap">
                      {log.createdByName}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* THANH PHÂN TRANG (50, 100, 200) */}
            <div className="bg-slate-50/90 border-t border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-3 text-slate-600">
                <span>
                  Hiển thị{' '}
                  <strong className="text-slate-900">
                    {filteredLogs.length === 0 ? 0 : startIndex + 1}–
                    {Math.min(startIndex + pageSize, filteredLogs.length)}
                  </strong>{' '}
                  trên tổng{' '}
                  <strong className="text-slate-900">{filteredLogs.length}</strong> bản ghi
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

      {/* POPUP GHI NHẬN HỦY & HAO HỤT KHO */}
      <Modal
        isOpen={isModalOpen}
        title="Ghi Nhận Hủy & Hao Hụt Kho"
        subtitle="Trừ tồn kho tức thì thông qua bút toán stock_movements (waste_loss)"
        onClose={() => setIsModalOpen(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setIsModalOpen(false)}>
              Hủy bỏ
            </Button>
            <Button
              variant="danger"
              isLoading={recordWasteMutation.isPending}
              onClick={() => void handleSubmitWasteLoss()}
            >
              Xác Nhận Hủy Hàng &amp; Trừ Tồn Kho Ngay
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {/* Loại mặt hàng hủy */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Phân loại mặt hàng hủy <span className="text-rose-600">*</span>
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => handleTargetTypeChange('material')}
                className={`rounded-xl border py-2.5 text-xs font-bold transition cursor-pointer ${
                  targetType === 'material'
                    ? 'border-amber-600 bg-amber-600 text-white shadow-xs'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                Nguyên vật liệu (BOM)
              </button>
              <button
                type="button"
                onClick={() => handleTargetTypeChange('product')}
                className={`rounded-xl border py-2.5 text-xs font-bold transition cursor-pointer ${
                  targetType === 'product'
                    ? 'border-emerald-600 bg-emerald-600 text-white shadow-xs'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                Thành phẩm
              </button>
            </div>
          </div>

          {/* Chọn mặt hàng */}
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Chọn mặt hàng cần hủy <span className="text-rose-600">*</span>
            </label>
            <select
              value={targetId}
              onChange={(e) => setTargetId(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-rose-500 focus:outline-none"
            >
              <option value={0}>
                -- Chọn{' '}
                {targetType === 'product' ? 'thành phẩm' : 'nguyên vật liệu'}{' '}
                --
              </option>
              {selectableItems.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} ({item.code}) — Tồn:{' '}
                  {formatQuantity(item.currentStock)} {item.unit}
                </option>
              ))}
            </select>

            {selectedItemInfo && (
              <p className="mt-1.5 text-xs text-slate-600">
                Tồn vật lý hiện tại:{' '}
                <strong className="text-emerald-700">
                  {formatQuantity(selectedItemInfo.currentStock)}{' '}
                  {selectedItemInfo.unit}
                </strong>
              </p>
            )}
          </div>

          {/* Ngày hủy & Số lượng hủy */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Ngày hủy <span className="text-rose-600">*</span>
              </label>
              <input
                type="date"
                value={movementDate}
                onChange={(e) => setMovementDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-rose-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Số lượng hủy{' '}
                {selectedItemInfo ? `(${selectedItemInfo.unit})` : ''}{' '}
                <span className="text-rose-600">*</span>
              </label>
              <input
                type="number"
                min="0.001"
                step="0.001"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                placeholder="VD: 2.5"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold text-rose-700 focus:border-rose-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Lý do hủy */}
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Lý do hủy / hao hụt <span className="text-rose-600">*</span>
            </label>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="VD: Hết hạn sử dụng ca tối, đổ vỡ trong lúc pha chế, hỏng bao bì..."
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-rose-500 focus:outline-none"
            />
          </div>
        </div>
      </Modal>
    </div>
  );
};
