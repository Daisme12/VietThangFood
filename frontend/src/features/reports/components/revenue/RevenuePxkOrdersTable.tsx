import React from 'react';
import {
  DeleteOutlined,
  EditOutlined,
  EyeOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import { formatSpaceNumber as fmtSpace } from '../../../../lib/formatters';
import {
  SharedApprovedOrderRecord,
  calcOrderTotals,
} from '../../../../lib/kitchenProductionStore';

interface RevenuePxkOrdersTableProps {
  orders: SharedApprovedOrderRecord[];
  keyword: string;
  onChangeKeyword: (kw: string) => void;
  checkPaid: (ord: SharedApprovedOrderRecord) => boolean;
  onViewSlip: (ord: SharedApprovedOrderRecord) => void;
  onEditOrder: (ord: SharedApprovedOrderRecord) => void;
  onDeleteOrder: (ord: SharedApprovedOrderRecord) => void;
  onTogglePayOrder: (ord: SharedApprovedOrderRecord) => void;
}

export const RevenuePxkOrdersTable: React.FC<RevenuePxkOrdersTableProps> = ({
  orders,
  keyword,
  onChangeKeyword,
  checkPaid,
  onViewSlip,
  onEditOrder,
  onDeleteOrder,
  onTogglePayOrder,
}) => {
  return (
    <div className="pt-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
          DANH SÁCH TẤT CẢ PXK THEO BỘ LỌC ({orders.length} PHIẾU)
        </span>
      </div>

      <div className="relative">
        <SearchOutlined className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 text-sm pointer-events-none" />
        <input
          type="text"
          placeholder="Tìm mã PXK, khách hàng, địa điểm..."
          value={keyword}
          onChange={(e) => onChangeKeyword(e.target.value)}
          className="w-full h-11 pl-10 pr-8 text-xs rounded-xl border border-slate-200 bg-white text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none transition"
        />
      </div>

      <div className="rounded-xl border border-slate-200 overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-200 text-xs">
          <thead className="bg-[#0f172a] text-white font-extrabold uppercase text-[11px]">
            <tr>
              <th className="px-3 py-3 text-center w-28">THAO TÁC</th>
              <th className="px-4 py-3 text-left">MÃ PHIẾU</th>
              <th className="px-4 py-3 text-center">NGÀY</th>
              <th className="px-4 py-3 text-left">KHÁCH HÀNG</th>
              <th className="px-4 py-3 text-left">ĐỊA ĐIỂM</th>
              <th className="px-4 py-3 text-right">TỔNG TRƯỚC VAT</th>
              <th className="px-4 py-3 text-right">TỔNG SAU VAT (VNĐ)</th>
              <th className="px-4 py-3 text-center">THU TIỀN</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 bg-white">
            {orders.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                  Không có Phiếu Xuất Kho (PXK) nào trong kỳ bộ lọc hiện tại.
                </td>
              </tr>
            ) : (
              orders.map((ord) => {
                const t = calcOrderTotals(ord);
                const isPaid = checkPaid(ord);
                return (
                  <tr
                    key={ord.id}
                    onClick={() => onViewSlip(ord)}
                    title="Ấn vào dòng để xem chi tiết phiếu"
                    className="hover:bg-emerald-50/40 transition cursor-pointer"
                  >
                    <td
                      className="px-3 py-3 text-center whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onDeleteOrder(ord)}
                          title="Xoá phiếu"
                          className="h-7 w-7 rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-rose-500 hover:text-rose-600 inline-flex items-center justify-center transition cursor-pointer"
                        >
                          <DeleteOutlined />
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditOrder(ord)}
                          title="Sửa phiếu"
                          className="h-7 w-7 rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-amber-500 hover:text-amber-600 inline-flex items-center justify-center transition cursor-pointer"
                        >
                          <EditOutlined />
                        </button>
                        <button
                          type="button"
                          onClick={() => onViewSlip(ord)}
                          title="Xem phiếu"
                          className="h-7 w-7 rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-blue-500 hover:text-blue-600 inline-flex items-center justify-center transition cursor-pointer"
                        >
                          <EyeOutlined />
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono font-bold text-emerald-700 whitespace-nowrap">
                      {ord.code}
                    </td>
                    <td className="px-4 py-3 text-center text-slate-600 whitespace-nowrap">
                      {ord.dateStr}
                    </td>
                    <td className="px-4 py-3 font-bold text-slate-900 uppercase">
                      {ord.customerName}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{ord.locationName}</td>
                    <td className="px-4 py-3 text-right font-medium text-slate-700 whitespace-nowrap">
                      {fmtSpace(t.beforeVat)}
                    </td>
                    <td className="px-4 py-3 text-right font-extrabold text-slate-900 whitespace-nowrap">
                      {fmtSpace(t.afterVat)}
                    </td>
                    <td
                      className="px-4 py-3 text-center whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => onTogglePayOrder(ord)}
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase border cursor-pointer ${
                          isPaid
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-rose-50 text-rose-600 border-rose-200'
                        }`}
                      >
                        {isPaid ? 'ĐÃ THU' : 'CHƯA THU'}
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
