import React, { useEffect, useMemo, useState } from 'react';
import { FormControl, MenuItem, Select } from '@mui/material';
import {
  CheckCircleOutlined,
  CloseOutlined,
  DollarOutlined,
} from '@ant-design/icons';
import { httpRequest } from '../../../lib/httpClient';
import {
  formatSpaceNumber as fmtSpace,
  getSystemToday,
  parseOrderDate,
} from '../../../lib/formatters';
import {
  MASTER_KEYS,
  MasterCustomer,
  MasterLocation,
  useMasterList,
} from '../../../lib/masterDataStore';
import {
  calcOrderTotals,
  getUnifiedOrdersList,
  SharedApprovedOrderRecord,
} from '../../../lib/kitchenProductionStore';
import {
  FilterSelectOption,
  SearchableFilterSelect,
} from '../../../components/ui/SearchableFilterSelect';
import {
  DateRangePicker,
  DateRangePickerValue,
  SingleDatePicker,
} from '../../../components/ui/DateRangePicker';
import { commonMenuProps, commonSelectSx } from '../../../styles/commonUiTheme';
import { showNotify } from '../../../lib/notify';

export interface DebtReceiptRecord {
  id: number;
  code: string;
  customerId: number;
  customerCode: string;
  customerName: string;
  locationId: number | null;
  locationName: string | null;
  receiptDate: string; // YYYY-MM-DD
  periodFrom: string | null;
  periodTo: string | null;
  amount: number;
  paymentMethod: string;
  note: string | null;
  createdBy: number;
  createdByName: string;
  createdAt: string;
}

export interface DebtReceiptModalDefaults {
  customerId?: number | null;
  locationId?: number | null;
  periodFrom?: string; // YYYY-MM-DD
  periodTo?: string; // YYYY-MM-DD
  suggestedAmount?: number;
  defaultNote?: string;
}

export interface DebtReceiptModalProps {
  open: boolean;
  defaults?: DebtReceiptModalDefaults | null;
  allOrders?: SharedApprovedOrderRecord[];
  debtReceipts?: DebtReceiptRecord[];
  onClose: () => void;
  onCreated?: (created: DebtReceiptRecord) => void;
}

function parseRawNumber(input: string): number {
  const digits = (input || '').replace(/[^\d]/g, '');
  if (!digits) return 0;
  return Number(digits) || 0;
}

function isoToDate(iso?: string | null): Date | undefined {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso.trim())) return undefined;
  const [y, m, d] = iso.trim().split('-').map(Number);
  return new Date(y, m - 1, d, 0, 0, 0);
}

