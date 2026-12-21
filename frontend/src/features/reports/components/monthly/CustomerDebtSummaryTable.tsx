import React from 'react';
import {
  AccountBookOutlined,
  CheckCircleOutlined,
  DollarOutlined,
  EditOutlined,
  EyeOutlined,
  PlusOutlined,
} from '@ant-design/icons';
import {
  formatSpaceNumber as fmtSpace,
  parseRawNumber,
} from '../../../../lib/formatters';
import { DebtReceiptModalDefaults } from '../DebtReceiptModal';
import { UnpaidCustomerSummary } from './types';

interface CustomerDebtSummaryTableProps {
  monthDisplayLabel: string;
  customerDebts: UnpaidCustomerSummary[];
  totalBaseDebt: number;
  totalRevenueAfterVat: number;
  totalPaidAmount: number;
  totalUnpaidDebt: number;
  editingOpeningDebt: Record<string, string>;
  savingOpeningDebtId: number | null;
  setEditingOpeningDebt: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  onSaveOpeningDebt: (customerId: number, customerName: string, oldVal: number) => void;
  onOpenLocationDetail: (customerName: string) => void;
  onOpenCollect: (defaults?: DebtReceiptModalDefaults) => void;
}

export const CustomerDebtSummaryTable: React.FC<CustomerDebtSummaryTableProps> = ({
  monthDisplayLabel,
  customerDebts,
  totalBaseDebt,
  totalRevenueAfterVat,
  totalPaidAmount,
  totalUnpaidDebt,
  editingOpeningDebt,
  savingOpeningDebtId,
  setEditingOpeningDebt,
  onSaveOpeningDebt,
  onOpenLocationDetail,
  onOpenCollect,
}) => {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
      <div className="bg-[#0f172a] text-white px-5 py-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <AccountBookOutlined className="text-rose-400 text-sm" />
          <span className="text-xs font-extrabold uppercase tracking-wider">
            C. BẢNG TỔNG HỢP CÔNG NỢ KHÁCH HÀNG TRONG {monthDisplayLabel}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="text-amber-300 font-bold">
            Dư nợ gốc: <strong>{fmtSpace(totalBaseDebt)} đ</strong>
          </span>
          <span className="text-slate-500">|</span>
          <span className="text-emerald-300 font-bold">
            Đã thanh toán: <strong>{fmtSpace(totalPaidAmount)} đ</strong>
          </span>
          <span className="text-slate-500">|</span>
          <span className="text-rose-300 font-extrabold">
            Còn nợ: <strong>{fmtSpace(totalUnpaidDebt)} đ</strong>
          </span>
          <button
            type="button"
            onClick={() => onOpenCollect()}
            className="ml-1 inline-flex items-center gap-1.5 h-8 rounded-xl bg-blue-600 hover:bg-blue-500 px-3.5 text-xs font-extrabold text-white shadow-xs transition cursor-pointer print:hidden"
          >
            <PlusOutlined />
            <span>Lập phiếu thu</span>
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
          <thead className="bg-slate-100 text-slate-800 font-extrabold uppercase text-[11px]">
            <tr>
              <th className="px-3 py-3 text-center w-10">STT</th>
              <th className="px-3 py-3">Khách Hàng</th>
              <th className="px-3 py-3">Điểm Giao Hàng</th>
              <th
                className="px-3 py-3 text-right w-40 text-amber-800"
                title="Dư nợ gốc = Dư nợ cũ (sửa trực tiếp được) + Nợ tồn các tháng trước"
              >
                Dư Nợ Gốc
              </th>
              <th className="px-3 py-3 text-right w-36">Tổng Tiền Tháng</th>
              <th className="px-3 py-3 text-right w-36 text-emerald-700">Đã Thanh Toán</th>
              <th className="px-3 py-3 text-right w-36 text-rose-700">Còn Nợ</th>
              <th className="px-3 py-3 text-center w-44 print:hidden">Thao Tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 bg-white">
            {customerDebts.length === 0 ? (
              <tr>
                <td
                  colSpan={8}
                  className="px-4 py-10 text-center text-slate-400 font-medium"
                >
                  Chưa có công nợ hoặc phiếu xuất kho nào phát sinh trong {monthDisplayLabel}.
                </td>
              </tr>
            ) : (
              customerDebts.map((cust, idx) => {
                const isPaidOff = cust.totalUnpaid <= 0;
                const custKey = cust.customerId ? String(cust.customerId) : '';
                const isEditingOld = custKey !== '' && editingOpeningDebt[custKey] !== undefined;
                return (
                  <tr
                    key={cust.customerName}
                    className={`hover:bg-slate-50/80 transition ${
                      !isPaidOff ? 'bg-rose-50/20' : 'bg-emerald-50/20'
                    }`}
                  >
                    <td className="px-3 py-3 text-center font-bold text-slate-400">
                      {idx + 1}
                    </td>
                    <td className="px-3 py-3">
                      <button
                        type="button"
                        onClick={() => onOpenLocationDetail(cust.customerName)}
                        className="text-left group cursor-pointer"
                        title="Bấm để xem chi tiết công nợ từng địa điểm theo khoảng thời gian"
                      >
                        <div className="font-extrabold text-slate-900 text-[13px] group-hover:text-blue-700 flex items-center gap-1.5">
                          <span>{cust.customerName}</span>
                          <EyeOutlined className="text-[11px] text-slate-400 group-hover:text-blue-600" />
                        </div>
                        <div className="text-[11px] text-slate-400 font-medium">
                          {cust.orderCount} phiếu trong tháng
                        </div>
                      </button>
                    </td>
                    <td className="px-3 py-3 text-slate-600 font-medium max-w-[260px]">
                      <button
                        type="button"
                        onClick={() => onOpenLocationDetail(cust.customerName)}
                        className="text-left hover:text-blue-700 transition cursor-pointer line-clamp-2"
                        title="Bấm để xem chi tiết công nợ từng điểm"
                      >
                        {cust.locations.join(', ') || '—'}
                      </button>
                    </td>
                    <td className="px-3 py-3 text-right">
                      {cust.customerId ? (
                        isEditingOld ? (
                          <div className="inline-flex items-center gap-1">
                            <input
                              type="text"
                              inputMode="numeric"
                              autoFocus
                              value={
                                parseRawNumber(editingOpeningDebt[custKey]) > 0
                                  ? fmtSpace(parseRawNumber(editingOpeningDebt[custKey]))
                                  : editingOpeningDebt[custKey]
                              }
                              onChange={(e) =>
                                setEditingOpeningDebt((prev) => ({
                                  ...prev,
                                  [custKey]: e.target.value,
                                }))
                              }
                              onBlur={() =>
                                onSaveOpeningDebt(
                                  cust.customerId!,
                                  cust.customerName,
                                  cust.openingDebt,
                                )
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  onSaveOpeningDebt(
                                    cust.customerId!,
                                    cust.customerName,
                                    cust.openingDebt,
                                  );
                                } else if (e.key === 'Escape') {
                                  setEditingOpeningDebt((prev) => {
                                    const copy = { ...prev };
                                    delete copy[custKey];
                                    return copy;
                                  });
                                }
                              }}
                              disabled={savingOpeningDebtId === cust.customerId}
                              className="w-28 rounded-lg border border-amber-400 bg-white px-2 py-1 text-right text-xs font-black text-amber-900 focus:outline-none"
                            />
                          </div>
                        ) : (
                          <div className="flex flex-col items-end">
                            <button
                              type="button"
                              onClick={() =>
                                setEditingOpeningDebt((prev) => ({
                                  ...prev,
                                  [custKey]: String(Math.round(cust.openingDebt)),
                                }))
                              }
                              title="Bấm để sửa trực tiếp Dư nợ cũ ban đầu của khách hàng"
                              className="inline-flex items-center gap-1 font-extrabold text-amber-800 hover:text-blue-700 hover:underline cursor-pointer tabular-nums"
                            >
                              <span>{fmtSpace(cust.baseDebt)} đ</span>
                              <EditOutlined className="text-[10px] text-slate-400" />
                            </button>
                            {cust.priorCarryDebt !== 0 && (
                              <span className="text-[10px] text-slate-400 font-medium">
                                Nợ cũ: {fmtSpace(cust.openingDebt)} • Tồn kỳ trước:{' '}
                                {fmtSpace(cust.priorCarryDebt)}
                              </span>
                            )}
                          </div>
                        )
                      ) : (
                        <span className="font-bold text-slate-600 tabular-nums">
                          {fmtSpace(cust.baseDebt)} đ
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right font-bold text-slate-900 tabular-nums">
                      {fmtSpace(cust.totalBilled)} đ
                    </td>
                    <td className="px-3 py-3 text-right font-bold text-emerald-700 tabular-nums">
                      {fmtSpace(cust.totalPaid)} đ
                    </td>
                    <td className="px-3 py-3 text-right">
                      <span
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-black tabular-nums ${
                          isPaidOff
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                            : 'bg-rose-100 text-rose-800 border border-rose-200'
                        }`}
                      >
                        {isPaidOff ? (
                          <>
                            <CheckCircleOutlined className="text-emerald-600" />
                            <span>
                              {cust.totalUnpaid < 0
                                ? `Dư ${fmtSpace(Math.abs(cust.totalUnpaid))} đ`
                                : 'Hết nợ (0 đ)'}
                            </span>
                          </>
                        ) : (
                          <span>{fmtSpace(cust.totalUnpaid)} đ</span>
                        )}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-center print:hidden">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenLocationDetail(cust.customerName)}
                          className="inline-flex items-center gap-1 h-8 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 px-2.5 text-[11px] font-bold text-slate-700 shadow-2xs transition cursor-pointer"
                          title="Xem công nợ theo từng địa điểm"
                        >
                          <EyeOutlined />
                          <span>Điểm</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onOpenCollect({
                              customerId: cust.customerId,
                              suggestedAmount: Math.max(0, cust.totalUnpaid),
                            })
                          }
                          className="inline-flex items-center gap-1 h-8 rounded-lg bg-blue-600 hover:bg-blue-700 px-3 text-[11px] font-extrabold text-white shadow-2xs transition cursor-pointer"
                          title="Lập phiếu thu nợ nhanh cho khách hàng này"
                        >
                          <DollarOutlined />
                          <span>Thu nợ</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
          {customerDebts.length > 0 && (
            <tfoot className="bg-slate-900 text-white font-extrabold text-xs">
              <tr>
                <td colSpan={3} className="px-4 py-3 text-right uppercase">
                  TỔNG CỘNG CÔNG NỢ {monthDisplayLabel}:
                </td>
                <td className="px-3 py-3 text-right text-sm font-black text-amber-300 tabular-nums">
                  {fmtSpace(totalBaseDebt)} đ
                </td>
                <td className="px-3 py-3 text-right text-sm font-black tabular-nums">
                  {fmtSpace(totalRevenueAfterVat)} đ
                </td>
                <td className="px-3 py-3 text-right text-sm font-black text-emerald-300 tabular-nums">
                  {fmtSpace(totalPaidAmount)} đ
                </td>
                <td className="px-3 py-3 text-right text-sm font-black text-rose-300 tabular-nums">
                  {fmtSpace(totalUnpaidDebt)} đ
                </td>
                <td className="print:hidden" />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
};
