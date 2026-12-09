import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CarOutlined, CloseOutlined, DollarOutlined, ReloadOutlined, SendOutlined } from '@ant-design/icons';
import { MasterDataListPage } from './MasterDataListPage';
import {
  MASTER_KEYS,
  MasterCustomer,
  MasterLocation,
  MasterProduct,
  MasterShipper,
  newId,
  useMasterList,
} from '../../lib/masterDataStore';
import { formatCurrencyVnd } from '../../lib/formatters';
import { httpRequest } from '../../lib/httpClient';
import { showNotify } from '../../lib/notify';
import { useShipperProductFees } from '../../lib/shipperProductFeesStore';

const TELEGRAM_SHIPPER_MAP_KEY = 'telegram_shipper_map_v1';

interface TelegramShipperMapEntry {
  shipperId: number;
  shipperName: string;
  telegramName: string;
  telegramUsername?: string;
  mappedAt: string;
}

type TelegramShipperMap = Record<string, TelegramShipperMapEntry>;

export const ShipperListPage: React.FC = () => {
  const shippers = useMasterList<MasterShipper>(MASTER_KEYS.shippers);
  const locations = useMasterList<MasterLocation>(MASTER_KEYS.locations);
  const customers = useMasterList<MasterCustomer>(MASTER_KEYS.customers);
  const products = useMasterList<MasterProduct>(MASTER_KEYS.products);
  const { feesMap: shipperProductFeesMap, save: saveShipperProductFees } = useShipperProductFees();

  const [telegramMap, setTelegramMap] = useState<TelegramShipperMap>({});
  const [loadingMap, setLoadingMap] = useState(false);

  // Modal cài nhanh giá ship cho từng Shipper (Khoán theo điểm hoặc Theo SL từng sản phẩm)
  const [pricingShipper, setPricingShipper] = useState<MasterShipper | null>(null);
  const [draftFeeType, setDraftFeeType] = useState<'fixed' | 'per_qty'>('fixed');
  const [draftUnitFee, setDraftUnitFee] = useState<string>('0');
  const [locSearch, setLocSearch] = useState('');
  const [locFeeEdits, setLocFeeEdits] = useState<Record<string, string>>({});
  const [bulkFeeInput, setBulkFeeInput] = useState('');
  const [prodSearch, setProdSearch] = useState('');
  const [prodFeeEdits, setProdFeeEdits] = useState<Record<string, string>>({});
  const [bulkProdFeeInput, setBulkProdFeeInput] = useState('');
  const [savingPricing, setSavingPricing] = useState(false);

  const loadTelegramShipperMap = useCallback(async () => {
    setLoadingMap(true);
    try {
      const data = await httpRequest<{ values?: Record<string, string> }>('/settings');
      const raw = data?.values?.[TELEGRAM_SHIPPER_MAP_KEY];
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          setTelegramMap(parsed);
          return;
        }
      }
      setTelegramMap({});
    } catch {
      // ignore
    } finally {
      setLoadingMap(false);
    }
  }, []);

  useEffect(() => {
    void loadTelegramShipperMap();
  }, [loadTelegramShipperMap]);

  const linkedByShipperId = useMemo(() => {
    const grouped = new Map<string, Array<{ tgUserId: string; entry: TelegramShipperMapEntry }>>();
    for (const [tgUserId, entry] of Object.entries(telegramMap)) {
      if (!entry || entry.shipperId == null) continue;
      const key = String(entry.shipperId);
      const arr = grouped.get(key) ?? [];
      arr.push({ tgUserId, entry });
      grouped.set(key, arr);
    }
    return grouped;
  }, [telegramMap]);

  const customerNameMap = useMemo(() => {
    const m = new Map<string, string>();
    customers.list.forEach((c) => m.set(String(c.id), c.name));
    return m;
  }, [customers.list]);

  const activeLocations = useMemo(
    () => locations.list.filter((l) => l.active !== false),
    [locations.list],
  );

  const activeProducts = useMemo(
    () => products.list.filter((p) => p.active !== false),
    [products.list],
  );

  const handleUnlinkTelegram = async (tgUserId: string, tgName: string) => {
    if (!window.confirm(`Gỡ liên kết Telegram "${tgName}" khỏi shipper này?`)) return;
    const next: TelegramShipperMap = { ...telegramMap };
    delete next[tgUserId];
    setTelegramMap(next);
    try {
      await httpRequest('/settings', {
        method: 'PUT',
        body: JSON.stringify({
          settings: [
            {
              settingKey: TELEGRAM_SHIPPER_MAP_KEY,
              settingValue: JSON.stringify(next),
            },
          ],
        }),
      });
      showNotify('success', `Đã gỡ liên kết Telegram "${tgName}".`);
    } catch (err: any) {
      showNotify('error', err?.message || 'Không lưu được cấu hình gỡ liên kết.');
      void loadTelegramShipperMap();
    }
  };

  const openPricingModal = (s: MasterShipper) => {
    setPricingShipper(s);
    setDraftFeeType(s.feeType === 'per_qty' ? 'per_qty' : 'fixed');
    setDraftUnitFee(String(s.unitFee ?? 0));
    setLocSearch('');
    setBulkFeeInput('');
    setProdSearch('');
    setBulkProdFeeInput('');

    const initLocEdits: Record<string, string> = {};
    activeLocations.forEach((loc) => {
      initLocEdits[loc.id] = String(loc.fixedShipFee ?? 0);
    });
    setLocFeeEdits(initLocEdits);

    const existingProdMap = shipperProductFeesMap[String(s.id)] ?? {};
    const initProdEdits: Record<string, string> = {};
    activeProducts.forEach((p) => {
      const saved = existingProdMap[String(p.id)];
      initProdEdits[String(p.id)] =
        saved !== undefined && saved !== null ? String(saved) : '';
    });
    setProdFeeEdits(initProdEdits);
  };

  const filteredModalLocations = useMemo(() => {
    const q = locSearch.trim().toLowerCase();
    if (!q) return activeLocations;
    return activeLocations.filter((l) => {
      const cust = customerNameMap.get(String(l.customerId)) ?? '';
      return `${l.name} ${l.address} ${cust}`.toLowerCase().includes(q);
    });
  }, [activeLocations, locSearch, customerNameMap]);

  const filteredModalProducts = useMemo(() => {
    const q = prodSearch.trim().toLowerCase();
    if (!q) return activeProducts;
    return activeProducts.filter((p) =>
      `${p.code} ${p.name} ${p.unit} ${p.packageSpec ?? ''}`.toLowerCase().includes(q),
    );
  }, [activeProducts, prodSearch]);

  const handleApplyBulkFee = () => {
    const val = Math.max(0, Number(bulkFeeInput) || 0);
    setLocFeeEdits((prev) => {
      const next = { ...prev };
      filteredModalLocations.forEach((l) => {
        next[l.id] = String(val);
      });
      return next;
    });
  };

  const handleApplyBulkProdFee = () => {
    const val = Math.max(0, Number(bulkProdFeeInput) || 0);
    setProdFeeEdits((prev) => {
      const next = { ...prev };
      filteredModalProducts.forEach((p) => {
        next[String(p.id)] = String(val);
      });
      return next;
    });
  };

  const handleSavePricing = async () => {
    if (!pricingShipper || savingPricing) return;
    setSavingPricing(true);
    try {
      const nextUnitFee = draftFeeType === 'per_qty' ? Math.max(0, Number(draftUnitFee) || 0) : 0;
      await shippers.upsert({
        ...pricingShipper,
        feeType: draftFeeType,
        unitFee: nextUnitFee,
      });

      if (draftFeeType === 'per_qty') {
        const nextShipperProdFees: Record<string, number> = {};
        let configuredCount = 0;
        for (const p of activeProducts) {
          const raw = (prodFeeEdits[String(p.id)] ?? '').trim();
          if (raw === '') continue;
          const num = Math.max(0, Math.round(Number(raw) || 0));
          nextShipperProdFees[String(p.id)] = num;
          if (num > 0) configuredCount += 1;
        }
        await saveShipperProductFees({
          ...shipperProductFeesMap,
          [String(pricingShipper.id)]: nextShipperProdFees,
        });
        showNotify(
          'success',
          `Đã lưu bảng giá ship theo sản phẩm (${configuredCount} sản phẩm có đơn giá) cho ${pricingShipper.name}.`,
        );
      } else {
        let updatedLocCount = 0;
        for (const loc of activeLocations) {
          const editedStr = locFeeEdits[loc.id];
          if (editedStr === undefined) continue;
          const nextFee = Math.max(0, Number(editedStr) || 0);
          if (nextFee !== (Number(loc.fixedShipFee) || 0)) {
            await locations.upsert({
              ...loc,
              fixedShipFee: nextFee,
            });
            updatedLocCount += 1;
          }
        }
        showNotify(
          'success',
          updatedLocCount > 0
            ? `Đã lưu cấu hình ship & cập nhật phí khoán cho ${updatedLocCount} địa điểm.`
            : `Đã lưu hình thức Khoán theo điểm cho ${pricingShipper.name}.`,
        );
      }
      setPricingShipper(null);
    } catch (err: any) {
      showNotify('error', err?.message || 'Lỗi khi lưu giá ship.');
    } finally {
      setSavingPricing(false);
    }
  };

  return (
    <>
      <MasterDataListPage<MasterShipper>
        title="ĐƠN VỊ SHIP & GIAO VẬN"
        icon={<CarOutlined />}
        entityLabel="đơn vị ship"
        createLabel="+ TẠO ĐƠN VỊ SHIP"
        rows={shippers.list}
        searchPlaceholder="Tìm nhanh theo mã, tên shipper, SĐT, phương tiện, nick Telegram..."
        searchText={(r) => {
          const linked = linkedByShipperId.get(String(r.id)) ?? [];
          const tgText = linked
            .map((x) => `${x.entry.telegramName} ${x.entry.telegramUsername ?? ''}`)
            .join(' ');
          return `${r.code} ${r.name} ${r.phone} ${r.vehicleType} ${r.note} ${tgText}`;
        }}
        extraHeaderActions={
          <button
            type="button"
            onClick={() => void loadTelegramShipperMap()}
            disabled={loadingMap}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition-colors cursor-pointer"
            title="Tải lại danh sách liên kết Telegram từ MySQL"
          >
            <ReloadOutlined spin={loadingMap} />
            <span>Đồng bộ Tele</span>
          </button>
        }
        columns={[
          {
            header: 'Mã Ship',
            render: (r) => <span className="font-mono font-extrabold text-slate-900">{r.code}</span>,
          },
          {
            header: 'Tên đơn vị / Shipper',
            render: (r) => (
              <div>
                <span className="font-bold text-slate-900 uppercase">{r.name}</span>
                {r.vehicleType && <span className="block text-[11px] text-slate-400">{r.vehicleType}</span>}
              </div>
            ),
          },
          {
            header: 'Telegram đã gắn',
            render: (r) => {
              const linked = linkedByShipperId.get(String(r.id)) ?? [];
              if (linked.length === 0) {
                return (
                  <span
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 text-slate-500 border border-slate-200"
                    title={`Nhắn /mapship ${r.name} trong nhóm Telegram Ship để liên kết`}
                  >
                    <SendOutlined className="text-[10px]" />
                    Chưa gắn • <code className="font-mono text-slate-700">/mapship {r.name.split(' ')[0]}</code>
                  </span>
                );
              }
              return (
                <div className="flex flex-wrap gap-1.5">
                  {linked.map(({ tgUserId, entry }) => (
                    <span
                      key={tgUserId}
                      className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-50 text-sky-800 border border-sky-200"
                    >
                      <SendOutlined className="text-[10px] text-sky-600" />
                      <span>{entry.telegramName}</span>
                      {entry.telegramUsername && (
                        <span className="text-[10px] font-normal text-sky-600">@{entry.telegramUsername}</span>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleUnlinkTelegram(tgUserId, entry.telegramName);
                        }}
                        className="ml-0.5 text-sky-500 hover:text-rose-600 cursor-pointer"
                        title="Gỡ liên kết tài khoản Telegram này"
                      >
                        <CloseOutlined className="text-[9px]" />
                      </button>
                    </span>
                  ))}
                </div>
              );
            },
          },
          {
            header: 'SĐT liên hệ',
            render: (r) => <span className="text-slate-700 font-medium">{r.phone || '—'}</span>,
          },
          {
            header: 'Hình thức & Giá ship',
            align: 'center',
            render: (r) => {
              const prodMap = shipperProductFeesMap[String(r.id)] ?? {};
              const pricedCount = Object.values(prodMap).filter((v) => Number(v) > 0).length;
              return (
                <div className="inline-flex items-center gap-1.5 flex-wrap justify-center">
                  {r.feeType === 'per_qty' ? (
                    <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      {pricedCount > 0
                        ? `Theo SP • ${pricedCount} món${(r.unitFee ?? 0) > 0 ? ` (MĐ: ${formatCurrencyVnd(r.unitFee ?? 0)})` : ''}`
                        : `Theo SL • ${formatCurrencyVnd(r.unitFee ?? 0)}/chai`}
                    </span>
                  ) : (
                    <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                      Khoán theo điểm
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openPricingModal(r);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 transition-colors cursor-pointer"
                    title="Cài đặt giá ship theo từng sản phẩm hoặc phí khoán theo từng điểm giao"
                  >
                    <DollarOutlined />
                    <span>Cài giá</span>
                  </button>
                </div>
              );
            },
          },
          {
            header: 'Phương tiện / Tuyến',
            render: (r) => <span className="text-slate-600">{r.vehicleType || '—'}</span>,
          },
          {
            header: 'Ghi chú',
            render: (r) => <span className="text-slate-500">{r.note || '—'}</span>,
          },
        ]}
        fields={[
          { key: 'code', label: 'Mã đơn vị ship', type: 'text', required: true, placeholder: 'VD: SHIP-01' },
          { key: 'name', label: 'Tên đơn vị / Shipper', type: 'text', required: true, placeholder: 'VD: A Lương / Xe xưởng 01...' },
          {
            key: 'feeType',
            label: 'Hình thức tính lương ship',
            type: 'radio',
            required: true,
            options: [
              { value: 'fixed', label: 'Khoán theo điểm (cố định/chuyến)' },
              { value: 'per_qty', label: 'Theo số lượng từng sản phẩm (VNĐ / 1 chai)' },
            ],
            helperText: (v) =>
              v.feeType === 'per_qty'
                ? 'Chỉ tính trên SL giao (không tính hàng trả). Bấm nút "Cài giá" trên bảng để set đơn giá cho từng sản phẩm.'
                : 'Khi gắn vào Điểm giao hàng sẽ cài đặt mức phí khoán cố định cho từng điểm.',
          },
          {
            key: 'unitFee',
            label: 'Giá ship mặc định / 1 chai (VNĐ — khi SP chưa set giá riêng)',
            type: 'number',
            placeholder: 'VD: 1000',
            visibleWhen: (v) => v.feeType === 'per_qty',
            helperText: 'Dùng làm đơn giá mặc định cho các sản phẩm chưa được cài đơn giá riêng trong nút "Cài giá".',
          },
          { key: 'phone', label: 'Số điện thoại', type: 'text', placeholder: 'VD: 091.223.3445' },
          { key: 'vehicleType', label: 'Phương tiện / Tuyến đường', type: 'text', placeholder: 'VD: Xe máy / Xe tải xưởng 1.5 tấn...' },
          { key: 'note', label: 'Ghi chú', type: 'textarea' },
        ]}
        toForm={(r) => ({
          code: r?.code ?? '',
          name: r?.name ?? '',
          feeType: r?.feeType === 'per_qty' ? 'per_qty' : 'fixed',
          unitFee: String(r?.unitFee ?? 0),
          phone: r?.phone ?? '',
          vehicleType: r?.vehicleType ?? '',
          note: r?.note ?? '',
        })}
        fromForm={(v, old) => ({
          id: old?.id ?? newId('ship'),
          code: v.code.trim().toUpperCase(),
          name: v.name.trim(),
          feeType: v.feeType === 'per_qty' ? 'per_qty' : 'fixed',
          unitFee: v.feeType === 'per_qty' ? Math.max(0, Number(v.unitFee) || 0) : 0,
          phone: v.phone.trim(),
          vehicleType: v.vehicleType.trim(),
          note: v.note.trim(),
          active: old?.active ?? true,
        })}
        onSave={shippers.upsert}
        onDelete={(r) => {
          shippers.upsert({ ...r, active: false });
          return null;
        }}
      />

      {/* MODAL CÀI NHANH GIÁ SHIP — PHÓNG TO RỘNG RÃI (KHOÁN TỪNG ĐIỂM HOẶC THEO TỪNG SẢN PHẨM) */}
      {pricingShipper && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-[1px] p-3 sm:p-5">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-[95vw] max-w-6xl h-[88vh] flex flex-col overflow-hidden">
            <div className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-base font-extrabold uppercase tracking-wide flex items-center gap-2">
                  <DollarOutlined className="text-amber-400" />
                  CÀI ĐẶT GIÁ SHIP — {pricingShipper.name}
                </h3>
                <p className="text-xs text-slate-300 mt-0.5">
                  Chọn cách tính tiền ship và thiết lập bảng giá ngay tại đây (chỉ tính trên số lượng giao, không tính hàng trả)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPricingShipper(null)}
                className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <CloseOutlined />
              </button>
            </div>

            <div className="p-5 flex-1 min-h-0 flex flex-col gap-4 overflow-hidden">
              {/* Chọn hình thức tính phí */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 shrink-0">
                <label
                  className={`flex items-start gap-3 p-3.5 rounded-xl border-2 cursor-pointer transition-colors ${
                    draftFeeType === 'fixed'
                      ? 'border-blue-500 bg-blue-50/70'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="radio"
                    name="ship_fee_type"
                    checked={draftFeeType === 'fixed'}
                    onChange={() => setDraftFeeType('fixed')}
                    className="mt-0.5 accent-blue-600"
                  />
                  <div>
                    <div className="text-sm font-extrabold text-slate-900">Khoán theo điểm giao</div>
                    <div className="text-xs text-slate-500">
                      Mỗi PXK tính theo phí cố định cài cho từng điểm giao hàng bên dưới.
                    </div>
                  </div>
                </label>

                <label
                  className={`flex items-start gap-3 p-3.5 rounded-xl border-2 cursor-pointer transition-colors ${
                    draftFeeType === 'per_qty'
                      ? 'border-emerald-500 bg-emerald-50/70'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="radio"
                    name="ship_fee_type"
                    checked={draftFeeType === 'per_qty'}
                    onChange={() => setDraftFeeType('per_qty')}
                    className="mt-0.5 accent-emerald-600"
                  />
                  <div>
                    <div className="text-sm font-extrabold text-slate-900">Theo số lượng sản phẩm (VNĐ/chai)</div>
                    <div className="text-xs text-slate-500">
                      Lương ship = ∑ (SL giao của từng SP × Giá ship SP đó). Không tính hàng trả.
                    </div>
                  </div>
                </label>
              </div>

              {draftFeeType === 'per_qty' ? (
                <div className="flex-1 min-h-0 flex flex-col gap-3">
                  {/* Thanh tìm kiếm + Giá mặc định + Điền nhanh hàng loạt */}
                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <input
                      type="text"
                      value={prodSearch}
                      onChange={(e) => setProdSearch(e.target.value)}
                      placeholder="Tìm sản phẩm theo mã, tên, dung tích (VD: 1000ml, 330ml, 250ml)..."
                      className="flex-1 min-w-[240px] px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-emerald-400"
                    />
                    <div className="flex items-center gap-1.5 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-1.5">
                      <span className="text-[11px] font-bold text-emerald-800 whitespace-nowrap">
                        Giá mặc định (SP để trống):
                      </span>
                      <input
                        type="number"
                        min={0}
                        step={100}
                        value={draftUnitFee}
                        onChange={(e) => setDraftUnitFee(e.target.value)}
                        placeholder="0"
                        className="w-24 px-2 py-1 rounded-lg border border-emerald-300 bg-white text-xs font-extrabold text-right text-slate-900"
                      />
                      <span className="text-[11px] text-emerald-700 font-semibold">đ</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={0}
                        step={100}
                        value={bulkProdFeeInput}
                        onChange={(e) => setBulkProdFeeInput(e.target.value)}
                        placeholder="Điền nhanh (VD: 1500)"
                        className="w-40 px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold"
                      />
                      <button
                        type="button"
                        onClick={handleApplyBulkProdFee}
                        className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                      >
                        Áp dụng ({filteredModalProducts.length} SP)
                      </button>
                    </div>
                  </div>

                  {/* Bảng toàn bộ sản phẩm */}
                  <div className="rounded-xl border border-slate-200 flex-1 min-h-0 overflow-y-auto">
                    <table className="min-w-full border-collapse text-xs">
                      <thead className="bg-slate-100 text-slate-700 font-extrabold uppercase text-[11px] sticky top-0 z-10 border-b border-slate-200">
                        <tr>
                          <th className="px-4 py-2.5 text-center w-12">STT</th>
                          <th className="px-4 py-2.5 text-left w-36">Mã SP</th>
                          <th className="px-4 py-2.5 text-left">Tên sản phẩm</th>
                          <th className="px-4 py-2.5 text-center w-36">ĐVT / Quy cách</th>
                          <th className="px-4 py-2.5 text-right w-48">Giá ship / 1 SP (VNĐ)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredModalProducts.map((prod, idx) => {
                          const rawVal = prodFeeEdits[String(prod.id)] ?? '';
                          const hasCustom = rawVal !== '' && Number(rawVal) > 0;
                          return (
                            <tr
                              key={prod.id}
                              className={`hover:bg-emerald-50/40 ${hasCustom ? 'bg-emerald-50/20' : ''}`}
                            >
                              <td className="px-4 py-2 text-center text-slate-400 font-semibold">
                                {idx + 1}
                              </td>
                              <td className="px-4 py-2 font-mono font-bold text-slate-600">
                                {prod.code}
                              </td>
                              <td className="px-4 py-2 font-bold text-slate-900">
                                {prod.name}
                              </td>
                              <td className="px-4 py-2 text-center text-slate-600">
                                <span>{prod.unit || 'Chai'}</span>
                                {prod.packageSpec && (
                                  <span className="ml-1.5 inline-flex px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-bold text-slate-600">
                                    {prod.packageSpec}
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-2 text-right">
                                <input
                                  type="number"
                                  min={0}
                                  step={100}
                                  value={rawVal}
                                  placeholder={
                                    Number(draftUnitFee) > 0
                                      ? `Mặc định (${Number(draftUnitFee).toLocaleString('vi-VN')})`
                                      : '0'
                                  }
                                  onChange={(e) =>
                                    setProdFeeEdits((prev) => ({
                                      ...prev,
                                      [String(prod.id)]: e.target.value,
                                    }))
                                  }
                                  className="w-36 px-3 py-1.5 text-right rounded-lg border border-slate-300 font-extrabold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-400"
                                />
                              </td>
                            </tr>
                          );
                        })}
                        {filteredModalProducts.length === 0 && (
                          <tr>
                            <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                              Không tìm thấy sản phẩm phù hợp.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <div className="flex-1 min-h-0 flex flex-col gap-3">
                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <input
                      type="text"
                      value={locSearch}
                      onChange={(e) => setLocSearch(e.target.value)}
                      placeholder="Tìm điểm giao hàng, địa chỉ hoặc khách hàng..."
                      className="flex-1 min-w-[240px] px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-400"
                    />
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={0}
                        step={1000}
                        value={bulkFeeInput}
                        onChange={(e) => setBulkFeeInput(e.target.value)}
                        placeholder="Điền nhanh (VD: 30000)"
                        className="w-44 px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold"
                      />
                      <button
                        type="button"
                        onClick={handleApplyBulkFee}
                        className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                      >
                        Áp dụng ({filteredModalLocations.length} điểm)
                      </button>
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 flex-1 min-h-0 overflow-y-auto">
                    <table className="min-w-full border-collapse text-xs">
                      <thead className="bg-slate-100 text-slate-700 font-extrabold uppercase text-[11px] sticky top-0 z-10 border-b border-slate-200">
                        <tr>
                          <th className="px-4 py-2.5 text-center w-12">STT</th>
                          <th className="px-4 py-2.5 text-left">Điểm giao hàng</th>
                          <th className="px-4 py-2.5 text-left w-64">Khách hàng</th>
                          <th className="px-4 py-2.5 text-right w-48">Phí khoán / chuyến (đ)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredModalLocations.map((loc, idx) => (
                          <tr key={loc.id} className="hover:bg-blue-50/30">
                            <td className="px-4 py-2 text-center text-slate-400 font-semibold">
                              {idx + 1}
                            </td>
                            <td className="px-4 py-2 font-semibold text-slate-800">
                              <div>{loc.name}</div>
                              {loc.address && (
                                <div className="text-[11px] text-slate-400 font-normal truncate max-w-[420px]">
                                  {loc.address}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-2 text-slate-600">
                              {customerNameMap.get(String(loc.customerId)) ?? '—'}
                            </td>
                            <td className="px-4 py-2 text-right">
                              <input
                                type="number"
                                min={0}
                                step={1000}
                                value={locFeeEdits[loc.id] ?? String(loc.fixedShipFee ?? 0)}
                                onChange={(e) =>
                                  setLocFeeEdits((prev) => ({
                                    ...prev,
                                    [loc.id]: e.target.value,
                                  }))
                                }
                                className="w-36 px-3 py-1.5 text-right rounded-lg border border-slate-300 font-extrabold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-400"
                              />
                            </td>
                          </tr>
                        ))}
                        {filteredModalLocations.length === 0 && (
                          <tr>
                            <td colSpan={4} className="px-4 py-8 text-center text-slate-400">
                              Không tìm thấy điểm giao hàng phù hợp.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            <div className="bg-slate-50 border-t border-slate-200 px-6 py-3.5 flex items-center justify-between gap-2.5 shrink-0">
              <div className="text-xs text-slate-500">
                {draftFeeType === 'per_qty'
                  ? `Đang hiển thị ${filteredModalProducts.length}/${activeProducts.length} sản phẩm`
                  : `Đang hiển thị ${filteredModalLocations.length}/${activeLocations.length} điểm giao hàng`}
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  disabled={savingPricing}
                  onClick={() => setPricingShipper(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  disabled={savingPricing}
                  onClick={() => void handleSavePricing()}
                  className="px-6 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-extrabold cursor-pointer shadow-xs"
                >
                  {savingPricing ? 'Đang lưu...' : 'Lưu giá ship'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
