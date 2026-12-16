import React, { useEffect, useMemo, useState } from 'react';
import {
  CarOutlined,
  CloseOutlined,
  CalendarOutlined,
  UnorderedListOutlined,
  DownOutlined,
  RightOutlined,
} from '@ant-design/icons';
import {
  formatSpaceNumber as fmtSpace,
  parseOrderDate,
} from '../../../../lib/formatters';
import { ShipperSalaryGroup, ShipperTripDetail } from './types';

interface ShipperSalaryDetailModalProps {
  shipperDetail: ShipperSalaryGroup | null;
  monthDisplayLabel: string;
  editingTripFees: Record<string, string>;
  savingTripId: string | null;
  setEditingTripFees: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  onSaveTripShippingFee: (trip: ShipperTripDetail) => Promise<void> | void;
  onClose: () => void;
}

interface DailyShipGroup {
  dateStr: string;
  timestamp: number;
  tripCount: number;
  totalQty: number;
  totalAmount: number;
  trips: ShipperTripDetail[];
}

export const ShipperSalaryDetailModal: React.FC<ShipperSalaryDetailModalProps> = ({
  shipperDetail,
  monthDisplayLabel,
  editingTripFees,
  savingTripId,
  setEditingTripFees,
  onSaveTripShippingFee,
  onClose,
}) => {
  // Mặc định mở ở chế độ Tổng theo ngày, có nút chuyển sang Chi tiết ngay trên header
  const [viewMode, setViewMode] = useState<'daily' | 'detail'>('daily');
  const [expandedDates, setExpandedDates] = useState<Record<string, boolean>>({});

  // Reset về chế độ mặc định "Tổng theo ngày" mỗi khi mở shipper khác
  useEffect(() => {
    if (shipperDetail) {
      setViewMode('daily');
      setExpandedDates({});
    }
  }, [shipperDetail?.key]);

  const dailyGroups: DailyShipGroup[] = useMemo(() => {
    if (!shipperDetail) return [];
    const map = new Map<string, DailyShipGroup>();

    shipperDetail.trips.forEach((t) => {
      const key = t.dateStr || '—';
      const existing = map.get(key);
      if (existing) {
        existing.tripCount += 1;
        existing.totalQty += t.deliveredQty;
        existing.totalAmount += t.amount;
        existing.trips.push(t);
      } else {
        const d = parseOrderDate(key);
        map.set(key, {
          dateStr: key,
          timestamp: d ? d.getTime() : 0,
          tripCount: 1,
          totalQty: t.deliveredQty,
          totalAmount: t.amount,
          trips: [t],
        });
      }
    });

    return Array.from(map.values()).sort((a, b) => b.timestamp - a.timestamp);
  }, [shipperDetail]);

  if (!shipperDetail) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-[2px] p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[88vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Popup + Nút chuyển đổi Tổng theo ngày / Chi tiết */}
        <div className="bg-[#0b1329] text-white px-5 py-4 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center shrink-0">
              <CarOutlined className="text-lg" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black tracking-wide truncate">
                {viewMode === 'daily' ? 'TỔNG LƯƠNG SHIP THEO NGÀY' : 'CHI TIẾT LƯƠNG SHIP'}:{' '}
                {shipperDetail.shipperName.toUpperCase()}
              </h3>
              <p className="text-[11px] text-slate-300">
                {monthDisplayLabel} •{' '}
                {shipperDetail.feeType === 'per_qty'
                  ? `Tính theo số lượng giao (${fmtSpace(shipperDetail.unitFee)} đ/chai)`
                  : 'Tính khoán cố định theo từng điểm giao hàng'}{' '}
                • {dailyGroups.length} ngày • {shipperDetail.tripCount} chuyến •{' '}
                {fmtSpace(shipperDetail.totalQty)} chai
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="inline-flex items-center rounded-xl bg-white/10 p-1 border border-white/15 text-xs font-extrabold">
              <button
                type="button"
                onClick={() => setViewMode('daily')}
                className={`px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 transition cursor-pointer ${
                  viewMode === 'daily'
                    ? 'bg-emerald-500 text-white shadow-xs'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <CalendarOutlined />
                <span>Tổng theo ngày</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('detail')}
                className={`px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 transition cursor-pointer ${
                  viewMode === 'detail'
                    ? 'bg-emerald-500 text-white shadow-xs'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <UnorderedListOutlined />
                <span>Chi tiết</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
              title="Đóng"
            >
              <CloseOutlined />
            </button>
          </div>
        </div>

        {/* Nội dung Popup */}
        <div className="flex-1 overflow-y-auto">
          {viewMode === 'daily' ? (
            <table className="min-w-full border-collapse text-xs">
              <thead className="bg-slate-100 text-slate-700 font-extrabold uppercase text-[11px] sticky top-0 z-10 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-3 text-center w-12">STT</th>
                  <th className="px-4 py-3 text-left">Ngày giao hàng</th>
                  <th className="px-4 py-3 text-center">Số chuyến (PXK)</th>
                  <th className="px-4 py-3 text-right">Tổng SL giao</th>
                  <th className="px-5 py-3 text-right">Tổng tiền ship trong ngày</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {dailyGroups.map((day, idx) => {
                  const isOpen = !!expandedDates[day.dateStr];
                  return (
                    <React.Fragment key={day.dateStr}>
                      <tr
                        onClick={() =>
                          setExpandedDates((prev) => ({
                            ...prev,
                            [day.dateStr]: !prev[day.dateStr],
                          }))
                        }
                        title="Bấm để xem nhanh các chuyến trong ngày này"
                        className="hover:bg-emerald-50/40 transition cursor-pointer"
                      >
                        <td className="px-3 py-3 text-center text-slate-500 font-semibold">
                          {idx + 1}
                        </td>
                        <td className="px-4 py-3 font-extrabold text-slate-900 whitespace-nowrap">
                          <span className="inline-flex items-center gap-2">
                            <span className="text-[10px] text-slate-400">
                              {isOpen ? <DownOutlined /> : <RightOutlined />}
                            </span>
                            <span>{day.dateStr}</span>
                          </span>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 font-bold text-[11px]">
                            {day.tripCount} chuyến
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-slate-900 whitespace-nowrap">
                          {fmtSpace(day.totalQty)} chai
                        </td>
                        <td className="px-5 py-3 text-right font-black text-emerald-700 text-sm whitespace-nowrap">
                          {fmtSpace(Math.round(day.totalAmount))} đ
                        </td>
                      </tr>

                      {isOpen && (
                        <tr className="bg-slate-50/80">
                          <td colSpan={5} className="px-6 py-2.5">
                            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                              <table className="min-w-full text-[11.5px] divide-y divide-slate-100">
                                <thead className="bg-slate-50 text-slate-500 font-bold uppercase text-[10px]">
                                  <tr>
                                    <th className="px-3 py-1.5 text-left">Mã PXK</th>
                                    <th className="px-3 py-1.5 text-left">Điểm giao hàng</th>
                                    <th className="px-3 py-1.5 text-right">SL giao</th>
                                    <th className="px-3 py-1.5 text-right">Tiền ship</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {day.trips.map((t, tIdx) => (
                                    <tr key={`${t.id}-${tIdx}`}>
                                      <td className="px-3 py-1.5 font-mono font-bold text-emerald-700 whitespace-nowrap">
                                        {t.code}
                                      </td>
                                      <td className="px-3 py-1.5 font-semibold text-slate-800">
                                        {t.locationName}
                                      </td>
                                      <td className="px-3 py-1.5 text-right font-bold text-slate-700 whitespace-nowrap">
                                        {fmtSpace(t.deliveredQty)}
                                      </td>
                                      <td className="px-3 py-1.5 text-right font-bold text-emerald-700 whitespace-nowrap">
                                        {fmtSpace(Math.round(t.amount))} đ
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
              <tfoot className="bg-slate-900 text-white font-extrabold text-xs sticky bottom-0">
                <tr>
                  <td colSpan={2} className="px-4 py-3 text-right uppercase">
                    TỔNG LƯƠNG SHIP ({dailyGroups.length} NGÀY):
                  </td>
                  <td className="px-4 py-3 text-center font-black">
                    {shipperDetail.tripCount} chuyến
                  </td>
                  <td className="px-4 py-3 text-right font-black">
                    {fmtSpace(shipperDetail.totalQty)} chai
                  </td>
                  <td className="px-5 py-3 text-right text-sm font-black text-emerald-300 whitespace-nowrap">
                    {fmtSpace(shipperDetail.totalSalary)} đ
                  </td>
                </tr>
              </tfoot>
            </table>
          ) : (
            <>
              {/* Bảng tổng hợp theo từng sản phẩm trong tháng (khi Shipper tính theo SL sản phẩm) */}
              {shipperDetail.feeType === 'per_qty' &&
                shipperDetail.productBreakdown.length > 0 && (
                  <div className="p-4 border-b border-slate-200 bg-emerald-50/30">
                    <div className="text-xs font-extrabold text-emerald-900 uppercase mb-2 flex items-center justify-between">
                      <span>
                        Tổng hợp theo từng sản phẩm đã giao ({shipperDetail.productBreakdown.length} món — chỉ tính SL giao)
                      </span>
                      <span className="text-emerald-700 font-black">
                        Tổng theo bảng giá SP:{' '}
                        {fmtSpace(
                          shipperDetail.productBreakdown.reduce(
                            (s, p) => s + p.totalAmount,
                            0,
                          ),
                        )}{' '}
                        đ
                      </span>
                    </div>
                    <div className="rounded-xl border border-emerald-200 bg-white overflow-hidden">
                      <table className="min-w-full border-collapse text-xs">
                        <thead className="bg-emerald-50 text-emerald-900 font-extrabold uppercase text-[11px] border-b border-emerald-200">
                          <tr>
                            <th className="px-3 py-2 text-center w-10">STT</th>
                            <th className="px-3 py-2 text-left">Sản phẩm</th>
                            <th className="px-3 py-2 text-right">Tổng SL giao</th>
                            <th className="px-3 py-2 text-right">Đơn giá ship / SP</th>
                            <th className="px-4 py-2 text-right">Thành tiền ship</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {shipperDetail.productBreakdown.map((p, idx) => (
                            <tr key={p.key} className="hover:bg-emerald-50/40">
                              <td className="px-3 py-1.5 text-center text-slate-400 font-semibold">
                                {idx + 1}
                              </td>
                              <td className="px-3 py-1.5 font-bold text-slate-800">
                                {p.productName}
                                {p.sku && (
                                  <span className="ml-1.5 font-mono text-[10px] font-normal text-slate-400">
                                    ({p.sku})
                                  </span>
                                )}
                              </td>
                              <td className="px-3 py-1.5 text-right font-bold text-slate-900">
                                {fmtSpace(p.totalQty)} {p.unit}
                              </td>
                              <td className="px-3 py-1.5 text-right text-slate-600 font-semibold">
                                {fmtSpace(p.unitFee)} đ
                              </td>
                              <td className="px-4 py-1.5 text-right font-black text-emerald-700">
                                {fmtSpace(p.totalAmount)} đ
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

              <table className="min-w-full border-collapse text-xs">
                <thead className="bg-slate-100 text-slate-700 font-extrabold uppercase text-[11px] sticky top-0 z-10 border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2.5 text-center w-12">STT</th>
                    <th className="px-3 py-2.5 text-center">Ngày</th>
                    <th className="px-3 py-2.5 text-left">Mã PXK</th>
                    <th className="px-3 py-2.5 text-left">Điểm giao hàng</th>
                    <th className="px-3 py-2.5 text-right">SL giao</th>
                    <th className="px-3 py-2.5 text-right">Đơn giá / Loại</th>
                    <th className="px-4 py-2.5 text-right">Thành tiền</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {shipperDetail.trips.map((t, idx) => (
                    <tr key={`${t.id}-${idx}`} className="hover:bg-slate-50/80">
                      <td className="px-3 py-2.5 text-center text-slate-500 font-semibold">
                        {idx + 1}
                      </td>
                      <td className="px-3 py-2.5 text-center font-bold text-slate-800 whitespace-nowrap">
                        {t.dateStr}
                      </td>
                      <td className="px-3 py-2.5 font-mono font-bold text-emerald-700 whitespace-nowrap">
                        {t.code}
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-slate-800">
                        {t.locationName}
                      </td>
                      <td className="px-3 py-2.5 text-right font-bold text-slate-900">
                        {fmtSpace(t.deliveredQty)}
                      </td>
                      <td className="px-3 py-2.5 text-right text-slate-600 whitespace-nowrap">
                        {t.feeType === 'per_qty'
                          ? `${fmtSpace(t.unitRate)} đ/chai`
                          : 'Khoán điểm'}
                      </td>
                      <td className="px-4 py-2 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end relative">
                          <input
                            type="text"
                            inputMode="numeric"
                            disabled={savingTripId === t.id}
                            value={
                              editingTripFees[t.id] !== undefined
                                ? editingTripFees[t.id]
                                : fmtSpace(Math.round(t.amount))
                            }
                            onFocus={(e) => {
                              setEditingTripFees((prev) => ({
                                ...prev,
                                [t.id]: String(Math.round(t.amount)),
                              }));
                              e.currentTarget.select();
                            }}
                            onChange={(e) => {
                              const digits = e.target.value.replace(/[^\d]/g, '');
                              setEditingTripFees((prev) => ({
                                ...prev,
                                [t.id]: digits ? fmtSpace(Number(digits)) : '',
                              }));
                            }}
                            onBlur={() => void onSaveTripShippingFee(t)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.currentTarget.blur();
                              } else if (e.key === 'Escape') {
                                setEditingTripFees((prev) => {
                                  const next = { ...prev };
                                  delete next[t.id];
                                  return next;
                                });
                                e.currentTarget.blur();
                              }
                            }}
                            title="Bấm vào để sửa phí ship chuyến này (Enter hoặc bấm ra ngoài để lưu)"
                            className={`w-28 px-2.5 py-1 pr-6 text-right text-xs font-black rounded-lg border transition outline-none ${
                              savingTripId === t.id
                                ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-wait'
                                : 'bg-white border-slate-200 text-emerald-700 hover:border-emerald-400 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100'
                            }`}
                          />
                          <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400 pointer-events-none">
                            đ
                          </span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-slate-900 text-white font-extrabold text-xs sticky bottom-0">
                  <tr>
                    <td colSpan={4} className="px-4 py-3 text-right uppercase">
                      TỔNG LƯƠNG SHIP ({shipperDetail.tripCount} CHUYẾN):
                    </td>
                    <td className="px-3 py-3 text-right font-black">
                      {fmtSpace(shipperDetail.totalQty)}
                    </td>
                    <td />
                    <td className="px-4 py-3 text-right text-sm font-black text-emerald-300 whitespace-nowrap">
                      {fmtSpace(shipperDetail.totalSalary)} đ
                    </td>
                  </tr>
                </tfoot>
              </table>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
