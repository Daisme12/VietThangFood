import React, { useState, useEffect, useMemo } from 'react';
import { Select, MenuItem, FormControl } from '@mui/material';
import { httpRequest } from '../../../lib/httpClient';
import {
  CalendarOutlined,
  PlusOutlined,
  DeleteOutlined,
  DollarOutlined,
  WalletOutlined,
  AccountBookOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  PrinterOutlined,
  FileExcelOutlined,
  BankOutlined,
  HomeOutlined,
  WifiOutlined,
  ToolOutlined,
  CarOutlined,
  CloseOutlined,
  RightOutlined,
} from '@ant-design/icons';
import {
  getSystemToday,
  parseOrderDate,
  formatSpaceNumber as fmtSpace,
} from '../../../lib/formatters';
import {
  SharedApprovedOrderRecord,
  getUnifiedOrdersList,
  PAID_ORDERS_EVENT,
  readPaidOrdersMap,
  savePaidOrdersMap,
  getRelatedOrderKeys,
  isOrderPaidSynced,
  KITCHEN_PRODUCTION_EVENT,
  syncOrdersFromBackend,
} from '../../../lib/kitchenProductionStore';
import {
  MASTER_KEYS,
  MasterLocation,
  MasterProduct,
  MasterShipper,
  readMasterList,
  useMasterList,
} from '../../../lib/masterDataStore';
import { getAllBatchRecipes } from '../../../lib/batchConversionStore';
import {
  commonSelectSx,
  commonMenuProps,
} from '../../../styles/commonUiTheme';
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
  customerName: string;
  locations: string[];
  orderCount: number;
  unpaidOrderCount: number;
  totalBilled: number;
  totalPaid: number;
  totalUnpaid: number;
  orders: Array<{
    id: string;
    code: string;
    dateStr: string;
    locationName: string;
    amount: number;
    isPaid: boolean;
  }>;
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

interface ShipperSalaryGroup {
  key: string;
  shipperName: string;
  feeType: 'fixed' | 'per_qty';
  unitFee: number;
  tripCount: number;
  totalQty: number;
  totalSalary: number;
  trips: ShipperTripDetail[];
}

