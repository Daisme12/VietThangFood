import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CarOutlined, CloseOutlined, DollarOutlined, ReloadOutlined, SendOutlined } from '@ant-design/icons';
import { MasterDataListPage } from './MasterDataListPage';
import {
  MASTER_KEYS,
  MasterCustomer,
  MasterLocation,
  MasterShipper,
  newId,
  useMasterList,
} from '../../lib/masterDataStore';
import { formatCurrencyVnd } from '../../lib/formatters';
import { httpRequest } from '../../lib/httpClient';
import { showNotify } from '../../lib/notify';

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

  const [telegramMap, setTelegramMap] = useState<TelegramShipperMap>({});
  const [loadingMap, setLoadingMap] = useState(false);

  // Modal cài nhanh giá ship cho từng Shipper (Theo SL hoặc Khoán theo điểm)
  const [pricingShipper, setPricingShipper] = useState<MasterShipper | null>(null);
  const [draftFeeType, setDraftFeeType] = useState<'fixed' | 'per_qty'>('fixed');
  const [draftUnitFee, setDraftUnitFee] = useState<string>('0');
  const [locSearch, setLocSearch] = useState('');
  const [locFeeEdits, setLocFeeEdits] = useState<Record<string, string>>({});
  const [bulkFeeInput, setBulkFeeInput] = useState('');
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
    const initEdits: Record<string, string> = {};
    locations.list.forEach((loc) => {
      initEdits[loc.id] = String(loc.fixedShipFee ?? 0);
    });
    setLocFeeEdits(initEdits);
  };

  const activeLocations = useMemo(
    () => locations.list.filter((l) => l.active !== false),
    [locations.list],
  );

  const filteredModalLocations = useMemo(() => {
    const q = locSearch.trim().toLowerCase();
    if (!q) return activeLocations;
    return activeLocations.filter((l) => {
      const cust = customerNameMap.get(String(l.customerId)) ?? '';
      return `${l.name} ${l.address} ${cust}`.toLowerCase().includes(q);
    });
  }, [activeLocations, locSearch, customerNameMap]);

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

      let updatedLocCount = 0;
      if (draftFeeType === 'fixed') {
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
      }

      showNotify(
        'success',
        draftFeeType === 'per_qty'
          ? `Đã lưu giá ship ${formatCurrencyVnd(nextUnitFee)}/chai cho ${pricingShipper.name}.`
          : updatedLocCount > 0
            ? `Đã lưu cấu hình ship & cập nhật phí khoán cho ${updatedLocCount} địa điểm.`
            : `Đã lưu hình thức Khoán theo điểm cho ${pricingShipper.name}.`,
      );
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
            render: (r) => (
              <div className="inline-flex items-center gap-1.5 flex-wrap justify-center">
                {r.feeType === 'per_qty' ? (
                  <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    Theo SL • {formatCurrencyVnd(r.unitFee ?? 0)}/chai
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
                  title="Cài đặt giá ship theo chai hoặc phí khoán theo từng điểm giao"
                >
                  <DollarOutlined />
                  <span>Cài giá</span>
                </button>
              </div>
            ),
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
              { value: 'per_qty', label: 'Theo số lượng (VNĐ / 1 chai)' },
            ],
            helperText: (v) =>
              v.feeType === 'per_qty'
                ? 'Khi tạo PXK sẽ tự tính = Đơn giá/chai × Tổng SL giao (không trừ SL trả).'
                : 'Khi gắn vào Điểm giao hàng sẽ cài đặt mức phí khoán cố định cho từng điểm.',
          },
          {
            key: 'unitFee',
            label: 'Giá ship theo 1 chai (VNĐ)',
            type: 'number',
            placeholder: 'VD: 2000',
            visibleWhen: (v) => v.feeType === 'per_qty',
            helperText: 'Áp dụng cho toàn bộ đơn PXK mà anh ship này giao (nhân với tổng số lượng giao).',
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

      {/* MODAL CÀI NHANH GIÁ SHIP (THEO SL HOẶC KHOÁN TỪNG ĐIỂM) */}
      {pricingShipper && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-[1px] p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden">
            <div className="bg-slate-900 text-white px-5 py-3.5 flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-sm font-extrabold uppercase tracking-wide flex items-center gap-2">
                  <DollarOutlined className="text-amber-400" />
                  CÀI ĐẶT GIÁ SHIP — {pricingShipper.name}
                </h3>
                <p className="text-[11px] text-slate-300 mt-0.5">
                  Chọn cách tính tiền ship và thiết lập đơn giá ngay tại đây (tự áp dụng khi tạo PXK từ Web &amp; Telegram)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPricingShipper(null)}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <CloseOutlined />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {/* Chọn hình thức tính phí */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label
                  className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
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
                    <div className="text-xs font-extrabold text-slate-900">Khoán theo điểm giao</div>
                    <div className="text-[11px] text-slate-500">
                      Mỗi PXK tính theo phí cố định cài cho từng điểm giao hàng bên dưới.
                    </div>
                  </div>
                </label>

                <label
                  className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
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
                    <div className="text-xs font-extrabold text-slate-900">Theo số lượng giao (VNĐ/chai)</div>
                    <div className="text-[11px] text-slate-500">
                      Tiền ship = Đơn giá/chai × Tổng SL giao trên PXK (không trừ SL trả).
                    </div>
                  </div>
                </label>
              </div>

              {draftFeeType === 'per_qty' ? (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
                  <label className="block text-xs font-extrabold text-emerald-900 mb-1.5">
                    ĐƠN GIÁ SHIP / 1 CHAI (VNĐ)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={100}
                    value={draftUnitFee}
                    onChange={(e) => setDraftUnitFee(e.target.value)}
                    placeholder="VD: 1000"
                    className="w-full max-w-xs px-3.5 py-2 rounded-xl border border-emerald-300 bg-white text-sm font-extrabold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-400"
                  />
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={locSearch}
                      onChange={(e) => setLocSearch(e.target.value)}
                      placeholder="Tìm điểm giao hàng hoặc khách hàng..."
                      className="flex-1 min-w-[200px] px-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-blue-400"
                    />
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={0}
                        step={1000}
                        value={bulkFeeInput}
                        onChange={(e) => setBulkFeeInput(e.target.value)}
                        placeholder="Điền nhanh (VD: 30000)"
                        className="w-40 px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-bold"
                      />
                      <button
                        type="button"
                        onClick={handleApplyBulkFee}
                        className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold cursor-pointer"
                      >
                        Áp dụng ({filteredModalLocations.length})
                      </button>
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 max-h-[340px] overflow-y-auto">
                    <table className="min-w-full border-collapse text-xs">
                      <thead className="bg-slate-100 text-slate-700 font-extrabold uppercase text-[11px] sticky top-0 z-10 border-b border-slate-200">
                        <tr>
                          <th className="px-3 py-2 text-left">Điểm giao hàng</th>
                          <th className="px-3 py-2 text-left">Khách hàng</th>
                          <th className="px-3 py-2 text-right w-40">Phí khoán / chuyến (đ)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredModalLocations.map((loc) => (
                          <tr key={loc.id} className="hover:bg-slate-50">
                            <td className="px-3 py-2 font-semibold text-slate-800">
                              <div>{loc.name}</div>
                              {loc.address && (
                                <div className="text-[10px] text-slate-400 font-normal truncate max-w-[260px]">
                                  {loc.address}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2 text-slate-600">
                              {customerNameMap.get(String(loc.customerId)) ?? '—'}
                            </td>
                            <td className="px-3 py-2 text-right">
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
                                className="w-32 px-2.5 py-1 text-right rounded-lg border border-slate-300 font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-400"
                              />
                            </td>
                          </tr>
                        ))}
                        {filteredModalLocations.length === 0 && (
                          <tr>
                            <td colSpan={3} className="px-3 py-6 text-center text-slate-400">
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

            <div className="bg-slate-50 border-t border-slate-200 px-5 py-3 flex items-center justify-end gap-2.5 shrink-0">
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
                className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-extrabold cursor-pointer shadow-xs"
              >
                {savingPricing ? 'Đang lưu...' : 'Lưu giá ship'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
