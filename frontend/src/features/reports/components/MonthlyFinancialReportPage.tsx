import React, { useState, useEffect, useMemo } from 'react';
import { httpRequest } from '../../../lib/httpClient';
import {
  CalendarOutlined,
  DollarOutlined,
  WalletOutlined,
  AccountBookOutlined,
  PrinterOutlined,
  FileExcelOutlined,
  BankOutlined,
} from '@ant-design/icons';
import {
  getSystemToday,
  parseOrderDate,
  parseRawNumber,
  formatIsoToVn,
  formatSpaceNumber as fmtSpace,
} from '../../../lib/formatters';
import {
  SharedApprovedOrderRecord,
  calcOrderTotals,
  getUnifiedOrdersList,
  KITCHEN_PRODUCTION_EVENT,
  syncOrdersFromBackend,
} from '../../../lib/kitchenProductionStore';
import {
  MASTER_KEYS,
  MasterCustomer,
  MasterLocation,
  MasterProduct,
  MasterShipper,
  createCustomerResolver,
  readMasterList,
  useMasterList,
} from '../../../lib/masterDataStore';
import { getAllBatchRecipes } from '../../../lib/batchConversionStore';
import { useShipperProductFees } from '../../../lib/shipperProductFeesStore';
import {
  DateRangePicker,
  DateRangePickerValue,
} from '../../../components/ui/DateRangePicker';
import {
  DebtReceiptModal,
  DebtReceiptModalDefaults,
  DebtReceiptRecord,
} from './DebtReceiptModal';
import {
  DEFAULT_EXPENSE_CATEGORIES,
  ExpenseVoucherModal,
  ExpenseVoucherRecord,
} from './ExpenseVoucherModal';
import { showNotify } from '../../../lib/notify';
import {
  ShipperTripDetail,
  ShipperProductSummary,
  ShipperSalaryGroup,
  UnpaidCustomerSummary,
} from './monthly/types';
import { ShipperSalaryDetailModal } from './monthly/ShipperSalaryDetailModal';
import { CustomerLocationDebtModal } from './monthly/CustomerLocationDebtModal';
import { ExpenseVouchersPanel } from './monthly/ExpenseVouchersPanel';
import { FixedExpensesPanel } from './monthly/FixedExpensesPanel';
import { CustomerDebtSummaryTable } from './monthly/CustomerDebtSummaryTable';
import { DebtReceiptHistoryTable } from './monthly/DebtReceiptHistoryTable';

const STORAGE_KEY_MONTHLY_EXPENSES = 'vietthang_monthly_report_expenses_v1';

export interface VariableExpenseItem {
  id: string;
  name: string;
  amount: number;
  note?: string;
}

export interface MonthlyExpenseSheet {
  monthKey: string; // YYYY-MM
  fixed: {
    managementSalary: number; // Lương
    rent: number; // Thuê nhà / mặt bằng
    utilities: number; // Điện, nước, mạng
    staffSalary: number; // Lương nhân viên
  };
  variable: VariableExpenseItem[];
}

