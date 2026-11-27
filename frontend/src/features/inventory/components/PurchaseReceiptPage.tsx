import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Select, MenuItem, FormControl, ListSubheader } from '@mui/material';
import {
  AppstoreOutlined,
  PlusCircleOutlined,
  SearchOutlined,
  EyeOutlined,
  DeleteOutlined,
  EditOutlined,
  ExclamationCircleOutlined,
  ShopOutlined,
  InboxOutlined,
  CloseOutlined,
  UnorderedListOutlined,
} from '@ant-design/icons';
import { format } from 'date-fns';
import {
  useDeletePurchaseReceiptMutation,
  useInventoryCatalogs,
  usePurchaseReceipts,
} from '../hooks/useInventory';
import {
  formatCurrencyVnd,
  formatQuantity,
  getSystemToday,
  formatDisplayDate,
} from '../../../lib/formatters';
import { showNotify } from '../../../lib/notify';
import { Button } from '../../../components/ui/Button';
import {
  DateRangePicker,
  DateRangePickerValue,
} from '../../../components/ui/DateRangePicker';
import { commonSelectSx, commonMenuProps, getThisWeekRange } from './inventoryUiShared';
import { PurchaseReceiptGroup } from '../types/inventory.types';

export const PurchaseReceiptPage: React.FC = () => {
  const navigate = useNavigate();

  // Bộ lọc danh sách phiếu nhập (Mặc định: Tuần này)
  const [dateRange, setDateRange] = useState<DateRangePickerValue>(() =>
    getThisWeekRange(),
  );
  const [quickFilter, setQuickFilter] = useState<'all' | 'today' | 'week' | 'month'>('week');
  const [filterSupplierId, setFilterSupplierId] = useState<string>('all');
  const [filterMaterialId, setFilterMaterialId] = useState<string>('all');
  const [keyword, setKeyword] = useState<string>('');

  // Search nhanh trong popup dropdown Nhà cung cấp & Nguyên vật liệu
  const [supplierSearch, setSupplierSearch] = useState('');
  const [materialSearch, setMaterialSearch] = useState('');

  // Toggle hiển thị Bảng tổng hợp (khớp hình ảnh người dùng gửi)
  const [showSummaryTable, setShowSummaryTable] = useState<boolean>(true);

  // Phân trang 50 / 100 / 200
  const [pageSize, setPageSize] = useState<50 | 100 | 200>(50);
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Hover đồng bộ cả 2 dòng của 1 phiếu nhập
  const [hoveredReceiptCode, setHoveredReceiptCode] = useState<string | null>(null);

  // Modal xác nhận Xóa phiếu
  const [deletingReceipt, setDeletingReceipt] = useState<PurchaseReceiptGroup | null>(null);

  // Modal Xem & In chi tiết phiếu nhập
  const [viewingReceipt, setViewingReceipt] = useState<PurchaseReceiptGroup | null>(null);

  const { data: catalogs } = useInventoryCatalogs();
  const suppliers = catalogs?.suppliers ?? [];
  const materials = catalogs?.materials ?? [];

  // Lọc dropdown nhà cung cấp theo search
  const filteredSuppliers = useMemo(() => {
    if (!supplierSearch.trim()) return suppliers;
    const q = supplierSearch.toLowerCase();
    return suppliers.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q) ||
        (s.phone && s.phone.includes(q))
    );
  }, [suppliers, supplierSearch]);

  // Lọc dropdown nguyên vật liệu theo search
  const filteredMaterials = useMemo(() => {
    if (!materialSearch.trim()) return materials;
    const q = materialSearch.toLowerCase();
    return materials.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.code.toLowerCase().includes(q) ||
        m.unit.toLowerCase().includes(q) ||
        (m.supplierName && m.supplierName.toLowerCase().includes(q))
    );
  }, [materials, materialSearch]);

  const fromDateStr = useMemo(
    () => (dateRange.from ? format(dateRange.from, 'yyyy-MM-dd') : undefined),
    [dateRange.from],
  );
  const toDateStr = useMemo(
    () => (dateRange.to ? format(dateRange.to, 'yyyy-MM-dd') : undefined),
    [dateRange.to],
  );

  const filterParams = useMemo(
    () => ({
      fromDate: fromDateStr,
      toDate: toDateStr,
      supplierId:
        filterSupplierId && filterSupplierId !== 'all'
          ? Number(filterSupplierId)
          : undefined,
      materialId:
        filterMaterialId && filterMaterialId !== 'all'
          ? Number(filterMaterialId)
          : undefined,
      keyword: keyword.trim() || undefined,
    }),
    [fromDateStr, toDateStr, filterSupplierId, filterMaterialId, keyword],
  );

  const {
    data: receipts = [],
    isLoading,
    isError,
    error,
    refetch,
  } = usePurchaseReceipts(filterParams);

  const deleteReceiptMutation = useDeletePurchaseReceiptMutation();

  // Chuyển nhanh mốc ngày trên thanh Banner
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

  // Tổng giá trị toàn bộ phiếu nhập hiển thị trên bảng
  const totalFilteredReceiptsAmount = useMemo(() => {
    return receipts.reduce((sum, r) => sum + (Number(r.totalAmount) || 0), 0);
  }, [receipts]);

  // BẢNG TỔNG HỢP NGUYÊN VẬT LIỆU (Group items across filtered receipts)
  const aggregatedMaterialsSummary = useMemo(() => {
    interface MaterialSummaryItem {
      materialId: number;
      materialCode: string;
      materialName: string;
      unit: string;
      totalQty: number;
      totalAmount: number;
      avgPrice: number;
      vatRate: number;
      vatAmount: number;
      totalWithVat: number;
    }

    const summaryMap = new Map<string, MaterialSummaryItem>();

    receipts.forEach((receipt) => {
      receipt.lines.forEach((line) => {
        const key = line.materialCode || String(line.materialId);
        const qty = Number(line.qty) || 0;
        const lineTotal = Number(line.lineTotal) || 0;

        if (!summaryMap.has(key)) {
          summaryMap.set(key, {
            materialId: line.materialId,
            materialCode: line.materialCode,
            materialName: line.materialName,
            unit: line.unit,
            totalQty: qty,
            totalAmount: lineTotal,
            avgPrice: qty > 0 ? lineTotal / qty : 0,
            vatRate: 8,
            vatAmount: lineTotal * 0.08,
            totalWithVat: lineTotal * 1.08,
          });
        } else {
          const item = summaryMap.get(key)!;
          item.totalQty += qty;
          item.totalAmount += lineTotal;
          item.avgPrice = item.totalQty > 0 ? item.totalAmount / item.totalQty : 0;
          item.vatAmount = item.totalAmount * (item.vatRate / 100);
          item.totalWithVat = item.totalAmount + item.vatAmount;
        }
      });
    });

    return Array.from(summaryMap.values());
  }, [receipts]);

  // Tổng số lượng & Tổng thành tiền bảng tổng hợp
  const summaryGrandTotals = useMemo(() => {
    const totalQty = aggregatedMaterialsSummary.reduce((sum, m) => sum + m.totalQty, 0);
    const totalAmount = aggregatedMaterialsSummary.reduce((sum, m) => sum + m.totalAmount, 0);
    const totalVat = aggregatedMaterialsSummary.reduce((sum, m) => sum + m.vatAmount, 0);
    const totalWithVat = aggregatedMaterialsSummary.reduce((sum, m) => sum + m.totalWithVat, 0);
    return { totalQty, totalAmount, totalVat, totalWithVat };
  }, [aggregatedMaterialsSummary]);

  // Phân trang
  const totalPages = Math.max(1, Math.ceil(receipts.length / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const startIndex = (safeCurrentPage - 1) * pageSize;
  const paginatedReceipts = useMemo(
    () => receipts.slice(startIndex, startIndex + pageSize),
    [receipts, startIndex, pageSize],
  );

  // Xóa phiếu nhập (có popup xác nhận)
  const handleConfirmDelete = async () => {
    if (!deletingReceipt) return;
    try {
      await deleteReceiptMutation.mutateAsync(deletingReceipt.receiptCode);
      showNotify('success', `Đã xóa phiếu nhập ${deletingReceipt.receiptCode} thành công!`);
      setDeletingReceipt(null);
    } catch (err) {
      console.error('[PurchaseReceiptPage] Lỗi xóa phiếu nhập kho:', err);
      showNotify(
        'error',
        err instanceof Error ? err.message : 'Không thể xóa phiếu nhập kho.',
      );
    }
  };

  return (
    <div className="space-y-4 w-full pb-16">
      {/* THANH ĐIỀU HÀNH & THỐNG KÊ (DARK HEADER GIỐNG DANH SÁCH PHIẾU HÀNG) */}
      <div className="bg-[#0b1329] border border-slate-800 rounded-2xl px-5 py-3 shadow-md flex items-center justify-between gap-4 overflow-x-auto whitespace-nowrap text-white">
        {/* Nhóm bên trái: Icon + Title + Các huy hiệu số liệu */}
        <div className="flex items-center gap-3 flex-nowrap shrink-0">
          <div className="flex items-center gap-2.5 shrink-0">
            <AppstoreOutlined className="text-white text-base" />
            <span className="text-sm font-extrabold text-white uppercase tracking-wider">
              Phiếu nhập kho
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs flex-nowrap">
            <span className="px-2.5 py-1 rounded-lg bg-slate-800/90 text-slate-200 font-bold">
              Tổng {receipts.length} phiếu
            </span>
            <span className="px-3 py-1 rounded-lg bg-emerald-950/70 text-emerald-300 font-bold">
              Giá trị nhập:{' '}
              <span className="font-black text-emerald-200">
                {formatCurrencyVnd(totalFilteredReceiptsAmount)}
              </span>
            </span>
          </div>
        </div>

        {/* Nhóm bên phải: Nút Tạo phiếu nhập (TÁCH RIÊNG 1 TRANG GIỐNG TẠO ĐƠN HÀNG) & Nút toggle thời gian */}
        <div className="flex items-center gap-2 flex-nowrap shrink-0">
          <button
            type="button"
            onClick={() => navigate('/inventory/purchases/add')}
            className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs border border-emerald-500 uppercase tracking-wide"
          >
            <PlusCircleOutlined />
            <span>Tạo phiếu nhập</span>
          </button>

          {/* Dải nút chuyển đổi thời gian */}
          <div className="flex items-center rounded-xl bg-slate-800/90 p-0.5 border border-slate-700/80 text-xs font-semibold">
            <button
              type="button"
              onClick={() => handleQuickFilter('all')}
              className={`px-3 py-1 rounded-lg transition cursor-pointer uppercase ${
                quickFilter === 'all'
                  ? 'bg-white text-slate-900 shadow-2xs font-extrabold'
                  : 'text-slate-300 hover:text-white font-bold'
              }`}
            >
              Tất cả
            </button>
            <button
              type="button"
              onClick={() => handleQuickFilter('today')}
              className={`px-3 py-1 rounded-lg transition cursor-pointer uppercase ${
                quickFilter === 'today'
                  ? 'bg-white text-slate-900 shadow-2xs font-extrabold'
                  : 'text-slate-300 hover:text-white font-bold'
              }`}
            >
              Hôm nay
            </button>
            <button
              type="button"
              onClick={() => handleQuickFilter('month')}
              className={`px-3 py-1 rounded-lg transition cursor-pointer uppercase ${
                quickFilter === 'month'
                  ? 'bg-white text-slate-900 shadow-2xs font-extrabold'
                  : 'text-slate-300 hover:text-white font-bold'
              }`}
            >
              Tháng này
            </button>
          </div>
        </div>
      </div>

      {/* KHỐI BỘ LỌC ĐA NĂNG (GIAO DIỆN CHUẨN TRANG PHIẾU HÀNG, CÓ SEARCH NHANH & BÔI ĐẬM 2 DÒNG) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-2xs">
        {/* HÀNG 1: Khoảng ngày, Chọn nhà cung cấp (search), Chọn nguyên vật liệu (search) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
          {/* Ô Chọn ngày chuẩn DateRangePicker */}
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

          {/* Ô Chọn Nhà cung cấp có search nhanh chuẩn ảnh 2 */}
          <div className="w-full">
            <FormControl fullWidth size="small">
              <Select
                value={filterSupplierId}
                onChange={(e) => setFilterSupplierId(e.target.value)}
                onClose={() => setSupplierSearch('')}
                displayEmpty
                renderValue={(selected) => {
                  if (!selected || selected === 'all') {
                    return (
                      <span className="text-slate-500 font-medium flex items-center gap-2">
                        <div className="w-5 h-5 rounded-md bg-amber-50 border border-amber-100 flex items-center justify-center text-amber-600 shrink-0">
                          <ShopOutlined className="text-xs" />
                        </div>
                        <span>Chọn nhà cung cấp (Tất cả)</span>
                      </span>
                    );
                  }
                  const found = suppliers.find((s) => String(s.id) === String(selected));
                  return (
                    <span className="font-semibold text-slate-800 truncate flex items-center gap-2">
                      <div className="w-5 h-5 rounded-md bg-amber-50 border border-amber-100 flex items-center justify-center text-amber-600 shrink-0">
                        <ShopOutlined className="text-xs" />
                      </div>
                      <span>{found ? `${found.name} (${found.code})` : selected}</span>
                    </span>
                  );
                }}
                sx={commonSelectSx}
                MenuProps={commonMenuProps}
              >
                {/* Search nhanh nhà cung cấp */}
                <ListSubheader
                  disableSticky={false}
                  sx={{
                    p: 1.5,
                    pb: 1,
                    backgroundColor: '#ffffff',
                    borderBottom: '1px solid #f1f5f9',
                    lineHeight: 'normal',
                  }}
                >
                  <div
                    className="relative"
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => e.stopPropagation()}
                  >
                    <SearchOutlined className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs pointer-events-none" />
                    <input
                      type="text"
                      placeholder="Tìm nhà cung cấp..."
                      value={supplierSearch}
                      onChange={(e) => setSupplierSearch(e.target.value)}
                      className="w-full pl-8 pr-7 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-slate-50 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-blue-500 focus:outline-none transition shadow-2xs"
                      autoFocus
                    />
                    {supplierSearch && (
                      <button
                        type="button"
                        onClick={() => setSupplierSearch('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs font-bold"
                      >
                        ×
                      </button>
                    )}
                  </div>
                </ListSubheader>

                <MenuItem
                  value="all"
                  sx={{
                    py: 1.25,
                    px: 2,
                    my: 0.75,
                    mx: 1,
                    borderRadius: '8px',
                    bgcolor: '#f1f5f9',
                    fontWeight: 600,
                    color: '#334155',
                    fontSize: '13px',
                    '&:hover': { bgcolor: '#e2e8f0' },
                    '&.Mui-selected': { bgcolor: '#e2e8f0' },
                  }}
                >
                  Chọn nhà cung cấp (Tất cả)
                </MenuItem>

                {filteredSuppliers.length > 0 ? (
                  filteredSuppliers.map((s) => (
                    <MenuItem
                      key={s.id}
                      value={String(s.id)}
                      sx={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'flex-start',
                        justifyContent: 'center',
                        py: 1.25,
                        px: 2,
                        mx: 0.5,
                        my: 0.25,
                        borderRadius: '6px',
                        whiteSpace: 'normal',
                        borderBottom: '1px solid #f8fafc',
                        '&:last-child': { borderBottom: 'none' },
                        '&:hover': { bgcolor: '#f8fafc' },
                        '&.Mui-selected': {
                          bgcolor: '#eff6ff',
                          '&:hover': { bgcolor: '#dbeafe' },
                        },
                      }}
                    >
                      <div className="font-bold text-slate-900 text-[13.5px] leading-tight">
                        {s.name}
                      </div>
                      <div className="text-[11.5px] text-slate-500 font-normal leading-tight mt-0.5 line-clamp-1">
                        Mã: {s.code}{s.phone ? ` · Hotline: ${s.phone}` : ''}
                      </div>
                    </MenuItem>
                  ))
                ) : (
                  <div className="py-4 text-center text-xs text-slate-400">
                    Không tìm thấy nhà cung cấp phù hợp
                  </div>
                )}
              </Select>
            </FormControl>
          </div>

          {/* Ô Chọn Nguyên vật liệu có search nhanh */}
          <div className="w-full">
            <FormControl fullWidth size="small">
              <Select
                value={filterMaterialId}
                onChange={(e) => setFilterMaterialId(e.target.value)}
                onClose={() => setMaterialSearch('')}
                displayEmpty
                renderValue={(selected) => {
                  if (!selected || selected === 'all') {
                    return (
                      <span className="text-slate-500 font-medium flex items-center gap-2">
                        <div className="w-5 h-5 rounded-md bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600 shrink-0">
                          <InboxOutlined className="text-xs" />
                        </div>
                        <span>Chọn nguyên vật liệu (Tất cả)</span>
                      </span>
                    );
                  }
                  const found = materials.find((m) => String(m.id) === String(selected));
                  return (
                    <span className="font-semibold text-slate-800 truncate flex items-center gap-2">
                      <div className="w-5 h-5 rounded-md bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600 shrink-0">
                        <InboxOutlined className="text-xs" />
                      </div>
                      <span>{found ? `${found.name} (${found.unit})` : selected}</span>
                    </span>
                  );
                }}
                sx={commonSelectSx}
                MenuProps={commonMenuProps}
              >
                {/* Search nhanh nguyên vật liệu */}
                <ListSubheader
                  disableSticky={false}
                  sx={{
                    p: 1.5,
                    pb: 1,
                    backgroundColor: '#ffffff',
                    borderBottom: '1px solid #f1f5f9',
                    lineHeight: 'normal',
                  }}
                >
                  <div
                    className="relative"
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => e.stopPropagation()}
                  >
                    <SearchOutlined className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs pointer-events-none" />
                    <input
                      type="text"
                      placeholder="Tìm nguyên vật liệu..."
                      value={materialSearch}
                      onChange={(e) => setMaterialSearch(e.target.value)}
                      className="w-full pl-8 pr-7 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-slate-50 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-blue-500 focus:outline-none transition shadow-2xs"
                      autoFocus
                    />
                    {materialSearch && (
                      <button
                        type="button"
                        onClick={() => setMaterialSearch('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs font-bold"
                      >
                        ×
                      </button>
                    )}
                  </div>
                </ListSubheader>

                <MenuItem
                  value="all"
                  sx={{
                    py: 1.25,
                    px: 2,
                    my: 0.75,
                    mx: 1,
                    borderRadius: '8px',
                    bgcolor: '#f1f5f9',
                    fontWeight: 600,
                    color: '#334155',
                    fontSize: '13px',
                    '&:hover': { bgcolor: '#e2e8f0' },
                    '&.Mui-selected': { bgcolor: '#e2e8f0' },
                  }}
                >
                  Chọn nguyên vật liệu (Tất cả)
                </MenuItem>

                {filteredMaterials.length > 0 ? (
                  filteredMaterials.map((m) => (
                    <MenuItem
                      key={m.id}
                      value={String(m.id)}
                      sx={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'flex-start',
                        justifyContent: 'center',
                        py: 1.25,
                        px: 2,
                        mx: 0.5,
                        my: 0.25,
                        borderRadius: '6px',
                        whiteSpace: 'normal',
                        borderBottom: '1px solid #f8fafc',
                        '&:last-child': { borderBottom: 'none' },
                        '&:hover': { bgcolor: '#f8fafc' },
                        '&.Mui-selected': {
                          bgcolor: '#eff6ff',
                          '&:hover': { bgcolor: '#dbeafe' },
                        },
                      }}
                    >
                      <div className="font-bold text-slate-900 text-[13.5px] leading-tight">
                        {m.name}
                      </div>
                      <div className="text-[11.5px] text-slate-500 font-normal leading-tight mt-0.5 line-clamp-1">
                        Mã: {m.code} · ĐVT: <span className="font-semibold text-slate-700">{m.unit}</span>
                        {m.supplierName ? ` · NCC: ${m.supplierName}` : ''}
                      </div>
                    </MenuItem>
                  ))
                ) : (
                  <div className="py-4 text-center text-xs text-slate-400">
                    Không tìm thấy nguyên vật liệu phù hợp
                  </div>
                )}
              </Select>
            </FormControl>
          </div>
        </div>

        {/* HÀNG 2: Thanh tìm kiếm full-width */}
        <div className="relative">
          <SearchOutlined className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm" />
          <input
            type="text"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="Tìm nhanh theo mã phiếu nhập (VD: PN-2026...), tên nhà cung cấp, ghi chú..."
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

      {/* KHỐI HIỂN THỊ BẢNG TỔNG HỢP (CHUẨN HÌNH ẢNH 2 USER GỬI) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-2xs">
        {/* Hàng Header Checkbox & Tổng tiền */}
        <div className="flex items-center justify-between">
          <label className="flex items-center gap-2.5 font-extrabold text-slate-900 text-sm uppercase cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showSummaryTable}
              onChange={(e) => setShowSummaryTable(e.target.checked)}
              className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 cursor-pointer"
            />
            <span className="text-blue-700 font-black">HIỂN THỊ BẢNG TỔNG HỢP!</span>
          </label>

          <span className="font-black text-slate-900 text-sm">
            {formatCurrencyVnd(summaryGrandTotals.totalWithVat)}
          </span>
        </div>

        {/* Nội dung Bảng tổng hợp khi Checkbox được tích chọn */}
        {showSummaryTable && (
          <div className="space-y-3 pt-1">
            {/* Thẻ thông tin kỳ tổng hợp (Nền xanh nhạt) */}
            <div className="bg-[#f0f7ff] border border-blue-200/80 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="font-semibold text-slate-700">
                TỔNG HỢP TỪ NGÀY{' '}
                <span className="font-extrabold text-blue-700">
                  {fromDateStr ? formatDisplayDate(fromDateStr) : 'TẤT CẢ'}
                  {' - '}
                  {toDateStr ? formatDisplayDate(toDateStr) : 'HIỆN TẠI'}
                </span>
              </div>
              <div className="text-right">
                <span className="font-black text-blue-700 text-sm">
                  {formatCurrencyVnd(summaryGrandTotals.totalAmount)}
                </span>{' '}
                <span className="text-slate-500 font-medium">(Giá trung bình)</span>
              </div>
            </div>

            <div className="text-[11px] italic text-slate-500">
              * Giá nhập là giá trung bình theo số lượng thực tế nhập của từng nguyên vật liệu trong kỳ, khớp tổng tiền nhập theo nhà cung cấp.
            </div>

            {/* Bảng tổng hợp chi tiết nguyên vật liệu (KẺ BẢNG ĐẦY ĐỦ CÁC CỘT & DÒNG DỄ NHÌN) */}
            <div className="overflow-x-auto rounded-xl border border-slate-300 shadow-2xs">
              <table className="min-w-full border-collapse border border-slate-300 text-left text-xs">
                <thead className="bg-[#0f172a] text-white font-bold uppercase tracking-wider">
                  <tr>
                    <th className="px-3.5 py-2.5 text-center w-12 border border-slate-700">STT</th>
                    <th className="px-4 py-2.5 border border-slate-700">Nguyên vật liệu</th>
                    <th className="px-3.5 py-2.5 text-center border border-slate-700">Đơn vị tính</th>
                    <th className="px-3.5 py-2.5 text-right border border-slate-700">Tổng SL nhập</th>
                    <th className="px-3.5 py-2.5 text-right border border-slate-700">Giá nhập TB</th>
                    <th className="px-4 py-2.5 text-right border border-slate-700">Tổng tiền</th>
                    <th className="px-3.5 py-2.5 text-center border border-slate-700">VAT</th>
                    <th className="px-4 py-2.5 text-right border border-slate-700">Tổng (Cả VAT)</th>
                  </tr>
                </thead>
                <tbody className="bg-white">
                  {aggregatedMaterialsSummary.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-slate-400 border border-slate-200">
                        Chưa có dữ liệu nguyên vật liệu trong khoảng thời gian đã chọn
                      </td>
                    </tr>
                  ) : (
                    aggregatedMaterialsSummary.map((item, idx) => (
                      <tr key={item.materialCode || idx} className="hover:bg-slate-50/80 transition">
                        <td className="px-3.5 py-2 text-center text-slate-500 font-semibold border border-slate-200">
                          {idx + 1}
                        </td>
                        <td className="px-4 py-2 border border-slate-200">
                          <span className="font-bold text-slate-900">{item.materialName}</span>{' '}
                          <span className="font-mono text-[11px] text-slate-400">({item.materialCode})</span>
                        </td>
                        <td className="px-3.5 py-2 text-center font-semibold text-slate-600 border border-slate-200">
                          {item.unit}
                        </td>
                        <td className="px-3.5 py-2 text-right font-bold text-emerald-700 border border-slate-200">
                          {formatQuantity(item.totalQty)}
                        </td>
                        <td className="px-3.5 py-2 text-right text-slate-700 font-medium border border-slate-200">
                          {formatCurrencyVnd(item.avgPrice)}
                        </td>
                        <td className="px-4 py-2 text-right font-extrabold text-slate-900 border border-slate-200">
                          {formatCurrencyVnd(item.totalAmount)}
                        </td>
                        <td className="px-3.5 py-2 text-center font-semibold text-slate-500 border border-slate-200">
                          {item.vatRate}%
                        </td>
                        <td className="px-4 py-2 text-right font-black text-blue-700 border border-slate-200">
                          {formatCurrencyVnd(item.totalWithVat)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {aggregatedMaterialsSummary.length > 0 && (
                  <tfoot className="bg-slate-100 text-slate-900 font-extrabold text-xs border-t-2 border-slate-400">
                    <tr>
                      <td colSpan={3} className="px-4 py-2.5 uppercase text-right border border-slate-300 font-black">
                        TỔNG CỘNG ({aggregatedMaterialsSummary.length} NGUYÊN LIỆU):
                      </td>
                      <td className="px-3.5 py-2.5 text-right text-emerald-700 font-black border border-slate-300">
                        {formatQuantity(summaryGrandTotals.totalQty)}
                      </td>
                      <td className="px-3.5 py-2.5 text-center text-slate-400 border border-slate-300">
                        —
                      </td>
                      <td className="px-4 py-2.5 text-right text-slate-900 font-black border border-slate-300">
                        {formatCurrencyVnd(summaryGrandTotals.totalAmount)}
                      </td>
                      <td className="px-3.5 py-2.5 text-center text-slate-700 font-bold border border-slate-300">
                        {formatCurrencyVnd(summaryGrandTotals.totalVat)}
                      </td>
                      <td className="px-4 py-2.5 text-right text-blue-700 text-sm font-black border border-slate-300">
                        {formatCurrencyVnd(summaryGrandTotals.totalWithVat)}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        )}
      </div>

      {/* BẢNG DANH SÁCH PHIẾU NHẬP KHO */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
        {/* THANH TIÊU ĐỀ VIỀN TRẮNG Ở TRÊN: DANH SÁCH PHIẾU NHẬP */}
        <div className="bg-white border-b border-slate-200 px-5 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <UnorderedListOutlined className="text-emerald-600 text-sm" />
            <h2 className="text-xs sm:text-sm font-extrabold uppercase tracking-wide text-slate-900">
              Danh sách phiếu nhập
            </h2>
            <span className="ml-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-bold text-xs border border-slate-200">
              {receipts.length} phiếu
            </span>
          </div>

          <div className="text-xs font-semibold text-slate-600">
            Tổng giá trị:{' '}
            <strong className="text-emerald-700 font-black">
              {formatCurrencyVnd(totalFilteredReceiptsAmount)}
            </strong>
          </div>
        </div>
        {isLoading ? (
          <div className="space-y-3 p-6">
            {[1, 2, 3, 4].map((row) => (
              <div
                key={row}
                className="h-12 w-full animate-pulse rounded-lg bg-slate-100"
              />
            ))}
          </div>
        ) : isError ? (
          <div className="p-8 text-center">
            <p className="font-semibold text-rose-800">
              {error instanceof Error
                ? error.message
                : 'Không thể tải danh sách phiếu nhập kho.'}
            </p>
            <div className="mt-3">
              <Button variant="danger" size="sm" onClick={() => void refetch()}>
                Thử lại
              </Button>
            </div>
          </div>
        ) : receipts.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-bold text-slate-700">
              Chưa có phiếu nhập kho nào khớp với bộ lọc
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Nhấn nút &quot;+ TẠO PHIẾU NHẬP&quot; trên thanh công cụ để nhập nguyên vật liệu mới.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-[#0f172a] text-white font-bold uppercase tracking-wider">
                <tr>
                  <th className="px-3.5 py-3.5 text-center w-28">Thao tác</th>
                  <th className="px-4 py-3.5">Mã phiếu nhập</th>
                  <th className="px-4 py-3.5">Ngày nhập</th>
                  <th className="px-4 py-3.5">Nhà cung cấp</th>
                  <th className="px-4 py-3.5 text-center">Số mặt hàng</th>
                  <th className="px-4 py-3.5 text-right">Tổng tiền</th>
                  <th className="px-4 py-3.5">Người tạo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {paginatedReceipts.map((receipt) => {
                  const isHovered = hoveredReceiptCode === receipt.receiptCode;

                  return (
                    <React.Fragment key={receipt.receiptCode}>
                      {/* DÒNG 1: THÔNG TIN CHÍNH PHIẾU NHẬP */}
                      <tr
                        onMouseEnter={() => setHoveredReceiptCode(receipt.receiptCode)}
                        onMouseLeave={() => setHoveredReceiptCode(null)}
                        className={`transition-colors duration-150 ${
                          isHovered ? 'bg-slate-50' : 'bg-white'
                        }`}
                      >
                        {/* Cột 1: CỤM NÚT THAO TÁC XOÁ - SỬA - XEM GIỐNG DANH SÁCH PHIẾU HÀNG */}
                        <td className="px-3.5 pt-3 pb-1 align-top">
                          <div className="flex items-center justify-center gap-1">
                            {/* 1. NÚT XÓA */}
                            <button
                              type="button"
                              onClick={() => setDeletingReceipt(receipt)}
                              className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                              title="Xóa phiếu nhập (có popup xác nhận)"
                            >
                              <DeleteOutlined className="text-sm" />
                            </button>

                            {/* 2. NÚT SỬA (CHUYỂN SANG TRANG RIÊNG GIỐNG SỬA ĐƠN HÀNG) */}
                            <button
                              type="button"
                              onClick={() =>
                                navigate(`/inventory/purchases/edit/${receipt.receiptCode}`, {
                                  state: { receipt },
                                })
                              }
                              className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition cursor-pointer"
                              title="Sửa phiếu nhập kho (Vào trang chỉnh sửa)"
                            >
                              <EditOutlined className="text-sm" />
                            </button>

                            {/* 3. NÚT XEM & IN */}
                            <button
                              type="button"
                              onClick={() => setViewingReceipt(receipt)}
                              className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 transition cursor-pointer"
                              title="Xem & In phiếu nhập kho"
                            >
                              <EyeOutlined className="text-sm" />
                            </button>
                          </div>
                        </td>

                        {/* Cột 2: Mã phiếu nhập */}
                        <td className="px-4 pt-3 pb-1 align-top whitespace-nowrap">
                          <span className="font-mono font-extrabold text-slate-900 text-sm">
                            {receipt.receiptCode}
                          </span>
                        </td>

                        {/* Cột 3: Ngày nhập */}
                        <td className="px-4 pt-3 pb-1 align-top font-semibold text-slate-700 whitespace-nowrap text-xs">
                          {formatDisplayDate(receipt.receiptDate)}
                        </td>

                        {/* Cột 4: Nhà cung cấp (Bôi đậm) */}
                        <td className="px-4 pt-3 pb-1 align-top">
                          <div className="text-sm font-extrabold text-slate-900 uppercase tracking-wide">
                            {receipt.supplierName}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                            Mã NCC: {receipt.supplierCode}
                          </div>
                        </td>

                        {/* Cột 5: Số mặt hàng */}
                        <td className="px-4 pt-3 pb-1 align-top text-center">
                          <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                            {receipt.lineCount} dòng NL
                          </span>
                        </td>

                        {/* Cột 6: Tổng tiền */}
                        <td className="px-4 pt-3 pb-1 align-top text-right font-black text-sm text-slate-900 whitespace-nowrap">
                          {formatCurrencyVnd(receipt.totalAmount)}
                        </td>

                        {/* Cột 7: Người tạo */}
                        <td className="px-4 pt-3 pb-1 align-top text-slate-600 font-medium">
                          {receipt.createdByName}
                        </td>
                      </tr>

                      {/* DÒNG 2: TÓM TẮT NGUYÊN VẬT LIỆU (Bấm vào để xem & in phiếu) */}
                      <tr
                        onClick={() => setViewingReceipt(receipt)}
                        onMouseEnter={() => setHoveredReceiptCode(receipt.receiptCode)}
                        onMouseLeave={() => setHoveredReceiptCode(null)}
                        className={`transition-colors duration-150 border-b border-slate-100 cursor-pointer ${
                          isHovered ? 'bg-slate-50' : 'bg-white'
                        }`}
                        title="Bấm vào để xem & in phiếu nhập kho"
                      >
                        <td
                          colSpan={7}
                          className="px-4 pb-3 pt-0 text-[11px] text-slate-500 font-normal leading-relaxed border-b border-slate-100"
                        >
                          <span className="font-semibold text-slate-600">Hàng nhập: </span>
                          {receipt.lines
                            .map(
                              (line) =>
                                `${line.materialName} x${formatQuantity(line.qty)} ${line.unit} (Đơn giá: ${formatCurrencyVnd(line.unitPrice)})`
                            )
                            .join(' · ')}
                        </td>
                      </tr>
                    </React.Fragment>
                  );
                })}
              </tbody>
              <tfoot className="bg-slate-100 text-slate-900 font-extrabold text-xs border-t-2 border-slate-300">
                <tr>
                  <td colSpan={5} className="px-4 py-2.5 text-right uppercase text-slate-800 font-black">
                    TỔNG CỘNG ({receipts.length} PHIẾU NHẬP):
                  </td>
                  <td className="px-4 py-2.5 text-right text-emerald-700 text-sm font-black">
                    {formatCurrencyVnd(totalFilteredReceiptsAmount)}
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>

            {/* THANH PHÂN TRANG (50, 100, 200) ĐỒNG BỘ */}
            <div className="bg-slate-50/90 border-t border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-3 text-slate-600">
                <span>
                  Hiển thị{' '}
                  <strong className="text-slate-900">
                    {receipts.length === 0 ? 0 : startIndex + 1}–
                    {Math.min(startIndex + pageSize, receipts.length)}
                  </strong>{' '}
                  trên tổng <strong className="text-slate-900">{receipts.length}</strong> phiếu nhập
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

      {/* MODAL XÁC NHẬN XÓA PHIẾU NHẬP */}
      {deletingReceipt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-2xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-slate-100 space-y-4">
            <div className="flex items-center gap-3 text-rose-600">
              <ExclamationCircleOutlined className="text-2xl" />
              <h3 className="text-base font-bold text-slate-900">
                Xác nhận xóa phiếu nhập kho?
              </h3>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Bạn có chắc chắn muốn xóa phiếu nhập{' '}
              <strong className="text-slate-900 font-mono font-bold">
                {deletingReceipt.receiptCode}
              </strong>{' '}
              của nhà cung cấp{' '}
              <strong className="text-slate-900">{deletingReceipt.supplierName}</strong>?
              Thao tác này sẽ xóa phiếu khỏi danh sách quản lý.
            </p>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeletingReceipt(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 transition cursor-pointer"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition cursor-pointer shadow-xs"
              >
                Xóa phiếu nhập
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL XEM & IN CHI TIẾT PHIẾU NHẬP (FULL CHIỀU RỘNG MÀN HÌNH) */}
      {viewingReceipt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2 sm:p-4 backdrop-blur-xs">
          <div className="w-full max-w-[96vw] max-h-[94vh] overflow-y-auto rounded-2xl bg-white shadow-2xl border border-slate-200">
            {/* Thanh tiêu đề Modal (ĐÃ BỎ NÚT IN Ở ĐÂY THEO YÊU CẦU) */}
            <div className="bg-[#0b1329] px-6 py-4 flex items-center justify-between text-white rounded-t-2xl">
              <div className="flex items-center gap-3">
                <InboxOutlined className="text-lg text-emerald-400" />
                <h3 className="text-sm font-extrabold uppercase tracking-wider">
                  Chi tiết phiếu nhập kho: {viewingReceipt.receiptCode}
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setViewingReceipt(null)}
                  className="w-8 h-8 rounded-lg hover:bg-slate-800 text-slate-300 hover:text-white flex items-center justify-center transition cursor-pointer"
                  title="Đóng cửa sổ"
                >
                  <CloseOutlined />
                </button>
              </div>
            </div>

            {/* Nội dung Printable của phiếu nhập */}
            <div className="p-6 sm:p-8 space-y-6">
              {/* Header phiếu: Thông tin công ty & Logo Icon gọn gàng */}
              <div className="flex items-center gap-3.5 border-b border-slate-200 pb-5">
                <img
                  src="/logo-leaf.png"
                  alt="VietThangFood Icon"
                  className="h-16 w-auto object-contain shrink-0"
                  onError={(e) => {
                    (e.target as HTMLElement).style.display = 'none';
                  }}
                />
                <div className="space-y-0.5 text-xs text-slate-700 leading-relaxed">
                  <div>
                    <span className="text-slate-500 font-medium">Đơn vị nhận: </span>
                    <strong className="text-sm font-black text-slate-900 uppercase">
                      CÔNG TY TNHH VIET THANG FOOD
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500 font-medium">Địa chỉ: </span>
                    <span className="text-slate-800">Số 215 ngõ 264 Ngọc Thụy, P. Ngọc Thụy, Q. Long Biên, HN.</span>
                  </div>
                  <div>
                    <span className="text-slate-500 font-medium">MST: </span>
                    <span className="text-slate-800 font-medium">01N8006168</span>
                    <span className="mx-2 text-slate-300">·</span>
                    <span className="text-slate-500 font-medium">Đại diện: </span>
                    <span className="text-slate-800 font-medium">Nguyễn Văn Thắng</span>
                    <span className="mx-2 text-slate-300">·</span>
                    <span className="text-slate-500 font-medium">Liên hệ: </span>
                    <span className="text-slate-800 font-semibold">086.709.9978</span>
                  </div>
                </div>
              </div>

              {/* Tên phiếu & Ngày nhập */}
              <div className="text-center space-y-1">
                <h1 className="text-lg font-black text-slate-900 uppercase tracking-wide">
                  PHIẾU NHẬP KHO NGUYÊN VẬT LIỆU
                </h1>
                <div className="flex items-center justify-center gap-4 text-xs text-slate-600 font-medium">
                  <span>Mã phiếu: <strong className="font-mono text-slate-900">{viewingReceipt.receiptCode}</strong></span>
                  <span>·</span>
                  <span>Ngày nhập: <strong className="text-slate-900">{formatDisplayDate(viewingReceipt.receiptDate)}</strong></span>
                </div>
              </div>

              {/* Thông tin nhà cung cấp & Người tạo */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 rounded-xl p-4 text-xs border border-slate-200/80">
                <div>
                  <span className="text-slate-500 font-medium">Nhà cung cấp:</span>
                  <div className="text-sm font-bold text-slate-900 uppercase mt-0.5">
                    {viewingReceipt.supplierName}
                  </div>
                  <div className="text-slate-500 font-mono mt-0.5">
                    Mã NCC: {viewingReceipt.supplierCode}
                  </div>
                </div>
                <div>
                  <span className="text-slate-500 font-medium">Người lập phiếu:</span>
                  <div className="text-sm font-bold text-slate-900 mt-0.5">
                    {viewingReceipt.createdByName}
                  </div>
                  <div className="text-slate-500 mt-0.5">
                    Bộ phận: Quản trị kho VietThangFood
                  </div>
                </div>
              </div>

              {/* Bảng chi tiết mặt hàng (KẺ BẢNG ĐẦY ĐỦ, ĐÃ BỎ DẤU CỘNG Ở CỘT SỐ LƯỢNG) */}
              <div className="overflow-x-auto rounded-xl border border-slate-300 shadow-2xs">
                <table className="min-w-full border-collapse border border-slate-300 text-xs text-left">
                  <thead className="bg-[#0f172a] text-white font-bold uppercase">
                    <tr>
                      <th className="px-3.5 py-2.5 text-center w-12 border border-slate-700">STT</th>
                      <th className="px-3.5 py-2.5 w-32 border border-slate-700">Mã NL</th>
                      <th className="px-4 py-2.5 border border-slate-700">Tên nguyên vật liệu</th>
                      <th className="px-3.5 py-2.5 text-center w-20 border border-slate-700">ĐVT</th>
                      <th className="px-3.5 py-2.5 text-right w-28 border border-slate-700">Số lượng</th>
                      <th className="px-3.5 py-2.5 text-right w-32 border border-slate-700">Đơn giá</th>
                      <th className="px-3 py-2.5 text-center w-20 border border-slate-700">VAT</th>
                      <th className="px-4 py-2.5 text-right w-36 border border-slate-700">Thành tiền</th>
                      <th className="px-4 py-2.5 border border-slate-700">Ghi chú</th>
                    </tr>
                  </thead>
                  <tbody className="bg-white">
                    {viewingReceipt.lines.map((line, idx) => (
                      <tr key={line.id} className="hover:bg-slate-50/80 transition">
                        <td className="px-3.5 py-2.5 text-center text-slate-500 font-semibold border border-slate-200">
                          {idx + 1}
                        </td>
                        <td className="px-3.5 py-2.5 font-mono font-semibold text-slate-600 border border-slate-200">
                          {line.materialCode}
                        </td>
                        <td className="px-4 py-2.5 font-bold text-slate-900 border border-slate-200">
                          {line.materialName}
                        </td>
                        <td className="px-3.5 py-2.5 text-center text-slate-600 font-semibold border border-slate-200">
                          {line.unit}
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-black text-emerald-800 border border-slate-200">
                          {formatQuantity(line.qty)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right text-slate-700 font-medium border border-slate-200">
                          {formatCurrencyVnd(line.unitPrice)}
                        </td>
                        <td className="px-3 py-2.5 text-center font-bold text-blue-600 border border-slate-200">
                          {line.vatRate !== undefined ? `${line.vatRate}%` : '0%'}
                        </td>
                        <td className="px-4 py-2.5 text-right font-extrabold text-slate-900 border border-slate-200">
                          {formatCurrencyVnd(line.lineTotal)}
                        </td>
                        <td className="px-4 py-2.5 text-slate-500 border border-slate-200">
                          {line.note ?? '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-slate-100 font-bold border-t-2 border-slate-300">
                    <tr>
                      <td colSpan={4} className="px-4 py-2.5 text-right uppercase text-slate-800 font-black border border-slate-300">
                        TỔNG CỘNG GIÁ TRỊ NHẬP:
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-black text-emerald-800 border border-slate-300">
                        {formatQuantity(
                          viewingReceipt.lines.reduce((s, l) => s + (Number(l.qty) || 0), 0)
                        )}
                      </td>
                      <td colSpan={2} className="px-3.5 py-2.5 text-center text-slate-400 border border-slate-300">
                        —
                      </td>
                      <td className="px-4 py-2.5 text-right text-emerald-800 font-black text-sm border border-slate-300">
                        {formatCurrencyVnd(viewingReceipt.totalAmount)}
                      </td>
                      <td className="px-4 py-2.5 text-center text-slate-400 border border-slate-300">
                        —
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            {/* Footer Modal (GIỮ NÚT IN VÀ ĐÓNG Ở ĐÂY ĐỂ TIỆN THAO TÁC) */}
            <div className="bg-slate-50 px-6 py-3 border-t border-slate-200 flex justify-end gap-2 rounded-b-2xl">
              <Button variant="secondary" size="sm" onClick={() => setViewingReceipt(null)}>
                Đóng
              </Button>
              <Button variant="primary" size="sm" onClick={() => window.print()}>
                In phiếu nhập
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
