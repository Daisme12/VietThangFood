import React, { useEffect, useMemo, useState } from 'react';
import { FormControl, MenuItem, Select } from '@mui/material';
import {
  CheckCircleOutlined,
  CheckOutlined,
  CloseOutlined,
  DeleteOutlined,
  EditOutlined,
  PlusOutlined,
  SettingOutlined,
  ToolOutlined,
} from '@ant-design/icons';
import { httpRequest } from '../../../lib/httpClient';
import {
  formatSpaceNumber as fmtSpace,
  getSystemToday,
} from '../../../lib/formatters';
import {
  FilterSelectOption,
  SearchableFilterSelect,
} from '../../../components/ui/SearchableFilterSelect';
import { SingleDatePicker } from '../../../components/ui/DateRangePicker';
import { commonMenuProps, commonSelectSx } from '../../../styles/commonUiTheme';
import { showNotify } from '../../../lib/notify';

export const DEFAULT_EXPENSE_CATEGORIES: string[] = [];

export interface ExpenseVoucherRecord {
  id: number;
  code: string;
  expenseDate: string; // YYYY-MM-DD
  title: string;
  category: string;
  amount: number;
  paymentMethod: string;
  note: string | null;
  createdBy: number;
  createdByName: string;
  createdAt: string;
}

export interface ExpenseVoucherModalProps {
  open: boolean;
  editingVoucher?: ExpenseVoucherRecord | null;
  availableCategories: string[];
  onClose: () => void;
  onSaved: (saved: ExpenseVoucherRecord, isEdit: boolean) => void;
  onAddCustomCategory?: (newCategory: string) => void;
  onRenameCustomCategory?: (oldCategory: string, newCategory: string) => void | Promise<void>;
  onDeleteCustomCategory?: (categoryToDelete: string) => void;
}

function parseRawNumber(input: string): number {
  const digits = (input || '').replace(/[^\d]/g, '');
  if (!digits) return 0;
  return Number(digits) || 0;
}

