import React, { useState, useEffect, useMemo } from 'react';
import { httpRequest } from '../../../lib/httpClient';
import {
  CalendarOutlined,
  PlusOutlined,
  DeleteOutlined,
  DollarOutlined,
  WalletOutlined,
  AccountBookOutlined,
  CheckCircleOutlined,
  PrinterOutlined,
  FileExcelOutlined,
  BankOutlined,
  HomeOutlined,
  WifiOutlined,
  ToolOutlined,
  CarOutlined,
  CloseOutlined,
  RightOutlined,
  EyeOutlined,
  EditOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import {
  getSystemToday,
  parseOrderDate,
  parseRawNumber,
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
  readMasterList,
  useMasterList,
} from '../../../lib/masterDataStore';
import { getAllBatchRecipes } from '../../../lib/batchConversionStore';
import { useShipperProductFees } from '../../../lib/shipperProductFeesStore';
import {
  SearchableFilterSelect,
  FilterSelectOption,
} from '../../../components/ui/SearchableFilterSelect';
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

interface UnpaidCustomerSummary {
  customerId: number | null;
  customerName: string;
  locations: string[];
  orderCount: number;
  openingDebt: number; // Dư nợ cũ ban đầu lưu ở khách hàng (sửa trực tiếp được)
  priorCarryDebt: number; // Nợ tồn tự động từ các tháng trước tháng đang chọn
  baseDebt: number; // Dư nợ gốc = openingDebt + priorCarryDebt
  totalBilled: number; // Tổng tiền tháng đang chọn
  totalPaid: number; // Đã thanh toán trong tháng (từ Phiếu thu)
  totalUnpaid: number; // Còn nợ = baseDebt + totalBilled - totalPaid
  orders: Array<{
    id: string;
    code: string;
    dateStr: string;
    isoDate: string;
    locationId: number | null;
    locationName: string;
    amount: number;
  }>;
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

function formatIsoToVn(iso?: string | null): string {
  if (!iso) return '—';
  const parts = iso.slice(0, 10).split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

interface ShipperTripDetail {
  id: string;
  code: string;
  dateStr: string;
  locationName: string;
  deliveredQty: number;
  feeType: 'fixed' | 'per_qty';
  unitRate: number;
  amount: number;
}

interface ShipperProductSummary {
  key: string;
  sku: string;
  productName: string;
  unit: string;
  totalQty: number;
  unitFee: number;
  totalAmount: number;
}

interface ShipperSalaryGroup {
  key: string;
  shipperName: string;
  feeType: 'fixed' | 'per_qty';
  unitFee: number;
  tripCount: number;
  totalQty: number;
  totalSalary: number;
  trips: ShipperTripDetail[];
  productBreakdown: ShipperProductSummary[];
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

    // Map chuẩn hoá tra cứu khách hàng theo tên (lowercase) hoặc ID
    const custByName = new Map<string, MasterCustomer>();
    const custById = new Map<number, MasterCustomer>();
    masterCustomers.forEach((c) => {
      const idNum = Number(c.id);
      if (Number.isFinite(idNum) && idNum > 0) custById.set(idNum, c);
      custByName.set(c.name.trim().toLowerCase(), c);
    });

    const locIdByName = new Map<string, number>();
    masterLocations.forEach((l) => {
      const idNum = Number(l.id);
      if (Number.isFinite(idNum) && idNum > 0) {
        locIdByName.set(`${l.customerId}::${l.name.trim().toLowerCase()}`, idNum);
        locIdByName.set(l.name.trim().toLowerCase(), idNum);
      }
    });

    const resolveCustomerKey = (custId?: number | null, custName?: string) => {
      if (custId && custById.has(custId)) return custById.get(custId)!.name;
      const clean = (custName || 'Khách lẻ').trim();
      const matched = custByName.get(clean.toLowerCase());
      return matched ? matched.name : clean;
    };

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
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white shadow-2xs overflow-hidden flex flex-col justify-between">
          <div>
            <div className="bg-[#0f172a] text-white px-5 py-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <HomeOutlined className="text-amber-400" />
                <span className="text-xs font-extrabold uppercase tracking-wider">
                  A. CHI PHÍ CỐ ĐỊNH TRONG THÁNG
                </span>
              </div>
              <span className="text-xs font-black text-amber-300">
                {fmtSpace(financialSummary.totalFixedExpenses)} đ
              </span>
            </div>

            <div className="p-4 space-y-3.5">
              {/* 1. Lương */}
              <div
                title="Chi phí lương cố định hàng tháng (Quản lý / Cố định)"
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5"
              >
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-100 text-blue-700 text-sm">
                    <DollarOutlined />
                  </span>
                  <div className="text-xs font-extrabold text-slate-900">
                    1. Lương
                  </div>
                </div>
                <div className="relative w-40">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={
                      expenseSheet.fixed.managementSalary > 0
                        ? fmtSpace(expenseSheet.fixed.managementSalary)
                        : ''
                    }
                    onChange={(e) =>
                      handleFixedChange('managementSalary', e.target.value)
                    }
                    placeholder="0"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 pr-7 text-right text-sm font-black text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                    đ
                  </span>
                </div>
              </div>

              {/* 2. Thuê nhà */}
              <div
                title="Tiền thuê mặt bằng, kho bãi cố định"
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5"
              >
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-100 text-amber-700 text-sm">
                    <HomeOutlined />
                  </span>
                  <div className="text-xs font-extrabold text-slate-900">
                    2. Thuê nhà / Mặt bằng
                  </div>
                </div>
                <div className="relative w-40">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={
                      expenseSheet.fixed.rent > 0
                        ? fmtSpace(expenseSheet.fixed.rent)
                        : ''
                    }
                    onChange={(e) => handleFixedChange('rent', e.target.value)}
                    placeholder="0"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 pr-7 text-right text-sm font-black text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                    đ
                  </span>
                </div>
              </div>

              {/* 3. Điện, nước, mạng */}
              <div
                title="Chi phí tiện ích vận hành bếp & văn phòng"
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5"
              >
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-100 text-cyan-700 text-sm">
                    <WifiOutlined />
                  </span>
                  <div className="text-xs font-extrabold text-slate-900">
                    3. Điện, nước, mạng
                  </div>
                </div>
                <div className="relative w-40">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={
                      expenseSheet.fixed.utilities > 0
                        ? fmtSpace(expenseSheet.fixed.utilities)
                        : ''
                    }
                    onChange={(e) =>
                      handleFixedChange('utilities', e.target.value)
                    }
                    placeholder="0"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 pr-7 text-right text-sm font-black text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                    đ
                  </span>
                </div>
              </div>

              {/* 4. Lương ship (tự động tổng hợp từ PXK trong tháng) */}
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 overflow-hidden">
                <div
                  title="Tự động tính từ tất cả Phiếu Xuất Kho (PXK) trong tháng theo từng anh Ship (Khoán / Theo SL giao)"
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700 text-sm">
                      <CarOutlined />
                    </span>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-extrabold text-slate-900">
                          4. Lương ship
                        </span>
                        <button
                          type="button"
                          disabled={recalculatingShip}
                          onClick={() => void handleRecalculateMonthShippingFees()}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 hover:bg-emerald-200 disabled:opacity-50 text-emerald-800 text-[10px] font-bold transition cursor-pointer"
                          title="Áp dụng bảng giá ship mới (Theo sản phẩm / Khoán điểm) cho toàn bộ PXK trong tháng này"
                        >
                          <ReloadOutlined spin={recalculatingShip} />
                          <span>{recalculatingShip ? 'Đang tính...' : 'Tính lại theo bảng giá mới'}</span>
                        </button>
                      </div>
                      <div className="text-[10px] font-medium text-slate-500">
                        Tự động tổng hợp từ PXK trong tháng ({shipperSalaryGroups.length} ship • chỉ tính SL giao)
                      </div>
                    </div>
                  </div>
                  <div className="px-3 py-1.5 rounded-xl bg-white border border-emerald-200 text-right text-sm font-black text-emerald-700 min-w-[140px]">
                    {fmtSpace(totalShipSalary)} đ
                  </div>
                </div>

                {/* Danh sách từng anh Ship bên dưới — bấm vào để mở popup chi tiết */}
                {shipperSalaryGroups.length > 0 ? (
                  <div className="border-t border-emerald-200/70 divide-y divide-emerald-100 bg-white/80">
                    {shipperSalaryGroups.map((g) => (
                      <button
                        key={g.key}
                        type="button"
                        onClick={() => {
                          setEditingTripFees({});
                          setSelectedShipperKey(g.key);
                        }}
                        className="w-full px-3.5 py-2 flex items-center justify-between gap-2 text-left hover:bg-emerald-50/70 transition cursor-pointer group"
                      >
                        <div className="min-w-0 flex items-center gap-2">
                          <span className="text-xs font-bold text-slate-800 truncate group-hover:text-emerald-800">
                            {g.shipperName}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                              g.feeType === 'per_qty'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-blue-100 text-blue-800'
                            }`}
                          >
                            {g.feeType === 'per_qty' ? 'Theo SL' : 'Khoán'}
                          </span>
                          <span className="text-[11px] text-slate-400 shrink-0">
                            {g.tripCount} chuyến • {fmtSpace(g.totalQty)} chai
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-xs font-black text-slate-900 group-hover:text-emerald-700">
                            {fmtSpace(g.totalSalary)} đ
                          </span>
                          <RightOutlined className="text-[10px] text-slate-400 group-hover:text-emerald-600" />
                        </div>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="border-t border-emerald-200/70 px-3.5 py-2 text-[11px] text-slate-400 bg-white/60">
                    Chưa có PXK nào gắn ship trong {monthDisplayLabel.toLowerCase()}.
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="bg-slate-100 border-t border-slate-200 px-5 py-3 flex items-center justify-between text-xs">
            <span className="font-extrabold uppercase text-slate-700">
              TỔNG CHI PHÍ CỐ ĐỊNH:
            </span>
            <span className="text-base font-black text-slate-900">
              {fmtSpace(financialSummary.totalFixedExpenses)} đ
            </span>
          </div>
        </div>

        {/* CỘT PHẢI (7 CỘT): B. DANH SÁCH PHIẾU CHI (LỌC LOẠI CHI + POPUP THÊM NHANH) */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white shadow-2xs overflow-hidden flex flex-col justify-between">
          <div>
            <div className="bg-[#0f172a] text-white px-5 py-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ToolOutlined className="text-emerald-400" />
                <span className="text-xs font-extrabold uppercase tracking-wider">
                  B. DANH SÁCH PHIẾU CHI ({periodExpenseVouchers.length} PHIẾU)
                </span>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs font-black text-emerald-300">
                  Tổng chi: {fmtSpace(financialSummary.totalVariableExpenses)} đ
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setEditingExpenseVoucher(null);
                    setExpenseModalOpen(true);
                  }}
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
                  onChange={(val) => setExpenseCategoryFilter(val)}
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
                  onClick={() => {
                    setEditingExpenseVoucher(null);
                    setExpenseModalOpen(true);
                  }}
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
                              onClick={() => {
                                setEditingExpenseVoucher(item);
                                setExpenseModalOpen(true);
                              }}
                              className="h-7 w-7 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 inline-flex items-center justify-center transition cursor-pointer"
                              title="Sửa phiếu chi"
                            >
                              <EditOutlined />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteExpenseVoucher(item)}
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
                : `TỔNG DANH SÁCH CHI (${periodExpenseVouchers.length} KHOẢN):`}
            </span>
            <span className="text-base font-black text-emerald-800 tabular-nums">
              {fmtSpace(filteredExpenseTotal)} đ
            </span>
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* KHỐI C: BẢNG TỔNG HỢP CÔNG NỢ KHÁCH HÀNG (DƯ NỢ GỐC - PHÁT SINH - THU) */}
      {/* ===================================================================== */}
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
              Dư nợ gốc: <strong>{fmtSpace(financialSummary.totalBaseDebt)} đ</strong>
            </span>
            <span className="text-slate-500">|</span>
            <span className="text-emerald-300 font-bold">
              Đã thanh toán: <strong>{fmtSpace(financialSummary.totalPaidAmount)} đ</strong>
            </span>
            <span className="text-slate-500">|</span>
            <span className="text-rose-300 font-extrabold">
              Còn nợ: <strong>{fmtSpace(financialSummary.totalUnpaidDebt)} đ</strong>
            </span>
            <button
              type="button"
              onClick={() => openCollectModal()}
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
              {financialSummary.customerDebts.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-4 py-10 text-center text-slate-400 font-medium"
                  >
                    Chưa có công nợ hoặc phiếu xuất kho nào phát sinh trong {monthDisplayLabel}.
                  </td>
                </tr>
              ) : (
                financialSummary.customerDebts.map((cust, idx) => {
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
                          onClick={() => openCustomerLocationDetail(cust.customerName)}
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
                          onClick={() => openCustomerLocationDetail(cust.customerName)}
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
                                  void handleSaveOpeningDebt(
                                    cust.customerId!,
                                    cust.customerName,
                                    cust.openingDebt,
                                  )
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    void handleSaveOpeningDebt(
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
                            onClick={() => openCustomerLocationDetail(cust.customerName)}
                            className="inline-flex items-center gap-1 h-8 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 px-2.5 text-[11px] font-bold text-slate-700 shadow-2xs transition cursor-pointer"
                            title="Xem công nợ theo từng địa điểm"
                          >
                            <EyeOutlined />
                            <span>Điểm</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              openCollectModal({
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
            {financialSummary.customerDebts.length > 0 && (
              <tfoot className="bg-slate-900 text-white font-extrabold text-xs">
                <tr>
                  <td colSpan={3} className="px-4 py-3 text-right uppercase">
                    TỔNG CỘNG CÔNG NỢ {monthDisplayLabel}:
                  </td>
                  <td className="px-3 py-3 text-right text-sm font-black text-amber-300 tabular-nums">
                    {fmtSpace(financialSummary.totalBaseDebt)} đ
                  </td>
                  <td className="px-3 py-3 text-right text-sm font-black tabular-nums">
                    {fmtSpace(financialSummary.totalRevenueAfterVat)} đ
                  </td>
                  <td className="px-3 py-3 text-right text-sm font-black text-emerald-300 tabular-nums">
                    {fmtSpace(financialSummary.totalPaidAmount)} đ
                  </td>
                  <td className="px-3 py-3 text-right text-sm font-black text-rose-300 tabular-nums">
                    {fmtSpace(financialSummary.totalUnpaidDebt)} đ
                  </td>
                  <td className="print:hidden" />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* KHỐI D: DANH SÁCH PHIẾU THU CÔNG NỢ (LƯU TRONG MYSQL)                 */}
      {/* ===================================================================== */}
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
              onClick={() => setReceiptShowAllMonths(false)}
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
              onClick={() => setReceiptShowAllMonths(true)}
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

        {/* Thanh lọc khách hàng đồng bộ giao diện với các trang khác */}
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5 print:hidden">
          <div className="w-full sm:w-80">
            <SearchableFilterSelect
              value={receiptFilterCustomerId}
              onChange={(val) => setReceiptFilterCustomerId(val)}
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
              openCollectModal(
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
                    <td className="px-3 py-2.5 font-bold text-slate-900">
                      {r.customerName}
                    </td>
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
                        onClick={() => void handleDeleteReceipt(r)}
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

      {/* POPUP 1: CHI TIẾT CÔNG NỢ TỪNG ĐỊA ĐIỂM THEO BỘ LỌC THỜI GIAN */}
      {detailCustomerObj && detailLocationBreakdown && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-[2px] p-4"
          onClick={() => setDetailCustomerKey(null)}
        >
          <div
            className="w-full max-w-6xl min-h-[72vh] max-h-[92vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#0b1329] text-white px-6 py-4 flex items-center justify-between gap-3 shrink-0">
              <div>
                <h3 className="text-base sm:text-lg font-black tracking-wide uppercase">
                  CÔNG NỢ TỪNG ĐIỂM: {detailCustomerObj.customerName}
                </h3>
                <p className="text-xs sm:text-sm text-slate-300 mt-0.5">
                  Dư nợ gốc: <strong>{fmtSpace(detailCustomerObj.baseDebt)} đ</strong> • Còn nợ hiện tại:{' '}
                  <strong className={detailCustomerObj.totalUnpaid <= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                    {detailCustomerObj.totalUnpaid <= 0
                      ? '0 đ (Hết nợ)'
                      : `${fmtSpace(detailCustomerObj.totalUnpaid)} đ`}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailCustomerKey(null)}
                className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center transition cursor-pointer"
              >
                <CloseOutlined />
              </button>
            </div>

            {/* Bộ lọc thời gian chuẩn DateRangePicker giống các trang khác */}
            <div className="px-6 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-extrabold text-slate-700">Lọc thời gian:</span>
                <div className="w-[295px]">
                  <DateRangePicker
                    value={{
                      from: detailFromDate
                        ? new Date(`${detailFromDate}T00:00:00`)
                        : undefined,
                      to: detailToDate
                        ? new Date(`${detailToDate}T00:00:00`)
                        : undefined,
                    }}
                    onChange={(range) => {
                      const fmt = (d?: Date) =>
                        d
                          ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
                          : '';
                      setDetailFromDate(fmt(range.from));
                      setDetailToDate(fmt(range.to));
                    }}
                    placeholder={['Từ ngày', 'Đến ngày']}
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const b = getMonthBounds(selectedMonthKey);
                    setDetailFromDate(b.startIso);
                    setDetailToDate(b.endIso);
                  }}
                  className="h-9 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 px-3.5 text-xs font-bold text-slate-700 transition cursor-pointer"
                >
                  Tháng {selectedMonthKey.split('-')[1]}/{selectedMonthKey.split('-')[0]}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const [y, m] = selectedMonthKey.split('-').map(Number);
                    const prevY = m === 1 ? y - 1 : y;
                    const prevM = m === 1 ? 12 : m - 1;
                    const b = getMonthBounds(`${prevY}-${String(prevM).padStart(2, '0')}`);
                    setDetailFromDate(b.startIso);
                    setDetailToDate(b.endIso);
                  }}
                  className="h-9 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 px-3.5 text-xs font-bold text-slate-700 transition cursor-pointer"
                >
                  Tháng trước
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDetailFromDate('');
                    setDetailToDate('');
                  }}
                  className="h-9 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 px-3.5 text-xs font-bold text-slate-700 transition cursor-pointer"
                >
                  Tất cả thời gian
                </button>
              </div>
            </div>

            <div className="overflow-y-auto flex-1">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs sm:text-[13px]">
                <thead className="bg-slate-100 text-slate-700 font-extrabold uppercase text-[11px] sticky top-0 z-10">
                  <tr>
                    <th className="px-5 py-3">Địa Điểm Giao Hàng</th>
                    <th className="px-4 py-3 text-center w-24">Số PXK</th>
                    <th className="px-4 py-3 text-right w-40">Phát Sinh Kỳ</th>
                    <th className="px-4 py-3 text-right w-40 text-emerald-700">Thu Riêng Điểm</th>
                    <th className="px-4 py-3 text-right w-40 text-rose-700">Còn Lại Kỳ</th>
                    <th className="px-4 py-3 text-center w-40">Thao Tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {detailLocationBreakdown.rows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-12 text-center text-slate-400">
                        Không có dữ liệu phát sinh trong khoảng thời gian đã chọn.
                      </td>
                    </tr>
                  ) : (
                    detailLocationBreakdown.rows.map((loc) => {
                      const locRemain = loc.totalBilled - loc.locationReceipts;
                      return (
                        <tr key={loc.locationName} className="hover:bg-slate-50">
                          <td className="px-5 py-3.5 font-bold text-slate-900">
                            {loc.locationName}
                          </td>
                          <td className="px-4 py-3.5 text-center font-semibold text-slate-600">
                            {loc.orderCount}
                          </td>
                          <td className="px-4 py-3.5 text-right font-bold text-slate-900 tabular-nums">
                            {fmtSpace(loc.totalBilled)} đ
                          </td>
                          <td className="px-4 py-3.5 text-right font-bold text-emerald-700 tabular-nums">
                            {fmtSpace(loc.locationReceipts)} đ
                          </td>
                          <td className="px-4 py-3.5 text-right font-black tabular-nums">
                            <span
                              className={`inline-block rounded-lg px-2.5 py-1 ${
                                locRemain <= 0
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-rose-50 text-rose-700'
                              }`}
                            >
                              {fmtSpace(Math.max(0, locRemain))} đ
                            </span>
                          </td>
                          <td className="px-4 py-3.5 text-center">
                            <button
                              type="button"
                              onClick={() => {
                                setDetailCustomerKey(null);
                                openCollectModal({
                                  customerId: detailCustomerObj.customerId,
                                  locationId: loc.locationId,
                                  periodFrom: detailFromDate,
                                  periodTo: detailToDate,
                                  suggestedAmount: Math.max(0, locRemain),
                                });
                              }}
                              className="inline-flex items-center gap-1.5 whitespace-nowrap h-8 rounded-lg bg-blue-600 hover:bg-blue-700 px-3.5 text-xs font-extrabold text-white shadow-2xs transition cursor-pointer"
                            >
                              <DollarOutlined />
                              <span>Thu điểm này</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="px-6 py-4 bg-slate-100 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
              <div className="text-slate-600 font-semibold">
                Tổng phát sinh kỳ lọc:{' '}
                <strong className="text-slate-900">
                  {fmtSpace(detailLocationBreakdown.totalBilledInRange)} đ
                </strong>
                {detailLocationBreakdown.generalReceiptsInRange > 0 && (
                  <span className="ml-2 text-emerald-700">
                    • Phiếu thu chung KH trong kỳ:{' '}
                    <strong>{fmtSpace(detailLocationBreakdown.generalReceiptsInRange)} đ</strong>
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setDetailCustomerKey(null);
                  openCollectModal({
                    customerId: detailCustomerObj.customerId,
                    periodFrom: detailFromDate,
                    periodTo: detailToDate,
                    suggestedAmount: Math.max(
                      0,
                      detailLocationBreakdown.totalBilledInRange -
                        detailLocationBreakdown.totalReceiptsInRange,
                    ),
                  });
                }}
                className="inline-flex items-center gap-1.5 h-9 rounded-xl bg-blue-600 hover:bg-blue-700 px-4 text-xs font-extrabold text-white shadow-xs transition cursor-pointer"
              >
                <DollarOutlined />
                <span>Thu nợ chung cả khách hàng</span>
              </button>
            </div>
          </div>
        </div>
      )}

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
      {/* POPUP CHI TIẾT LƯƠNG SHIP THEO TỪNG PXK TRONG THÁNG */}
      {selectedShipperDetail && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-[2px] p-4"
          onClick={() => setSelectedShipperKey(null)}
        >
          <div
            className="w-full max-w-4xl max-h-[88vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#0b1329] text-white px-5 py-4 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center">
                  <CarOutlined className="text-lg" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-black tracking-wide">
                    CHI TIẾT LƯƠNG SHIP: {selectedShipperDetail.shipperName.toUpperCase()}
                  </h3>
                  <p className="text-[11px] text-slate-300">
                    {monthDisplayLabel} •{' '}
                    {selectedShipperDetail.feeType === 'per_qty'
                      ? `Tính theo số lượng giao (${fmtSpace(selectedShipperDetail.unitFee)} đ/chai)`
                      : 'Tính khoán cố định theo từng điểm giao hàng'}{' '}
                    • {selectedShipperDetail.tripCount} chuyến •{' '}
                    {fmtSpace(selectedShipperDetail.totalQty)} chai
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedShipperKey(null)}
                className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
              >
                <CloseOutlined />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto">
              {/* Bảng tổng hợp theo từng sản phẩm trong tháng (khi Shipper tính theo SL sản phẩm) */}
              {selectedShipperDetail.feeType === 'per_qty' &&
                selectedShipperDetail.productBreakdown.length > 0 && (
                  <div className="p-4 border-b border-slate-200 bg-emerald-50/30">
                    <div className="text-xs font-extrabold text-emerald-900 uppercase mb-2 flex items-center justify-between">
                      <span>
                        Tổng hợp theo từng sản phẩm đã giao ({selectedShipperDetail.productBreakdown.length} món — chỉ tính SL giao)
                      </span>
                      <span className="text-emerald-700 font-black">
                        Tổng theo bảng giá SP:{' '}
                        {fmtSpace(
                          selectedShipperDetail.productBreakdown.reduce(
                            (s, p) => s + p.totalAmount,
                            0,
                          ),
                        )}{' '}
                        đ
                      </span>
                    </div>
                    <div className="rounded-xl border border-emerald-200 bg-white overflow-hidden">
                      <table className="min-w-full border-collapse text-xs">
                        <thead className="bg-emerald-50 text-emerald-900 font-extrabold uppercase text-[11px] border-b border-emerald-200">
                          <tr>
                            <th className="px-3 py-2 text-center w-10">STT</th>
                            <th className="px-3 py-2 text-left">Sản phẩm</th>
                            <th className="px-3 py-2 text-right">Tổng SL giao</th>
                            <th className="px-3 py-2 text-right">Đơn giá ship / SP</th>
                            <th className="px-4 py-2 text-right">Thành tiền ship</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {selectedShipperDetail.productBreakdown.map((p, idx) => (
                            <tr key={p.key} className="hover:bg-emerald-50/40">
                              <td className="px-3 py-1.5 text-center text-slate-400 font-semibold">
                                {idx + 1}
                              </td>
                              <td className="px-3 py-1.5 font-bold text-slate-800">
                                {p.productName}
                                {p.sku && (
                                  <span className="ml-1.5 font-mono text-[10px] font-normal text-slate-400">
                                    ({p.sku})
                                  </span>
                                )}
                              </td>
                              <td className="px-3 py-1.5 text-right font-bold text-slate-900">
                                {fmtSpace(p.totalQty)} {p.unit}
                              </td>
                              <td className="px-3 py-1.5 text-right text-slate-600 font-semibold">
                                {fmtSpace(p.unitFee)} đ
                              </td>
                              <td className="px-4 py-1.5 text-right font-black text-emerald-700">
                                {fmtSpace(p.totalAmount)} đ
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

              <table className="min-w-full border-collapse text-xs">
                <thead className="bg-slate-100 text-slate-700 font-extrabold uppercase text-[11px] sticky top-0 z-10 border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2.5 text-center w-12">STT</th>
                    <th className="px-3 py-2.5 text-center">Ngày</th>
                    <th className="px-3 py-2.5 text-left">Mã PXK</th>
                    <th className="px-3 py-2.5 text-left">Điểm giao hàng</th>
                    <th className="px-3 py-2.5 text-right">SL giao</th>
                    <th className="px-3 py-2.5 text-right">Đơn giá / Loại</th>
                    <th className="px-4 py-2.5 text-right">Thành tiền</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {selectedShipperDetail.trips.map((t, idx) => (
                    <tr key={`${t.id}-${idx}`} className="hover:bg-slate-50/80">
                      <td className="px-3 py-2.5 text-center text-slate-500 font-semibold">
                        {idx + 1}
                      </td>
                      <td className="px-3 py-2.5 text-center font-bold text-slate-800 whitespace-nowrap">
                        {t.dateStr}
                      </td>
                      <td className="px-3 py-2.5 font-mono font-bold text-emerald-700 whitespace-nowrap">
                        {t.code}
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-slate-800">
                        {t.locationName}
                      </td>
                      <td className="px-3 py-2.5 text-right font-bold text-slate-900">
                        {fmtSpace(t.deliveredQty)}
                      </td>
                      <td className="px-3 py-2.5 text-right text-slate-600 whitespace-nowrap">
                        {t.feeType === 'per_qty'
                          ? `${fmtSpace(t.unitRate)} đ/chai`
                          : 'Khoán điểm'}
                      </td>
                      <td className="px-4 py-2 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end relative">
                          <input
                            type="text"
                            inputMode="numeric"
                            disabled={savingTripId === t.id}
                            value={
                              editingTripFees[t.id] !== undefined
                                ? editingTripFees[t.id]
                                : fmtSpace(Math.round(t.amount))
                            }
                            onFocus={(e) => {
                              setEditingTripFees((prev) => ({
                                ...prev,
                                [t.id]: String(Math.round(t.amount)),
                              }));
                              e.currentTarget.select();
                            }}
                            onChange={(e) => {
                              const digits = e.target.value.replace(/[^\d]/g, '');
                              setEditingTripFees((prev) => ({
                                ...prev,
                                [t.id]: digits ? fmtSpace(Number(digits)) : '',
                              }));
                            }}
                            onBlur={() => void handleSaveTripShippingFee(t)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.currentTarget.blur();
                              } else if (e.key === 'Escape') {
                                setEditingTripFees((prev) => {
                                  const next = { ...prev };
                                  delete next[t.id];
                                  return next;
                                });
                                e.currentTarget.blur();
                              }
                            }}
                            title="Bấm vào để sửa phí ship chuyến này (Enter hoặc bấm ra ngoài để lưu)"
                            className={`w-28 px-2.5 py-1 pr-6 text-right text-xs font-black rounded-lg border transition outline-none ${
                              savingTripId === t.id
                                ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-wait'
                                : 'bg-white border-slate-200 text-emerald-700 hover:border-emerald-400 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100'
                            }`}
                          />
                          <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400 pointer-events-none">
                            đ
                          </span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-slate-900 text-white font-extrabold text-xs sticky bottom-0">
                  <tr>
                    <td colSpan={4} className="px-4 py-3 text-right uppercase">
                      TỔNG LƯƠNG SHIP ({selectedShipperDetail.tripCount} CHUYẾN):
                    </td>
                    <td className="px-3 py-3 text-right font-black">
                      {fmtSpace(selectedShipperDetail.totalQty)}
                    </td>
                    <td />
                    <td className="px-4 py-3 text-right text-sm font-black text-emerald-300 whitespace-nowrap">
                      {fmtSpace(selectedShipperDetail.totalSalary)} đ
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
