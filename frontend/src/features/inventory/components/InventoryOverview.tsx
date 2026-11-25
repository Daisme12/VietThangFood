import React, { useEffect, useMemo, useState } from 'react';
import { Select, MenuItem, FormControl } from '@mui/material';
import {
  DashboardOutlined,
  SearchOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import { useInventoryOverview } from '../hooks/useInventory';
import { InventoryTargetType } from '../types/inventory.types';
import { formatQuantity } from '../../../lib/formatters';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { Button } from '../../../components/ui/Button';
import { commonSelectSx, commonMenuProps } from './inventoryUiShared';

interface UnifiedOverviewItem {
  key: string;
  targetType: InventoryTargetType;
  code: string;
  name: string;
  unit: string;
  physicalQty: string;
  reservedQty: string;
  availableQty: string;
  minOrSafetyStock: string;
  isLowStock: boolean;
}

export const InventoryOverview: React.FC = () => {
  const { data, isLoading, isError, error, refetch } = useInventoryOverview();

  const [filterType, setFilterType] = useState<'all' | InventoryTargetType>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | 'low'>('all');
  const [searchKeyword, setSearchKeyword] = useState<string>('');

  // Phân trang 50 / 100 / 200
  const [pageSize, setPageSize] = useState<50 | 100 | 200>(50);
  const [currentPage, setCurrentPage] = useState<number>(1);

  const products = data?.products ?? [];
  const materials = data?.materials ?? [];

  const allItems = useMemo<UnifiedOverviewItem[]>(() => {
    const prodList: UnifiedOverviewItem[] = products.map((p) => ({
      key: `product-${p.productId}`,
      targetType: 'product',
      code: p.code,
      name: p.name,
      unit: p.unit,
      physicalQty: p.physicalQty,
      reservedQty: p.reservedQty,
      availableQty: p.availableQty,
      minOrSafetyStock: p.safetyStock,
      isLowStock: p.isBelowSafetyStock,
    }));

    const matList: UnifiedOverviewItem[] = materials.map((m) => ({
      key: `material-${m.materialId}`,
      targetType: 'material',
      code: m.code,
      name: m.name,
      unit: m.unit,
      physicalQty: m.physicalQty,
      reservedQty: m.reservedQty,
      availableQty: m.availableQty,
      minOrSafetyStock: m.minStock,
      isLowStock: m.isBelowMinStock,
    }));

    return [...prodList, ...matList];
  }, [products, materials]);

  const lowStockTotalCount = useMemo(
    () => allItems.filter((i) => i.isLowStock).length,
    [allItems],
  );

  const filteredItems = useMemo(() => {
    const kw = searchKeyword.trim().toLowerCase();
    return allItems.filter((item) => {
      if (filterType !== 'all' && item.targetType !== filterType) {
        return false;
      }
      if (filterStatus === 'low' && !item.isLowStock) {
        return false;
      }
      if (kw) {
        const match =
          item.name.toLowerCase().includes(kw) ||
          item.code.toLowerCase().includes(kw);
        if (!match) return false;
      }
      return true;
    });
  }, [allItems, filterType, filterStatus, searchKeyword]);

  useEffect(() => {
    setCurrentPage(1);
  }, [filterType, filterStatus, searchKeyword, pageSize]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const startIndex = (safeCurrentPage - 1) * pageSize;
  const paginatedItems = useMemo(
    () => filteredItems.slice(startIndex, startIndex + pageSize),
    [filteredItems, startIndex, pageSize],
  );

  return (
    <div className="space-y-4">
      {/* THANH ĐIỀU HÀNH & THỐNG KÊ (THIẾT KẾ HIỆN ĐẠI, TINH TẾ) */}
      <div className="bg-white border border-slate-200/90 rounded-2xl px-5 py-3 shadow-2xs flex items-center justify-between gap-4 overflow-x-auto whitespace-nowrap">
        {/* Bên trái */}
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
              Tổng {allItems.length} món
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-semibold border border-emerald-200/60">
              Thành phẩm {products.length}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 font-semibold border border-amber-200/60">
              Nguyên liệu {materials.length}
            </span>
            {lowStockTotalCount > 0 && (
              <span className="px-3 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 font-bold flex items-center gap-1">
                <WarningOutlined />
                <span>Cảnh báo tồn thấp: {lowStockTotalCount}</span>
              </span>
            )}
          </div>
        </div>

        {/* Bên phải */}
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
              Tất cả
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
              Thành phẩm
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

      {/* KHỐI BỘ LỌC ĐA NĂNG ĐỒNG BỘ */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-2xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
          {/* Lọc theo phân loại kho */}
          <div className="w-full">
            <FormControl fullWidth size="small">
              <Select
                value={filterType}
                onChange={(e) =>
                  setFilterType(e.target.value as 'all' | InventoryTargetType)
                }
                displayEmpty
                renderValue={(val) => {
                  if (val === 'product') {
                    return (
                      <span className="font-normal text-slate-800">
                        Thành phẩm ({products.length})
                      </span>
                    );
                  }
                  if (val === 'material') {
                    return (
                      <span className="font-normal text-slate-800">
                        Nguyên vật liệu - BOM ({materials.length})
                      </span>
                    );
                  }
                  return (
                    <span className="text-slate-600 font-normal">
                      Chọn phân loại kho (Tất cả {allItems.length} mặt hàng)
                    </span>
                  );
                }}
                sx={commonSelectSx}
                MenuProps={commonMenuProps}
              >
                <MenuItem value="all">
                  <span className="font-normal">
                    Chọn phân loại kho (Tất cả {allItems.length} mặt hàng)
                  </span>
                </MenuItem>
                <MenuItem value="product">
                  <span className="font-normal">
                    Thành phẩm ({products.length})
                  </span>
                </MenuItem>
                <MenuItem value="material">
                  <span className="font-normal">
                    Nguyên vật liệu - BOM ({materials.length})
                  </span>
                </MenuItem>
              </Select>
            </FormControl>
          </div>

          {/* Lọc theo trạng thái định mức */}
          <div className="w-full">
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
                        Cảnh báo dưới ngưỡng an toàn ({lowStockTotalCount})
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
                    Cảnh báo dưới ngưỡng an toàn ({lowStockTotalCount})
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
            placeholder="Tìm nhanh theo mã mặt hàng, tên thành phẩm hoặc nguyên vật liệu..."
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

      {/* BẢNG TỒN KHO TỨC THỜI */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
        {isLoading ? (
          <div className="space-y-3 p-6">
            {[1, 2, 3, 4].map((item) => (
              <div
                key={item}
                className="h-12 w-full animate-pulse rounded-lg bg-slate-100"
              />
            ))}
          </div>
        ) : isError ? (
          <div className="p-8 text-center">
            <p className="font-semibold text-rose-900">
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
        ) : filteredItems.length === 0 ? (
          <div className="p-12 text-center text-xs text-slate-500 font-medium">
            Không có mặt hàng nào khớp với điều kiện lọc.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-[#0f172a] text-white font-bold uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3.5 w-12 text-center">STT</th>
                  <th className="px-4 py-3.5">Phân loại</th>
                  <th className="px-4 py-3.5">Mã mặt hàng</th>
                  <th className="px-4 py-3.5">Tên mặt hàng</th>
                  <th className="px-4 py-3.5 text-center">ĐVT</th>
                  <th className="px-4 py-3.5 text-right">Tồn vật lý</th>
                  <th className="px-4 py-3.5 text-right">Đang giữ (Đơn / SX)</th>
                  <th className="px-4 py-3.5 text-right">Tồn khả dụng</th>
                  <th className="px-4 py-3.5">Trạng thái an toàn</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {paginatedItems.map((item, idx) => (
                  <tr
                    key={item.key}
                    className={
                      item.isLowStock
                        ? 'bg-rose-50/50 hover:bg-rose-50 transition'
                        : 'hover:bg-slate-50/80 transition'
                    }
                  >
                    <td className="px-4 py-3 text-center text-slate-400 font-semibold">
                      {startIndex + idx + 1}
                    </td>
                    <td className="px-4 py-3">
                      {item.targetType === 'product' ? (
                        <span className="rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                          Thành phẩm
                        </span>
                      ) : (
                        <span className="rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                          Nguyên liệu
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold text-slate-600">
                      {item.code}
                    </td>
                    <td className="px-4 py-3 font-bold text-slate-900 uppercase">
                      {item.name}
                    </td>
                    <td className="px-4 py-3 text-center font-medium text-slate-600">
                      {item.unit}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-800">
                      {formatQuantity(item.physicalQty)} {item.unit}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-amber-700">
                      {formatQuantity(item.reservedQty)} {item.unit}
                    </td>
                    <td className="px-4 py-3 text-right font-extrabold text-emerald-700 text-sm">
                      {formatQuantity(item.availableQty)} {item.unit}
                    </td>
                    <td className="px-4 py-3">
                      {item.isLowStock ? (
                        <StatusBadge
                          color="red"
                          label={`Cần bổ sung (< ${formatQuantity(item.minOrSafetyStock)} ${item.unit})`}
                          pulse
                        />
                      ) : (
                        <StatusBadge
                          color="green"
                          label={`An toàn (≥ ${formatQuantity(item.minOrSafetyStock)})`}
                        />
                      )}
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
                    {filteredItems.length === 0 ? 0 : startIndex + 1}–
                    {Math.min(startIndex + pageSize, filteredItems.length)}
                  </strong>{' '}
                  trên tổng{' '}
                  <strong className="text-slate-900">{filteredItems.length}</strong> mặt hàng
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
