import React, { useState } from 'react';
import {
  CheckCircleOutlined,
  DownOutlined,
  UpOutlined,
  WalletOutlined,
} from '@ant-design/icons';
import { formatSpaceNumber as fmtSpace } from '../../../../lib/formatters';
import { SharedApprovedOrderRecord } from '../../../../lib/kitchenProductionStore';
import { GroupedProductTable } from './GroupedProductTable';
import { CustomerRevenueGroup } from './types';

interface CustomerRevenueAccordionProps {
  customerGroups: CustomerRevenueGroup[];
  dateRangeText: string;
  onTogglePayOrders: (
    orders: SharedApprovedOrderRecord[],
    targetLabel: string,
    overrideRemainingAmount?: number,
    overrideCustomerName?: string,
  ) => void;
}

export const CustomerRevenueAccordion: React.FC<CustomerRevenueAccordionProps> = ({
  customerGroups,
  dateRangeText,
  onTogglePayOrders,
}) => {
  const [expandedCustomers, setExpandedCustomers] = useState<Record<string, boolean>>({});
  const [customerViewMode, setCustomerViewMode] = useState<
    Record<string, 'locations' | 'days' | 'products'>
  >({});

  return (
    <div className="space-y-2.5 pt-2">
      <div className="rounded-xl bg-blue-50/70 border border-blue-100 py-2.5 text-center text-xs font-extrabold uppercase tracking-wider text-blue-600">
        DOANH THU THEO KHÁCH HÀNG
      </div>

      {customerGroups
        .filter((cus) => cus.orders.length > 0)
        .map((cus) => {
          const isOpen = !!expandedCustomers[cus.customerName];
          const defaultMode = cus.locationGroups.length > 1 ? 'locations' : 'days';
          const mode = customerViewMode[cus.customerName] || defaultMode;

          return (
            <div
              key={cus.customerName}
              className="rounded-2xl border border-slate-200 bg-white overflow-hidden transition"
            >
              <div
                onClick={() =>
                  setExpandedCustomers((prev) => ({
                    ...prev,
                    [cus.customerName]: !prev[cus.customerName],
                  }))
                }
                className={`px-5 py-3.5 flex items-center justify-between gap-3 cursor-pointer select-none transition ${
                  isOpen ? 'bg-blue-50/50 border-b border-slate-200' : 'hover:bg-slate-50'
                }`}
              >
                <div className="font-extrabold text-xs sm:text-[13px] text-slate-900 uppercase">
                  {cus.customerName}
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs font-bold text-slate-600 hidden sm:inline">
                    {fmtSpace(cus.totalAfterVat)} VNĐ
                    {cus.paymentStatus === 'partial' && (
                      <span className="ml-1.5 text-emerald-700 font-semibold">
                        (Đã thu {fmtSpace(cus.paidAmount)} đ)
                      </span>
                    )}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase border ${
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
                  <span className="text-slate-400 text-xs">
                    {isOpen ? <UpOutlined /> : <DownOutlined />}
                  </span>
                </div>
              </div>

              {isOpen && (
                <div className="p-4 space-y-4 bg-white">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onTogglePayOrders(
                          cus.orders,
                          cus.customerName,
                          cus.unpaidAmount,
                          cus.customerName,
                        )
                      }
                      className={`px-4 py-1.5 rounded-full text-xs font-extrabold uppercase flex items-center gap-1.5 cursor-pointer transition shadow-2xs ${
                        cus.isAllPaid
                          ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                          : 'bg-red-600 hover:bg-red-700 text-white'
                      }`}
                    >
                      {cus.isAllPaid ? <CheckCircleOutlined /> : <WalletOutlined />}
                      <span>
                        {cus.isAllPaid
                          ? 'ĐÃ THU CÔNG NỢ'
                          : cus.paymentStatus === 'partial'
                            ? `THU TIẾP (${fmtSpace(cus.unpaidAmount)} đ)`
                            : 'THU CÔNG NỢ'}
                      </span>
                    </button>

                    <div className="flex flex-wrap items-center bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs font-bold gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setCustomerViewMode((prev) => ({
                            ...prev,
                            [cus.customerName]: 'locations',
                          }))
                        }
                        className={`px-3 py-1 rounded-lg cursor-pointer transition ${
                          mode === 'locations'
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Theo Địa điểm ({cus.locationGroups.length})
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setCustomerViewMode((prev) => ({
                            ...prev,
                            [cus.customerName]: 'products',
                          }))
                        }
                        className={`px-3 py-1 rounded-lg cursor-pointer transition ${
                          mode === 'products'
                            ? 'bg-white text-blue-700 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Xem tổng sản phẩm (Giá TB)
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setCustomerViewMode((prev) => ({
                            ...prev,
                            [cus.customerName]: 'days',
                          }))
                        }
                        className={`px-3 py-1 rounded-lg cursor-pointer transition ${
                          mode === 'days'
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Chi tiết từng ngày ({cus.dailyGroups.length})
                      </button>
                    </div>
                  </div>

                  {mode === 'locations' && (
                    <div className="space-y-3">
                      <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-2.5 text-xs">
                        <span className="font-bold text-slate-500 uppercase">THỜI GIAN: </span>
                        <span className="font-extrabold text-blue-600">{dateRangeText}</span>
                      </div>

                      <div className="rounded-xl border border-slate-200 overflow-hidden">
                        <table className="min-w-full divide-y divide-slate-200 text-xs">
                          <thead className="bg-[#0f172a] text-white font-extrabold uppercase text-[11px]">
                            <tr>
                              <th className="px-4 py-3 text-center w-14">STT</th>
                              <th className="px-4 py-3 text-left">ĐỊA ĐIỂM</th>
                              <th className="px-4 py-3 text-center w-24">VAT</th>
                              <th className="px-4 py-3 text-right w-40">TỔNG (VNĐ)</th>
                              <th className="px-4 py-3 text-left">GHI CHÚ</th>
                              <th className="px-4 py-3 text-center w-32">CÔNG NỢ</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 bg-white">
                            {cus.locationGroups.map((loc, idx) => (
                              <tr key={loc.locationName} className="hover:bg-slate-50">
                                <td className="px-4 py-3 text-center font-semibold text-slate-600">
                                  {idx + 1}
                                </td>
                                <td className="px-4 py-3 font-medium text-slate-900">
                                  {loc.locationName}
                                </td>
                                <td className="px-4 py-3 text-center text-slate-700">
                                  {loc.avgVatRate}%
                                </td>
                                <td className="px-4 py-3 text-right font-semibold text-slate-900">
                                  {fmtSpace(loc.totalAfterVat)}
                                </td>
                                <td className="px-4 py-3 text-slate-500">{loc.notes || ''}</td>
                                <td className="px-4 py-3 text-center">
                                  <span
                                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase border ${
                                      loc.paymentStatus === 'paid'
                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                        : loc.paymentStatus === 'partial'
                                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                                          : 'bg-rose-50 text-rose-600 border-rose-200'
                                    }`}
                                  >
                                    {loc.paymentStatus === 'paid'
                                      ? 'ĐÃ THU ĐỦ'
                                      : loc.paymentStatus === 'partial'
                                        ? 'THU 1 PHẦN'
                                        : 'CHƯA THU'}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                          <tfoot className="bg-slate-50 border-t border-slate-200">
                            <tr>
                              <td colSpan={3} className="px-4 py-3 text-right font-bold text-slate-700">
                                Tổng cộng ({cus.locationGroups.length} điểm giao):
                              </td>
                              <td className="px-4 py-3 text-right font-extrabold text-blue-600 text-sm">
                                {fmtSpace(cus.totalAfterVat)} VNĐ
                              </td>
                              <td colSpan={2} />
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                    </div>
                  )}

                  {mode === 'products' && (
                    <div className="rounded-xl border border-slate-200 overflow-hidden">
                      <div className="bg-blue-50/60 px-4 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-blue-700">
                          Tổng hợp sản phẩm của {cus.customerName} ({dateRangeText})
                        </span>
                        <span className="text-[11px] font-semibold text-amber-800">
                          * Các điểm có giá khác nhau được tự động quy về Giá bán trung bình
                        </span>
                      </div>
                      <GroupedProductTable products={cus.summaryProducts} showAverageHint />
                    </div>
                  )}

                  {mode === 'days' && (
                    <div className="space-y-4">
                      {cus.dailyGroups.map((day) => (
                        <div
                          key={day.dateStr}
                          className="rounded-xl border border-slate-200 overflow-hidden"
                        >
                          <div className="bg-slate-50/80 px-4 py-2.5 border-b border-slate-200 flex items-center justify-between">
                            <span className="text-xs font-extrabold text-blue-600">
                              Ngày: {day.dateStr}
                            </span>
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase border ${
                                day.isAllPaid
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-rose-50 text-rose-600 border-rose-200'
                              }`}
                            >
                              {day.isAllPaid ? 'ĐÃ THU' : 'CHƯA THU'}
                            </span>
                          </div>
                          <GroupedProductTable products={day.products} showAverageHint />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
    </div>
  );
};
