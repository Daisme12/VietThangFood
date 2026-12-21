import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckSquareOutlined,
  CloseOutlined,
  HistoryOutlined,
  SearchOutlined,
  ShoppingOutlined,
  StopOutlined,
} from '@ant-design/icons';
import { formatCurrencyVnd } from '../../lib/formatters';
import {
  fetchCustomerPurchasedProductIds,
  MASTER_KEYS,
  MasterCategory,
  MasterCustomer,
  MasterLocation,
  MasterProduct,
  MasterRegion,
  MasterRegionPrice,
  saveCustomerAllowedProducts,
  useMasterList,
} from '../../lib/masterDataStore';
import { showNotify } from '../../lib/notify';

interface CustomerProductsModalProps {
  open: boolean;
  customer: MasterCustomer | null;
  onClose: () => void;
  onSaved?: (productIds: number[]) => void;
}

export const CustomerProductsModal: React.FC<CustomerProductsModalProps> = ({
  open,
  customer,
  onClose,
  onSaved,
}) => {
  const products = useMasterList<MasterProduct>(MASTER_KEYS.products);
  const categories = useMasterList<MasterCategory>(MASTER_KEYS.categories);
  const locations = useMasterList<MasterLocation>(MASTER_KEYS.locations);
  const regions = useMasterList<MasterRegion>(MASTER_KEYS.regions);
  const regionPrices = useMasterList<MasterRegionPrice>(MASTER_KEYS.regionPrices);

  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [onlySelected, setOnlySelected] = useState(false);
  const [previewRegionId, setPreviewRegionId] = useState('');
  const [loadingPurchased, setLoadingPurchased] = useState(false);
  const [saving, setSaving] = useState(false);

  // Các khu vực gắn với địa điểm của khách hàng này (để xem trước giá theo khu vực)
  const customerRegions = useMemo(() => {
    if (!customer) return [];
    const regionIdSet = new Set<string>();
    locations.list.forEach((loc) => {
      if (loc.customerId === customer.id && loc.active && loc.regionId) {
        regionIdSet.add(loc.regionId);
      }
    });
    return regions.list.filter((r) => r.active !== false && regionIdSet.has(r.id));
  }, [customer, locations.list, regions.list]);

  useEffect(() => {
    if (!open || !customer) return;
    setSelectedIds(new Set(customer.allowedProductIds ?? []));
    setSearch('');
    setCategoryFilter('');
    setOnlySelected(false);
    setPreviewRegionId(customerRegions[0]?.id ?? '');
  }, [open, customer, customerRegions]);

  const activeProducts = useMemo(
    () =>
      products.list
        .filter((p) => p.active !== false)
        .sort((a, b) => a.name.localeCompare(b.name, 'vi')),
    [products.list],
  );

  const categoryNameMap = useMemo(() => {
    const map = new Map<string, string>();
    categories.list.forEach((c) => map.set(c.id, c.name));
    return map;
  }, [categories.list]);

  const regionPriceLookup = useMemo(() => {
    const map = new Map<string, number>();
    regionPrices.list.forEach((rp) => {
      map.set(`${rp.productId}_${rp.regionId}`, Number(rp.unitPrice ?? 0));
    });
    return map;
  }, [regionPrices.list]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeProducts.filter((p) => {
      const pid = Number(p.id);
      if (onlySelected && !selectedIds.has(pid)) return false;
      if (categoryFilter && p.categoryId !== categoryFilter) return false;
      if (q) {
        const hay = `${p.code} ${p.name} ${p.packageSpec ?? ''} ${p.unit}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activeProducts, search, categoryFilter, onlySelected, selectedIds]);

  if (!open || !customer) return null;

  const toggleProduct = (productId: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  };

  const handleSelectAllFiltered = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      filteredProducts.forEach((p) => {
        const num = Number(p.id);
        if (Number.isInteger(num) && num > 0) next.add(num);
      });
      return next;
    });
  };

  const handleClearAll = () => {
    setSelectedIds(new Set());
  };

  const handleAutoFillFromHistory = async () => {
    setLoadingPurchased(true);
    try {
      const res = await fetchCustomerPurchasedProductIds(customer.id);
      if (!res.productIds.length) {
        showNotify('info', 'Khách hàng này chưa có lịch sử đơn hàng nào để tự động chọn.');
        return;
      }
      setSelectedIds((prev) => {
        const next = new Set(prev);
        res.productIds.forEach((pid) => next.add(pid));
        return next;
      });
      showNotify(
        'success',
        `Đã tự động tích thêm ${res.productIds.length} sản phẩm từ lịch sử đơn đã mua của ${customer.name}.`,
      );
    } catch (err: any) {
      showNotify('error', err?.message || 'Không thể tải lịch sử sản phẩm đã mua.');
    } finally {
      setLoadingPurchased(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const ids = Array.from(selectedIds).sort((a, b) => a - b);
      const savedIds = await saveCustomerAllowedProducts(customer.id, ids);
      showNotify(
        'success',
        savedIds.length > 0
          ? `Đã lưu ${savedIds.length} sản phẩm sử dụng cho ${customer.name}.`
          : `Đã đặt ${customer.name} về chế độ dùng tất cả sản phẩm.`,
      );
      onSaved?.(savedIds);
      onClose();
    } catch (err: any) {
      showNotify('error', err?.message || 'Lưu danh mục sản phẩm khách hàng thất bại.');
    } finally {
      setSaving(false);
    }
  };

  const activeRegionsForSelect = regions.list.filter((r) => r.active !== false);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 bg-slate-900 px-5 py-3.5 text-white shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
              <ShoppingOutlined className="text-base" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-extrabold uppercase tracking-wide truncate">
                  SẢN PHẨM SỬ DỤNG — {customer.name}
                </h3>
                <span className="rounded-md bg-slate-700 px-2 py-0.5 text-[11px] font-mono text-slate-200">
                  {customer.code}
                </span>
              </div>
              <p className="text-[11px] text-slate-300 mt-0.5">
                {selectedIds.size > 0
                  ? `Đang chọn ${selectedIds.size} / ${activeProducts.length} sản phẩm — AI & trang tạo đơn sẽ ưu tiên bộ sản phẩm này`
                  : `Chưa giới hạn (0 đã chọn) — hệ thống hiển thị toàn bộ ${activeProducts.length} sản phẩm`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-white transition cursor-pointer"
          >
            <CloseOutlined />
          </button>
        </div>

        {/* Filter & Quick Action Bar */}
        <div className="border-b border-slate-200 bg-slate-50/80 px-5 py-3 space-y-2.5 shrink-0">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <div className="sm:col-span-5 relative">
              <SearchOutlined className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm mã SKU hoặc tên sản phẩm..."
                className="w-full rounded-xl border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-3">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-blue-500 focus:outline-none"
              >
                <option value="">Tất cả nhóm hàng</option>
                {categories.list
                  .filter((c) => c.active !== false)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </div>

            <div className="sm:col-span-4">
              <select
                value={previewRegionId}
                onChange={(e) => setPreviewRegionId(e.target.value)}
                className="w-full rounded-xl border border-emerald-200 bg-emerald-50/50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 focus:border-emerald-500 focus:outline-none"
                title="Chọn khu vực để xem trước giá bán theo khu vực"
              >
                <option value="">Xem giá chuẩn (chưa chọn khu vực)</option>
                {customerRegions.length > 0 && (
                  <optgroup label="Khu vực của khách hàng này">
                    {customerRegions.map((r) => (
                      <option key={r.id} value={r.id}>
                        ★ {r.name}
                      </option>
                    ))}
                  </optgroup>
                )}
                <optgroup label="Tất cả khu vực">
                  {activeRegionsForSelect.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleAutoFillFromHistory}
                disabled={loadingPurchased}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-60 transition cursor-pointer"
              >
                <HistoryOutlined />
                {loadingPurchased ? 'Đang quét đơn cũ...' : 'Tự chọn từ đơn đã mua'}
              </button>

              <button
                type="button"
                onClick={handleSelectAllFiltered}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition cursor-pointer"
              >
                <CheckSquareOutlined />
                Chọn tất cả ({filteredProducts.length})
              </button>

              <button
                type="button"
                onClick={handleClearAll}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition cursor-pointer"
              >
                <StopOutlined />
                Bỏ chọn hết
              </button>
            </div>

            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={onlySelected}
                onChange={(e) => setOnlySelected(e.target.checked)}
                className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              Chỉ xem đã chọn ({selectedIds.size})
            </label>
          </div>
        </div>

        {/* Product Table */}
        <div className="flex-1 overflow-y-auto px-5 py-2">
          {filteredProducts.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400">
              Không có sản phẩm nào phù hợp với bộ lọc hiện tại.
            </div>
          ) : (
            <table className="w-full text-xs border-collapse">
              <thead className="sticky top-0 bg-white z-10 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="w-10 py-2 text-center">Chọn</th>
                  <th className="py-2 text-left">Mã SKU</th>
                  <th className="py-2 text-left">Tên sản phẩm</th>
                  <th className="py-2 text-left hidden sm:table-cell">Nhóm hàng</th>
                  <th className="py-2 text-right">Giá chuẩn</th>
                  {previewRegionId && (
                    <th className="py-2 text-right text-emerald-700">Giá khu vực</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredProducts.map((p) => {
                  const pid = Number(p.id);
                  const checked = selectedIds.has(pid);
                  const regionalPrice = previewRegionId
                    ? regionPriceLookup.get(`${p.id}_${previewRegionId}`)
                    : undefined;
                  const effectivePrice =
                    regionalPrice !== undefined ? regionalPrice : Number(p.price ?? 0);

                  return (
                    <tr
                      key={p.id}
                      onClick={() => toggleProduct(pid)}
                      className={`cursor-pointer transition ${
                        checked
                          ? 'bg-emerald-50/70 hover:bg-emerald-50'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-2.5 text-center">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {}}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleProduct(pid);
                          }}
                          className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                        />
                      </td>
                      <td className="py-2.5 pr-2 font-mono font-bold text-slate-700 whitespace-nowrap">
                        {p.code}
                      </td>
                      <td className="py-2.5 pr-2">
                        <div className="font-bold text-slate-900">{p.name}</div>
                        <div className="text-[11px] text-slate-400">
                          ĐVT: {p.unit}
                          {p.packageSpec ? ` · ${p.packageSpec}` : ''}
                        </div>
                      </td>
                      <td className="py-2.5 pr-2 text-slate-500 hidden sm:table-cell">
                        {categoryNameMap.get(p.categoryId) || '—'}
                      </td>
                      <td className="py-2.5 text-right font-semibold tabular-nums text-slate-600 whitespace-nowrap">
                        {formatCurrencyVnd(Number(p.price ?? 0))}
                      </td>
                      {previewRegionId && (
                        <td className="py-2.5 pl-3 text-right font-bold tabular-nums whitespace-nowrap">
                          <span
                            className={
                              regionalPrice !== undefined
                                ? 'text-emerald-700 bg-emerald-100/70 px-1.5 py-0.5 rounded'
                                : 'text-slate-500'
                            }
                          >
                            {formatCurrencyVnd(effectivePrice)}
                          </span>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3 shrink-0">
          <div className="text-[11px] text-slate-500">
            Mẹo: Nếu <b>bỏ chọn hết (0 SP)</b>, khách hàng sẽ dùng mặc định tất cả sản phẩm như cũ.
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 transition cursor-pointer"
            >
              Đóng
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="rounded-xl bg-emerald-600 px-5 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60 transition cursor-pointer"
            >
              {saving
                ? 'Đang lưu...'
                : selectedIds.size > 0
                  ? `Lưu (${selectedIds.size} sản phẩm)`
                  : 'Lưu (Dùng tất cả SP)'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
