import React from 'react';
import { SingleDatePicker } from '../../../../components/ui/DateRangePicker';
import { SharedApprovedOrderRecord } from '../../../../lib/kitchenProductionStore';

interface ClonePghModalProps {
  open: boolean;
  isRollingOver: boolean;
  sourceIso: string;
  targetIso: string;
  unfulfilledPghs: SharedApprovedOrderRecord[];
  selectedPghs: SharedApprovedOrderRecord[];
  excludedIds: Record<string, boolean>;
  qtyOverrides: Record<string, Record<string, number>>;
  isoToDisplayDate: (iso: string) => string;
  getItemQty: (orderId: string, itemId: string, fallbackQty: number) => number;
  onChangeSourceIso: (iso: string) => void;
  onChangeTargetIso: (iso: string) => void;
  onChangeExcludedIds: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  onChangeItemQty: (orderId: string, itemId: string, val: string) => void;
  onConfirm: () => void;
  onClose: () => void;
}

export const ClonePghModal: React.FC<ClonePghModalProps> = ({
  open,
  isRollingOver,
  sourceIso,
  targetIso,
  unfulfilledPghs,
  selectedPghs,
  excludedIds,
  qtyOverrides,
  isoToDisplayDate,
  getItemQty,
  onChangeSourceIso,
  onChangeTargetIso,
  onChangeExcludedIds,
  onChangeItemQty,
  onConfirm,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-[2px] p-4"
      onClick={() => !isRollingOver && onClose()}
    >
      <div
        className="w-[95vw] max-w-[1440px] max-h-[92vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#0b1329] text-white px-5 py-4 flex items-center justify-between gap-3 shrink-0">
          <div>
            <h3 className="text-sm sm:text-base font-black tracking-wide uppercase">
              CHUYỂN NGÀY PGH CHƯA CÓ PXK (GIỮ NGUYÊN MÃ ĐƠN)
            </h3>
            <p className="text-[11px] text-slate-300 mt-0.5">
              Chuyển trực tiếp ngày giao của các PGH chưa có PXK sang ngày mới — giữ nguyên mã đơn gốc (không sinh mã mới)
            </p>
          </div>
          <button
            type="button"
            disabled={isRollingOver}
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white text-sm font-bold flex items-center justify-center cursor-pointer"
          >
            ✕
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 bg-slate-50 rounded-xl border border-slate-200 p-3.5">
            <div className="space-y-1.5">
              <label className="block text-[11px] font-extrabold uppercase text-slate-700">
                Ngày chuyển (lấy PGH chưa có PXK)
              </label>
              <SingleDatePicker value={sourceIso} onChange={onChangeSourceIso} />
            </div>
            <div className="space-y-1.5">
              <label className="block text-[11px] font-extrabold uppercase text-slate-700">
                Chuyển sang ngày
              </label>
              <SingleDatePicker value={targetIso} onChange={onChangeTargetIso} />
            </div>
          </div>

          {sourceIso === targetIso && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700">
              ⚠️ Ngày chuyển và ngày copy sang không được trùng nhau. Vui lòng chọn ngày khác!
            </div>
          )}

          {unfulfilledPghs.length === 0 ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-6 text-center space-y-1.5">
              <div className="text-sm font-extrabold text-emerald-800">
                ✅ Không còn PGH chưa có PXK trong ngày {isoToDisplayDate(sourceIso)}!
              </div>
              <div className="text-xs text-emerald-700">
                Hãy chọn ngày chuyển khác nếu bạn muốn clone PGH của ngày khác.
              </div>
            </div>
          ) : (
            <>
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900">
                Tìm thấy <strong>{unfulfilledPghs.length} PGH</strong> ngày{' '}
                <strong>{isoToDisplayDate(sourceIso)}</strong> chưa tạo PXK. Khi xác nhận, hệ thống sẽ{' '}
                <strong>chuyển trực tiếp sang ngày {isoToDisplayDate(targetIso)}</strong> và{' '}
                <strong>giữ nguyên mã đơn cũ</strong> (phiếu giấy đã in vẫn quét PXK khớp bình thường).
              </div>

              <div className="rounded-xl border border-slate-200 overflow-x-auto">
                <table className="min-w-full border-collapse text-xs">
                  <thead className="bg-slate-100 text-slate-700 font-extrabold uppercase text-[11px] border-b border-slate-200 sticky top-0 z-10">
                    <tr>
                      <th className="px-2.5 py-2.5 text-center w-9">
                        <input
                          type="checkbox"
                          checked={
                            unfulfilledPghs.length > 0 &&
                            selectedPghs.length === unfulfilledPghs.length
                          }
                          onChange={(e) => {
                            if (e.target.checked) {
                              onChangeExcludedIds({});
                            } else {
                              const allEx: Record<string, boolean> = {};
                              unfulfilledPghs.forEach((p) => {
                                allEx[p.id] = true;
                              });
                              onChangeExcludedIds(allEx);
                            }
                          }}
                          className="cursor-pointer accent-amber-500"
                          title="Chọn / bỏ chọn tất cả"
                        />
                      </th>
                      <th className="px-3 py-2.5 text-center w-10">STT</th>
                      <th className="px-3 py-2.5 text-left whitespace-nowrap">Mã PGH</th>
                      <th className="px-3 py-2.5 text-left min-w-[200px]">Địa điểm giao hàng</th>
                      <th className="px-3 py-2.5 text-left min-w-[320px]">Chi tiết sản phẩm &amp; số lượng</th>
                      <th className="px-3 py-2.5 text-right whitespace-nowrap">Tổng SL</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {unfulfilledPghs.map((o, idx) => {
                      const isChecked = !excludedIds[o.id];
                      const totalQty = (o.items || []).reduce(
                        (s, it) =>
                          s +
                          Math.max(
                            0,
                            getItemQty(o.id, it.id, Number(it.quantity) || 0),
                          ),
                        0,
                      );
                      return (
                        <tr
                          key={o.id}
                          className={`hover:bg-slate-50/80 align-top ${!isChecked ? 'opacity-45 bg-slate-50' : ''}`}
                        >
                          <td className="px-2.5 py-2.5 text-center">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={(e) => {
                                onChangeExcludedIds((prev) => ({
                                  ...prev,
                                  [o.id]: !e.target.checked,
                                }));
                              }}
                              className="cursor-pointer accent-amber-500"
                            />
                          </td>
                          <td className="px-3 py-2.5 text-center text-slate-500 font-semibold">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-2.5 font-mono font-bold text-slate-900 whitespace-nowrap">
                            {o.code}
                          </td>
                          <td className="px-3 py-2.5 font-semibold text-slate-800">
                            <div>{o.locationName}</div>
                            <div className="text-[11px] text-slate-400 font-normal">
                              {o.customerName}
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex flex-wrap gap-1.5">
                              {(o.items || []).map((it, itemIdx) => {
                                const curQty = getItemQty(
                                  o.id,
                                  it.id,
                                  Number(it.quantity) || 0,
                                );
                                const isEdited =
                                  qtyOverrides[o.id]?.[it.id] !== undefined &&
                                  qtyOverrides[o.id]?.[it.id] !==
                                    (Number(it.quantity) || 0);
                                return (
                                  <span
                                    key={`${o.id}-${it.id || itemIdx}`}
                                    className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[11px] ${
                                      curQty <= 0
                                        ? 'bg-rose-50/60 border-rose-200 text-rose-400 line-through'
                                        : isEdited
                                          ? 'bg-amber-50 border-amber-300 text-slate-900'
                                          : 'bg-slate-50 border-slate-200 text-slate-700'
                                    }`}
                                  >
                                    <span className="font-medium">{it.name}</span>
                                    <span className="text-slate-400 font-bold">×</span>
                                    <input
                                      type="number"
                                      min={0}
                                      step="any"
                                      value={curQty}
                                      onFocus={(e) => e.currentTarget.select()}
                                      onChange={(e) =>
                                        onChangeItemQty(o.id, it.id, e.target.value)
                                      }
                                      title="Sửa nhanh số lượng trước khi clone (nhập 0 để bỏ món này)"
                                      className="w-14 px-1.5 py-0.5 text-right text-xs font-black text-blue-700 bg-white border border-slate-300 rounded-md focus:border-blue-600 focus:outline-none"
                                    />
                                  </span>
                                );
                              })}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-extrabold text-slate-900 whitespace-nowrap">
                            {totalQty.toLocaleString('vi-VN')}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="bg-slate-900 text-white font-extrabold text-xs">
                    <tr>
                      <td colSpan={5} className="px-3 py-2.5 text-right uppercase">
                        TỔNG CỘNG ({selectedPghs.length}/{unfulfilledPghs.length} PGH ĐÃ CHỌN):
                      </td>
                      <td className="px-3 py-2.5 text-right font-black text-amber-300 whitespace-nowrap">
                        {selectedPghs
                          .reduce(
                            (sum, o) =>
                              sum +
                              (o.items || []).reduce(
                                (s, it) =>
                                  s +
                                  Math.max(
                                    0,
                                    getItemQty(o.id, it.id, Number(it.quantity) || 0),
                                  ),
                                0,
                              ),
                            0,
                          )
                          .toLocaleString('vi-VN')}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </>
          )}
        </div>

        <div className="bg-slate-50 border-t border-slate-200 px-5 py-3 flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            disabled={isRollingOver}
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
          >
            Đóng
          </button>
          {unfulfilledPghs.length > 0 && (
            <button
              type="button"
              disabled={
                isRollingOver ||
                sourceIso === targetIso ||
                selectedPghs.length === 0
              }
              onClick={onConfirm}
              className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 text-xs font-extrabold cursor-pointer shadow-xs"
            >
              {isRollingOver
                ? 'Đang chuyển ngày...'
                : `Xác nhận chuyển ngày (${selectedPghs.length} PGH)`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