function dateToIso(d?: Date | null): string {
  if (!d) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getOrderIsoDate(dateStr?: string | null): string {
  const d = parseOrderDate(dateStr || '');
  if (!d) return '';
  return dateToIso(d);
}

export const DebtReceiptModal: React.FC<DebtReceiptModalProps> = ({
  open,
  defaults,
  allOrders: propOrders,
  debtReceipts: propReceipts,
  onClose,
  onCreated,
}) => {
  const { list: masterCustomers } = useMasterList<MasterCustomer>(
    MASTER_KEYS.customers,
  );
  const { list: masterLocations } = useMasterList<MasterLocation>(
    MASTER_KEYS.locations,
  );

  const [customerId, setCustomerId] = useState<string>('');
  const [locationId, setLocationId] = useState<string>('');
  const [periodRange, setPeriodRange] = useState<DateRangePickerValue>({});
  const [receiptDate, setReceiptDate] = useState<string>('');
  const [amountStr, setAmountStr] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<'transfer' | 'cash'>('transfer');
  const [note, setNote] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [fetchedReceipts, setFetchedReceipts] = useState<DebtReceiptRecord[]>([]);

  const effectiveOrders = useMemo(
    () => propOrders ?? getUnifiedOrdersList(),
    [propOrders, open],
  );
  const effectiveReceipts = propReceipts ?? fetchedReceipts;

  // Khởi tạo giá trị mặc định mỗi khi mở modal
  useEffect(() => {
    if (!open) return;
    const todayIso = dateToIso(getSystemToday());
    setCustomerId(defaults?.customerId ? String(defaults.customerId) : '');
    setLocationId(defaults?.locationId ? String(defaults.locationId) : '');
    setPeriodRange({
      from: isoToDate(defaults?.periodFrom),
      to: isoToDate(defaults?.periodTo),
    });
    setReceiptDate(todayIso);
    setAmountStr(
      defaults?.suggestedAmount && defaults.suggestedAmount > 0
        ? String(Math.round(defaults.suggestedAmount))
        : '',
    );
    setPaymentMethod('transfer');
    setNote(defaults?.defaultNote ?? '');

    if (!propReceipts) {
      void httpRequest<DebtReceiptRecord[]>('/debt-receipts')
        .then((rows) => {
          if (Array.isArray(rows)) setFetchedReceipts(rows);
        })
        .catch(() => {});
    }
  }, [open, defaults, propReceipts]);

  const customerOptions = useMemo<FilterSelectOption[]>(
    () =>
      masterCustomers
        .filter((c) => c.active !== false)
        .map((c) => ({ value: String(c.id), label: c.name }))
        .sort((a, b) => a.label.localeCompare(b.label, 'vi')),
    [masterCustomers],
  );

  const locationOptions = useMemo<FilterSelectOption[]>(
    () =>
      masterLocations
        .filter(
          (l) =>
            l.active !== false &&
            String(l.customerId) === String(customerId),
        )
        .map((l) => ({ value: String(l.id), label: l.name }))
        .sort((a, b) => a.label.localeCompare(b.label, 'vi')),
    [masterLocations, customerId],
  );

  // Tự tính phát sinh kỳ đang chọn + tổng công nợ còn lại của khách hàng
  const debtInfo = useMemo(() => {
    const custIdNum = Number(customerId);
    if (!custIdNum) {
      return { periodBilled: 0, periodCount: 0, customerRemaining: 0 };
    }
    const custObj = masterCustomers.find((c) => Number(c.id) === custIdNum);
    const custNameLower = (custObj?.name || '').trim().toLowerCase();
    const locObj = locationId
      ? masterLocations.find((l) => Number(l.id) === Number(locationId))
      : null;
    const locNameLower = (locObj?.name || '').trim().toLowerCase();

    const fromIso = dateToIso(periodRange.from);
    const toIso = dateToIso(periodRange.to);

    let periodBilled = 0;
    let periodCount = 0;
    let totalAllTimeBilled = 0;

    effectiveOrders.forEach((ord) => {
      if (
        !(ord.kind === 'pxk' || ord.code.startsWith('PXK')) ||
        (ord as any).status === 'cancelled'
      ) {
        return;
      }
      const matchCust =
        Number((ord as any).customerId) === custIdNum ||
        (ord.customerName || '').trim().toLowerCase() === custNameLower;
      if (!matchCust) return;

      const amt = calcOrderTotals(ord).afterVat;
      totalAllTimeBilled += amt;

      if (locObj) {
        const matchLoc =
          Number((ord as any).locationId) === Number(locObj.id) ||
          (ord.locationName || '').trim().toLowerCase() === locNameLower;
        if (!matchLoc) return;
      }

      const iso = getOrderIsoDate(ord.dateStr);
      if (!iso) return;
      if (fromIso && iso < fromIso) return;
      if (toIso && iso > toIso) return;

      periodBilled += amt;
      periodCount += 1;
    });

    const totalAllTimePaid = effectiveReceipts
      .filter(
        (r) =>
          r.customerId === custIdNum ||
          r.customerName.trim().toLowerCase() === custNameLower,
      )
      .reduce((s, r) => s + Number(r.amount || 0), 0);

    const openingDebt = Number(custObj?.openingDebt ?? 0);
    const customerRemaining = Math.max(
      0,
      openingDebt + totalAllTimeBilled - totalAllTimePaid,
    );

    return { periodBilled, periodCount, customerRemaining };
  }, [
    customerId,
    locationId,
    periodRange,
    masterCustomers,
    masterLocations,
    effectiveOrders,
    effectiveReceipts,
  ]);

  const handleSubmit = async () => {
    const custIdNum = Number(customerId);
    if (!custIdNum || Number.isNaN(custIdNum)) {
      showNotify('error', 'Vui lòng chọn khách hàng cần thu nợ!');
      return;
    }
    const amount = parseRawNumber(amountStr);
    if (amount <= 0) {
      showNotify('error', 'Vui lòng nhập số tiền thu lớn hơn 0!');
      return;
    }

    try {
      setSubmitting(true);
      const created = await httpRequest<DebtReceiptRecord>('/debt-receipts', {
        method: 'POST',
        body: JSON.stringify({
          customerId: custIdNum,
          locationId: locationId ? Number(locationId) : null,
          receiptDate: receiptDate || undefined,
          periodFrom: dateToIso(periodRange.from) || null,
          periodTo: dateToIso(periodRange.to) || null,
          amount,
          paymentMethod,
          note: note.trim() || null,
        }),
      });
      window.dispatchEvent(new Event('vt-debt-receipts-changed'));
      onCreated?.(created);
      onClose();
      showNotify(
        'success',
        `Đã lập phiếu thu ${created.code} (${fmtSpace(created.amount)} đ) cho ${created.customerName}`,
      );
    } catch (err: any) {
      showNotify('error', err?.message || 'Không thể lập phiếu thu!');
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
              <DollarOutlined className="text-lg" />
            </div>
            <div>
              <h3 className="text-base font-black uppercase tracking-wide">
                THU NỢ NHANH — LẬP PHIẾU THU
              </h3>
              <p className="text-xs text-slate-300 mt-0.5">
                Ghi nhận phiếu thu trừ trực tiếp vào tổng công nợ &amp; đồng bộ 2 chiều Báo cáo tháng / Doanh thu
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

        {/* Nội dung form rộng rãi */}
        <div className="p-6 space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                Khách hàng <span className="text-rose-500">*</span>
              </label>
              <SearchableFilterSelect
                value={customerId}
                onChange={(val) => {
                  setCustomerId(val);
                  setLocationId('');
                }}
                options={customerOptions}
                placeholder="Chọn khách hàng..."
                searchPlaceholder="Tìm nhanh khách hàng..."
              />
            </div>

            <div>
              <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                Địa điểm (để trống = thu chung cả khách hàng)
              </label>
              <SearchableFilterSelect
                value={locationId}
                onChange={(val) => setLocationId(val)}
                disabled={!customerId}
                options={locationOptions}
                placeholder="Tất cả địa điểm (Thu chung KH)"
                searchPlaceholder="Tìm nhanh địa điểm..."
              />
            </div>
          </div>

          {/* Kỳ công nợ dùng DateRangePicker chuẩn chung của hệ thống */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                Thu cho kỳ công nợ (Từ ngày → Đến ngày)
              </label>
              <DateRangePicker
                value={periodRange}
                onChange={(next) => setPeriodRange(next)}
                placeholder={['Từ ngày', 'Đến ngày']}
              />
            </div>

            <div>
              <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                Ngày thu tiền
              </label>
              <SingleDatePicker
                value={receiptDate}
                onChange={(nextIso) => setReceiptDate(nextIso)}
              />
            </div>
          </div>

          {customerId && (
            <div className="rounded-xl bg-slate-50 border border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
              <div className="text-xs text-slate-600">
                Phát sinh kỳ chọn ({debtInfo.periodCount} PXK):{' '}
                <strong className="text-slate-900">
                  {fmtSpace(debtInfo.periodBilled)} đ
                </strong>
                {' • '}Tổng còn nợ:{' '}
                <strong className="text-rose-700">
                  {fmtSpace(debtInfo.customerRemaining)} đ
                </strong>
              </div>
              <div className="flex items-center gap-2">
                {debtInfo.periodBilled > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setAmountStr(String(Math.round(debtInfo.periodBilled)))
                    }
                    className="h-8 rounded-lg bg-white hover:bg-blue-50 border border-blue-200 px-3 text-xs font-bold text-blue-700 transition cursor-pointer"
                  >
                    Điền theo kỳ
                  </button>
                )}
                {debtInfo.customerRemaining > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setAmountStr(String(Math.round(debtInfo.customerRemaining)))
                    }
                    className="h-8 rounded-lg bg-white hover:bg-emerald-50 border border-emerald-200 px-3 text-xs font-bold text-emerald-700 transition cursor-pointer"
                  >
                    Thu hết nợ
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
            <div className="sm:col-span-5">
              <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                Số tiền thu (VNĐ) <span className="text-rose-500">*</span>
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
                  placeholder="VD: 15 000 000"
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
                placeholder="VD: CK VCB đợt 1..."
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
            <span>{submitting ? 'Đang lưu...' : 'Xác nhận lập phiếu thu'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