function getOrderIsoDate(dateStr?: string | null): string {
  const d = parseOrderDate(dateStr || '');
  if (!d) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getMonthBounds(monthKey: string): {
  startIso: string;
  endIso: string;
  nextMonthStartIso: string;
} {
  const [y, m] = monthKey.split('-').map(Number);
  const startIso = `${y}-${String(m).padStart(2, '0')}-01`;
  const lastDay = new Date(y, m, 0).getDate();
  const endIso = `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
  const nextY = m === 12 ? y + 1 : y;
  const nextM = m === 12 ? 1 : m + 1;
  const nextMonthStartIso = `${nextY}-${String(nextM).padStart(2, '0')}-01`;
  return { startIso, endIso, nextMonthStartIso };
}

function readAllExpenseSheets(): Record<string, MonthlyExpenseSheet> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_MONTHLY_EXPENSES);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (err) {
    console.error('[MonthlyFinancialReportPage] Lỗi đọc chi phí tháng từ cache:', err);
    return {};
  }
}

function getExpenseSheetForMonth(monthKey: string): MonthlyExpenseSheet {
  const all = readAllExpenseSheets();
  if (all[monthKey]) {
    return {
      monthKey,
      fixed: {
        managementSalary: Number(all[monthKey].fixed?.managementSalary) || 0,
        rent: Number(all[monthKey].fixed?.rent) || 0,
        utilities: Number(all[monthKey].fixed?.utilities) || 0,
        staffSalary: Number(all[monthKey].fixed?.staffSalary) || 0,
      },
      variable: Array.isArray(all[monthKey].variable)
        ? all[monthKey].variable
        : [],
    };
  }
  return {
    monthKey,
    fixed: {
      managementSalary: 0,
      rent: 0,
      utilities: 0,
      staffSalary: 0,
    },
    variable: [],
  };
}

function saveExpenseSheetForMonth(sheet: MonthlyExpenseSheet) {
  try {
    const all = readAllExpenseSheets();
    all[sheet.monthKey] = sheet;
    const rawJson = JSON.stringify(all);
    localStorage.setItem(STORAGE_KEY_MONTHLY_EXPENSES, rawJson);
    void httpRequest('/settings', {
      method: 'PUT',
      body: JSON.stringify({
        settings: [
          {
            settingKey: STORAGE_KEY_MONTHLY_EXPENSES,
            settingValue: rawJson,
            description: 'Chi phí cố định và phát sinh theo tháng',
          },
        ],
      }),
    }).catch(() => {});
  } catch (err) {
    console.error('[MonthlyFinancialReportPage] Lỗi lưu chi phí tháng vào cache:', err);
  }
}

export const MonthlyFinancialReportPage: React.FC = () => {
  const sysToday = getSystemToday();
  const defaultMonthKey = `${sysToday.getFullYear()}-${String(
    sysToday.getMonth() + 1,
  ).padStart(2, '0')}`;

  // Mặc định chọn trọn 1 tháng hiện tại (từ ngày 01 đến cuối tháng), cho phép chọn khoảng ngày tự do như các trang khác
  const [dateRange, setDateRange] = useState<DateRangePickerValue>(() => {
    const y = sysToday.getFullYear();
    const m = sysToday.getMonth();
    return {
      from: new Date(y, m, 1, 0, 0, 0),
      to: new Date(y, m + 1, 0, 23, 59, 59),
    };
  });

  const periodStartIso = useMemo(() => {
    const d = dateRange.from;
    if (!d) return getMonthBounds(defaultMonthKey).startIso;
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, [dateRange.from, defaultMonthKey]);

  const periodEndIso = useMemo(() => {
    const d = dateRange.to ?? dateRange.from;
    if (!d) return getMonthBounds(defaultMonthKey).endIso;
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, [dateRange.to, dateRange.from, defaultMonthKey]);

  const selectedMonthKey = periodStartIso.slice(0, 7);

  const shiftByMonth = (delta: number) => {
    const base = dateRange.from ?? sysToday;
    const nextY = base.getFullYear();
    const nextM = base.getMonth() + delta;
    setDateRange({
      from: new Date(nextY, nextM, 1, 0, 0, 0),
      to: new Date(nextY, nextM + 1, 0, 23, 59, 59),
    });
  };

  const [allOrders, setAllOrders] = useState<SharedApprovedOrderRecord[]>(() =>
    getUnifiedOrdersList(),
  );
  const [masterProducts, setMasterProducts] = useState<MasterProduct[]>(() =>
    readMasterList<MasterProduct>(MASTER_KEYS.products),
  );
  const { list: masterShippers } = useMasterList<MasterShipper>(MASTER_KEYS.shippers);
  const { list: masterLocations } = useMasterList<MasterLocation>(MASTER_KEYS.locations);
  const { list: masterCustomers, upsert: upsertMasterCustomer } =
    useMasterList<MasterCustomer>(MASTER_KEYS.customers);
  const { feesMap: shipperProductFeesMap } = useShipperProductFees();
  const [selectedShipperKey, setSelectedShipperKey] = useState<string | null>(null);
  const [editingTripFees, setEditingTripFees] = useState<Record<string, string>>({});
  const [savingTripId, setSavingTripId] = useState<string | null>(null);
  const [recalculatingShip, setRecalculatingShip] = useState(false);
  const [batchRecipes, setBatchRecipes] = useState(() => getAllBatchRecipes());

  // Danh sách phiếu thu công nợ (tải toàn bộ từ MySQL để tính dư nợ gốc lũy kế chính xác)
  const [debtReceipts, setDebtReceipts] = useState<DebtReceiptRecord[]>([]);
  // Danh sách phiếu chi (Mục B — lưu trong MySQL, đồng bộ với Telegram AI Agent)
  const [expenseVouchers, setExpenseVouchers] = useState<ExpenseVoucherRecord[]>([]);
  const [expenseCategoryFilter, setExpenseCategoryFilter] = useState<string>('');
  const [customExpenseCategories, setCustomExpenseCategories] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('vietthang_custom_expense_categories_v1');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [expenseModalOpen, setExpenseModalOpen] = useState<boolean>(false);
  const [editingExpenseVoucher, setEditingExpenseVoucher] =
    useState<ExpenseVoucherRecord | null>(null);
  const [editingOpeningDebt, setEditingOpeningDebt] = useState<Record<string, string>>({});
  const [savingOpeningDebtId, setSavingOpeningDebtId] = useState<number | null>(null);

  // Bộ lọc danh sách Phiếu thu bên dưới Mục C
  const [receiptFilterCustomerId, setReceiptFilterCustomerId] = useState<string>('');
  const [receiptShowAllMonths, setReceiptShowAllMonths] = useState<boolean>(false);

  // Popup 1: Chi tiết công nợ từng điểm giao hàng theo bộ lọc thời gian
  const [detailCustomerKey, setDetailCustomerKey] = useState<string | null>(null);
  const [detailFromDate, setDetailFromDate] = useState<string>(() => getMonthBounds(defaultMonthKey).startIso);
  const [detailToDate, setDetailToDate] = useState<string>(() => getMonthBounds(defaultMonthKey).endIso);

  // Popup 2: Thu nợ nhanh (dùng chung DebtReceiptModal)
  const [collectModalOpen, setCollectModalOpen] = useState<boolean>(false);
  const [collectModalDefaults, setCollectModalDefaults] =
    useState<DebtReceiptModalDefaults | null>(null);

  const loadDebtReceipts = async () => {
    try {
      const rows = await httpRequest<DebtReceiptRecord[]>('/debt-receipts');
      if (Array.isArray(rows)) setDebtReceipts(rows);
    } catch {
      // ignore
    }
  };

  const loadExpenseVouchers = async () => {
    try {
      const rows = await httpRequest<ExpenseVoucherRecord[]>('/expense-vouchers');
      if (Array.isArray(rows)) setExpenseVouchers(rows);
    } catch {
      // ignore
    }
  };

  // State Chi phí cố định theo tháng đang chọn
  const [expenseSheet, setExpenseSheet] = useState<MonthlyExpenseSheet>(() =>
    getExpenseSheetForMonth(defaultMonthKey),
  );

  // Tải lại bảng chi phí khi đổi tháng & đồng bộ từ MySQL
  useEffect(() => {
    setExpenseSheet(getExpenseSheetForMonth(selectedMonthKey));
    void httpRequest<{ values?: Record<string, string> }>('/settings')
      .then((res) => {
        const remoteRaw = res?.values?.[STORAGE_KEY_MONTHLY_EXPENSES];
        if (remoteRaw) {
          localStorage.setItem(STORAGE_KEY_MONTHLY_EXPENSES, remoteRaw);
          setExpenseSheet(getExpenseSheetForMonth(selectedMonthKey));
        }
        const remoteCatsRaw = res?.values?.['vietthang_custom_expense_categories_v1'];
        if (remoteCatsRaw) {
          try {
            const parsed = JSON.parse(remoteCatsRaw);
            if (Array.isArray(parsed)) {
              localStorage.setItem('vietthang_custom_expense_categories_v1', remoteCatsRaw);
              setCustomExpenseCategories(parsed);
            }
          } catch {
            // ignore
          }
        }
      })
      .catch(() => {});
  }, [selectedMonthKey]);

  useEffect(() => {
    void loadDebtReceipts();
    void loadExpenseVouchers();
    const reload = () => {
      setAllOrders(getUnifiedOrdersList());
      setMasterProducts(readMasterList<MasterProduct>(MASTER_KEYS.products));
      setBatchRecipes(getAllBatchRecipes());
    };
    window.addEventListener(KITCHEN_PRODUCTION_EVENT, reload);
    window.addEventListener('vt-master-data-changed', reload);
    window.addEventListener('storage', reload);
    return () => {
      window.removeEventListener(KITCHEN_PRODUCTION_EVENT, reload);
      window.removeEventListener('vt-master-data-changed', reload);
      window.removeEventListener('storage', reload);
    };
  }, []);

  // Lưu thay đổi chi phí cố định
  const handleFixedChange = (
    field: keyof MonthlyExpenseSheet['fixed'],
    rawValue: string,
  ) => {
    const num = parseRawNumber(rawValue);
    setExpenseSheet((prev) => {
      const next: MonthlyExpenseSheet = {
        ...prev,
        fixed: {
          ...prev.fixed,
          [field]: num,
        },
      };
      saveExpenseSheetForMonth(next);
      return next;
    });
  };

  const persistCustomExpenseCategories = (next: string[]) => {
    const rawJson = JSON.stringify(next);
    try {
      localStorage.setItem('vietthang_custom_expense_categories_v1', rawJson);
    } catch {
      // ignore
    }
    void httpRequest('/settings', {
      method: 'PUT',
      body: JSON.stringify({
        settings: [
          {
            settingKey: 'vietthang_custom_expense_categories_v1',
            settingValue: rawJson,
            description: 'Danh sách loại chi phí mặc định do người dùng cấu hình',
          },
        ],
      }),
    }).catch(() => {});
  };

  const handleAddCustomExpenseCategory = (newCat: string) => {
    const trimmed = newCat.trim();
    if (!trimmed) return;
    setCustomExpenseCategories((prev) => {
      if (prev.some((c) => c.toLowerCase() === trimmed.toLowerCase())) return prev;
      const next = [...prev, trimmed];
      persistCustomExpenseCategories(next);
      return next;
    });
  };

  const handleRenameCustomExpenseCategory = async (
    oldCat: string,
    newCat: string,
  ) => {
    const trimmed = newCat.trim();
    if (!trimmed || trimmed === oldCat) return;
    setCustomExpenseCategories((prev) => {
      const next = prev.map((c) => (c === oldCat ? trimmed : c));
      const deduped = Array.from(new Set(next));
      persistCustomExpenseCategories(deduped);
      return deduped;
    });
    if (expenseCategoryFilter === oldCat) {
      setExpenseCategoryFilter(trimmed);
    }
    // Đồng bộ tên loại chi mới cho các phiếu chi đã tạo trước đó có cùng loại chi cũ
    const affected = expenseVouchers.filter((v) => v.category === oldCat);
    if (affected.length > 0) {
      setExpenseVouchers((prev) =>
        prev.map((v) => (v.category === oldCat ? { ...v, category: trimmed } : v)),
      );
      await Promise.all(
        affected.map((v) =>
          httpRequest(`/expense-vouchers/${v.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ category: trimmed }),
          }).catch(() => {}),
        ),
      );
    }
  };

  const handleDeleteCustomExpenseCategory = (catToDelete: string) => {
    setCustomExpenseCategories((prev) => {
      const next = prev.filter((c) => c !== catToDelete);
      persistCustomExpenseCategories(next);
      return next;
    });
    if (expenseCategoryFilter === catToDelete) {
      setExpenseCategoryFilter('');
    }
  };

  const handleDeleteExpenseVoucher = async (voucher: ExpenseVoucherRecord) => {
    if (
      !window.confirm(
        `Xoá phiếu chi ${voucher.code} — "${voucher.title}" (${fmtSpace(voucher.amount)} đ)?`,
      )
    ) {
      return;
    }
    try {
      await httpRequest(`/expense-vouchers/${voucher.id}`, { method: 'DELETE' });
      setExpenseVouchers((prev) => prev.filter((v) => v.id !== voucher.id));
      showNotify('success', `Đã xoá phiếu chi ${voucher.code}`);
    } catch (err: any) {
      showNotify('error', err?.message || 'Không thể xoá phiếu chi!');
    }
  };

  // Lưu trực tiếp Dư nợ cũ (openingDebt) vào bản ghi Khách hàng trong MySQL
  const handleSaveOpeningDebt = async (
    customerId: number,
    customerName: string,
    currentVal: number,
  ) => {
    const key = String(customerId);
    const rawStr = editingOpeningDebt[key];
    if (rawStr === undefined) return;
    const nextVal = parseRawNumber(rawStr);
    if (nextVal === Math.round(currentVal)) {
      setEditingOpeningDebt((prev) => {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
      return;
    }

    try {
      setSavingOpeningDebtId(customerId);
      const found = masterCustomers.find((c) => Number(c.id) === customerId);
      if (found) {
        upsertMasterCustomer({ ...found, openingDebt: nextVal });
      } else {
        await httpRequest(`/customers/${customerId}`, {
          method: 'PATCH',
          body: JSON.stringify({ openingDebt: nextVal }),
        });
      }
      setEditingOpeningDebt((prev) => {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
      showNotify(
        'success',
        `Đã lưu dư nợ cũ của ${customerName}: ${fmtSpace(nextVal)} đ`,
      );
    } catch (err: any) {
      showNotify('error', err?.message || 'Không thể lưu dư nợ cũ!');
    } finally {
      setSavingOpeningDebtId(null);
    }
  };

  // Mở Popup chi tiết công nợ từng địa điểm của 1 khách hàng
  const openCustomerLocationDetail = (customerName: string) => {
    setDetailFromDate(periodStartIso);
    setDetailToDate(periodEndIso);
    setDetailCustomerKey(customerName);
  };

  // Mở Popup Thu nợ nhanh (dùng chung DebtReceiptModal)
  const openCollectModal = (opts?: {
    customerId?: number | null;
    locationId?: number | null;
    periodFrom?: string;
    periodTo?: string;
    suggestedAmount?: number;
  }) => {
    setCollectModalDefaults({
      customerId: opts?.customerId ?? null,
      locationId: opts?.locationId ?? null,
      periodFrom: opts?.periodFrom || periodStartIso,
      periodTo: opts?.periodTo || periodEndIso,
      suggestedAmount: opts?.suggestedAmount,
    });
    setCollectModalOpen(true);
  };

  // Xoá (hoàn tác) Phiếu thu
  const handleDeleteReceipt = async (receipt: DebtReceiptRecord) => {
    if (
      !window.confirm(
        `Xoá phiếu thu ${receipt.code} (${fmtSpace(receipt.amount)} đ) của ${receipt.customerName}? Công nợ của khách sẽ tự động cộng lại.`,
      )
    ) {
      return;
    }
    try {
      await httpRequest(`/debt-receipts/${receipt.id}`, { method: 'DELETE' });
      setDebtReceipts((prev) => prev.filter((r) => r.id !== receipt.id));
      window.dispatchEvent(new Event('vt-debt-receipts-changed'));
      showNotify('success', `Đã xoá phiếu thu ${receipt.code}`);
    } catch (err: any) {
      showNotify('error', err?.message || 'Không thể xoá phiếu thu!');
    }
  };

  // Map tra cứu Giá Cost 1 SP
  const costPriceMap = useMemo(() => {
    const map = new Map<string, number>();
    masterProducts.forEach((p) => {
      if (p.costPrice && p.costPrice > 0) {
        map.set(p.code, p.costPrice);
      }
    });
    Object.values(batchRecipes).forEach((rec) => {
      if (!map.has(rec.sku) && rec.batchSize > 0) {
        const batchCost = rec.ingredients.reduce(
          (s, i) =>
            s + (Number(i.qtyPerBatch) || 0) * (Number(i.unitPrice) || 0),
          0,
        );
        if (batchCost > 0) {
          map.set(rec.sku, Math.round(batchCost / rec.batchSize));
        }
      }
    });
    return map;
  }, [masterProducts, batchRecipes]);

  // Lọc các Phiếu Xuất Kho (PXK) trong khoảng ngày đang chọn (mặc định trọn 1 tháng)
  const monthOrders = useMemo(() => {
    const baseOrders = allOrders.filter(
      (o) => o.kind === 'pxk' || o.code.startsWith('PXK'),
    );

    return baseOrders.filter((ord) => {
      const iso = getOrderIsoDate(ord.dateStr);
      if (!iso) return false;
      return iso >= periodStartIso && iso <= periodEndIso;
    });
  }, [allOrders, periodStartIso, periodEndIso]);

  // Tổng hợp Lương Ship tự động từ các PXK hiệu lực trong tháng
  // - Khoán: mỗi PXK = 1 chuyến cố định (xóa PXK tự trừ)
  // - Theo số lượng từng sản phẩm: ∑ (SL giao SP_i × Giá ship SP_i) — CHỈ tính SL giao, KHÔNG tính hàng trả
  // - Cách A: PXK đã có shippingFee > 0 giữ nguyên; PXK đang 0 đ tự tính theo bảng giá sản phẩm mới
  const { shipperSalaryGroups, totalShipSalary } = useMemo(() => {
    const shipperById = new Map(masterShippers.map((s) => [String(s.id), s]));
    const shipperByName = new Map(
      masterShippers.map((s) => [s.name.trim().toLowerCase(), s]),
    );
    const locationByName = new Map(
      masterLocations.map((l) => [l.name.trim().toLowerCase(), l]),
    );
    const productByCode = new Map(
      masterProducts.map((p) => [p.code.trim().toLowerCase(), p]),
    );
    const productByName = new Map(
      masterProducts.map((p) => [p.name.trim().toLowerCase(), p]),
    );

    const groupMap = new Map<
      string,
      ShipperSalaryGroup & { _prodMap: Map<string, ShipperProductSummary> }
    >();

    monthOrders.forEach((ord) => {
      const locObj = locationByName.get((ord.locationName || '').trim().toLowerCase());
      const shipperObj =
        (ord.shipperId ? shipperById.get(String(ord.shipperId)) : undefined) ||
        (ord.shipperName
          ? shipperByName.get(ord.shipperName.trim().toLowerCase())
          : undefined) ||
        (locObj?.shipperId ? shipperById.get(String(locObj.shipperId)) : undefined);

      // Bỏ qua các Shipper đã bị ẩn (isHidden / active === false) trong danh mục Đơn vị Ship
      if (shipperObj && shipperObj.active === false) {
        return;
      }

      // Ưu tiên tên mới nhất từ danh mục Shipper (theo shipperId) để đổi tên Shipper tự cập nhật ngay
      const resolvedName =
        (shipperObj?.name || '').trim() || (ord.shipperName || '').trim();
      if (!resolvedName && Number(ord.shippingFee ?? 0) <= 0) {
        return;
      }

      const displayName = resolvedName || 'Chưa gắn ship';
      const deliveredQty = (ord.items || []).reduce(
        (sum, it) => sum + Math.max(0, Number(it.quantity) || 0),
        0,
      );

      const savedAmount = Number(ord.shippingFee ?? 0);
      // Nếu PXK cũ chưa có tiền ship (0 đ), ưu tiên hình thức tính hiện tại của Shipper để khớp bảng giá mới
      const feeType: 'fixed' | 'per_qty' =
        savedAmount > 0
          ? ord.shipFeeType === 'per_qty'
            ? 'per_qty'
            : ord.shipFeeType === 'fixed'
              ? 'fixed'
              : shipperObj?.feeType === 'per_qty'
                ? 'per_qty'
                : 'fixed'
          : shipperObj?.feeType === 'per_qty'
            ? 'per_qty'
            : ord.shipFeeType === 'per_qty'
              ? 'per_qty'
              : 'fixed';

      const shipperProdFees = shipperObj?.id
        ? shipperProductFeesMap[String(shipperObj.id)] ?? {}
        : {};
      const defaultUnitFee = Number(shipperObj?.unitFee ?? 0);

      // Tính bảng giá theo từng sản phẩm (chỉ tính SL giao it.quantity, bỏ qua hàng trả)
      let computedByProducts = 0;
      const itemBreakdownForOrder: Array<{
        key: string;
        sku: string;
        productName: string;
        unit: string;
        qty: number;
        rate: number;
        lineAmount: number;
      }> = [];

      for (const it of ord.items || []) {
        const qty = Math.max(0, Number(it.quantity) || 0);
        if (qty <= 0) continue;
        const prodObj =
          productByCode.get((it.sku || '').trim().toLowerCase()) ||
          productByName.get((it.name || '').trim().toLowerCase());
        const customRate = prodObj ? shipperProdFees[String(prodObj.id)] : undefined;
        const rate =
          customRate !== undefined && customRate !== null && Number.isFinite(Number(customRate))
            ? Math.max(0, Number(customRate))
            : defaultUnitFee;
        const lineAmount = qty * rate;
        computedByProducts += lineAmount;
        const pKey = prodObj
          ? `p_${prodObj.id}`
          : `n_${(it.sku || it.name || '').trim().toLowerCase()}`;
        itemBreakdownForOrder.push({
          key: pKey,
          sku: prodObj?.code || it.sku || '',
          productName: prodObj?.name || it.name || 'Sản phẩm',
          unit: prodObj?.unit || it.unit || 'Chai',
          qty,
          rate,
          lineAmount,
        });
      }

      let amount = Number(ord.shippingFee ?? 0);
      let unitRate = 0;

      if (feeType === 'per_qty') {
        if (amount > 0 && deliveredQty > 0) {
          unitRate = Math.round(amount / deliveredQty);
        } else {
          amount = Math.round(computedByProducts);
          unitRate = deliveredQty > 0 ? Math.round(amount / deliveredQty) : defaultUnitFee;
        }
      } else {
        if (amount <= 0) {
          amount = Number(locObj?.fixedShipFee ?? 0);
        }
        unitRate = amount;
      }

      const key = shipperObj?.id
        ? `ship_${shipperObj.id}`
        : `name_${displayName.toLowerCase()}`;

      const trip: ShipperTripDetail = {
        id: ord.id,
        code: ord.code,
        dateStr: ord.dateStr,
        locationName: ord.locationName || ord.customerName || '—',
        deliveredQty,
        feeType,
        unitRate,
        amount,
      };

      let existing = groupMap.get(key);
      if (!existing) {
        existing = {
          key,
          shipperName: displayName,
          feeType: shipperObj?.feeType === 'per_qty' ? 'per_qty' : feeType,
          unitFee: Number(shipperObj?.unitFee ?? unitRate ?? 0),
          tripCount: 0,
          totalQty: 0,
          totalSalary: 0,
          trips: [],
          productBreakdown: [],
          _prodMap: new Map(),
        };
        groupMap.set(key, existing);
      }
      existing.tripCount += 1;
      existing.totalQty += deliveredQty;
      existing.totalSalary += amount;
      existing.trips.push(trip);

      for (const ib of itemBreakdownForOrder) {
        const cur = existing._prodMap.get(ib.key);
        if (!cur) {
          existing._prodMap.set(ib.key, {
            key: ib.key,
            sku: ib.sku,
            productName: ib.productName,
            unit: ib.unit,
            totalQty: ib.qty,
            unitFee: ib.rate,
            totalAmount: Math.round(ib.lineAmount),
          });
        } else {
          cur.totalQty += ib.qty;
          cur.totalAmount = Math.round(cur.totalQty * cur.unitFee);
        }
      }
    });

    const groups: ShipperSalaryGroup[] = Array.from(groupMap.values())
      .map(({ _prodMap, ...g }) => ({
        ...g,
        trips: [...g.trips].sort((a, b) => {
          const ta = parseOrderDate(a.dateStr)?.getTime() ?? 0;
          const tb = parseOrderDate(b.dateStr)?.getTime() ?? 0;
          return tb - ta || b.code.localeCompare(a.code);
        }),
        productBreakdown: Array.from(_prodMap.values()).sort(
          (a, b) => b.totalAmount - a.totalAmount || b.totalQty - a.totalQty,
        ),
      }))
      .sort((a, b) => b.totalSalary - a.totalSalary || b.tripCount - a.tripCount);

    const total = groups.reduce((s, g) => s + g.totalSalary, 0);
    return { shipperSalaryGroups: groups, totalShipSalary: total };
  }, [monthOrders, masterShippers, masterLocations, masterProducts, shipperProductFeesMap]);

  const handleRecalculateMonthShippingFees = async () => {
    if (recalculatingShip) return;
    const [yStr, mStr] = selectedMonthKey.split('-');
    const year = Number(yStr);
    const month = Number(mStr);
    if (!year || !month) return;
    if (
      !window.confirm(
        `Tính lại tiền ship cho toàn bộ PXK tháng ${String(month).padStart(2, '0')}/${year} theo bảng giá ship hiện tại?`,
      )
    ) {
      return;
    }
    setRecalculatingShip(true);
    try {
      const res = await httpRequest<{ updatedCount: number; totalShippingFee: number }>(
        '/orders/recalculate-month-shipping-fees',
        {
          method: 'POST',
          body: JSON.stringify({ year, month }),
        },
      );
      await syncOrdersFromBackend();
      setAllOrders(getUnifiedOrdersList());
      showNotify(
        'success',
        `Đã tính lại tiền ship cho ${res.updatedCount} PXK tháng ${String(month).padStart(2, '0')}/${year} (Tổng: ${fmtSpace(res.totalShippingFee)} đ).`,
      );
    } catch (err: any) {
      showNotify('error', err?.message || 'Lỗi khi tính lại tiền ship tháng.');
    } finally {
      setRecalculatingShip(false);
    }
  };

  const selectedShipperDetail = useMemo(
    () =>
      selectedShipperKey
        ? shipperSalaryGroups.find((g) => g.key === selectedShipperKey) ?? null
        : null,
    [shipperSalaryGroups, selectedShipperKey],
  );

  const handleSaveTripShippingFee = async (trip: ShipperTripDetail) => {
    const rawStr = editingTripFees[trip.id];
    if (rawStr === undefined) return;
    const nextAmount = parseRawNumber(rawStr);
    if (nextAmount === Math.round(trip.amount)) {
      setEditingTripFees((prev) => {
        const next = { ...prev };
        delete next[trip.id];
        return next;
      });
      return;
    }

    try {
      setSavingTripId(trip.id);
      await httpRequest(`/orders/${trip.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ shippingFee: nextAmount }),
      });
      setAllOrders((prev) =>
        prev.map((o) =>
          String(o.id) === String(trip.id) ? { ...o, shippingFee: nextAmount } : o,
        ),
      );
      setEditingTripFees((prev) => {
        const next = { ...prev };
        delete next[trip.id];
        return next;
      });
      void syncOrdersFromBackend();
      showNotify(
        'success',
        `Đã cập nhật phí ship phiếu ${trip.code}: ${fmtSpace(nextAmount)} đ`,
      );
    } catch (err: any) {
      showNotify('error', err?.message || 'Không thể cập nhật phí ship!');
    } finally {
      setSavingTripId(null);
    }
  };

  // Toàn bộ phiếu PXK hợp lệ (dùng để tính Dư nợ gốc lũy kế & popup công nợ theo khoảng ngày)
  const allValidPxkOrders = useMemo(
    () =>
      allOrders.filter(
        (ord) => ord.kind === 'pxk' && (ord as any).status !== 'cancelled',
      ),
    [allOrders],
  );

  // Tính toán Doanh thu, Giá vốn (Cost sản xuất), Công nợ còn nợ trong kỳ đang chọn (theo Dư nợ gốc + Phát sinh kỳ - Phiếu thu)
  const financialSummary = useMemo(() => {
    const monthStartIso = periodStartIso;
    let totalRevenueBeforeVat = 0;
    let totalVat = 0;
    let totalRevenueAfterVat = 0;
    let totalProductCost = 0;
    let totalQtySold = 0;

    // Map chuẩn hoá tra cứu khách hàng theo tên (lowercase) hoặc ID (dùng chung)
    const { custByName, resolveCustomerName: resolveCustomerKey } =
      createCustomerResolver(masterCustomers);

    const locIdByName = new Map<string, number>();
    masterLocations.forEach((l) => {
      const idNum = Number(l.id);
      if (Number.isFinite(idNum) && idNum > 0) {
        locIdByName.set(`${l.customerId}::${l.name.trim().toLowerCase()}`, idNum);
        locIdByName.set(l.name.trim().toLowerCase(), idNum);
      }
    });

    const customerMap = new Map<string, UnpaidCustomerSummary>();
    const ensureCustomerEntry = (custName: string): UnpaidCustomerSummary => {
      let existing = customerMap.get(custName);
      if (!existing) {
        const mc = custByName.get(custName.trim().toLowerCase());
        const idNum = mc ? Number(mc.id) : null;
        const openingDebt = mc ? Number(mc.openingDebt ?? 0) : 0;
        existing = {
          customerId: idNum && Number.isFinite(idNum) ? idNum : null,
          customerName: custName,
          locations: [],
          orderCount: 0,
          openingDebt,
          priorCarryDebt: 0,
          baseDebt: openingDebt,
          totalBilled: 0,
          totalPaid: 0,
          totalUnpaid: openingDebt,
          orders: [],
        };
        customerMap.set(custName, existing);
      }
      return existing;
    };

    // 1. Khởi tạo TẤT CẢ khách hàng đang hoạt động để luôn hiển thị đủ trên Bảng công nợ (dễ sửa dư nợ cũ & thu nợ)
    masterCustomers.forEach((c) => {
      if (c.active !== false) {
        const entry = ensureCustomerEntry(c.name);
        const custLocs = masterLocations
          .filter((l) => l.active !== false && String(l.customerId) === String(c.id))
          .map((l) => l.name);
        custLocs.forEach((ln) => {
          if (ln && !entry.locations.includes(ln)) entry.locations.push(ln);
        });
      }
    });

    // 2. Quét toàn bộ PXK: phân tách "Trước kỳ đang chọn" (cộng vào Dư nợ gốc) và "Trong kỳ đang chọn"
    allValidPxkOrders.forEach((ord) => {
      const isoDate = getOrderIsoDate(ord.dateStr);
      if (!isoDate || isoDate > periodEndIso) return;

      const { beforeVat, vat, afterVat } = calcOrderTotals(ord);
      const custName = resolveCustomerKey(
        (ord as any).customerId ? Number((ord as any).customerId) : null,
        ord.customerName,
      );
      const entry = ensureCustomerEntry(custName);

      if (isoDate < monthStartIso) {
        entry.priorCarryDebt += afterVat;
        return;
      }

      // PXK nằm trong tháng đang chọn
      let ordCost = 0;
      if (ord.items && ord.items.length > 0) {
        ord.items.forEach((it) => {
          // Giá vốn tính trên tổng SL thực giao (kể cả chai bù đổi date 1-1 vì hàng trả đổi date là hàng hủy)
          const deliveredQty = Math.max(0, Number(it.quantity) || 0);
          const billableQty = Math.max(
            0,
            deliveredQty - (Number(it.returnedQty) || 0),
          );
          const unitCost = costPriceMap.get(it.sku) ?? 0;
          ordCost += deliveredQty * unitCost;
          totalQtySold += billableQty;
        });
      }

      totalRevenueBeforeVat += beforeVat;
      totalVat += vat;
      totalRevenueAfterVat += afterVat;
      totalProductCost += ordCost;

      if (ord.locationName && !entry.locations.includes(ord.locationName)) {
        entry.locations.push(ord.locationName);
      }
      entry.orderCount += 1;
      entry.totalBilled += afterVat;

      const locId =
        (ord as any).locationId && Number((ord as any).locationId) > 0
          ? Number((ord as any).locationId)
          : (entry.customerId
              ? locIdByName.get(
                  `${entry.customerId}::${(ord.locationName || '').trim().toLowerCase()}`,
                )
              : undefined) ??
            locIdByName.get((ord.locationName || '').trim().toLowerCase()) ??
            null;

      entry.orders.push({
        id: ord.id,
        code: ord.code,
        dateStr: ord.dateStr,
        isoDate,
        locationId: locId,
        locationName: ord.locationName || 'Điểm giao chính',
        amount: afterVat,
      });
    });

    // 3. Quét toàn bộ Phiếu thu: trước kỳ -> trừ vào priorCarryDebt; trong kỳ -> cộng vào totalPaid
    debtReceipts.forEach((r) => {
      if (!r.receiptDate || r.receiptDate > periodEndIso) return;
      const custName = resolveCustomerKey(r.customerId, r.customerName);
      const entry = ensureCustomerEntry(custName);
      if (r.receiptDate < monthStartIso) {
        entry.priorCarryDebt -= Number(r.amount || 0);
      } else {
        entry.totalPaid += Number(r.amount || 0);
      }
    });

    // 4. Tính Dư nợ gốc & Còn nợ cuối cùng cho từng khách hàng
    let totalBaseDebt = 0;
    let totalPaidAmount = 0;
    let totalUnpaidDebt = 0;

    const customerDebts = Array.from(customerMap.values())
      .map((c) => {
        const baseDebt = c.openingDebt + c.priorCarryDebt;
        const totalUnpaid = baseDebt + c.totalBilled - c.totalPaid;
        return {
          ...c,
          baseDebt,
          totalUnpaid,
        };
      })
      .sort(
        (a, b) =>
          b.totalUnpaid - a.totalUnpaid ||
          b.totalBilled - a.totalBilled ||
          a.customerName.localeCompare(b.customerName, 'vi'),
      );

    customerDebts.forEach((c) => {
      totalBaseDebt += c.baseDebt;
      totalPaidAmount += c.totalPaid;
      totalUnpaidDebt += Math.max(0, c.totalUnpaid);
    });

    const totalFixedExpenses =
      (Number(expenseSheet.fixed.managementSalary) || 0) +
      (Number(expenseSheet.fixed.rent) || 0) +
      (Number(expenseSheet.fixed.utilities) || 0) +
      totalShipSalary;

    const periodVoucherTotal = expenseVouchers
      .filter((v) => v.expenseDate >= periodStartIso && v.expenseDate <= periodEndIso)
      .reduce((sum, v) => sum + (Number(v.amount) || 0), 0);

    const legacyVarTotal = expenseSheet.variable.reduce(
      (sum, item) => sum + (Number(item.amount) || 0),
      0,
    );

    const totalVariableExpenses = periodVoucherTotal + legacyVarTotal;

    const totalOperatingExpenses = totalFixedExpenses + totalVariableExpenses;
    const grossProfit = totalRevenueBeforeVat - totalProductCost;
    const netProfit = grossProfit - totalOperatingExpenses;

    return {
      totalOrders: monthOrders.length,
      totalQtySold,
      totalRevenueBeforeVat,
      totalVat,
      totalRevenueAfterVat,
      totalProductCost,
      grossProfit,
      totalFixedExpenses,
      totalVariableExpenses,
      totalOperatingExpenses,
      netProfit,
      totalBaseDebt,
      totalPaidAmount,
      totalUnpaidDebt,
      customerDebts,
    };
  }, [
    periodStartIso,
    periodEndIso,
    allValidPxkOrders,
    monthOrders.length,
    masterCustomers,
    masterLocations,
    debtReceipts,
    expenseVouchers,
    costPriceMap,
    expenseSheet,
    totalShipSalary,
  ]);

  // Danh sách phiếu chi trong kỳ đang chọn & theo bộ lọc Loại chi (Mục B)
  const allExpenseCategories = useMemo(
    () =>
      Array.from(
        new Set([
          ...DEFAULT_EXPENSE_CATEGORIES,
          ...customExpenseCategories,
          ...expenseVouchers.map((v) => v.category).filter(Boolean),
        ]),
      ),
    [customExpenseCategories, expenseVouchers],
  );

  const periodExpenseVouchers = useMemo(
    () =>
      expenseVouchers.filter(
        (v) => v.expenseDate >= periodStartIso && v.expenseDate <= periodEndIso,
      ),
    [expenseVouchers, periodStartIso, periodEndIso],
  );

  const filteredExpenseVouchers = useMemo(() => {
    if (!expenseCategoryFilter) return periodExpenseVouchers;
    return periodExpenseVouchers.filter(
      (v) => v.category === expenseCategoryFilter,
    );
  }, [periodExpenseVouchers, expenseCategoryFilter]);

  const filteredExpenseTotal = useMemo(
    () => filteredExpenseVouchers.reduce((s, v) => s + (Number(v.amount) || 0), 0),
    [filteredExpenseVouchers],
  );

  // Popup 1: Chi tiết công nợ theo từng địa điểm trong khoảng thời gian lọc
  const detailCustomerObj = useMemo(
    () =>
      detailCustomerKey
        ? financialSummary.customerDebts.find(
            (c) => c.customerName === detailCustomerKey,
          ) ?? null
        : null,
    [detailCustomerKey, financialSummary.customerDebts],
  );

  const detailLocationBreakdown = useMemo(() => {
    if (!detailCustomerObj) return null;
    const custNameLower = detailCustomerObj.customerName.trim().toLowerCase();
    const custId = detailCustomerObj.customerId;

    const locMap = new Map<
      string,
      {
        locationId: number | null;
        locationName: string;
        orderCount: number;
        totalBilled: number;
        locationReceipts: number;
      }
    >();

    // Khởi tạo sẵn các điểm thuộc khách hàng
    if (custId) {
      masterLocations
        .filter((l) => Number(l.customerId) === custId && l.active !== false)
        .forEach((l) => {
          locMap.set(l.name.trim().toLowerCase(), {
            locationId: Number(l.id) || null,
            locationName: l.name,
            orderCount: 0,
            totalBilled: 0,
            locationReceipts: 0,
          });
        });
    }

    let totalBilledInRange = 0;
    allValidPxkOrders.forEach((ord) => {
      const ordCustMatch =
        (custId && Number((ord as any).customerId) === custId) ||
        (ord.customerName || '').trim().toLowerCase() === custNameLower;
      if (!ordCustMatch) return;

      const iso = getOrderIsoDate(ord.dateStr);
      if (!iso) return;
      if (detailFromDate && iso < detailFromDate) return;
      if (detailToDate && iso > detailToDate) return;

      const { afterVat } = calcOrderTotals(ord);
      totalBilledInRange += afterVat;
      const locName = (ord.locationName || 'Điểm giao chính').trim();
      const locKey = locName.toLowerCase();
      const existing = locMap.get(locKey);
      if (existing) {
        existing.orderCount += 1;
        existing.totalBilled += afterVat;
      } else {
        locMap.set(locKey, {
          locationId: (ord as any).locationId ? Number((ord as any).locationId) : null,
          locationName: locName,
          orderCount: 1,
          totalBilled: afterVat,
          locationReceipts: 0,
        });
      }
    });

    let generalReceiptsInRange = 0;
    let totalReceiptsInRange = 0;
    debtReceipts.forEach((r) => {
      const matchCust =
        (custId && r.customerId === custId) ||
        r.customerName.trim().toLowerCase() === custNameLower;
      if (!matchCust) return;
      if (detailFromDate && r.receiptDate < detailFromDate) return;
      if (detailToDate && r.receiptDate > detailToDate) return;

      totalReceiptsInRange += r.amount;
      if (r.locationId || r.locationName) {
        const key = (r.locationName || '').trim().toLowerCase();
        const existing = locMap.get(key);
        if (existing) {
          existing.locationReceipts += r.amount;
        } else {
          locMap.set(key, {
            locationId: r.locationId,
            locationName: r.locationName || 'Điểm giao',
            orderCount: 0,
            totalBilled: 0,
            locationReceipts: r.amount,
          });
        }
      } else {
        generalReceiptsInRange += r.amount;
      }
    });

    const rows = Array.from(locMap.values())
      .filter((r) => r.orderCount > 0 || r.locationReceipts > 0)
      .sort((a, b) => b.totalBilled - a.totalBilled);

    return {
      rows,
      totalBilledInRange,
      generalReceiptsInRange,
      totalReceiptsInRange,
    };
  }, [
    detailCustomerObj,
    detailFromDate,
    detailToDate,
    allValidPxkOrders,
    debtReceipts,
    masterLocations,
  ]);

  // Danh sách Phiếu thu hiển thị ở Mục D (dưới Mục C)
  const visibleDebtReceipts = useMemo(() => {
    return debtReceipts.filter((r) => {
      if (!receiptShowAllMonths) {
        if (r.receiptDate < periodStartIso || r.receiptDate > periodEndIso) {
          return false;
        }
      }
      if (receiptFilterCustomerId && String(r.customerId) !== receiptFilterCustomerId) {
        return false;
      }
      return true;
    });
  }, [debtReceipts, periodStartIso, periodEndIso, receiptShowAllMonths, receiptFilterCustomerId]);

  const monthDisplayLabel = useMemo(() => {
    const bounds = getMonthBounds(selectedMonthKey);
    if (periodStartIso === bounds.startIso && periodEndIso === bounds.endIso) {
      const [y, m] = selectedMonthKey.split('-');
      return `THÁNG ${m}/${y}`;
    }
    return `${formatIsoToVn(periodStartIso)} - ${formatIsoToVn(periodEndIso)}`;
  }, [selectedMonthKey, periodStartIso, periodEndIso]);

  const handleExportCsv = () => {
    const lines: string[] = [
      `BAO CAO TAI CHINH ${monthDisplayLabel}`,
      '',
      'I. TONG HOP DOANH THU & LAI LO THANG',
      `Tong so phieu,${financialSummary.totalOrders}`,
      `Tong san luong ban,${financialSummary.totalQtySold}`,
      `Doanh thu truoc VAT,${financialSummary.totalRevenueBeforeVat}`,
      `Thue VAT,${financialSummary.totalVat}`,
      `Tong doanh thu sau VAT,${financialSummary.totalRevenueAfterVat}`,
      `Gia von san xuat (Cost),${financialSummary.totalProductCost}`,
      `Lai gop (Doanh thu - Gia Cost),${financialSummary.grossProfit}`,
      `Tong chi phi co dinh,${financialSummary.totalFixedExpenses}`,
      `Tong chi phi khong co dinh,${financialSummary.totalVariableExpenses}`,
      `Loi nhuan rong cuoi thang,${financialSummary.netProfit}`,
      `Cong no da thu,${financialSummary.totalPaidAmount}`,
      `Cong no con no,${financialSummary.totalUnpaidDebt}`,
      '',
      'II. CHI TIET CHI PHI CO DINH',
      `Luong,${expenseSheet.fixed.managementSalary}`,
      `Thue nha / mat bang,${expenseSheet.fixed.rent}`,
      `Dien nuoc mang,${expenseSheet.fixed.utilities}`,
      `Luong ship (tu dong tu PXK),${totalShipSalary}`,
      ...shipperSalaryGroups.map(
        (g) =>
          `"  - ${g.shipperName} (${g.feeType === 'per_qty' ? 'Theo SL' : 'Khoan'} • ${g.tripCount} chuyen • ${g.totalQty} chai)",${g.totalSalary}`,
      ),
      '',
      'III. DANH SACH PHIEU CHI TRONG KY',
      'Ma PC,Ngay chi,Khoan chi,Loai chi,So tien,Hinh thuc,Ghi chu',
      ...periodExpenseVouchers.map(
        (v) =>
          `"${v.code}","${formatIsoToVn(v.expenseDate)}","${v.title.replace(/"/g, '""')}","${v.category}",${v.amount},"${v.paymentMethod === 'cash' ? 'Tien mat' : 'Chuyen khoan'}","${(v.note || '').replace(/"/g, '""')}"`,
      ),
      '',
      'IV. CONG NO KHACH HANG TRONG THANG',
      'Khach hang,Du no goc,Tong tien thang,Da thanh toan,Con no',
      ...financialSummary.customerDebts.map(
        (c) =>
          `"${c.customerName}",${c.baseDebt},${c.totalBilled},${c.totalPaid},${c.totalUnpaid}`,
      ),
      '',
      'V. DANH SACH PHIEU THU CONG NO',
      'Ma PT,Ngay thu,Khach hang,Dia diem,Tu ngay,Den ngay,So tien,Hinh thuc,Ghi chu',
      ...visibleDebtReceipts.map(
        (r) =>
          `"${r.code}","${formatIsoToVn(r.receiptDate)}","${r.customerName}","${r.locationName || 'Tat ca diem'}","${formatIsoToVn(r.periodFrom)}","${formatIsoToVn(r.periodTo)}",${r.amount},"${r.paymentMethod === 'cash' ? 'Tien mat' : 'Chuyen khoan'}","${(r.note || '').replace(/"/g, '""')}"`,
      ),
    ];

    const blob = new Blob(['\uFEFF' + lines.join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Bao_Cao_Thang_${selectedMonthKey}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showNotify('success', `Đã xuất file Excel (CSV) Báo cáo ${monthDisplayLabel}`);
  };

  return (
    <div className="space-y-4">
      {/* ===================================================================== */}
      {/* THANH TIÊU ĐỀ ĐEN: CHỌN THÁNG & NÚT IN / XUẤT EXCEL                    */}
      {/* ===================================================================== */}
      <div className="rounded-2xl bg-[#0f172a] px-5 py-3.5 text-white shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-800 text-amber-400">
            <CalendarOutlined className="text-base" />
          </div>
          <span className="text-sm font-black uppercase tracking-wider text-white">
            BÁO CÁO TÀI CHÍNH THÁNG ({monthDisplayLabel})
          </span>
          <span className="rounded-full bg-blue-500/20 border border-blue-400/40 px-3 py-0.5 text-xs font-extrabold text-blue-200">
            {financialSummary.totalOrders} PHIẾU
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          {/* Chuyển nhanh tháng trước / sau + Chọn khoảng ngày chuẩn DateRangePicker (mặc định 1 tháng) */}
          <button
            type="button"
            onClick={() => shiftByMonth(-1)}
            title="Lùi 1 tháng"
            className="h-9 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2.5 text-xs font-extrabold text-slate-200 transition cursor-pointer"
          >
            ‹ Tháng trước
          </button>
          <div className="w-[295px] bg-white rounded-xl">
            <DateRangePicker
              value={dateRange}
              onChange={(next) => {
                if (next.from || next.to) {
                  setDateRange({
                    from: next.from ?? next.to,
                    to: next.to ?? next.from,
                  });
                }
              }}
              placeholder={['Từ ngày', 'Đến ngày']}
            />
          </div>
          <button
            type="button"
            onClick={() => shiftByMonth(1)}
            title="Tiến 1 tháng"
            className="h-9 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2.5 text-xs font-extrabold text-slate-200 transition cursor-pointer"
          >
            Tháng sau ›
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-3.5 py-2 text-xs font-extrabold text-white shadow-xs transition cursor-pointer"
          >
            <FileExcelOutlined />
            <span>Xuất Excel</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="flex items-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 px-3.5 py-2 text-xs font-extrabold text-white shadow-xs transition cursor-pointer"
          >
            <PrinterOutlined />
            <span>In báo cáo</span>
          </button>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* 4 THẺ TỔNG HỢP: DOANH THU - TỔNG CHI PHÍ - LỢI NHUẬN RÒNG - CÒN NỢ    */}
      {/* ===================================================================== */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {/* 1. Doanh thu tháng */}
        <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-blue-700">
              1. DOANH THU THÁNG
            </span>
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-100 text-blue-700">
              <DollarOutlined />
            </span>
          </div>
          <div className="mt-2 text-2xl font-black text-blue-950 tracking-tight">
            {fmtSpace(financialSummary.totalRevenueAfterVat)} đ
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[11px] font-semibold text-blue-800/80 border-t border-blue-200/60 pt-1.5">
            <span>Trước VAT: {fmtSpace(financialSummary.totalRevenueBeforeVat)} đ</span>
            <span>Giá Cost: {fmtSpace(financialSummary.totalProductCost)} đ</span>
          </div>
        </div>

        {/* 2. Tổng chi phí vận hành (Cố định + Không cố định) */}
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-800">
              2. CHI PHÍ (CỐ ĐỊNH + KHÁC)
            </span>
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-100 text-amber-800">
              <WalletOutlined />
            </span>
          </div>
          <div className="mt-2 text-2xl font-black text-amber-950 tracking-tight">
            {fmtSpace(financialSummary.totalOperatingExpenses)} đ
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[11px] font-semibold text-amber-900/80 border-t border-amber-200/60 pt-1.5">
            <span>Cố định: {fmtSpace(financialSummary.totalFixedExpenses)} đ</span>
            <span>Khác: {fmtSpace(financialSummary.totalVariableExpenses)} đ</span>
          </div>
        </div>

        {/* 3. Lợi nhuận ròng cuối tháng */}
        <div
          className={`rounded-2xl border p-4 flex flex-col justify-between ${
            financialSummary.netProfit >= 0
              ? 'border-emerald-200 bg-emerald-50/70'
              : 'border-rose-200 bg-rose-50/70'
          }`}
        >
          <div className="flex items-center justify-between">
            <span
              className={`text-[11px] font-extrabold uppercase tracking-wider ${
                financialSummary.netProfit >= 0
                  ? 'text-emerald-700'
                  : 'text-rose-700'
              }`}
            >
              3. LỢI NHUẬN RÒNG THÁNG
            </span>
            <span
              className={`flex h-7 w-7 items-center justify-center rounded-lg ${
                financialSummary.netProfit >= 0
                  ? 'bg-emerald-100 text-emerald-700'
                  : 'bg-rose-100 text-rose-700'
              }`}
            >
              <BankOutlined />
            </span>
          </div>
          <div
            className={`mt-2 text-2xl font-black tracking-tight ${
              financialSummary.netProfit >= 0
                ? 'text-emerald-950'
                : 'text-rose-900'
            }`}
          >
            {financialSummary.netProfit > 0 ? '+' : ''}
            {fmtSpace(financialSummary.netProfit)} đ
          </div>
          <div
            className={`mt-1.5 flex items-center justify-between text-[11px] font-semibold border-t pt-1.5 ${
              financialSummary.netProfit >= 0
                ? 'text-emerald-800/80 border-emerald-200/60'
                : 'text-rose-800/80 border-rose-200/60'
            }`}
          >
            <span>Lãi gộp SP: {fmtSpace(financialSummary.grossProfit)} đ</span>
            <span>− Chi phí: {fmtSpace(financialSummary.totalOperatingExpenses)} đ</span>
          </div>
        </div>

        {/* 4. Công nợ còn nợ */}
        <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-rose-700">
              4. CÔNG NỢ CÒN NỢ
            </span>
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-rose-100 text-rose-700">
              <AccountBookOutlined />
            </span>
          </div>
          <div className="mt-2 text-2xl font-black text-rose-700 tracking-tight">
            {fmtSpace(financialSummary.totalUnpaidDebt)} đ
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[11px] font-semibold text-rose-800/80 border-t border-rose-200/60 pt-1.5">
            <span>Đã thu: {fmtSpace(financialSummary.totalPaidAmount)} đ</span>
            <span>
              {
                financialSummary.customerDebts.filter((c) => c.totalUnpaid > 0)
                  .length
              }{' '}
              khách còn nợ
            </span>
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* KHỐI GIỮA: 2 CỘT CHI PHÍ CỐ ĐỊNH & CHI PHÍ KHÔNG CỐ ĐỊNH (THÊM ĐƯỢC)   */}
      {/* ===================================================================== */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* CỘT TRÁI (5 CỘT): CHI PHÍ CỐ ĐỊNH */}
        <FixedExpensesPanel
          monthDisplayLabel={monthDisplayLabel}
          fixed={expenseSheet.fixed}
          totalFixedExpenses={financialSummary.totalFixedExpenses}
          totalShipSalary={totalShipSalary}
          shipperSalaryGroups={shipperSalaryGroups}
          recalculatingShip={recalculatingShip}
          onFixedChange={handleFixedChange}
          onRecalculateShip={() => void handleRecalculateMonthShippingFees()}
          onSelectShipper={(key) => {
            setEditingTripFees({});
            setSelectedShipperKey(key);
          }}
        />

        {/* CỘT PHẢI (7 CỘT): B. DANH SÁCH PHIẾU CHI (LỌC LOẠI CHI + POPUP THÊM NHANH) */}
        <ExpenseVouchersPanel
          monthDisplayLabel={monthDisplayLabel}
          periodExpenseVouchersCount={periodExpenseVouchers.length}
          totalVariableExpenses={financialSummary.totalVariableExpenses}
          expenseCategoryFilter={expenseCategoryFilter}
          allExpenseCategories={allExpenseCategories}
          filteredExpenseVouchers={filteredExpenseVouchers}
          filteredExpenseTotal={filteredExpenseTotal}
          onChangeCategoryFilter={setExpenseCategoryFilter}
          onOpenCreate={() => {
            setEditingExpenseVoucher(null);
            setExpenseModalOpen(true);
          }}
          onOpenEdit={(item) => {
            setEditingExpenseVoucher(item);
            setExpenseModalOpen(true);
          }}
          onDelete={(item) => void handleDeleteExpenseVoucher(item)}
        />
      </div>

      {/* KHỐI C: BẢNG TỔNG HỢP CÔNG NỢ KHÁCH HÀNG */}
      <CustomerDebtSummaryTable
        monthDisplayLabel={monthDisplayLabel}
        customerDebts={financialSummary.customerDebts}
        totalBaseDebt={financialSummary.totalBaseDebt}
        totalRevenueAfterVat={financialSummary.totalRevenueAfterVat}
        totalPaidAmount={financialSummary.totalPaidAmount}
        totalUnpaidDebt={financialSummary.totalUnpaidDebt}
        editingOpeningDebt={editingOpeningDebt}
        savingOpeningDebtId={savingOpeningDebtId}
        setEditingOpeningDebt={setEditingOpeningDebt}
        onSaveOpeningDebt={(cid, cname, oldVal) =>
          void handleSaveOpeningDebt(cid, cname, oldVal)
        }
        onOpenLocationDetail={openCustomerLocationDetail}
        onOpenCollect={openCollectModal}
      />

      {/* KHỐI D: LỊCH SỬ PHIẾU THU CÔNG NỢ */}
      <DebtReceiptHistoryTable
        monthDisplayLabel={monthDisplayLabel}
        visibleDebtReceipts={visibleDebtReceipts}
        receiptShowAllMonths={receiptShowAllMonths}
        receiptFilterCustomerId={receiptFilterCustomerId}
        masterCustomers={masterCustomers}
        onChangeShowAllMonths={setReceiptShowAllMonths}
        onChangeFilterCustomerId={setReceiptFilterCustomerId}
        onOpenCollect={openCollectModal}
        onDeleteReceipt={(r) => void handleDeleteReceipt(r)}
      />

      {/* POPUP 1: CHI TIẾT CÔNG NỢ TỪNG ĐỊA ĐIỂM THEO BỘ LỌC THỜI GIAN */}
      <CustomerLocationDebtModal
        customer={detailCustomerObj}
        breakdown={detailLocationBreakdown}
        selectedMonthKey={selectedMonthKey}
        detailFromDate={detailFromDate}
        detailToDate={detailToDate}
        getMonthBounds={getMonthBounds}
        onChangeFromDate={setDetailFromDate}
        onChangeToDate={setDetailToDate}
        onCollect={openCollectModal}
        onClose={() => setDetailCustomerKey(null)}
      />

      {/* POPUP 2: THU NỢ NHANH (DÙNG CHUNG DebtReceiptModal) */}
      <DebtReceiptModal
        open={collectModalOpen}
        defaults={collectModalDefaults}
        allOrders={allOrders}
        debtReceipts={debtReceipts}
        onClose={() => setCollectModalOpen(false)}
        onCreated={(created) => setDebtReceipts((prev) => [created, ...prev])}
      />

      {/* POPUP 3: THÊM / SỬA NHANH KHOẢN CHI (ExpenseVoucherModal) */}
      <ExpenseVoucherModal
        open={expenseModalOpen}
        editingVoucher={editingExpenseVoucher}
        availableCategories={customExpenseCategories}
        onClose={() => {
          setExpenseModalOpen(false);
          setEditingExpenseVoucher(null);
        }}
        onSaved={(saved, isEdit) => {
          setExpenseVouchers((prev) =>
            isEdit
              ? prev.map((v) => (v.id === saved.id ? saved : v))
              : [saved, ...prev],
          );
        }}
        onAddCustomCategory={handleAddCustomExpenseCategory}
        onRenameCustomCategory={handleRenameCustomExpenseCategory}
        onDeleteCustomCategory={handleDeleteCustomExpenseCategory}
      />

      {/* POPUP 4: LƯƠNG SHIP (MẶC ĐỊNH TỔNG THEO NGÀY, CÓ NÚT CHUYỂN CHI TIẾT TRÊN HEADER) */}
      <ShipperSalaryDetailModal
        shipperDetail={selectedShipperDetail}
        monthDisplayLabel={monthDisplayLabel}
        editingTripFees={editingTripFees}
        savingTripId={savingTripId}
        setEditingTripFees={setEditingTripFees}
        onSaveTripShippingFee={handleSaveTripShippingFee}
        onClose={() => setSelectedShipperKey(null)}
      />
    </div>
  );
};
