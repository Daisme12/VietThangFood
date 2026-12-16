import React from 'react';
import { CloseOutlined, DollarOutlined } from '@ant-design/icons';
import { DateRangePicker } from '../../../../components/ui/DateRangePicker';
import { formatSpaceNumber as fmtSpace } from '../../../../lib/formatters';
import { DebtReceiptModalDefaults } from '../DebtReceiptModal';
import { CustomerLocationBreakdown, UnpaidCustomerSummary } from './types';

interface CustomerLocationDebtModalProps {
  customer: UnpaidCustomerSummary | null;
  breakdown: CustomerLocationBreakdown | null;
  selectedMonthKey: string;
  detailFromDate: string;
  detailToDate: string;
  getMonthBounds: (monthKey: string) => { startIso: string; endIso: string };
  onChangeFromDate: (iso: string) => void;
  onChangeToDate: (iso: string) => void;
  onCollect: (defaults: DebtReceiptModalDefaults) => void;
  onClose: () => void;
}

export const CustomerLocationDebtModal: React.FC<CustomerLocationDebtModalProps> = ({
  customer,
  breakdown,
  selectedMonthKey,
  detailFromDate,
  detailToDate,
  getMonthBounds,
  onChangeFromDate,
  onChangeToDate,
  onCollect,
  onClose,
}) => {
  if (!customer || !breakdown) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-[2px] p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-6xl min-h-[72vh] max-h-[92vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#0b1329] text-white px-6 py-4 flex items-center justify-between gap-3 shrink-0">
          <div>
            <h3 className="text-base sm:text-lg font-black tracking-wide uppercase">
              CÔNG NỢ TỪNG ĐIỂM: {customer.customerName}
            </h3>
            <p className="text-xs sm:text-sm text-slate-300 mt-0.5">
              Dư nợ gốc: <strong>{fmtSpace(customer.baseDebt)} đ</strong> • Còn nợ hiện tại:{' '}
              <strong className={customer.totalUnpaid <= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                {customer.totalUnpaid <= 0
                  ? '0 đ (Hết nợ)'
                  : `${fmtSpace(customer.totalUnpaid)} đ`}
              </strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center transition cursor-pointer"
          >
            <CloseOutlined />
          </button>
        </div>

        {/* Bộ lọc thời gian chuẩn DateRangePicker giống các trang khác */}
        <div className="px-6 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-extrabold text-slate-700">Lọc thời gian:</span>
            <div className="w-[295px]">
              <DateRangePicker
                value={{
                  from: detailFromDate
                    ? new Date(`${detailFromDate}T00:00:00`)
                    : undefined,
                  to: detailToDate
                    ? new Date(`${detailToDate}T00:00:00`)
                    : undefined,
                }}
                onChange={(range) => {
                  const fmt = (d?: Date) =>
                    d
                      ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
                      : '';
                  onChangeFromDate(fmt(range.from));
                  onChangeToDate(fmt(range.to));
                }}
                placeholder={['Từ ngày', 'Đến ngày']}
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const b = getMonthBounds(selectedMonthKey);
                onChangeFromDate(b.startIso);
                onChangeToDate(b.endIso);
              }}
              className="h-9 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 px-3.5 text-xs font-bold text-slate-700 transition cursor-pointer"
            >
              Tháng {selectedMonthKey.split('-')[1]}/{selectedMonthKey.split('-')[0]}
            </button>
            <button
              type="button"
              onClick={() => {
                const [y, m] = selectedMonthKey.split('-').map(Number);
                const prevY = m === 1 ? y - 1 : y;
                const prevM = m === 1 ? 12 : m - 1;
                const b = getMonthBounds(`${prevY}-${String(prevM).padStart(2, '0')}`);
                onChangeFromDate(b.startIso);
                onChangeToDate(b.endIso);
              }}
              className="h-9 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 px-3.5 text-xs font-bold text-slate-700 transition cursor-pointer"
            >
              Tháng trước
            </button>
            <button
              type="button"
              onClick={() => {
                onChangeFromDate('');
                onChangeToDate('');
              }}
              className="h-9 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 px-3.5 text-xs font-bold text-slate-700 transition cursor-pointer"
            >
              Tất cả thời gian
            </button>
          </div>
        </div>

        <div className="overflow-y-auto flex-1">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs sm:text-[13px]">
            <thead className="bg-slate-100 text-slate-700 font-extrabold uppercase text-[11px] sticky top-0 z-10">
              <tr>
                <th className="px-5 py-3">Địa Điểm Giao Hàng</th>
                <th className="px-4 py-3 text-center w-24">Số PXK</th>
                <th className="px-4 py-3 text-right w-40">Phát Sinh Kỳ</th>
                <th className="px-4 py-3 text-right w-40 text-emerald-700">Thu Riêng Điểm</th>
                <th className="px-4 py-3 text-right w-40 text-rose-700">Còn Lại Kỳ</th>
                <th className="px-4 py-3 text-center w-40">Thao Tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {breakdown.rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-slate-400">
                    Không có dữ liệu phát sinh trong khoảng thời gian đã chọn.
                  </td>
                </tr>
              ) : (
                breakdown.rows.map((loc) => {
                  const locRemain = loc.totalBilled - loc.locationReceipts;
                  return (
                    <tr key={loc.locationName} className="hover:bg-slate-50">
                      <td className="px-5 py-3.5 font-bold text-slate-900">
                        {loc.locationName}
                      </td>
                      <td className="px-4 py-3.5 text-center font-semibold text-slate-600">
                        {loc.orderCount}
                      </td>
                      <td className="px-4 py-3.5 text-right font-bold text-slate-900 tabular-nums">
                        {fmtSpace(loc.totalBilled)} đ
                      </td>
                      <td className="px-4 py-3.5 text-right font-bold text-emerald-700 tabular-nums">
                        {fmtSpace(loc.locationReceipts)} đ
                      </td>
                      <td className="px-4 py-3.5 text-right font-black tabular-nums">
                        <span
                          className={`inline-block rounded-lg px-2.5 py-1 ${
                            locRemain <= 0
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          {fmtSpace(Math.max(0, locRemain))} đ
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-center">
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onCollect({
                              customerId: customer.customerId,
                              locationId: loc.locationId,
                              periodFrom: detailFromDate,
                              periodTo: detailToDate,
                              suggestedAmount: Math.max(0, locRemain),
                            });
                          }}
                          className="inline-flex items-center gap-1.5 whitespace-nowrap h-8 rounded-lg bg-blue-600 hover:bg-blue-700 px-3.5 text-xs font-extrabold text-white shadow-2xs transition cursor-pointer"
                        >
                          <DollarOutlined />
                          <span>Thu điểm này</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="px-6 py-4 bg-slate-100 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
          <div className="text-slate-600 font-semibold">
            Tổng phát sinh kỳ lọc:{' '}
            <strong className="text-slate-900">
              {fmtSpace(breakdown.totalBilledInRange)} đ
            </strong>
            {breakdown.generalReceiptsInRange > 0 && (
              <span className="ml-2 text-emerald-700">
                • Phiếu thu chung KH trong kỳ:{' '}
                <strong>{fmtSpace(breakdown.generalReceiptsInRange)} đ</strong>
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              onClose();
              onCollect({
                customerId: customer.customerId,
                periodFrom: detailFromDate,
                periodTo: detailToDate,
                suggestedAmount: Math.max(
                  0,
                  breakdown.totalBilledInRange - breakdown.totalReceiptsInRange,
                ),
              });
            }}
            className="inline-flex items-center gap-1.5 h-9 rounded-xl bg-blue-600 hover:bg-blue-700 px-4 text-xs font-extrabold text-white shadow-xs transition cursor-pointer"
          >
            <DollarOutlined />
            <span>Thu nợ chung cả khách hàng</span>
          </button>
        </div>
      </div>
    </div>
  );
};