function parseRawNumber(input: string): number {
  const digits = input.replace(/[^\d]/g, '');
  return digits ? Number(digits) : 0;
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

  const [selectedMonthKey, setSelectedMonthKey] =
    useState<string>(defaultMonthKey);

  // Tạo danh sách 12 tháng gần nhất để chọn nhanh
  const monthOptions = useMemo(() => {
    const list: Array<{ value: string; label: string }> = [];
    const baseYear = sysToday.getFullYear();
    for (let m = 1; m <= 12; m++) {
      const key = `${baseYear}-${String(m).padStart(2, '0')}`;
      list.push({
        value: key,
        label: `Tháng ${String(m).padStart(2, '0')}/${baseYear}`,
      });
    }
    return list;
  }, [sysToday]);

  const [allOrders, setAllOrders] = useState<SharedApprovedOrderRecord[]>(() =>
    getUnifiedOrdersList(),
  );
  const [masterProducts, setMasterProducts] = useState<MasterProduct[]>(() =>
    readMasterList<MasterProduct>(MASTER_KEYS.products),
  );
  const { list: masterShippers } = useMasterList<MasterShipper>(MASTER_KEYS.shippers);
  const { list: masterLocations } = useMasterList<MasterLocation>(MASTER_KEYS.locations);
  const [selectedShipperKey, setSelectedShipperKey] = useState<string | null>(null);
  const [editingTripFees, setEditingTripFees] = useState<Record<string, string>>({});
  const [savingTripId, setSavingTripId] = useState<string | null>(null);
  const [batchRecipes, setBatchRecipes] = useState(() => getAllBatchRecipes());

  const [paidOrderIds, setPaidOrderIds] = useState<Record<string, boolean>>(
    () => readPaidOrdersMap(),
  );

  // State Chi phí cố định & không cố định theo tháng đang chọn
  const [expenseSheet, setExpenseSheet] = useState<MonthlyExpenseSheet>(() =>
    getExpenseSheetForMonth(defaultMonthKey),
  );

  // Form thêm nhanh chi phí không cố định (phát sinh khác)
  const [newVarName, setNewVarName] = useState<string>('');
  const [newVarAmountStr, setNewVarAmountStr] = useState<string>('');
  const [newVarNote, setNewVarNote] = useState<string>('');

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
      })
      .catch(() => {});
  }, [selectedMonthKey]);

  useEffect(() => {
    const reload = () => {
      setAllOrders(getUnifiedOrdersList());
      setMasterProducts(readMasterList<MasterProduct>(MASTER_KEYS.products));
      setBatchRecipes(getAllBatchRecipes());
      setPaidOrderIds(readPaidOrdersMap());
    };
    window.addEventListener(KITCHEN_PRODUCTION_EVENT, reload);
    window.addEventListener('vt-master-data-changed', reload);
    window.addEventListener(PAID_ORDERS_EVENT, reload);
    window.addEventListener('storage', reload);
    return () => {
      window.removeEventListener(KITCHEN_PRODUCTION_EVENT, reload);
      window.removeEventListener('vt-master-data-changed', reload);
      window.removeEventListener(PAID_ORDERS_EVENT, reload);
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

  // Thêm khoản chi phí không cố định mới
  const handleAddVariableExpense = () => {
    const trimmedName = newVarName.trim();
    const amount = parseRawNumber(newVarAmountStr);
    if (!trimmedName) {
      showNotify('error', 'Vui lòng nhập tên khoản chi phí phát sinh!');
      return;
    }
    if (amount <= 0) {
      showNotify('error', 'Vui lòng nhập số tiền lớn hơn 0!');
      return;
    }

    const newItem: VariableExpenseItem = {
      id: `var_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: trimmedName,
      amount,
      note: newVarNote.trim() || undefined,
    };

    setExpenseSheet((prev) => {
      const next: MonthlyExpenseSheet = {
        ...prev,
        variable: [...prev.variable, newItem],
      };
      saveExpenseSheetForMonth(next);
      return next;
    });

    setNewVarName('');
    setNewVarAmountStr('');
    setNewVarNote('');
    showNotify('success', `Đã thêm chi phí "${trimmedName}"`);
  };

  // Sửa trực tiếp số tiền hoặc tên của chi phí không cố định
  const handleUpdateVariableExpense = (
    id: string,
    patch: Partial<VariableExpenseItem>,
  ) => {
    setExpenseSheet((prev) => {
      const next: MonthlyExpenseSheet = {
        ...prev,
        variable: prev.variable.map((item) =>
          item.id === id ? { ...item, ...patch } : item,
        ),
      };
      saveExpenseSheetForMonth(next);
      return next;
    });
  };

  // Xóa khoản chi phí không cố định
  const handleDeleteVariableExpense = (id: string) => {
    setExpenseSheet((prev) => {
      const next: MonthlyExpenseSheet = {
        ...prev,
        variable: prev.variable.filter((item) => item.id !== id),
      };
      saveExpenseSheetForMonth(next);
      return next;
    });
    showNotify('success', 'Đã xoá khoản chi phí');
  };

  // Chuyển trạng thái Đã thanh toán / Còn nợ ngay trên bảng công nợ (đồng bộ 2 chiều)
  const handleToggleCustomerPaid = (
    orderIds: string[],
    currentlyAllPaid: boolean,
  ) => {
    setPaidOrderIds((prev) => {
      const next = { ...prev };
      orderIds.forEach((id) => {
        getRelatedOrderKeys(allOrders, id).forEach((k) => {
          if (currentlyAllPaid) {
            delete next[k];
          } else {
            next[k] = true;
          }
        });
      });
      savePaidOrdersMap(next);
      return next;
    });
    showNotify(
      'success',
      currentlyAllPaid
        ? 'Đã chuyển trạng thái về CÒN NỢ'
        : 'Đã đánh dấu ĐÃ THU ĐỦ công nợ',
    );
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

  // Lọc đơn hàng trong tháng đang chọn (ưu tiên PXK nếu có, giống báo cáo Lãi/Lỗ & Doanh thu)
  const monthOrders = useMemo(() => {
    const [yearStr, monthStr] = selectedMonthKey.split('-');
    const targetYear = Number(yearStr);
    const targetMonth = Number(monthStr); // 1..12

    // Chỉ lấy đúng các Phiếu Xuất Kho (PXK) đang hiển thị — không fallback sang PGH khi đã ẩn hết PXK
    const baseOrders = allOrders.filter(
      (o) => o.kind === 'pxk' || o.code.startsWith('PXK'),
    );

    return baseOrders.filter((ord) => {
      const ts = parseOrderDate(ord.dateStr);
      if (!ts) return false;
      const d = new Date(ts);
      return (
        d.getFullYear() === targetYear && d.getMonth() + 1 === targetMonth
      );
    });
  }, [allOrders, selectedMonthKey]);

  // Tổng hợp Lương Ship tự động từ các PXK hiệu lực trong tháng
  // - Khoán: mỗi PXK = 1 chuyến cố định (xóa PXK tự trừ)
  // - Theo số lượng: đơn giá/chai × Tổng SL giao (không trừ SL trả)
  const { shipperSalaryGroups, totalShipSalary } = useMemo(() => {
    const shipperById = new Map(masterShippers.map((s) => [String(s.id), s]));
    const shipperByName = new Map(
      masterShippers.map((s) => [s.name.trim().toLowerCase(), s]),
    );
    const locationByName = new Map(
      masterLocations.map((l) => [l.name.trim().toLowerCase(), l]),
    );

    const groupMap = new Map<string, ShipperSalaryGroup>();

    monthOrders.forEach((ord) => {
      const locObj = locationByName.get((ord.locationName || '').trim().toLowerCase());
      const shipperObj =
        (ord.shipperId ? shipperById.get(String(ord.shipperId)) : undefined) ||
        (ord.shipperName
          ? shipperByName.get(ord.shipperName.trim().toLowerCase())
          : undefined) ||
        (locObj?.shipperId ? shipperById.get(String(locObj.shipperId)) : undefined);

      const resolvedName =
        (ord.shipperName || '').trim() || shipperObj?.name || '';
      if (!resolvedName && Number(ord.shippingFee ?? 0) <= 0) {
        return;
      }

      const displayName = resolvedName || 'Chưa gắn ship';
      const deliveredQty = (ord.items || []).reduce(
        (sum, it) => sum + Math.max(0, Number(it.quantity) || 0),
        0,
      );

      const feeType: 'fixed' | 'per_qty' =
        ord.shipFeeType === 'per_qty'
          ? 'per_qty'
          : ord.shipFeeType === 'fixed'
            ? 'fixed'
            : shipperObj?.feeType === 'per_qty'
              ? 'per_qty'
              : 'fixed';

      let amount = Number(ord.shippingFee ?? 0);
      let unitRate = 0;

      if (feeType === 'per_qty') {
        const defaultUnitFee = Number(shipperObj?.unitFee ?? 0);
        if (amount > 0 && deliveredQty > 0) {
          unitRate = Math.round(amount / deliveredQty);
        } else {
          unitRate = defaultUnitFee;
          amount = Math.round(defaultUnitFee * deliveredQty);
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

      const existing = groupMap.get(key);
      if (!existing) {
        groupMap.set(key, {
          key,
          shipperName: displayName,
          feeType: shipperObj?.feeType === 'per_qty' ? 'per_qty' : feeType,
          unitFee: Number(shipperObj?.unitFee ?? unitRate ?? 0),
          tripCount: 1,
          totalQty: deliveredQty,
          totalSalary: amount,
          trips: [trip],
        });
      } else {
        existing.tripCount += 1;
        existing.totalQty += deliveredQty;
        existing.totalSalary += amount;
        existing.trips.push(trip);
      }
    });

    const groups = Array.from(groupMap.values())
      .map((g) => ({
        ...g,
        trips: [...g.trips].sort((a, b) => {
          const ta = parseOrderDate(a.dateStr)?.getTime() ?? 0;
          const tb = parseOrderDate(b.dateStr)?.getTime() ?? 0;
          return tb - ta || b.code.localeCompare(a.code);
        }),
      }))
      .sort((a, b) => b.totalSalary - a.totalSalary || b.tripCount - a.tripCount);

    const total = groups.reduce((s, g) => s + g.totalSalary, 0);
    return { shipperSalaryGroups: groups, totalShipSalary: total };
  }, [monthOrders, masterShippers, masterLocations]);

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

  // Tính toán Doanh thu, Giá vốn (Cost sản xuất), Công nợ còn nợ trong tháng
  const financialSummary = useMemo(() => {
    let totalRevenueBeforeVat = 0;
    let totalVat = 0;
    let totalRevenueAfterVat = 0;
    let totalProductCost = 0;
    let totalQtySold = 0;
    let totalPaidAmount = 0;
    let totalUnpaidDebt = 0;

    const customerMap = new Map<string, UnpaidCustomerSummary>();

    monthOrders.forEach((ord) => {
      let ordBefore = 0;
      let ordVat = 0;
      let ordCost = 0;

      if (!ord.items || ord.items.length === 0) {
        ordBefore = Number(ord.totalAmount) || 0;
      } else {
        ord.items.forEach((it) => {
          const netQty = Math.max(
            0,
            (Number(it.quantity) || 0) - (Number(it.returnedQty) || 0),
          );
          const price = Number(it.price) || 0;
          const vatRate = Number(it.vatRate) || 0;
          const lineBefore = netQty * price;
          const lineVat = Math.round((lineBefore * vatRate) / 100);
          const unitCost = costPriceMap.get(it.sku) ?? 0;

          ordBefore += lineBefore;
          ordVat += lineVat;
          ordCost += netQty * unitCost;
          totalQtySold += netQty;
        });
      }

      const ordAfter = ordBefore + ordVat;
      const isPaid = isOrderPaidSynced(allOrders, paidOrderIds, ord);

      totalRevenueBeforeVat += ordBefore;
      totalVat += ordVat;
      totalRevenueAfterVat += ordAfter;
      totalProductCost += ordCost;

      if (isPaid) {
        totalPaidAmount += ordAfter;
      } else {
        totalUnpaidDebt += ordAfter;
      }

      const custName = ord.customerName || 'Khách lẻ';
      const existing = customerMap.get(custName);
      const orderEntry = {
        id: ord.id,
        code: ord.code,
        dateStr: ord.dateStr,
        locationName: ord.locationName || 'Điểm giao chính',
        amount: ordAfter,
        isPaid,
      };

      if (!existing) {
        customerMap.set(custName, {
          customerName: custName,
          locations: ord.locationName ? [ord.locationName] : [],
          orderCount: 1,
          unpaidOrderCount: isPaid ? 0 : 1,
          totalBilled: ordAfter,
          totalPaid: isPaid ? ordAfter : 0,
          totalUnpaid: isPaid ? 0 : ordAfter,
          orders: [orderEntry],
        });
      } else {
        if (
          ord.locationName &&
          !existing.locations.includes(ord.locationName)
        ) {
          existing.locations.push(ord.locationName);
        }
        existing.orderCount += 1;
        if (!isPaid) existing.unpaidOrderCount += 1;
        existing.totalBilled += ordAfter;
        if (isPaid) {
          existing.totalPaid += ordAfter;
        } else {
          existing.totalUnpaid += ordAfter;
        }
        existing.orders.push(orderEntry);
      }
    });

    const totalFixedExpenses =
      (Number(expenseSheet.fixed.managementSalary) || 0) +
      (Number(expenseSheet.fixed.rent) || 0) +
      (Number(expenseSheet.fixed.utilities) || 0) +
      totalShipSalary;

    const totalVariableExpenses = expenseSheet.variable.reduce(
      (sum, item) => sum + (Number(item.amount) || 0),
      0,
    );

    const totalOperatingExpenses = totalFixedExpenses + totalVariableExpenses;
    const grossProfit = totalRevenueBeforeVat - totalProductCost;
    const netProfit = grossProfit - totalOperatingExpenses;

    const customerDebts = Array.from(customerMap.values()).sort(
      (a, b) => b.totalUnpaid - a.totalUnpaid || b.totalBilled - a.totalBilled,
    );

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
      totalPaidAmount,
      totalUnpaidDebt,
      customerDebts,
    };
  }, [monthOrders, costPriceMap, paidOrderIds, expenseSheet, totalShipSalary]);

  const monthDisplayLabel = useMemo(() => {
    const [y, m] = selectedMonthKey.split('-');
    return `THÁNG ${m}/${y}`;
  }, [selectedMonthKey]);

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
      'III. CHI TIET CHI PHI KHONG CO DINH (CHI PHI KHAC)',
      'Ten khoan chi,So tien,Ghi chu',
      ...expenseSheet.variable.map(
        (v) => `"${v.name}",${v.amount},"${v.note || ''}"`,
      ),
      '',
      'IV. CONG NO KHACH HANG CON NO TRONG THANG',
      'Khach hang,So phieu chua thu,Tong phat sinh,Da thanh toan,Con no',
      ...financialSummary.customerDebts.map(
        (c) =>
          `"${c.customerName}",${c.unpaidOrderCount},${c.totalBilled},${c.totalPaid},${c.totalUnpaid}`,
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

        <div className="flex flex-wrap items-center gap-2.5 print:hidden">
          {/* Chọn Tháng */}
          <div className="w-48 bg-white rounded-xl">
            <FormControl fullWidth size="small">
              <Select
                value={selectedMonthKey}
                onChange={(e) => setSelectedMonthKey(e.target.value)}
                sx={{
                  ...commonSelectSx,
                  height: '36px',
                  fontSize: '12.5px',
                  fontWeight: 800,
                }}
                MenuProps={commonMenuProps}
              >
                {monthOptions.map((m) => (
                  <MenuItem key={m.value} value={m.value}>
                    <span className="text-xs font-bold">{m.label}</span>
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </div>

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
                      <div className="text-xs font-extrabold text-slate-900">
                        4. Lương ship
                      </div>
                      <div className="text-[10px] font-medium text-slate-500">
                        Tự động tổng hợp từ PXK trong tháng ({shipperSalaryGroups.length} ship)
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

        {/* CỘT PHẢI (7 CỘT): CHI PHÍ KHÔNG CỐ ĐỊNH (CHO PHÉP THÊM KHOẢN CHI & SỐ TIỀN) */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white shadow-2xs overflow-hidden flex flex-col justify-between">
          <div>
            <div className="bg-[#0f172a] text-white px-5 py-3 flex items-center justify-between">
              <div
                className="flex items-center gap-2"
                title="Các loại chi phí phát sinh khác — cho phép thêm khoản chi & số tiền"
              >
                <ToolOutlined className="text-emerald-400" />
                <span className="text-xs font-extrabold uppercase tracking-wider">
                  B. CHI PHÍ KHÔNG CỐ ĐỊNH
                </span>
              </div>
              <span className="text-xs font-black text-emerald-300">
                {fmtSpace(financialSummary.totalVariableExpenses)} đ
              </span>
            </div>

            {/* Form thêm dòng chi phí phát sinh mới */}
            <div className="p-4 bg-slate-50 border-b border-slate-200 print:hidden">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                <div className="sm:col-span-5">
                  <input
                    type="text"
                    value={newVarName}
                    onChange={(e) => setNewVarName(e.target.value)}
                    placeholder="Tên khoản chi (VD: Sửa máy, Xăng xe, Đá cây, Bao bì...)"
                    className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-3 relative">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={
                      parseRawNumber(newVarAmountStr) > 0
                        ? fmtSpace(parseRawNumber(newVarAmountStr))
                        : ''
                    }
                    onChange={(e) => setNewVarAmountStr(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleAddVariableExpense();
                    }}
                    placeholder="Số tiền (đ)..."
                    className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 pr-7 text-right text-xs font-black text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                    đ
                  </span>
                </div>
                <div className="sm:col-span-2">
                  <input
                    type="text"
                    value={newVarNote}
                    onChange={(e) => setNewVarNote(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleAddVariableExpense();
                    }}
                    placeholder="Ghi chú..."
                    className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <button
                    type="button"
                    onClick={handleAddVariableExpense}
                    className="w-full h-10 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-xs transition cursor-pointer"
                  >
                    <PlusOutlined />
                    <span>Thêm</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Bảng danh sách các khoản chi phí không cố định */}
            <div className="overflow-x-auto max-h-[300px]">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-100 text-slate-700 font-extrabold uppercase text-[11px]">
                  <tr>
                    <th className="px-4 py-2.5 w-12 text-center">STT</th>
                    <th className="px-4 py-2.5">Khoản Chi Phí Phát Sinh</th>
                    <th className="px-4 py-2.5">Ghi Chú</th>
                    <th
                      className="px-4 py-2.5 text-right w-44"
                      title="Cho phép sửa trực tiếp số tiền"
                    >
                      Số Tiền
                    </th>
                    <th className="px-3 py-2.5 text-center w-14 print:hidden">Xoá</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {expenseSheet.variable.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-4 py-10 text-center text-slate-400 font-medium"
                      >
                        Chưa có khoản chi phí không cố định nào trong {monthDisplayLabel}. Hãy nhập tên khoản chi và số tiền ở ô phía trên để thêm.
                      </td>
                    </tr>
                  ) : (
                    expenseSheet.variable.map((item, idx) => (
                      <tr key={item.id} className="hover:bg-slate-50/80">
                        <td className="px-4 py-2.5 text-center font-bold text-slate-400">
                          {idx + 1}
                        </td>
                        <td className="px-4 py-2.5">
                          <input
                            type="text"
                            value={item.name}
                            onChange={(e) =>
                              handleUpdateVariableExpense(item.id, {
                                name: e.target.value,
                              })
                            }
                            className="w-full bg-transparent font-bold text-slate-900 focus:bg-white focus:border focus:border-blue-500 rounded-lg px-2 py-1 focus:outline-none"
                          />
                        </td>
                        <td className="px-4 py-2.5">
                          <input
                            type="text"
                            value={item.note ?? ''}
                            placeholder="—"
                            onChange={(e) =>
                              handleUpdateVariableExpense(item.id, {
                                note: e.target.value,
                              })
                            }
                            className="w-full bg-transparent text-slate-600 focus:bg-white focus:border focus:border-blue-500 rounded-lg px-2 py-1 focus:outline-none"
                          />
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <div className="relative inline-block w-36">
                            <input
                              type="text"
                              inputMode="numeric"
                              value={fmtSpace(item.amount)}
                              onChange={(e) =>
                                handleUpdateVariableExpense(item.id, {
                                  amount: parseRawNumber(e.target.value),
                                })
                              }
                              className="w-full rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1 pr-6 text-right font-black text-slate-900 focus:bg-white focus:border-blue-600 focus:outline-none"
                            />
                            <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400">
                              đ
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-center print:hidden">
                          <button
                            type="button"
                            onClick={() => handleDeleteVariableExpense(item.id)}
                            className="h-7 w-7 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 inline-flex items-center justify-center transition cursor-pointer"
                            title="Xoá khoản chi này"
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

          <div className="bg-slate-100 border-t border-slate-200 px-5 py-3 flex items-center justify-between text-xs">
            <span className="font-extrabold uppercase text-slate-700">
              TỔNG CHI PHÍ KHÔNG CỐ ĐỊNH ({expenseSheet.variable.length} KHOẢN):
            </span>
            <span className="text-base font-black text-emerald-800">
              {fmtSpace(financialSummary.totalVariableExpenses)} đ
            </span>
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* KHỐI DƯỚI: BẢNG CÔNG NỢ KHÁCH HÀNG CÒN NỢ TRONG THÁNG                 */}
      {/* ===================================================================== */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
        <div className="bg-[#0f172a] text-white px-5 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AccountBookOutlined className="text-rose-400 text-sm" />
            <span className="text-xs font-extrabold uppercase tracking-wider">
              C. BẢNG TỔNG HỢP CÔNG NỢ KHÁCH HÀNG TRONG {monthDisplayLabel}
            </span>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <span className="text-emerald-300 font-bold">
              Đã thanh toán: <strong>{fmtSpace(financialSummary.totalPaidAmount)} đ</strong>
            </span>
            <span className="text-slate-500">|</span>
            <span className="text-rose-300 font-extrabold">
              Còn nợ: <strong>{fmtSpace(financialSummary.totalUnpaidDebt)} đ</strong>
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-slate-100 text-slate-800 font-extrabold uppercase text-[11px]">
              <tr>
                <th className="px-4 py-3 text-center w-12">STT</th>
                <th className="px-4 py-3">Khách Hàng</th>
                <th className="px-4 py-3">Điểm Giao Hàng</th>
                <th className="px-4 py-3 text-center">Số Phiếu</th>
                <th className="px-4 py-3 text-right">Tổng Tiền Tháng</th>
                <th className="px-4 py-3 text-right text-emerald-700">Đã Thanh Toán</th>
                <th className="px-4 py-3 text-right text-rose-700">Công Nợ Còn Nợ</th>
                <th className="px-4 py-3 text-center print:hidden">Trạng Thái Thu Nợ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {financialSummary.customerDebts.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-4 py-10 text-center text-slate-400 font-medium"
                  >
                    Chưa có phiếu giao hàng / xuất kho nào phát sinh trong {monthDisplayLabel}.
                  </td>
                </tr>
              ) : (
                financialSummary.customerDebts.map((cust, idx) => {
                  const isAllPaid = cust.totalUnpaid === 0;
                  return (
                    <tr
                      key={cust.customerName}
                      className={`hover:bg-slate-50/80 transition ${
                        !isAllPaid ? 'bg-rose-50/20' : ''
                      }`}
                    >
                      <td className="px-4 py-3 text-center font-bold text-slate-400">
                        {idx + 1}
                      </td>
                      <td className="px-4 py-3 font-extrabold text-slate-900 text-[13px]">
                        {cust.customerName}
                      </td>
                      <td className="px-4 py-3 text-slate-600 font-medium">
                        {cust.locations.join(', ') || '—'}
                      </td>
                      <td className="px-4 py-3 text-center font-bold text-slate-700">
                        {cust.orderCount} phiếu
                        {cust.unpaidOrderCount > 0 && (
                          <span className="ml-1 text-[11px] font-extrabold text-rose-600">
                            ({cust.unpaidOrderCount} nợ)
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-slate-900">
                        {fmtSpace(cust.totalBilled)} đ
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-emerald-700">
                        {fmtSpace(cust.totalPaid)} đ
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span
                          className={`inline-block rounded-lg px-2.5 py-1 text-xs font-black ${
                            cust.totalUnpaid > 0
                              ? 'bg-rose-100 text-rose-800 border border-rose-200'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {fmtSpace(cust.totalUnpaid)} đ
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center print:hidden">
                        <button
                          type="button"
                          onClick={() =>
                            handleToggleCustomerPaid(
                              cust.orders.map((o) => o.id),
                              isAllPaid,
                            )
                          }
                          title={
                            isAllPaid
                              ? 'Bấm để chuyển lại trạng thái Còn nợ'
                              : 'Bấm để xác nhận Đã thu đủ công nợ'
                          }
                          className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                            isAllPaid
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
                              : 'bg-amber-50 text-amber-800 border border-amber-300 hover:bg-amber-100'
                          }`}
                        >
                          {isAllPaid ? (
                            <>
                              <CheckCircleOutlined className="text-emerald-600" />
                              <span>Đã thu đủ</span>
                            </>
                          ) : (
                            <>
                              <ClockCircleOutlined className="text-amber-600" />
                              <span>Còn nợ</span>
                            </>
                          )}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {financialSummary.customerDebts.length > 0 && (
              <tfoot className="bg-slate-900 text-white font-extrabold text-xs">
                <tr>
                  <td colSpan={4} className="px-4 py-3 text-right uppercase">
                    TỔNG CỘNG CÔNG NỢ {monthDisplayLabel}:
                  </td>
                  <td className="px-4 py-3 text-right text-sm font-black">
                    {fmtSpace(financialSummary.totalRevenueAfterVat)} đ
                  </td>
                  <td className="px-4 py-3 text-right text-sm font-black text-emerald-300">
                    {fmtSpace(financialSummary.totalPaidAmount)} đ
                  </td>
                  <td className="px-4 py-3 text-right text-sm font-black text-rose-300">
                    {fmtSpace(financialSummary.totalUnpaidDebt)} đ
                  </td>
                  <td className="print:hidden" />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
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
