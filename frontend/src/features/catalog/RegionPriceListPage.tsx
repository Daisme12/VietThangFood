import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeftOutlined,
  CheckOutlined,
  CompassOutlined,
  DollarOutlined,
  EditOutlined,
  ReloadOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import {
  MASTER_KEYS,
  MasterCategory,
  MasterProduct,
  MasterRegion,
  MasterRegionPrice,
  saveRegionPricesBatch,
  useMasterList,
} from '../../lib/masterDataStore';
import { showNotify } from '../../lib/notify';

const formatVndNumber = (val: number) =>
  new Intl.NumberFormat('vi-VN').format(Math.round(val || 0));

export const RegionPriceListPage: React.FC = () => {
  const { regionId } = useParams<{ regionId: string }>();
  const navigate = useNavigate();

  const { list: regions } = useMasterList<MasterRegion>(MASTER_KEYS.regions);
  const { list: products } = useMasterList<MasterProduct>(MASTER_KEYS.products);
  const { list: categories } = useMasterList<MasterCategory>(MASTER_KEYS.categories);
  const { list: regionPrices } = useMasterList<MasterRegionPrice>(MASTER_KEYS.regionPrices);

  const currentRegion = useMemo(
    () => regions.find((r) => r.id === regionId) ?? null,
    [regions, regionId],
  );

  const [keyword, setKeyword] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [priceFilter, setPriceFilter] = useState<'all' | 'custom' | 'default'>('all');
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Map productId -> string giá đang nhập (nếu khác giá mặc định hoặc đang sửa)
  const [draftPrices, setDraftPrices] = useState<Record<string, string>>({});

  // Đồng bộ giá đã lưu của khu vực hiện tại vào draftPrices
  useEffect(() => {
    if (!regionId) return;
    const nextDraft: Record<string, string> = {};
    for (const p of products) {
      const saved = regionPrices.find(
        (rp) => rp.regionId === String(regionId) && rp.productId === String(p.id),
      );
      if (saved !== undefined) {
        nextDraft[p.id] = String(saved.unitPrice);
      } else {
        nextDraft[p.id] = String(p.price ?? 0);
      }
    }
    setDraftPrices(nextDraft);
    setEditingProductId(null);
  }, [regionId, products, regionPrices]);

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories],
  );

  const savedRegionPriceMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const rp of regionPrices) {
      if (rp.regionId === String(regionId)) {
        map.set(rp.productId, Number(rp.unitPrice));
      }
    }
    return map;
  }, [regionPrices, regionId]);

  const activeProducts = useMemo(
    () => products.filter((p) => p.active !== false),
    [products],
  );

  const filteredProducts = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return activeProducts.filter((p) => {
      if (selectedCategoryId !== 'all' && p.categoryId !== selectedCategoryId) {
        return false;
      }
      const rawVal = draftPrices[p.id];
      const numVal = rawVal !== undefined && rawVal !== '' ? Number(rawVal) : p.price;
      const isCustom = !Number.isNaN(numVal) && numVal !== Number(p.price);

      if (priceFilter === 'custom' && !isCustom) return false;
      if (priceFilter === 'default' && isCustom) return false;

      if (!kw) return true;
      const catName = categoryMap.get(p.categoryId) || '';
      return `${p.code} ${p.name} ${catName}`.toLowerCase().includes(kw);
    });
  }, [
    activeProducts,
    selectedCategoryId,
    priceFilter,
    keyword,
    draftPrices,
    categoryMap,
  ]);

  const customPriceCount = useMemo(() => {
    let count = 0;
    for (const p of activeProducts) {
      const rawVal = draftPrices[p.id];
      const numVal = rawVal !== undefined && rawVal !== '' ? Number(rawVal) : p.price;
      if (!Number.isNaN(numVal) && numVal !== Number(p.price)) {
        count++;
      }
    }
    return count;
  }, [activeProducts, draftPrices]);

  const hasUnsavedChanges = useMemo(() => {
    for (const p of activeProducts) {
      const rawVal = draftPrices[p.id];
      const numVal =
        rawVal !== undefined && rawVal !== '' ? Number(rawVal) : Number(p.price);
      const savedVal = savedRegionPriceMap.has(p.id)
        ? savedRegionPriceMap.get(p.id)!
        : Number(p.price);
      if (numVal !== savedVal) return true;
    }
    return false;
  }, [activeProducts, draftPrices, savedRegionPriceMap]);

  const handlePriceChange = (productId: string, rawText: string) => {
    const digitsOnly = rawText.replace(/[^\d]/g, '');
    setDraftPrices((prev) => ({
      ...prev,
      [productId]: digitsOnly,
    }));
  };

  const handleResetSingleProduct = async (product: MasterProduct) => {
    const defaultPriceStr = String(product.price ?? 0);
    const nextDraft = {
      ...draftPrices,
      [product.id]: defaultPriceStr,
    };
    setDraftPrices(nextDraft);
    if (editingProductId === product.id) {
      setEditingProductId(null);
    }
    if (regionId && savedRegionPriceMap.has(product.id)) {
      await persistPrices(nextDraft, `Đã đưa giá "${product.name}" về giá mặc định!`);
    }
  };

  const persistPrices = async (
    priceRecord: Record<string, string>,
    successMsg?: string,
  ) => {
    if (!regionId) return;
    setIsSaving(true);
    try {
      const payload = activeProducts.map((p) => {
        const raw = priceRecord[p.id];
        const num = raw !== undefined && raw !== '' ? Number(raw) : Number(p.price);
        const defaultNum = Number(p.price ?? 0);
        // Nếu giá bằng đúng giá mặc định thì xoá bản ghi override để tự ăn theo giá mặc định
        const unitPrice =
          !Number.isNaN(num) && num >= 0 && num !== defaultNum ? num : null;
        return {
          productId: p.id,
          unitPrice,
        };
      });
      await saveRegionPricesBatch(regionId, payload);
      setEditingProductId(null);
      showNotify(
        'success',
        successMsg ||
          `Đã lưu bảng giá ${currentRegion?.name || ''}!`,
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveRow = async (product: MasterProduct) => {
    await persistPrices(
      draftPrices,
      `Đã cập nhật giá "${product.name}"!`,
    );
  };

  const handleResetAllToDefault = async () => {
    const nextDraft: Record<string, string> = {};
    for (const p of activeProducts) {
      nextDraft[p.id] = String(p.price ?? 0);
    }
    setDraftPrices(nextDraft);
    await persistPrices(
      nextDraft,
      `Đã khôi phục giá mặc định (${currentRegion?.name || ''})!`,
    );
  };

  return (
    <div className="space-y-4">
      {/* THANH ĐIỀU HƯỚNG & TIÊU ĐỀ KHU VỰC */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => navigate('/customers/regions')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-slate-200 px-3.5 py-2 text-xs font-extrabold text-slate-700 hover:bg-slate-50 shadow-2xs cursor-pointer"
          >
            <ArrowLeftOutlined /> QUAY LẠI DANH SÁCH KHU VỰC
          </button>

          {/* Bộ nút chuyển nhanh giữa các khu vực */}
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-white border border-slate-200 p-1 text-xs shadow-2xs">
            <span className="inline-flex items-center gap-1 px-2 text-slate-500 font-bold">
              <CompassOutlined className="text-emerald-700" />
              Khu vực:
            </span>
            {regions
              .filter((r) => r.active !== false)
              .map((r) => {
                const isSelected = String(r.id) === String(regionId);
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => navigate(`/customers/regions/${r.id}/prices`)}
                    className={`rounded-lg px-2.5 py-1 font-extrabold transition cursor-pointer ${
                      isSelected
                        ? 'bg-[#0d5c46] text-white shadow-2xs'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {r.name}
                  </button>
                );
              })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {customPriceCount > 0 && (
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleResetAllToDefault()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-extrabold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
            >
              <ReloadOutlined /> Khôi phục tất cả về giá mặc định
            </button>
          )}
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void persistPrices(draftPrices)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0d5c46] hover:bg-[#0a4837] px-4 py-2 text-xs font-extrabold text-white shadow-sm cursor-pointer disabled:opacity-50"
          >
            <CheckOutlined />
            <span>
              {isSaving ? 'ĐANG LƯU...' : 'LƯU BẢNG GIÁ KHU VỰC'}
              {hasUnsavedChanges ? ' *' : ''}
            </span>
          </button>
        </div>
      </div>

      {/* BANNER THÔNG TIN KHU VỰC */}
      <div className="rounded-2xl bg-[#0f172a] text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-400 text-base">
            <DollarOutlined />
          </div>
          <div className="flex items-center gap-2">
            <h1 className="text-sm sm:text-base font-extrabold uppercase tracking-wide">
              BẢNG GIÁ SẢN PHẨM — KHU VỰC:{' '}
              <span className="text-emerald-400">
                {currentRegion ? currentRegion.name : `#${regionId}`}
              </span>
            </h1>
            {currentRegion?.code && (
              <span className="rounded-md bg-white/10 px-2 py-0.5 text-[11px] font-mono text-slate-200">
                {currentRegion.code}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-xl bg-white/10 px-3 py-1.5 font-bold text-slate-100">
            Tổng SP: <strong className="text-white">{activeProducts.length}</strong>
          </span>
          <span className="rounded-xl bg-emerald-500/15 px-3 py-1.5 font-bold text-emerald-300">
            Giá riêng:{' '}
            <strong className="text-white">{customPriceCount}</strong>
          </span>
        </div>
      </div>

      {/* BỘ LỌC TÌM KIẾM & DANH MỤC */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedCategoryId('all')}
            className={`rounded-xl px-3 py-1.5 text-xs font-extrabold transition cursor-pointer ${
              selectedCategoryId === 'all'
                ? 'bg-[#0f172a] text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            Tất cả danh mục
          </button>
          {categories
            .filter((c) => c.active !== false)
            .map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategoryId(cat.id)}
                className={`rounded-xl px-3 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                  selectedCategoryId === cat.id
                    ? 'bg-[#0d5c46] text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {cat.name}
              </button>
            ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-xs font-bold">
            {(
              [
                { id: 'all', label: 'Tất cả' },
                { id: 'custom', label: `Đã chỉnh giá (${customPriceCount})` },
                { id: 'default', label: 'Giá mặc định' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPriceFilter(tab.id)}
                className={`rounded-lg px-2.5 py-1 transition cursor-pointer ${
                  priceFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-2xs font-extrabold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-64">
            <SearchOutlined className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs" />
            <input
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="Tìm mã SP, tên sản phẩm..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-8 pr-7 py-1.5 text-xs font-semibold text-slate-900 focus:bg-white focus:border-emerald-600 focus:outline-none"
            />
            {keyword && (
              <button
                type="button"
                onClick={() => setKeyword('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>
        </div>
      </div>

      {/* BẢNG DANH SÁCH SẢN PHẨM & ĐƠN GIÁ THEO KHU VỰC */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-[#0f172a] text-white font-bold uppercase tracking-wider">
              <tr>
                <th className="px-3 py-3.5 w-12 text-center">STT</th>
                <th className="px-4 py-3.5 w-32">Mã SP</th>
                <th className="px-4 py-3.5">Tên sản phẩm</th>
                <th className="px-4 py-3.5">Danh mục</th>
                <th className="px-3 py-3.5 w-20 text-center">ĐVT</th>
                <th className="px-4 py-3.5 w-36 text-right">Giá mặc định</th>
                <th className="px-4 py-3.5 w-52 text-right">
                  Giá khu vực {currentRegion?.name || ''}
                </th>
                <th className="px-4 py-3.5 w-32 text-center">Trạng thái giá</th>
                <th className="px-4 py-3.5 w-44 text-center">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {filteredProducts.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="p-10 text-center text-slate-500 font-medium"
                  >
                    Không có sản phẩm nào khớp với bộ lọc hiện tại.
                  </td>
                </tr>
              ) : (
                filteredProducts.map((p, idx) => {
                  const defaultPrice = Number(p.price ?? 0);
                  const rawDraft = draftPrices[p.id];
                  const effectivePrice =
                    rawDraft !== undefined && rawDraft !== ''
                      ? Number(rawDraft)
                      : defaultPrice;
                  const isCustom =
                    !Number.isNaN(effectivePrice) &&
                    effectivePrice !== defaultPrice;
                  const diff = effectivePrice - defaultPrice;
                  const isEditingRow = editingProductId === p.id;

                  return (
                    <tr
                      key={p.id}
                      className={`transition ${
                        isCustom
                          ? 'bg-emerald-50/40 hover:bg-emerald-50/70'
                          : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <td className="px-3 py-3 text-center text-slate-400 font-semibold">
                        {idx + 1}
                      </td>
                      <td className="px-4 py-3 font-mono font-extrabold text-slate-900">
                        {p.code}
                      </td>
                      <td className="px-4 py-3 font-bold text-slate-900">
                        {p.name}
                      </td>
                      <td className="px-4 py-3 text-slate-600 font-medium">
                        {categoryMap.get(p.categoryId) || 'Sản phẩm'}
                      </td>
                      <td className="px-3 py-3 text-center text-slate-600 font-semibold">
                        {p.unit}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-slate-500">
                        {formatVndNumber(defaultPrice)} đ
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <input
                            type="text"
                            inputMode="numeric"
                            id={`region-price-input-${p.id}`}
                            value={
                              isEditingRow
                                ? rawDraft ?? String(defaultPrice)
                                : formatVndNumber(effectivePrice)
                            }
                            onFocus={() => setEditingProductId(p.id)}
                            onBlur={() => setEditingProductId(null)}
                            onChange={(e) =>
                              handlePriceChange(p.id, e.target.value)
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.currentTarget.blur();
                                void handleSaveRow(p);
                              }
                            }}
                            className={`w-36 rounded-xl border px-3 py-1.5 text-right text-xs font-extrabold transition focus:outline-none ${
                              isCustom
                                ? 'border-emerald-500 bg-white text-emerald-800 ring-2 ring-emerald-500/15'
                                : 'border-slate-200 bg-slate-50 text-slate-900 focus:bg-white focus:border-blue-500'
                            }`}
                          />
                          <span className="text-slate-400 font-bold">đ</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-center">
                        {isCustom ? (
                          <div className="inline-flex flex-col items-center">
                            <span className="rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 px-2.5 py-0.5 text-[11px] font-extrabold">
                              Giá riêng KV
                            </span>
                            <span
                              className={`text-[10px] font-bold mt-0.5 ${
                                diff > 0 ? 'text-amber-700' : 'text-blue-700'
                              }`}
                            >
                              {diff > 0 ? '+' : ''}
                              {formatVndNumber(diff)} đ
                            </span>
                          </div>
                        ) : (
                          <span className="rounded-full bg-slate-100 text-slate-500 border border-slate-200 px-2.5 py-0.5 text-[11px] font-bold">
                            Mặc định
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center whitespace-nowrap">
                        <div className="inline-flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingProductId(p.id);
                              setTimeout(() => {
                                const el = document.getElementById(
                                  `region-price-input-${p.id}`,
                                ) as HTMLInputElement | null;
                                el?.focus();
                                el?.select();
                              }, 20);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-700 hover:bg-blue-600 hover:text-white transition cursor-pointer"
                            title="Sửa giá sản phẩm này"
                          >
                            <EditOutlined /> Sửa giá
                          </button>

                          {isCustom && (
                            <button
                              type="button"
                              onClick={() => void handleResetSingleProduct(p)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-bold text-slate-600 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 transition cursor-pointer"
                              title="Đưa về giá mặc định"
                            >
                              <ReloadOutlined /> Mặc định
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* FOOTER LƯU BẢNG GIÁ */}
        <div className="bg-slate-50 border-t border-slate-200 px-5 py-3 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-slate-600">
            Mẹo: Nhập giá trực tiếp vào ô và nhấn <strong>Enter</strong> hoặc
            bấm nút <strong>Lưu bảng giá khu vực</strong> để lưu toàn bộ.
          </span>
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void persistPrices(draftPrices)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0d5c46] hover:bg-[#0a4837] px-5 py-2 text-xs font-extrabold text-white shadow-sm cursor-pointer disabled:opacity-50"
          >
            <CheckOutlined />
            <span>
              {isSaving ? 'ĐANG LƯU...' : 'LƯU BẢNG GIÁ KHU VỰC'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
