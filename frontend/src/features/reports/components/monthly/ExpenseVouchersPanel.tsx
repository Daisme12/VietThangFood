import React from 'react';
import {
  DeleteOutlined,
  EditOutlined,
  PlusOutlined,
  ToolOutlined,
} from '@ant-design/icons';
import {
  FilterSelectOption,
  SearchableFilterSelect,
} from '../../../../components/ui/SearchableFilterSelect';
import {
  formatIsoToVn,
  formatSpaceNumber as fmtSpace,
} from '../../../../lib/formatters';
import { ExpenseVoucherRecord } from '../ExpenseVoucherModal';

interface ExpenseVouchersPanelProps {
  monthDisplayLabel: string;
  periodExpenseVouchersCount: number;
  totalVariableExpenses: number;
  expenseCategoryFilter: string;
  allExpenseCategories: string[];
  filteredExpenseVouchers: ExpenseVoucherRecord[];
  filteredExpenseTotal: number;
  onChangeCategoryFilter: (category: string) => void;
  onOpenCreate: () => void;
  onOpenEdit: (item: ExpenseVoucherRecord) => void;
  onDelete: (item: ExpenseVoucherRecord) => void;
}

export const ExpenseVouchersPanel: React.FC<ExpenseVouchersPanelProps> = ({
  monthDisplayLabel,
  periodExpenseVouchersCount,
  totalVariableExpenses,
  expenseCategoryFilter,
  allExpenseCategories,
  filteredExpenseVouchers,
  filteredExpenseTotal,
  onChangeCategoryFilter,
  onOpenCreate,
  onOpenEdit,
  onDelete,
}) => {
  return (
    <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white shadow-2xs overflow-hidden flex flex-col justify-between">
      <div>
        <div className="bg-[#0f172a] text-white px-5 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ToolOutlined className="text-emerald-400" />
            <span className="text-xs font-extrabold uppercase tracking-wider">
              B. DANH SÁCH PHIẾU CHI ({periodExpenseVouchersCount} PHIẾU)
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs font-black text-emerald-300">
              Tổng chi: {fmtSpace(totalVariableExpenses)} đ
            </span>
            <button
              type="button"
              onClick={onOpenCreate}
              className="inline-flex items-center gap-1.5 h-8 rounded-xl bg-blue-600 hover:bg-blue-500 px-3.5 text-xs font-extrabold text-white shadow-xs transition cursor-pointer print:hidden"
            >
              <PlusOutlined />
              <span>Thêm khoản chi</span>
            </button>
          </div>
        </div>

        {/* Thanh lọc theo Loại chi + hiển thị Tổng tiền chi theo bộ lọc */}
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5 print:hidden">
          <div className="w-full sm:w-64">
            <SearchableFilterSelect
              value={expenseCategoryFilter}
              onChange={onChangeCategoryFilter}
              options={allExpenseCategories.map(
                (c): FilterSelectOption => ({ value: c, label: c }),
              )}
              placeholder="Tất cả loại chi"
              searchPlaceholder="Tìm nhanh loại chi..."
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="h-10 rounded-xl bg-white border border-slate-200 px-3.5 flex items-center gap-2 text-xs">
              <span className="font-bold text-slate-500">
                {expenseCategoryFilter
                  ? `Tổng "${expenseCategoryFilter}":`
                  : 'Tổng tiền chi:'}
              </span>
              <span className="text-sm font-black text-rose-700 tabular-nums">
                {fmtSpace(filteredExpenseTotal)} đ
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenCreate}
              className="h-10 rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-4 text-xs font-extrabold inline-flex items-center gap-1.5 shadow-xs transition cursor-pointer"
            >
              <PlusOutlined />
              <span>Thêm</span>
            </button>
          </div>
        </div>

        {/* Bảng danh sách phiếu chi */}
        <div className="overflow-x-auto max-h-[320px]">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-slate-100 text-slate-700 font-extrabold uppercase text-[11px] sticky top-0 z-10">
              <tr>
                <th className="px-3 py-2.5 w-10 text-center">STT</th>
                <th className="px-3 py-2.5 w-24">Ngày Chi</th>
                <th className="px-3 py-2.5">Khoản Chi</th>
                <th className="px-3 py-2.5 w-36">Loại Chi</th>
                <th className="px-3 py-2.5 text-right w-32">Số Tiền</th>
                <th className="px-3 py-2.5 text-center w-20 print:hidden">Thao Tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {filteredExpenseVouchers.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-10 text-center text-slate-400 font-medium"
                  >
                    Chưa có phiếu chi nào{' '}
                    {expenseCategoryFilter ? `thuộc loại "${expenseCategoryFilter}" ` : ''}
                    trong {monthDisplayLabel}. Bấm nút &quot;+ Thêm&quot; hoặc nhắn Telegram AI Agent để tạo phiếu chi.
                  </td>
                </tr>
              ) : (
                filteredExpenseVouchers.map((item, idx) => (
                  <tr key={item.id} className="hover:bg-slate-50/80">
                    <td className="px-3 py-2.5 text-center font-bold text-slate-400">
                      {idx + 1}
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-slate-600 whitespace-nowrap">
                      {formatIsoToVn(item.expenseDate)}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-bold text-slate-900">{item.title}</div>
                      <div className="text-[11px] text-slate-400 flex items-center gap-1.5 mt-0.5">
                        <span className="font-mono font-semibold text-slate-500">
                          {item.code}
                        </span>
                        <span>•</span>
                        <span>{item.paymentMethod === 'cash' ? 'Tiền mặt' : 'CK'}</span>
                        {item.note ? (
                          <>
                            <span>•</span>
                            <span className="truncate max-w-[200px]">{item.note}</span>
                          </>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="inline-block rounded-lg bg-blue-50 border border-blue-200 px-2 py-0.5 text-[11px] font-bold text-blue-800 whitespace-nowrap">
                        {item.category}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right font-black text-slate-900 tabular-nums whitespace-nowrap">
                      {fmtSpace(item.amount)} đ
                    </td>
                    <td className="px-3 py-2.5 text-center print:hidden">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onOpenEdit(item)}
                          className="h-7 w-7 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 inline-flex items-center justify-center transition cursor-pointer"
                          title="Sửa phiếu chi"
                        >
                          <EditOutlined />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDelete(item)}
                          className="h-7 w-7 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 inline-flex items-center justify-center transition cursor-pointer"
                          title="Xoá phiếu chi"
                        >
                          <DeleteOutlined />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-slate-100 border-t border-slate-200 px-5 py-3 flex items-center justify-between text-xs">
        <span className="font-extrabold uppercase text-slate-700">
          {expenseCategoryFilter
            ? `TỔNG CHI "${expenseCategoryFilter.toUpperCase()}" (${filteredExpenseVouchers.length} KHOẢN):`
            : `TỔNG DANH SÁCH CHI (${periodExpenseVouchersCount} KHOẢN):`}
        </span>
        <span className="text-base font-black text-emerald-800 tabular-nums">
          {fmtSpace(filteredExpenseTotal)} đ
        </span>
      </div>
    </div>
  );
};