function getTodayIso(): string {
  const d = getSystemToday();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const ExpenseVoucherModal: React.FC<ExpenseVoucherModalProps> = ({
  open,
  editingVoucher,
  availableCategories,
  onClose,
  onSaved,
  onAddCustomCategory,
  onRenameCustomCategory,
  onDeleteCustomCategory,
}) => {
  const [title, setTitle] = useState<string>('');
  const [category, setCategory] = useState<string>('');
  const [amountStr, setAmountStr] = useState<string>('');
  const [expenseDate, setExpenseDate] = useState<string>(getTodayIso);
  const [paymentMethod, setPaymentMethod] = useState<'transfer' | 'cash'>('transfer');
  const [note, setNote] = useState<string>('');
  const [managingCats, setManagingCats] = useState<boolean>(false);
  const [newCatInput, setNewCatInput] = useState<string>('');
  const [editingCatName, setEditingCatName] = useState<string | null>(null);
  const [editingCatDraft, setEditingCatDraft] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);

  useEffect(() => {
    if (!open) return;
    setNewCatInput('');
    setEditingCatName(null);
    setEditingCatDraft('');
    if (editingVoucher) {
      setManagingCats(false);
      setTitle(editingVoucher.title);
      setCategory(editingVoucher.category || '');
      setAmountStr(String(Math.round(editingVoucher.amount || 0)));
      setExpenseDate(editingVoucher.expenseDate || getTodayIso());
      setPaymentMethod(editingVoucher.paymentMethod === 'cash' ? 'cash' : 'transfer');
      setNote(editingVoucher.note || '');
    } else {
      setTitle('');
      setCategory((prev) =>
        prev && availableCategories.includes(prev) ? prev : availableCategories[0] || '',
      );
      setManagingCats(availableCategories.length === 0);
      setAmountStr('');
      setExpenseDate(getTodayIso());
      setPaymentMethod('transfer');
      setNote('');
    }
  }, [open, editingVoucher]);

  const categoryOptions = useMemo<FilterSelectOption[]>(() => {
    const base = [...availableCategories];
    // Chỉ giữ tạm giá trị cũ khi đang sửa phiếu cũ có loại chi chưa nằm trong danh sách cố định
    if (editingVoucher?.category && !base.includes(editingVoucher.category)) {
      base.push(editingVoucher.category);
    }
    return base.map((c) => ({ value: c, label: c }));
  }, [availableCategories, editingVoucher]);

  const handleConfirmAddCat = () => {
    const trimmed = newCatInput.trim();
    if (!trimmed) return;
    if (availableCategories.some((c) => c.toLowerCase() === trimmed.toLowerCase())) {
      showNotify('error', `Loại chi "${trimmed}" đã tồn tại!`);
      return;
    }
    onAddCustomCategory?.(trimmed);
    setCategory(trimmed);
    setNewCatInput('');
    showNotify('success', `Đã thêm loại chi "${trimmed}"`);
  };

  const handleConfirmRenameCat = async (oldName: string) => {
    const trimmed = editingCatDraft.trim();
    if (!trimmed) {
      setEditingCatName(null);
      return;
    }
    if (trimmed === oldName) {
      setEditingCatName(null);
      return;
    }
    if (
      availableCategories.some(
        (c) => c !== oldName && c.toLowerCase() === trimmed.toLowerCase(),
      )
    ) {
      showNotify('error', `Loại chi "${trimmed}" đã tồn tại!`);
      return;
    }
    await onRenameCustomCategory?.(oldName, trimmed);
    if (category === oldName) {
      setCategory(trimmed);
    }
    setEditingCatName(null);
    setEditingCatDraft('');
    showNotify('success', `Đã đổi tên "${oldName}" → "${trimmed}"`);
  };

  const handleConfirmDeleteCat = (catName: string) => {
    if (!window.confirm(`Xoá loại chi "${catName}" khỏi danh sách mặc định?`)) {
      return;
    }
    onDeleteCustomCategory?.(catName);
    if (category === catName) {
      const remaining = availableCategories.filter((c) => c !== catName);
      setCategory(remaining[0] || '');
    }
    if (editingCatName === catName) {
      setEditingCatName(null);
    }
    showNotify('success', `Đã xoá loại chi "${catName}"`);
  };

  const handleSubmit = async () => {
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      showNotify('error', 'Vui lòng nhập tên khoản chi!');
      return;
    }
    const amount = parseRawNumber(amountStr);
    if (amount <= 0) {
      showNotify('error', 'Vui lòng nhập số tiền chi lớn hơn 0!');
      return;
    }

    const resolvedCategory = category.trim();
    if (!resolvedCategory) {
      showNotify('error', 'Vui lòng chọn hoặc tạo 1 loại chi mặc định trước khi lưu!');
      return;
    }

    try {
      setSubmitting(true);
      const payload = {
        expenseDate: expenseDate || getTodayIso(),
        title: cleanTitle,
        category: resolvedCategory,
        amount,
        paymentMethod,
        note: note.trim() || null,
      };

      if (editingVoucher) {
        const updated = await httpRequest<ExpenseVoucherRecord>(
          `/expense-vouchers/${editingVoucher.id}`,
          {
            method: 'PATCH',
            body: JSON.stringify(payload),
          },
        );
        onSaved(updated, true);
        showNotify('success', `Đã cập nhật phiếu chi ${updated.code}`);
      } else {
        const created = await httpRequest<ExpenseVoucherRecord>(
          '/expense-vouchers',
          {
            method: 'POST',
            body: JSON.stringify(payload),
          },
        );
        onSaved(created, false);
        showNotify(
          'success',
          `Đã tạo phiếu chi ${created.code} (${fmtSpace(created.amount)} đ)`,
        );
      }
      onClose();
    } catch (err: any) {
      showNotify('error', err?.message || 'Không thể lưu phiếu chi!');
    } finally {
      setSubmitting(false);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-[2px] p-4"
      onClick={() => !submitting && onClose()}
    >
      <div
        className="w-full max-w-2xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header đen chuẩn hệ thống */}
        <div className="bg-[#0b1329] text-white px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-500/20 border border-blue-400/40 text-blue-300 flex items-center justify-center">
              <ToolOutlined className="text-lg" />
            </div>
            <div>
              <h3 className="text-base font-black uppercase tracking-wide">
                {editingVoucher
                  ? `SỬA PHIẾU CHI — ${editingVoucher.code}`
                  : 'THÊM NHANH KHOẢN CHI — LẬP PHIẾU CHI'}
              </h3>
              <p className="text-xs text-slate-300 mt-0.5">
                Lưu trực tiếp vào MySQL, tự động cộng vào chi phí vận hành &amp; đồng bộ Telegram AI Agent
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => !submitting && onClose()}
            className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center transition cursor-pointer"
          >
            <CloseOutlined />
          </button>
        </div>

        {/* Nội dung form chuẩn UI các trang */}
        <div className="p-6 space-y-4 text-xs">
          <div>
            <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
              Khoản chi <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleSubmit();
              }}
              placeholder="VD: Cọc mua nồi cánh khuấy, Sửa máy đóng nắp, Đổ xăng xe tải..."
              className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-extrabold text-slate-700">
                  Loại chi <span className="text-rose-500">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setManagingCats((v) => !v);
                    setEditingCatName(null);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 hover:text-blue-700 cursor-pointer"
                >
                  <SettingOutlined />
                  <span>{managingCats ? 'Xong' : 'Quản lý loại chi'}</span>
                </button>
              </div>
              {managingCats ? (
                <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-2.5 space-y-2">
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={newCatInput}
                      onChange={(e) => setNewCatInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleConfirmAddCat();
                      }}
                      placeholder="Thêm loại chi cố định..."
                      className="flex-1 h-8 rounded-lg border border-blue-300 bg-white px-2.5 text-xs font-bold text-slate-900 focus:border-blue-600 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleConfirmAddCat}
                      className="inline-flex items-center gap-1 h-8 rounded-lg bg-blue-600 hover:bg-blue-700 px-3 text-xs font-extrabold text-white cursor-pointer"
                    >
                      <PlusOutlined />
                      <span>Thêm</span>
                    </button>
                  </div>

                  {availableCategories.length === 0 ? (
                    <div className="text-[11px] text-slate-500 italic px-1 py-1">
                      Chưa có loại chi nào. Hãy thêm các loại chi mặc định ở ô trên.
                    </div>
                  ) : (
                    <div className="max-h-40 overflow-y-auto space-y-1 pr-0.5">
                      {availableCategories.map((cat) => {
                        const isEditingThis = editingCatName === cat;
                        return (
                          <div
                            key={cat}
                            className="flex items-center justify-between gap-1.5 rounded-lg bg-white border border-slate-200 px-2.5 py-1.5"
                          >
                            {isEditingThis ? (
                              <>
                                <input
                                  type="text"
                                  autoFocus
                                  value={editingCatDraft}
                                  onChange={(e) => setEditingCatDraft(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') void handleConfirmRenameCat(cat);
                                    if (e.key === 'Escape') setEditingCatName(null);
                                  }}
                                  className="flex-1 h-7 rounded border border-blue-400 px-2 text-xs font-bold text-slate-900 focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => void handleConfirmRenameCat(cat)}
                                  title="Lưu tên mới"
                                  className="w-7 h-7 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center cursor-pointer"
                                >
                                  <CheckOutlined className="text-[11px]" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingCatName(null)}
                                  title="Hủy"
                                  className="w-7 h-7 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer"
                                >
                                  <CloseOutlined className="text-[11px]" />
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCategory(cat);
                                    setManagingCats(false);
                                  }}
                                  className={`flex-1 text-left text-xs font-bold truncate cursor-pointer ${
                                    category === cat
                                      ? 'text-blue-700'
                                      : 'text-slate-800 hover:text-blue-600'
                                  }`}
                                  title="Bấm để chọn loại chi này"
                                >
                                  {cat}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingCatName(cat);
                                    setEditingCatDraft(cat);
                                  }}
                                  title="Sửa tên loại chi"
                                  className="w-7 h-7 rounded-md text-slate-500 hover:text-blue-600 hover:bg-blue-50 flex items-center justify-center cursor-pointer"
                                >
                                  <EditOutlined className="text-xs" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleConfirmDeleteCat(cat)}
                                  title="Xoá loại chi"
                                  className="w-7 h-7 rounded-md text-slate-500 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center cursor-pointer"
                                >
                                  <DeleteOutlined className="text-xs" />
                                </button>
                              </>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <SearchableFilterSelect
                  value={category}
                  onChange={(val) => setCategory(val)}
                  options={categoryOptions}
                  placeholder="Chọn loại chi..."
                  searchPlaceholder="Tìm nhanh loại chi..."
                  emptyText="Chưa có loại chi nào — bấm 'Quản lý loại chi'"
                />
              )}
            </div>

            <div>
              <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                Ngày chi
              </label>
              <SingleDatePicker
                value={expenseDate}
                onChange={(nextIso) => setExpenseDate(nextIso)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
            <div className="sm:col-span-5">
              <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                Số tiền chi (VNĐ) <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <input
                  type="text"
                  inputMode="numeric"
                  value={
                    parseRawNumber(amountStr) > 0
                      ? fmtSpace(parseRawNumber(amountStr))
                      : ''
                  }
                  onChange={(e) => setAmountStr(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleSubmit();
                  }}
                  placeholder="VD: 1 000 000"
                  className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3.5 pr-8 text-right text-sm font-black text-slate-900 focus:border-blue-600 focus:outline-none"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                  đ
                </span>
              </div>
            </div>

            <div className="sm:col-span-3">
              <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                Hình thức
              </label>
              <FormControl fullWidth size="small">
                <Select
                  value={paymentMethod}
                  onChange={(e) =>
                    setPaymentMethod(
                      e.target.value === 'cash' ? 'cash' : 'transfer',
                    )
                  }
                  sx={commonSelectSx}
                  MenuProps={commonMenuProps}
                >
                  <MenuItem value="transfer">Chuyển khoản</MenuItem>
                  <MenuItem value="cash">Tiền mặt</MenuItem>
                </Select>
              </FormControl>
            </div>

            <div className="sm:col-span-4">
              <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                Ghi chú
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleSubmit();
                }}
                placeholder="VD: CK anh Hùng xưởng inox..."
                className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-3">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="h-10 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 px-5 text-xs font-bold text-slate-700 transition cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleSubmit()}
            className="inline-flex items-center gap-2 h-10 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 px-6 text-xs font-extrabold text-white shadow-sm transition cursor-pointer"
          >
            <CheckCircleOutlined />
            <span>
              {submitting
                ? 'Đang lưu...'
                : editingVoucher
                  ? 'Lưu thay đổi'
                  : 'Xác nhận lập phiếu chi'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
