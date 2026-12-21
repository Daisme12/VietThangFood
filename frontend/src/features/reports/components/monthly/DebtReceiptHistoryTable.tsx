import React from 'react';
import { DeleteOutlined, PlusOutlined, WalletOutlined } from '@ant-design/icons';
import {
  FilterSelectOption,
  SearchableFilterSelect,
} from '../../../../components/ui/SearchableFilterSelect';
import {
  formatIsoToVn,
  formatSpaceNumber as fmtSpace,
} from '../../../../lib/formatters';
import { MasterCustomer } from '../../../../lib/masterDataStore';
import { DebtReceiptModalDefaults, DebtReceiptRecord } from '../DebtReceiptModal';

interface DebtReceiptHistoryTableProps {
  monthDisplayLabel: string;
  visibleDebtReceipts: DebtReceiptRecord[];
  receiptShowAllMonths: boolean;
  receiptFilterCustomerId: string;
  masterCustomers: MasterCustomer[];
  onChangeShowAllMonths: (showAll: boolean) => void;
  onChangeFilterCustomerId: (val: string) => void;
  onOpenCollect: (defaults?: DebtReceiptModalDefaults) => void;
  onDeleteReceipt: (receipt: DebtReceiptRecord) => void;
}

export const DebtReceiptHistoryTable: React.FC<DebtReceiptHistoryTableProps> = ({
  monthDisplayLabel,
  visibleDebtReceipts,
  receiptShowAllMonths,
  receiptFilterCustomerId,
  masterCustomers,
  onChangeShowAllMonths,
  onChangeFilterCustomerId,
  onOpenCollect,
  onDeleteReceipt,
}) => {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
      <div className="bg-[#0f172a] text-white px-5 py-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <WalletOutlined className="text-emerald-400 text-sm" />
          <span className="text-xs font-extrabold uppercase tracking-wider">
            D. LỊCH SỬ PHIẾU THU CÔNG NỢ ({visibleDebtReceipts.length} PHIẾU)
          </span>
        </div>
        <div className="inline-flex items-center rounded-xl bg-slate-800 p-0.5 border border-slate-700 print:hidden">
          <button
            type="button"
            onClick={() => onChangeShowAllMonths(false)}
            className={`h-7 rounded-lg px-3 text-[11px] font-extrabold transition cursor-pointer ${
              !receiptShowAllMonths
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            {monthDisplayLabel}
          </button>
          <button
            type="button"
            onClick={() => onChangeShowAllMonths(true)}
            className={`h-7 rounded-lg px-3 text-[11px] font-extrabold transition cursor-pointer ${
              receiptShowAllMonths
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Tất cả tháng
          </button>
        </div>
      </div>

      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5 print:hidden">
        <div className="w-full sm:w-80">
          <SearchableFilterSelect
            value={receiptFilterCustomerId}
            onChange={onChangeFilterCustomerId}
            options={masterCustomers
              .filter((c) => c.active !== false)
              .map(
                (c): FilterSelectOption => ({
                  value: String(c.id),
                  label: c.name,
                }),
              )
              .sort((a, b) => a.label.localeCompare(b.label, 'vi'))}
            placeholder="Tất cả khách hàng"
            searchPlaceholder="Tìm nhanh khách hàng..."
          />
        </div>
        <button
          type="button"
          onClick={() =>
            onOpenCollect(
              receiptFilterCustomerId
                ? { customerId: Number(receiptFilterCustomerId) }
                : undefined,
            )
          }
          className="inline-flex items-center gap-1.5 h-10 rounded-xl bg-blue-600 hover:bg-blue-700 px-4 text-xs font-extrabold text-white shadow-xs transition cursor-pointer"
        >
          <PlusOutlined />
          <span>Tạo phiếu thu mới</span>
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
          <thead className="bg-slate-100 text-slate-700 font-extrabold uppercase text-[11px]">
            <tr>
              <th className="px-3 py-2.5 w-32">Mã Phiếu</th>
              <th className="px-3 py-2.5 w-28">Ngày Thu</th>
              <th className="px-3 py-2.5">Khách Hàng</th>
              <th className="px-3 py-2.5">Địa Điểm</th>
              <th className="px-3 py-2.5 w-44">Kỳ Công Nợ</th>
              <th className="px-3 py-2.5 text-right w-36 text-emerald-700">Số Tiền Thu</th>
              <th className="px-3 py-2.5">Hình Thức / Ghi Chú</th>
              <th className="px-3 py-2.5 text-center w-14 print:hidden">Xoá</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 bg-white">
            {visibleDebtReceipts.length === 0 ? (
              <tr>
                <td
                  colSpan={8}
                  className="px-4 py-8 text-center text-slate-400 font-medium"
                >
                  Chưa có phiếu thu nào {receiptShowAllMonths ? '' : `trong ${monthDisplayLabel}`}. Bấm nút &quot;Thu nợ&quot; ở bảng trên để tạo phiếu thu nhanh.
                </td>
              </tr>
            ) : (
              visibleDebtReceipts.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/80">
                  <td className="px-3 py-2.5 font-mono font-extrabold text-slate-900">
                    {r.code}
                  </td>
                  <td className="px-3 py-2.5 font-semibold text-slate-700">
                    {formatIsoToVn(r.receiptDate)}
                  </td>
                  <td className="px-3 py-2.5 font-bold text-slate-900">{r.customerName}</td>
                  <td className="px-3 py-2.5 text-slate-600 font-medium">
                    {r.locationName ? (
                      <span className="inline-block rounded-md bg-blue-50 border border-blue-200 px-2 py-0.5 text-[11px] font-bold text-blue-800">
                        {r.locationName}
                      </span>
                    ) : (
                      <span className="text-slate-400 italic">Tất cả điểm</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-slate-600 font-medium">
                    {r.periodFrom || r.periodTo
                      ? `${formatIsoToVn(r.periodFrom)} → ${formatIsoToVn(r.periodTo)}`
                      : '—'}
                  </td>
                  <td className="px-3 py-2.5 text-right font-black text-emerald-700 tabular-nums">
                    +{fmtSpace(r.amount)} đ
                  </td>
                  <td className="px-3 py-2.5 text-slate-600">
                    <span className="inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 mr-1.5">
                      {r.paymentMethod === 'cash' ? 'Tiền mặt' : 'CK'}
                    </span>
                    <span>{r.note || '—'}</span>
                  </td>
                  <td className="px-3 py-2.5 text-center print:hidden">
                    <button
                      type="button"
                      onClick={() => onDeleteReceipt(r)}
                      className="h-7 w-7 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 inline-flex items-center justify-center transition cursor-pointer"
                      title="Xoá phiếu thu này"
                    >
                      <DeleteOutlined />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
