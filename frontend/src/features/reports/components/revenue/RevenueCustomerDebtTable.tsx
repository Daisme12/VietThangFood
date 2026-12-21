import React from 'react';
import { FileExcelOutlined } from '@ant-design/icons';
import { formatSpaceNumber as fmtSpace } from '../../../../lib/formatters';
import { SharedApprovedOrderRecord } from '../../../../lib/kitchenProductionStore';
import { CustomerRevenueGroup } from './types';

interface RevenueCustomerDebtTableProps {
  dateRangeText: string;
  customerGroups: CustomerRevenueGroup[];
  overallTotals: {
    totalRevenue: number;
    paidRevenue: number;
    unpaidRevenue: number;
  };
  onExportExcel: () => void;
  onTogglePayOrders: (
    orders: SharedApprovedOrderRecord[],
    targetLabel: string,
    overrideRemainingAmount?: number,
    overrideCustomerName?: string,
  ) => void;
}

export const RevenueCustomerDebtTable: React.FC<RevenueCustomerDebtTableProps> = ({
  dateRangeText,
  customerGroups,
  overallTotals,
  onExportExcel,
  onTogglePayOrders,
}) => {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-extrabold uppercase text-slate-800">
          BẢNG TỔNG CÔNG NỢ THEO KHÁCH HÀNG ({dateRangeText})
        </h3>
        <div className="flex items-center gap-3">
          <span className="text-xs font-semibold text-slate-500">
            {customerGroups.length} khách hàng
          </span>
          <button
            type="button"
            onClick={onExportExcel}
            className="px-3 py-1 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold uppercase flex items-center gap-1.5 transition cursor-pointer"
          >
            <FileExcelOutlined />
            <span>Xuất Excel</span>
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 overflow-x-auto bg-white">
        <table className="min-w-full divide-y divide-slate-200 text-xs">
          <thead className="bg-[#0f172a] text-white font-extrabold uppercase text-[11px]">
            <tr>
              <th className="px-3 py-3 text-center w-12">STT</th>
              <th className="px-4 py-3 text-left">KHÁCH HÀNG</th>
              <th className="px-4 py-3 text-left">ĐỊA ĐIỂM</th>
              <th className="px-4 py-3 text-center">SỐ PHIẾU PXK</th>
              <th className="px-4 py-3 text-right">TỔNG TIỀN (SAU VAT)</th>
              <th className="px-4 py-3 text-right">ĐÃ THU</th>
              <th className="px-4 py-3 text-right">CÒN NỢ</th>
              <th className="px-4 py-3 text-center">TRẠNG THÁI</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 bg-white">
            {customerGroups.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                  Không có dữ liệu công nợ khách hàng trong kỳ đang lọc.
                </td>
              </tr>
            ) : (
              customerGroups.map((cus, idx) => (
                <tr key={cus.customerName} className="hover:bg-slate-50">
                  <td className="px-3 py-3 text-center font-semibold text-slate-400">
                    {idx + 1}
                  </td>
                  <td className="px-4 py-3 font-bold text-slate-900 uppercase">
                    {cus.customerName}
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {cus.locationGroups.map((l) => l.locationName).join(', ') || '—'}
                  </td>
                  <td className="px-4 py-3 text-center font-semibold text-slate-700">
                    {cus.orders.length > 0 ? (
                      `${cus.orders.length} phiếu`
                    ) : (
                      <span className="text-[11px] font-semibold text-emerald-700">
                        Thu nợ kỳ trước
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right font-bold text-slate-900 whitespace-nowrap">
                    {fmtSpace(cus.totalAfterVat)} đ
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <div
                      className={`font-bold ${
                        cus.paidAmount > 0 ? 'text-emerald-700' : 'text-slate-500'
                      }`}
                    >
                      {fmtSpace(cus.paidAmount)} đ
                    </div>
                    {cus.priorDebtPaidExtra > 0 && (
                      <div className="text-[10px] font-medium text-emerald-600/80">
                        +{fmtSpace(cus.priorDebtPaidExtra)} đ nợ cũ
                      </div>
                    )}
                  </td>
                  <td
                    className={`px-4 py-3 text-right font-bold whitespace-nowrap ${
                      cus.unpaidAmount > 0 ? 'text-rose-700' : 'text-slate-400'
                    }`}
                  >
                    {fmtSpace(cus.unpaidAmount)} đ
                  </td>
                  <td className="px-4 py-3 text-center whitespace-nowrap">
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
                      title={
                        cus.paymentStatus === 'paid'
                          ? 'Đã thu đủ trong kỳ'
                          : cus.paymentStatus === 'partial'
                            ? `Đã thu ${fmtSpace(cus.paidAmount)} đ — bấm để thu tiếp phần còn lại (${fmtSpace(cus.unpaidAmount)} đ)`
                            : 'Bấm để lập phiếu thu công nợ khách hàng này'
                      }
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase border cursor-pointer ${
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
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
          {customerGroups.length > 0 && (
            <tfoot className="bg-slate-100 text-slate-900 border-t border-slate-200 font-extrabold text-xs">
              <tr>
                <td colSpan={4} className="px-4 py-3 text-right uppercase text-slate-700">
                  TỔNG CỘNG ({customerGroups.length} KHÁCH HÀNG):
                </td>
                <td className="px-4 py-3 text-right font-black whitespace-nowrap">
                  {fmtSpace(overallTotals.totalRevenue)} đ
                </td>
                <td className="px-4 py-3 text-right font-bold text-slate-800 whitespace-nowrap">
                  {fmtSpace(overallTotals.paidRevenue)} đ
                </td>
                <td className="px-4 py-3 text-right font-black text-rose-700 whitespace-nowrap">
                  {fmtSpace(overallTotals.unpaidRevenue)} đ
                </td>
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
};
