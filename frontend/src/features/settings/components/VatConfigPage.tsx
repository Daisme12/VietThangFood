import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  DollarOutlined,
  SearchOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  SyncOutlined,
} from '@ant-design/icons';
import {
  MASTER_KEYS,
  MasterCustomer,
  MasterLocation,
  useMasterList,
} from '../../../lib/masterDataStore';
import {
  FilterSelectOption,
  SearchableFilterSelect,
} from '../../../components/ui/SearchableFilterSelect';
import { httpRequest } from '../../../lib/httpClient';
import { syncOrdersFromBackend } from '../../../lib/kitchenProductionStore';
import { showNotify } from '../../../lib/notify';

export const VatConfigPage: React.FC = () => {
  const navigate = useNavigate();
  const locations = useMasterList<MasterLocation>(MASTER_KEYS.locations);
  const customers = useMasterList<MasterCustomer>(MASTER_KEYS.customers);

  const [keyword, setKeyword] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [filterMode, setFilterMode] = useState<'all' | 'vat' | 'no_vat' | 'show_price'>('all');
  const [isSyncingVat, setIsSyncingVat] = useState(false);

  const handleSyncUnpaidOrdersVat = async () => {
    try {
      setIsSyncingVat(true);
      const res = await httpRequest<{ updatedOrders: number; updatedItems: number }>(
        '/orders/sync-vat',
        { method: 'POST' },
      );
      await syncOrdersFromBackend();
      showNotify(
        'success',
        res.updatedOrders > 0
          ? `Đã đồng bộ lại VAT cho ${res.updatedOrders} đơn chưa thu theo data thực tế!`
          : 'Tất cả đơn chưa thu đã khớp 100% với cấu hình VAT hiện tại.',
      );
    } catch (err: any) {
      showNotify('error', err?.message || 'Không thể đồng bộ lại VAT các đơn chưa thu!');
    } finally {
      setIsSyncingVat(false);
    }
  };

  const customerMap = useMemo(
    () => new Map(customers.list.map((c) => [c.id, c.name])),
    [customers.list],
  );

  const activeLocations = useMemo(
    () => locations.list.filter((l) => l.active !== false),
    [locations.list],
  );

  const customerFilterOptions = useMemo<FilterSelectOption[]>(() => {
    const countByCus = new Map<string, number>();
    activeLocations.forEach((loc) => {
      if (!loc.customerId) return;
      countByCus.set(loc.customerId, (countByCus.get(loc.customerId) || 0) + 1);
    });
    const list = customers.list
      .filter((c) => c.active !== false && countByCus.has(c.id))
      .sort((a, b) => a.name.localeCompare(b.name, 'vi'))
      .map((c) => ({
        value: c.id,
        label: `${c.name} (${countByCus.get(c.id) || 0})`,
      }));
    return [{ value: '', label: `Tất cả khách hàng (${activeLocations.length})` }, ...list];
  }, [customers.list, activeLocations]);

  const vatCount = useMemo(
    () => activeLocations.filter((l) => l.applyVat !== false).length,
    [activeLocations],
  );
  const noVatCount = activeLocations.length - vatCount;
  const showPriceCount = useMemo(
    () => activeLocations.filter((l) => l.showPriceOnSlip === true).length,
    [activeLocations],
  );

  const filteredLocations = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return activeLocations.filter((loc) => {
      if (selectedCustomerId && loc.customerId !== selectedCustomerId) return false;
      const isVat = loc.applyVat !== false;
      const isShowPrice = loc.showPriceOnSlip === true;
      if (filterMode === 'vat' && !isVat) return false;
      if (filterMode === 'no_vat' && isVat) return false;
      if (filterMode === 'show_price' && !isShowPrice) return false;
      if (!kw) return true;
      const cusName = customerMap.get(loc.customerId) || '';
      return (
        loc.name.toLowerCase().includes(kw) ||
        loc.code.toLowerCase().includes(kw) ||
        (loc.address || '').toLowerCase().includes(kw) ||
        cusName.toLowerCase().includes(kw)
      );
    });
  }, [activeLocations, selectedCustomerId, keyword, filterMode, customerMap]);

  const handleToggleVat = (loc: MasterLocation, nextApplyVat: boolean) => {
    locations.upsert({
      ...loc,
      applyVat: nextApplyVat,
    });
    showNotify(
      'success',
      nextApplyVat ? `Đã bật VAT: ${loc.name}` : `Đã tắt VAT: ${loc.name}`,
    );
  };

  const handleToggleShowPrice = (loc: MasterLocation, nextShowPrice: boolean) => {
    locations.upsert({
      ...loc,
      showPriceOnSlip: nextShowPrice,
    });
    showNotify(
      'success',
      nextShowPrice
        ? `Đã bật in giá tiền trên phiếu: ${loc.name}`
        : `Đã tắt in giá tiền (về mặc định): ${loc.name}`,
    );
  };

  const handleBulkToggle = async (nextApplyVat: boolean) => {
    const toUpdate = filteredLocations
      .filter((loc) => (loc.applyVat !== false) !== nextApplyVat)
      .map((loc) => ({ ...loc, applyVat: nextApplyVat }));
    if (toUpdate.length === 0) {
      showNotify(
        'info',
        nextApplyVat
          ? 'Tất cả địa điểm đang lọc đã bật VAT sẵn.'
          : 'Tất cả địa điểm đang lọc đã tắt VAT sẵn.',
      );
      return;
    }
    try {
      setIsSyncingVat(true);
      await locations.upsertMany(toUpdate);
      await syncOrdersFromBackend();
      showNotify(
        'success',
        nextApplyVat
          ? `Đã bật VAT (${toUpdate.length} địa điểm)`
          : `Đã tắt VAT (${toUpdate.length} địa điểm)`,
      );
    } catch (err: any) {
      showNotify('error', err?.message || 'Không thể cập nhật hàng loạt VAT!');
    } finally {
      setIsSyncingVat(false);
    }
  };

  const handleBulkToggleShowPrice = async (nextShowPrice: boolean) => {
    const toUpdate = filteredLocations
      .filter((loc) => (loc.showPriceOnSlip === true) !== nextShowPrice)
      .map((loc) => ({ ...loc, showPriceOnSlip: nextShowPrice }));
    if (toUpdate.length === 0) {
      showNotify(
        'info',
        nextShowPrice
          ? 'Tất cả địa điểm đang lọc đã bật in giá sẵn.'
          : 'Tất cả địa điểm đang lọc đã ẩn giá sẵn.',
      );
      return;
    }
    try {
      setIsSyncingVat(true);
      await locations.upsertMany(toUpdate);
      showNotify(
        'success',
        nextShowPrice
          ? `Đã bật in giá tiền trên phiếu (${toUpdate.length} địa điểm)`
          : `Đã ẩn giá tiền trên phiếu (${toUpdate.length} địa điểm)`,
      );
    } catch (err: any) {
      showNotify('error', err?.message || 'Không thể cập nhật hàng loạt chế độ in giá!');
    } finally {
      setIsSyncingVat(false);
    }
  };

  return (
    <div className="space-y-4 w-full pb-16">
      {/* Breadcrumb */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-slate-500 font-medium">
          <span
            onClick={() => navigate('/')}
            className="text-blue-600 hover:underline cursor-pointer"
          >
            Home
          </span>
          <span>/</span>
          <span className="font-bold text-slate-800">HỆ THỐNG / CẤU HÌNH VAT</span>
        </div>
      </div>

      {/* Header đen */}
      <div className="bg-[#0b1329] text-white rounded-2xl px-5 py-3.5 shadow-md flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className="w-8 h-8 rounded-xl bg-white/10 flex items-center justify-center text-emerald-400">
            <DollarOutlined />
          </span>
          <span className="text-sm font-extrabold uppercase tracking-wider">
            CẤU HÌNH VAT &amp; IN GIÁ PHIẾU THEO ĐỊA ĐIỂM
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                {
                  id: 'all',
                  label: `Tổng ${activeLocations.length}`,
                  activeClass: 'bg-white text-slate-900 ring-2 ring-white/60',
                  idleClass: 'bg-white/10 text-slate-100 hover:bg-white/20',
                },
                {
                  id: 'vat',
                  label: `Lấy VAT: ${vatCount}`,
                  activeClass: 'bg-emerald-500 text-white ring-2 ring-emerald-300/60',
                  idleClass: 'bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25',
                },
                {
                  id: 'no_vat',
                  label: `Không VAT: ${noVatCount}`,
                  activeClass: 'bg-amber-500 text-slate-950 ring-2 ring-amber-300/60',
                  idleClass: 'bg-amber-500/15 text-amber-300 hover:bg-amber-500/25',
                },
                {
                  id: 'show_price',
                  label: `In có giá: ${showPriceCount}`,
                  activeClass: 'bg-blue-500 text-white ring-2 ring-blue-300/60',
                  idleClass: 'bg-blue-500/20 text-blue-200 hover:bg-blue-500/30',
                },
              ] as const
            ).map((pill) => {
              const isActive = filterMode === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setFilterMode(pill.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                    isActive ? pill.activeClass : pill.idleClass
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isSyncingVat}
            onClick={() => void handleSyncUnpaidOrdersVat()}
            className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
            title="Cập nhật lại % VAT cho tất cả đơn chưa thu tiền theo data Sản phẩm & Điểm giao hàng hiện tại"
          >
            <SyncOutlined spin={isSyncingVat} />
            <span>{isSyncingVat ? 'Đang đồng bộ...' : 'Đồng bộ VAT đơn chưa thu'}</span>
          </button>
        </div>
      </div>

      {/* Ghi chú hướng dẫn */}
      <div className="bg-blue-50/70 border border-blue-200/80 rounded-xl px-4 py-2.5 text-xs text-slate-700 space-y-1">
        <div>
          <strong className="text-blue-900">1. Lấy VAT:</strong> Địa điểm bỏ tích sẽ tự đặt VAT sản phẩm <strong>0%</strong> khi tạo đơn và ẩn cột VAT / dòng Tổng VAT khi in có giá.
        </div>
        <div>
          <strong className="text-blue-900">2. In giá trên phiếu (Mặc định tắt):</strong> Không tích sẽ in phiếu gọn 6 cột <strong>không có giá tiền (có cột Ghi chú)</strong>. Tích chọn điểm nào thì điểm đó sẽ <strong>in đầy đủ giá tiền, tổng tiền &amp; VAT như kiểu cũ (bỏ cột Ghi chú)</strong>.
        </div>
      </div>

      {/* Bộ lọc & tìm kiếm + Nút bật/tắt nhanh cùng 1 dòng */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-2xs flex flex-col xl:flex-row items-stretch xl:items-center gap-2.5">
        <div className="w-full xl:w-64 shrink-0">
          <SearchableFilterSelect
            value={selectedCustomerId}
            onChange={(val) => setSelectedCustomerId(val)}
            options={customerFilterOptions}
            placeholder="Lọc theo khách hàng..."
            searchPlaceholder="Tìm nhanh khách hàng..."
            emptyText="Không tìm thấy khách hàng"
          />
        </div>

        <div className="relative flex-1 min-w-[200px]">
          <SearchOutlined className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm pointer-events-none" />
          <input
            type="text"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="Tìm theo tên địa điểm, khách hàng, địa chỉ..."
            className="w-full h-10 pl-10 pr-8 rounded-xl border border-slate-200 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
          />
          {keyword && (
            <button
              type="button"
              onClick={() => setKeyword('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 text-xs font-bold cursor-pointer"
            >
              ✕
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={isSyncingVat || filteredLocations.length === 0}
            onClick={() => void handleBulkToggle(true)}
            className="h-9 px-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 disabled:opacity-50 text-emerald-800 text-xs font-bold transition cursor-pointer whitespace-nowrap"
          >
            ✓ Bật VAT ({filteredLocations.length})
          </button>
          <button
            type="button"
            disabled={isSyncingVat || filteredLocations.length === 0}
            onClick={() => void handleBulkToggle(false)}
            className="h-9 px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 disabled:opacity-50 text-slate-700 text-xs font-bold transition cursor-pointer whitespace-nowrap"
          >
            ✕ Tắt VAT ({filteredLocations.length})
          </button>
          <span className="text-slate-300 px-0.5">|</span>
          <button
            type="button"
            disabled={isSyncingVat || filteredLocations.length === 0}
            onClick={() => void handleBulkToggleShowPrice(true)}
            className="h-9 px-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold transition cursor-pointer whitespace-nowrap"
          >
            $ Bật in giá ({filteredLocations.length})
          </button>
          <button
            type="button"
            disabled={isSyncingVat || filteredLocations.length === 0}
            onClick={() => void handleBulkToggleShowPrice(false)}
            className="h-9 px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 disabled:opacity-50 text-slate-700 text-xs font-bold transition cursor-pointer whitespace-nowrap"
          >
            Ẩn giá ({filteredLocations.length})
          </button>
        </div>
      </div>

      {/* Bảng tích chọn địa điểm lấy VAT */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-[#0f172a] text-white font-bold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="px-3 py-3.5 w-24 text-center">Lấy VAT</th>
                <th className="px-3 py-3.5 w-28 text-center">In giá phiếu</th>
                <th className="px-3 py-3.5 w-12 text-center">STT</th>
                <th className="px-4 py-3.5">Tên địa điểm</th>
                <th className="px-4 py-3.5">Khách hàng</th>
                <th className="px-4 py-3.5">Địa chỉ</th>
                <th className="px-4 py-3.5 text-center w-48">Chế độ in &amp; VAT</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {filteredLocations.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                    Không tìm thấy địa điểm nào phù hợp.
                  </td>
                </tr>
              ) : (
                filteredLocations.map((loc, idx) => {
                  const isVat = loc.applyVat !== false;
                  const isShowPrice = loc.showPriceOnSlip === true;
                  const cusName = customerMap.get(loc.customerId) || '—';
                  return (
                    <tr
                      key={loc.id}
                      className="hover:bg-slate-50/80 transition"
                    >
                      <td className="px-3 py-3 text-center">
                        <input
                          type="checkbox"
                          checked={isVat}
                          onChange={(e) => handleToggleVat(loc, e.target.checked)}
                          className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                          aria-label={`Lấy VAT cho ${loc.name}`}
                        />
                      </td>
                      <td className="px-3 py-3 text-center">
                        <input
                          type="checkbox"
                          checked={isShowPrice}
                          onChange={(e) => handleToggleShowPrice(loc, e.target.checked)}
                          className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                          aria-label={`In giá trên phiếu cho ${loc.name}`}
                        />
                      </td>
                      <td className="px-3 py-3 text-center font-semibold text-slate-400">
                        {idx + 1}
                      </td>
                      <td className="px-4 py-3 font-bold text-slate-900">
                        {loc.name}
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-700 uppercase">
                        {cusName}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {loc.address || '—'}
                      </td>
                      <td className="px-4 py-3 text-center whitespace-nowrap">
                        <div className="inline-flex flex-wrap items-center justify-center gap-1">
                          {isVat ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                              <CheckCircleOutlined />
                              <span>VAT</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                              <CloseCircleOutlined />
                              <span>0% VAT</span>
                            </span>
                          )}
                          {isShowPrice ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 border border-blue-200 px-2 py-0.5 text-[11px] font-bold text-blue-700">
                              <DollarOutlined />
                              <span>In có giá</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center rounded-full bg-slate-100 border border-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-500">
                              Ẩn giá
                            </span>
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
      </div>
    </div>
  );
};
