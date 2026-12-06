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
import { httpRequest } from '../../../lib/httpClient';
import { syncOrdersFromBackend } from '../../../lib/kitchenProductionStore';
import { showNotify } from '../../../lib/notify';

export const VatConfigPage: React.FC = () => {
  const navigate = useNavigate();
  const locations = useMasterList<MasterLocation>(MASTER_KEYS.locations);
  const customers = useMasterList<MasterCustomer>(MASTER_KEYS.customers);

  const [keyword, setKeyword] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'vat' | 'no_vat'>('all');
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

  const vatCount = useMemo(
    () => activeLocations.filter((l) => l.applyVat !== false).length,
    [activeLocations],
  );
  const noVatCount = activeLocations.length - vatCount;

  const filteredLocations = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return activeLocations.filter((loc) => {
      const isVat = loc.applyVat !== false;
      if (filterMode === 'vat' && !isVat) return false;
      if (filterMode === 'no_vat' && isVat) return false;
      if (!kw) return true;
      const cusName = customerMap.get(loc.customerId) || '';
      return (
        loc.name.toLowerCase().includes(kw) ||
        loc.code.toLowerCase().includes(kw) ||
        (loc.address || '').toLowerCase().includes(kw) ||
        cusName.toLowerCase().includes(kw)
      );
    });
  }, [activeLocations, keyword, filterMode, customerMap]);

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
            CẤU HÌNH VAT THEO ĐỊA ĐIỂM
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-white/10 text-slate-100 text-xs font-bold">
            Tổng {activeLocations.length}
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 text-xs font-bold">
            Lấy VAT: {vatCount}
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-300 text-xs font-bold">
            Không VAT: {noVatCount}
          </span>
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
          <button
            type="button"
            onClick={() => handleBulkToggle(true)}
            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition cursor-pointer"
          >
            Tích lấy VAT tất cả
          </button>
          <button
            type="button"
            onClick={() => handleBulkToggle(false)}
            className="px-3 py-1.5 rounded-xl bg-slate-700 hover:bg-slate-600 text-white text-xs font-bold transition cursor-pointer"
          >
            Bỏ VAT tất cả
          </button>
        </div>
      </div>

      {/* Ghi chú hướng dẫn */}
      <div className="bg-blue-50/70 border border-blue-200/80 rounded-xl px-4 py-2.5 text-xs text-slate-700">
        <strong className="text-blue-900">Quy tắc áp dụng:</strong> Tích chọn các địa điểm{' '}
        <strong>có lấy VAT</strong>. Với những địa điểm <strong>bỏ tích (Không lấy VAT)</strong>,
        khi tạo đơn hàng hệ thống tự động đặt VAT sản phẩm là <strong>0%</strong>, đồng thời khi in
        phiếu sẽ <strong>ẩn cột VAT và dòng Tổng tiền VAT</strong>.
      </div>

      {/* Bộ lọc & tìm kiếm */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shadow-2xs">
        <div className="relative flex-1">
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

        <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl text-xs font-bold shrink-0">
          {[
            { id: 'all', label: `Tất cả (${activeLocations.length})` },
            { id: 'vat', label: `Lấy VAT (${vatCount})` },
            { id: 'no_vat', label: `Không VAT (${noVatCount})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterMode(tab.id as any)}
              className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                filterMode === tab.id
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Bảng tích chọn địa điểm lấy VAT */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-[#0f172a] text-white font-bold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="px-4 py-3.5 w-28 text-center">Lấy VAT</th>
                <th className="px-3 py-3.5 w-12 text-center">STT</th>
                <th className="px-4 py-3.5">Tên địa điểm</th>
                <th className="px-4 py-3.5">Khách hàng</th>
                <th className="px-4 py-3.5">Địa chỉ</th>
                <th className="px-4 py-3.5 text-center w-40">Chế độ in &amp; VAT</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {filteredLocations.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                    Không tìm thấy địa điểm nào phù hợp.
                  </td>
                </tr>
              ) : (
                filteredLocations.map((loc, idx) => {
                  const isVat = loc.applyVat !== false;
                  const cusName = customerMap.get(loc.customerId) || '—';
                  return (
                    <tr
                      key={loc.id}
                      onClick={() => handleToggleVat(loc, !isVat)}
                      className="hover:bg-slate-50/80 transition cursor-pointer"
                    >
                      <td
                        className="px-4 py-3 text-center"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          checked={isVat}
                          onChange={(e) => handleToggleVat(loc, e.target.checked)}
                          className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                          aria-label={`Lấy VAT cho ${loc.name}`}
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
                        {isVat ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                            <CheckCircleOutlined />
                            <span>Có lấy VAT</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                            <CloseCircleOutlined />
                            <span>Không VAT (0%)</span>
                          </span>
                        )}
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
