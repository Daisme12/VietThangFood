import React from 'react';
import { CloseOutlined } from '@ant-design/icons';
import {
  formatIsoToVn,
  formatSpaceNumber as fmtSpace,
} from '../../../../lib/formatters';
import { SharedApprovedOrderRecord } from '../../../../lib/kitchenProductionStore';
import { DebtReceiptRecord } from '../DebtReceiptModal';
import { CustomerRevenueGroup } from './types';

interface RevenueSummaryQuickModalProps {
  activeTab: 'total' | 'paid' | 'unpaid' | null;
  onChangeTab: (tab: 'total' | 'paid' | 'unpaid' | null) => void;
  dateRangeText: string;
  filterCustomer: string;
  filterRegionName?: string;
  filterLocation: string;
  filteredOrdersCount: number;
  customerGroups: CustomerRevenueGroup[];
  filteredReceipts: DebtReceiptRecord[];
  overallTotals: {
    totalRevenue: number;
    paidRevenue: number;
    unpaidRevenue: number;
    priorDebtPaidExtra: number;
  };
  resolveCustomerName: (custId?: number | null, custName?: string | null) => string;
  onTogglePayOrders: (
    orders: SharedApprovedOrderRecord[],
    targetLabel: string,
    overrideRemainingAmount?: number,
    overrideCustomerName?: string,
  ) => void;
}

export const RevenueSummaryQuickModal: React.FC<RevenueSummaryQuickModalProps> = ({
  activeTab,
  onChangeTab,
  dateRangeText,
  filterCustomer,
  filterRegionName,
  filterLocation,
  filteredOrdersCount,
  customerGroups,
  filteredReceipts,
  overallTotals,
  resolveCustomerName,
  onTogglePayOrders,
}) => {
  if (!activeTab) return null;

  const billedCustomers = customerGroups
    .filter((c) => c.orders.length > 0)
    .sort((a, b) => b.totalAfterVat - a.totalAfterVat);

  const unpaidCustomers = customerGroups
    .filter((c) => c.unpaidAmount > 0)
    .sort((a, b) => b.unpaidAmount - a.unpaidAmount);

  const sortedReceipts = [...filteredReceipts].sort((a, b) => {
    const da = (a.receiptDate || '').slice(0, 10);
    const db = (b.receiptDate || '').slice(0, 10);
    if (da !== db) return db.localeCompare(da);
    return Number(b.id || 0) - Number(a.id || 0);
  });

  const legacyPaidCustomers = customerGroups.filter(
    (c) => c.receiptCount === 0 && c.paidAmount > 0,
  );

  const totalBeforeVatSum = billedCustomers.reduce((s, c) => s + c.totalBeforeVat, 0);
  const totalVatSum = billedCustomers.reduce((s, c) => s + c.totalVat, 0);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-5"
      onClick={() => onChangeTab(null)}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-5xl max-h-[86vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#0f172a] text-white px-5 py-3.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-extrabold uppercase tracking-wide">
              {activeTab === 'total'
                ? 'CHI TIẾT TỔNG DOANH THU'
                : activeTab === 'paid'
                  ? 'CHI TIẾT ĐÃ THU TRONG KỲ'
                  : 'CHI TIẾT CHƯA THU TRONG KỲ'}
            </div>
            <div className="text-[11px] text-slate-300 mt-0.5">
              {dateRangeText}
              {filterCustomer ? ` • KH: ${filterCustomer}` : ''}
              {filterRegionName ? ` • Khu vực: ${filterRegionName}` : ''}
              {filterLocation ? ` • Điểm: ${filterLocation}` : ''}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onChangeTab(null)}
            className="w-8 h-8 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer transition shrink-0"
            title="Đóng (ESC)"
          >
            <CloseOutlined />
          </button>
        </div>

        <div className="px-5 pt-3 pb-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onChangeTab('total')}
            className={`px-3.5 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer border ${
              activeTab === 'total'
                ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            TỔNG DOANH THU: {fmtSpace(overallTotals.totalRevenue)} đ
          </button>
          <button
            type="button"
            onClick={() => onChangeTab('paid')}
            className={`px-3.5 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer border ${
              activeTab === 'paid'
                ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                : 'bg-emerald-50/70 text-emerald-800 border-emerald-200 hover:bg-emerald-100/70'
            }`}
          >
            ĐÃ THU: {fmtSpace(overallTotals.paidRevenue)} đ ({sortedReceipts.length} phiếu)
          </button>
          <button
            type="button"
            onClick={() => onChangeTab('unpaid')}
            className={`px-3.5 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer border ${
              activeTab === 'unpaid'
                ? 'bg-amber-600 text-white border-amber-600 shadow-2xs'
                : 'bg-amber-50/80 text-amber-900 border-amber-200 hover:bg-amber-100/70'
            }`}
          >
            CHƯA THU: {fmtSpace(overallTotals.unpaidRevenue)} đ ({unpaidCustomers.length} KH)
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-4">
          {activeTab === 'total' && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">
                  <div className="text-[10px] font-bold uppercase text-slate-500">Số phiếu PXK</div>
                  <div className="text-sm font-black text-slate-900">{filteredOrdersCount} phiếu</div>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">
                  <div className="text-[10px] font-bold uppercase text-slate-500">Trước VAT</div>
                  <div className="text-sm font-black text-slate-900">{fmtSpace(totalBeforeVatSum)} đ</div>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">
                  <div className="text-[10px] font-bold uppercase text-slate-500">Thuế VAT</div>
                  <div className="text-sm font-black text-slate-900">{fmtSpace(totalVatSum)} đ</div>
                </div>
                <div className="rounded-xl bg-blue-50 border border-blue-200 px-3 py-2">
                  <div className="text-[10px] font-bold uppercase text-blue-700">Tổng sau VAT</div>
                  <div className="text-sm font-black text-blue-800">{fmtSpace(overallTotals.totalRevenue)} đ</div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-xs">
                  <thead className="bg-slate-900 text-white font-extrabold uppercase text-[11px]">
                    <tr>
                      <th className="px-3 py-2.5 text-center w-10">STT</th>
                      <th className="px-3 py-2.5 text-left">KHÁCH HÀNG</th>
                      <th className="px-3 py-2.5 text-center">SỐ PXK</th>
                      <th className="px-3 py-2.5 text-right">DOANH THU</th>
                      <th className="px-3 py-2.5 text-right">ĐÃ THU</th>
                      <th className="px-3 py-2.5 text-right">CÒN NỢ</th>
                      <th className="px-3 py-2.5 text-center">TRẠNG THÁI</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {billedCustomers.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                          Không có phát sinh doanh thu nào trong kỳ đang lọc.
                        </td>
                      </tr>
                    ) : (
                      billedCustomers.map((cus, idx) => (
                        <tr key={cus.customerName} className="hover:bg-slate-50">
                          <td className="px-3 py-2.5 text-center text-slate-400 font-semibold">{idx + 1}</td>
                          <td className="px-3 py-2.5 font-bold text-slate-900 uppercase">{cus.customerName}</td>
                          <td className="px-3 py-2.5 text-center text-slate-600 font-semibold">{cus.orders.length}</td>
                          <td className="px-3 py-2.5 text-right font-bold text-slate-900 whitespace-nowrap">
                            {fmtSpace(cus.totalAfterVat)} đ
                          </td>
                          <td className="px-3 py-2.5 text-right font-bold text-emerald-700 whitespace-nowrap">
                            {fmtSpace(cus.paidAmount)} đ
                          </td>
                          <td className={`px-3 py-2.5 text-right font-bold whitespace-nowrap ${cus.unpaidAmount > 0 ? 'text-rose-700' : 'text-slate-400'}`}>
                            {fmtSpace(cus.unpaidAmount)} đ
                          </td>
                          <td className="px-3 py-2.5 text-center whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase border ${
                                cus.paymentStatus === 'paid'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : cus.paymentStatus === 'partial'
                                    ? 'bg-amber-50 text-amber-700 border-amber-200'
                                    : 'bg-rose-50 text-rose-600 border-rose-200'
                              }`}
                            >
                              {cus.paymentStatus === 'paid'
                                ? 'ĐÃ THU ĐỦ'
                                : cus.paymentStatus === 'partial'
                                  ? 'THU 1 PHẦN'
                                  : 'CHƯA THU'}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {activeTab === 'paid' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-50/70 border border-emerald-200 px-4 py-2.5 text-xs">
                <span className="font-bold text-emerald-900">
                  Tổng thực thu trong kỳ:{' '}
                  <strong className="text-sm font-black text-emerald-700">
                    {fmtSpace(overallTotals.paidRevenue)} VNĐ
                  </strong>
                </span>
                {overallTotals.priorDebtPaidExtra > 0 && (
                  <span className="px-2.5 py-0.5 rounded-full bg-white border border-emerald-200 text-[11px] font-bold text-emerald-700">
                    Trong đó {fmtSpace(overallTotals.priorDebtPaidExtra)} đ trả nợ kỳ trước
                  </span>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-xs">
                  <thead className="bg-slate-900 text-white font-extrabold uppercase text-[11px]">
                    <tr>
                      <th className="px-3 py-2.5 text-left">MÃ PHIẾU</th>
                      <th className="px-3 py-2.5 text-center">NGÀY THU</th>
                      <th className="px-3 py-2.5 text-left">KHÁCH HÀNG</th>
                      <th className="px-3 py-2.5 text-left">ĐỊA ĐIỂM</th>
                      <th className="px-3 py-2.5 text-center">KỲ CÔNG NỢ</th>
                      <th className="px-3 py-2.5 text-left">HÌNH THỨC / GHI CHÚ</th>
                      <th className="px-3 py-2.5 text-right">SỐ TIỀN THU</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {sortedReceipts.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                          Chưa có phiếu thu nào trong khoảng ngày đang lọc.
                        </td>
                      </tr>
                    ) : (
                      sortedReceipts.map((r) => {
                        const cName = resolveCustomerName(r.customerId, r.customerName);
                        const periodText =
                          r.periodFrom || r.periodTo
                            ? `${formatIsoToVn(r.periodFrom)} → ${formatIsoToVn(r.periodTo)}`
                            : '—';
                        return (
                          <tr key={r.id} className="hover:bg-emerald-50/30">
                            <td className="px-3 py-2.5 font-mono font-bold text-slate-900 whitespace-nowrap">
                              {r.code || `PT-${r.id}`}
                            </td>
                            <td className="px-3 py-2.5 text-center text-slate-600 whitespace-nowrap">
                              {formatIsoToVn(r.receiptDate)}
                            </td>
                            <td className="px-3 py-2.5 font-bold text-slate-900">{cName}</td>
                            <td className="px-3 py-2.5 text-slate-600">
                              {r.locationName ? (
                                <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-100 text-[11px] font-semibold">
                                  {r.locationName}
                                </span>
                              ) : (
                                <span className="italic text-slate-400">Tất cả điểm</span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 text-center text-slate-600 whitespace-nowrap">
                              {periodText}
                            </td>
                            <td className="px-3 py-2.5 text-slate-600">
                              {r.paymentMethod && (
                                <span className="inline-block mr-1.5 px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-bold text-[10px]">
                                  {r.paymentMethod === 'bank'
                                    ? 'CK'
                                    : r.paymentMethod === 'cash'
                                      ? 'TM'
                                      : r.paymentMethod}
                                </span>
                              )}
                              <span>{r.note || '—'}</span>
                            </td>
                            <td className="px-3 py-2.5 text-right font-extrabold text-emerald-700 whitespace-nowrap">
                              +{fmtSpace(Number(r.amount || 0))} đ
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                  {sortedReceipts.length > 0 && (
                    <tfoot className="bg-slate-50 border-t border-slate-200 font-extrabold text-xs">
                      <tr>
                        <td colSpan={6} className="px-3 py-2.5 text-right uppercase text-slate-700">
                          TỔNG PHIẾU THU ({sortedReceipts.length} PHIẾU):
                        </td>
                        <td className="px-3 py-2.5 text-right font-black text-emerald-700 whitespace-nowrap">
                          +{fmtSpace(
                            sortedReceipts.reduce((s, r) => s + Number(r.amount || 0), 0),
                          )}{' '}
                          đ
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>

              {legacyPaidCustomers.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs space-y-1.5">
                  <div className="font-bold text-slate-700">
                    Đơn đánh dấu đã thu thủ công (không có phiếu thu):
                  </div>
                  {legacyPaidCustomers.map((c) => (
                    <div
                      key={c.customerName}
                      className="flex items-center justify-between text-slate-700"
                    >
                      <span className="font-semibold">{c.customerName}</span>
                      <span className="font-bold text-emerald-700">
                        +{fmtSpace(c.paidAmount)} đ
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {activeTab === 'unpaid' && (
            <div className="rounded-xl border border-slate-200 overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-xs">
                <thead className="bg-slate-900 text-white font-extrabold uppercase text-[11px]">
                  <tr>
                    <th className="px-3 py-2.5 text-center w-10">STT</th>
                    <th className="px-3 py-2.5 text-left">KHÁCH HÀNG</th>
                    <th className="px-3 py-2.5 text-center">SỐ PXK</th>
                    <th className="px-3 py-2.5 text-right">PHÁT SINH KỲ</th>
                    <th className="px-3 py-2.5 text-right">ĐÃ THU</th>
                    <th className="px-3 py-2.5 text-right">CÒN NỢ</th>
                    <th className="px-3 py-2.5 text-center">THAO TÁC</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {unpaidCustomers.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-emerald-600 font-semibold">
                        Tất cả khách hàng trong kỳ đã thu đủ!
                      </td>
                    </tr>
                  ) : (
                    unpaidCustomers.map((cus, idx) => (
                      <tr key={cus.customerName} className="hover:bg-amber-50/30">
                        <td className="px-3 py-2.5 text-center text-slate-400 font-semibold">
                          {idx + 1}
                        </td>
                        <td className="px-3 py-2.5 font-bold text-slate-900 uppercase">
                          {cus.customerName}
                        </td>
                        <td className="px-3 py-2.5 text-center text-slate-600 font-semibold">
                          {cus.orders.length}
                        </td>
                        <td className="px-3 py-2.5 text-right font-semibold text-slate-800 whitespace-nowrap">
                          {fmtSpace(cus.totalAfterVat)} đ
                        </td>
                        <td className="px-3 py-2.5 text-right font-semibold text-emerald-700 whitespace-nowrap">
                          {fmtSpace(cus.paidAmount)} đ
                        </td>
                        <td className="px-3 py-2.5 text-right font-extrabold text-rose-700 whitespace-nowrap">
                          {fmtSpace(cus.unpaidAmount)} đ
                        </td>
                        <td className="px-3 py-2.5 text-center whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              onChangeTab(null);
                              onTogglePayOrders(
                                cus.orders,
                                cus.customerName,
                                cus.unpaidAmount,
                                cus.customerName,
                              );
                            }}
                            className="px-2.5 py-1 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-extrabold uppercase cursor-pointer transition"
                          >
                            Thu nợ
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {unpaidCustomers.length > 0 && (
                  <tfoot className="bg-slate-50 border-t border-slate-200 font-extrabold text-xs">
                    <tr>
                      <td colSpan={5} className="px-3 py-2.5 text-right uppercase text-slate-700">
                        TỔNG CHƯA THU ({unpaidCustomers.length} KHÁCH HÀNG):
                      </td>
                      <td className="px-3 py-2.5 text-right font-black text-rose-700 whitespace-nowrap">
                        {fmtSpace(overallTotals.unpaidRevenue)} đ
                      </td>
                      <td />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
