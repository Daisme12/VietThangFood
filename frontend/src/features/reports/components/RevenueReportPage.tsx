import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { httpRequest } from '../../../lib/httpClient';
import {
  LineChartOutlined,
  SearchOutlined,
  UserOutlined,
  EnvironmentOutlined,
  TeamOutlined,
  DownOutlined,
  UpOutlined,
  FileExcelOutlined,
  WalletOutlined,
  CheckCircleOutlined,
  EditOutlined,
  DeleteOutlined,
  EyeOutlined,
  CloseOutlined,
} from '@ant-design/icons';
import {
  DateRangePicker,
  DateRangePickerValue,
} from '../../../components/ui/DateRangePicker';
import {
  SearchableFilterSelect,
  useMasterFilterOptions,
} from '../../../components/ui/SearchableFilterSelect';
import {
  MASTER_KEYS,
  MasterCustomer,
  MasterLocation,
  useMasterList,
} from '../../../lib/masterDataStore';
import { UNASSIGNED_SALES_PERSON_VALUE } from '../../../lib/salesPeopleStore';
import {
  DebtReceiptModal,
  DebtReceiptModalDefaults,
  DebtReceiptRecord,
} from './DebtReceiptModal';
import {
  getSystemToday,
  getTodayDateStr,
  formatDisplayDate,
  parseOrderDate,
  formatSpaceNumber as fmtSpace,
} from '../../../lib/formatters';
import {
  SharedApprovedOrderRecord,
  getUnifiedOrdersList,
  markOrderDeleted,
  calcOrderTotals,
  PAID_ORDERS_EVENT,
  readPaidOrdersMap,
  savePaidOrdersMap,
  getRelatedOrderKeys,
  isOrderPaidSynced,
  KITCHEN_PRODUCTION_EVENT,
} from '../../../lib/kitchenProductionStore';
import {
  DeliverySlipModal,
  DeliverySlipData,
} from '../../orders/components/DeliverySlipModal';
import {
  exportDebtWorkbook,
  exportDebtReconciliationWorkbook,
} from '../utils/debtExcelExport';
import { showNotify } from '../../../lib/notify';

type WeekTabKey = 'w_minus_4' | 'w_minus_3' | 'w_minus_2' | 'w_minus_1' | 'w_current' | 'w_next';

interface AggregatedProductLine {
  sku: string;
  name: string;
  category: string;
  unit: string;
  qtyDelivered: number;
  qtyReturned: number;
  netQty: number;
  avgPrice: number; // Giá bán trung bình (= totalBeforeVat / netQty)
  minPrice: number;
  maxPrice: number;
  hasMultiplePrices: boolean;
  totalBeforeVat: number;
  vatRate: number;
  totalVat: number;
  totalAfterVat: number;
}

interface DailyOrderGroup {
  dateStr: string;
  timestamp: number;
  orders: SharedApprovedOrderRecord[];
  products: AggregatedProductLine[];
  totalBeforeVat: number;
  totalVat: number;
  totalAfterVat: number;
  isAllPaid: boolean;
}

type PaymentStatus = 'paid' | 'partial' | 'unpaid';

interface LocationRevenueGroup {
  locationName: string;
  customerName: string;
  orders: SharedApprovedOrderRecord[];
  dailyGroups: DailyOrderGroup[];
  summaryProducts: AggregatedProductLine[];
  avgVatRate: number;
  totalBeforeVat: number;
  totalVat: number;
  totalAfterVat: number;
  paidAmount: number;
  unpaidAmount: number;
  priorDebtPaidExtra: number;
  paymentStatus: PaymentStatus;
  isAllPaid: boolean;
  notes: string;
}

interface CustomerRevenueGroup {
  customerName: string;
  orders: SharedApprovedOrderRecord[];
  locationGroups: LocationRevenueGroup[];
  dailyGroups: DailyOrderGroup[];
  summaryProducts: AggregatedProductLine[];
  totalBeforeVat: number;
  totalVat: number;
  totalAfterVat: number;
  paidAmount: number;
  unpaidAmount: number;
  priorDebtPaidExtra: number;
  receiptCount: number;
  paymentStatus: PaymentStatus;
  isAllPaid: boolean;
}

// Tính ngày Thứ 2 và Chủ Nhật theo độ lệch tuần (0 = tuần này, -1 = tuần trước...)
function getWeekRangeByOffset(weekOffset: number): { from: Date; to: Date } {
  const base = getSystemToday();
  const dayOfWeek = base.getDay(); // 0 (CN) -> 6 (T7)
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const monday = new Date(
    base.getFullYear(),
    base.getMonth(),
    base.getDate() + diffToMonday + weekOffset * 7,
    0,
    0,
    0,
  );
  const sunday = new Date(
    monday.getFullYear(),
    monday.getMonth(),
    monday.getDate() + 6,
    23,
    59,
    59,
  );
  return { from: monday, to: sunday };
}

// Gộp danh sách sản phẩm từ nhiều đơn hàng và tính GIÁ BÁN TRUNG BÌNH nếu các điểm có giá khác nhau
function aggregateProductsWithAveragePrice(
  orders: SharedApprovedOrderRecord[],
): AggregatedProductLine[] {
  const map = new Map<
    string,
    {
      sku: string;
      name: string;
      category: string;
      unit: string;
      qtyDelivered: number;
      qtyReturned: number;
      totalBeforeVat: number;
      totalVat: number;
      vatRateSum: number;
      count: number;
      minPrice: number;
      maxPrice: number;
    }
  >();

  orders.forEach((ord) => {
    (ord.items || []).forEach((it) => {
      const key = it.sku || it.name;
      const qtyDel = Number(it.quantity) || 0;
      const qtyRet = Number(it.returnedQty) || 0;
      const net = qtyDel - qtyRet;
      const unitPrice = Number(it.price) || 0;
      const vatRate = Number(it.vatRate) || 0;
      const lineBefore = net * unitPrice;
      const lineVat = Math.round((lineBefore * vatRate) / 100);

      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          sku: it.sku || '',
          name: it.name,
          category: it.category || 'CHẾ BIẾN',
          unit: it.unit || 'Chai',
          qtyDelivered: qtyDel,
          qtyReturned: qtyRet,
          totalBeforeVat: lineBefore,
          totalVat: lineVat,
          vatRateSum: vatRate,
          count: 1,
          minPrice: unitPrice,
          maxPrice: unitPrice,
        });
      } else {
        existing.qtyDelivered += qtyDel;
        existing.qtyReturned += qtyRet;
        existing.totalBeforeVat += lineBefore;
        existing.totalVat += lineVat;
        existing.vatRateSum += vatRate;
        existing.count += 1;
        if (unitPrice > 0) {
          existing.minPrice = Math.min(existing.minPrice, unitPrice);
          existing.maxPrice = Math.max(existing.maxPrice, unitPrice);
        }
      }
    });
  });

  const list: AggregatedProductLine[] = Array.from(map.values()).map((g) => {
    const netQty = g.qtyDelivered - g.qtyReturned;
    // GIÁ TRUNG BÌNH = Tổng tiền trước VAT / Tổng số lượng tính tiền
    const avgPrice = netQty !== 0 ? Math.round(g.totalBeforeVat / netQty) : g.maxPrice;
    const avgVatRate =
      g.totalBeforeVat !== 0
        ? Math.round((g.totalVat / g.totalBeforeVat) * 100)
        : Math.round(g.vatRateSum / Math.max(1, g.count));

    return {
      sku: g.sku,
      name: g.name,
      category: g.category || 'CHẾ BIẾN',
      unit: g.unit,
      qtyDelivered: g.qtyDelivered,
      qtyReturned: g.qtyReturned,
      netQty,
      avgPrice,
      minPrice: g.minPrice,
      maxPrice: g.maxPrice,
      hasMultiplePrices: g.minPrice !== g.maxPrice,
      totalBeforeVat: g.totalBeforeVat,
      vatRate: avgVatRate,
      totalVat: g.totalVat,
      totalAfterVat: g.totalBeforeVat + g.totalVat,
    };
  });

  // Sắp xếp theo Nhóm danh mục rồi đến Tên sản phẩm để gộp rowSpan đẹp như Ảnh 3
  return list.sort((a, b) => {
    const catCmp = a.category.localeCompare(b.category, 'vi');
    if (catCmp !== 0) return catCmp;
    return a.name.localeCompare(b.name, 'vi');
  });
}

// Bảng hiển thị sản phẩm gộp cột Danh mục bên trái (Giống hệt Ảnh 3)
const GroupedProductTable: React.FC<{
  products: AggregatedProductLine[];
  showAverageHint?: boolean;
}> = ({ products, showAverageHint = false }) => {
  // Tính rowSpan cho từng nhóm category
  const categorySpans = useMemo(() => {
    const spans: number[] = new Array(products.length).fill(0);
    let i = 0;
    while (i < products.length) {
      let j = i + 1;
      while (j < products.length && products[j].category === products[i].category) {
        j++;
      }
      spans[i] = j - i;
      i = j;
    }
    return spans;
  }, [products]);

  const grandTotalAfterVat = useMemo(
    () => products.reduce((s, p) => s + p.totalAfterVat, 0),
    [products],
  );
  const grandTotalBeforeVat = useMemo(
    () => products.reduce((s, p) => s + p.totalBeforeVat, 0),
    [products],
  );
  const grandTotalQty = useMemo(
    () => products.reduce((s, p) => s + p.qtyDelivered, 0),
    [products],
  );

  return (
    <div className="overflow-x-auto">
      <table className="min-w-full border-collapse text-xs">
        <thead className="bg-[#0f172a] text-white font-extrabold uppercase text-[11px] tracking-wider">
          <tr>
            <th colSpan={2} className="px-4 py-2.5 text-left">
              SẢN PHẨM
            </th>
            <th className="px-3 py-2.5 text-center">ĐƠN VỊ TÍNH</th>
            <th className="px-3 py-2.5 text-center">SỐ LƯỢNG GIAO</th>
            <th className="px-3 py-2.5 text-center">SỐ LƯỢNG TRẢ</th>
            <th className="px-3 py-2.5 text-right">
              {showAverageHint ? 'GIÁ BÁN (TB)' : 'GIÁ BÁN'}
            </th>
            <th className="px-3 py-2.5 text-right">TỔNG</th>
            <th className="px-3 py-2.5 text-center">VAT</th>
            <th className="px-4 py-2.5 text-right">TỔNG (VAT)</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 bg-white">
          {products.map((prod, idx) => {
            const span = categorySpans[idx];
            return (
              <tr key={`${prod.sku}-${idx}`} className="hover:bg-slate-50/80">
                {span > 0 && (
                  <td
                    rowSpan={span}
                    className="px-3 py-3 text-center font-extrabold text-[11px] uppercase text-slate-700 bg-slate-100/80 border-r border-slate-200 align-middle w-32"
                  >
                    {prod.category}
                  </td>
                )}
                <td className="px-4 py-2.5 font-bold text-slate-900">{prod.name}</td>
                <td className="px-3 py-2.5 text-center text-slate-600">{prod.unit}</td>
                <td className="px-3 py-2.5 text-center font-semibold text-slate-800">
                  {fmtSpace(prod.qtyDelivered)}
                </td>
                <td className="px-3 py-2.5 text-center text-slate-500">
                  {prod.qtyReturned > 0 ? fmtSpace(prod.qtyReturned) : ''}
                </td>
                <td className="px-3 py-2.5 text-right font-medium text-slate-800 whitespace-nowrap">
                  <div>{fmtSpace(prod.avgPrice)}</div>
                  {prod.hasMultiplePrices && (
                    <div
                      className="text-[10px] font-bold text-amber-700"
                      title={`Giá các điểm từ ${fmtSpace(prod.minPrice)} đến ${fmtSpace(prod.maxPrice)}`}
                    >
                      Giá TB ({fmtSpace(prod.minPrice)}–{fmtSpace(prod.maxPrice)})
                    </div>
                  )}
                </td>
                <td className="px-3 py-2.5 text-right font-medium text-slate-800 whitespace-nowrap">
                  {fmtSpace(prod.totalBeforeVat)}
                </td>
                <td className="px-3 py-2.5 text-center text-slate-600">{prod.vatRate}%</td>
                <td className="px-4 py-2.5 text-right font-semibold text-slate-900 whitespace-nowrap">
                  {fmtSpace(prod.totalAfterVat)}
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot className="bg-slate-50/70 border-t border-slate-200">
          <tr>
            <td colSpan={3} className="px-4 py-2.5 text-right font-bold text-slate-600">
              Tổng SL giao: <strong className="text-slate-900">{fmtSpace(grandTotalQty)}</strong>
            </td>
            <td colSpan={3} className="px-3 py-2.5 text-right font-bold text-slate-600">
              Trước thuế: <strong className="text-slate-900">{fmtSpace(grandTotalBeforeVat)}</strong>
            </td>
            <td colSpan={3} className="px-4 py-2.5 text-right font-extrabold text-blue-600 text-sm">
              Tổng cộng: {fmtSpace(grandTotalAfterVat)} VNĐ
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
};

export const RevenueReportPage: React.FC = () => {
  const navigate = useNavigate();
  const [viewingSlipData, setViewingSlipData] = useState<DeliverySlipData | null>(null);

  // Mặc định chọn cả tháng hiện tại (đồng bộ trực tiếp với Báo cáo Tháng)
  const [activeWeekTab, setActiveWeekTab] = useState<WeekTabKey | null>(null);
  const [selectedDayTab, setSelectedDayTab] = useState<'today' | 'tomorrow' | null>(null);
  const [dateRange, setDateRange] = useState<DateRangePickerValue>(() => {
    const today = getSystemToday();
    return {
      from: new Date(today.getFullYear(), today.getMonth(), 1, 0, 0, 0),
      to: new Date(today.getFullYear(), today.getMonth() + 1, 0, 23, 59, 59),
    };
  });

  // Bộ lọc Khách hàng, Địa điểm, Ship, Từ khóa
  const [filterCustomer, setFilterCustomer] = useState<string>('');
  const [filterLocation, setFilterLocation] = useState<string>('');
  const [filterSalesPerson, setFilterSalesPerson] = useState<string>('');
  const [bottomKeyword, setBottomKeyword] = useState<string>('');

  // Checkbox "HIỂN THỊ BẢNG TỔNG HỢP!" & "BẢNG TỔNG CÔNG NỢ THEO KHÁCH HÀNG"
  const [showSummaryTable, setShowSummaryTable] = useState<boolean>(false);
  const [showCustomerDebtTable, setShowCustomerDebtTable] = useState<boolean>(false);

  // Trạng thái mở rộng của các Accordion Địa điểm & Khách hàng
  const [expandedLocations, setExpandedLocations] = useState<Record<string, boolean>>({});
  const [expandedCustomers, setExpandedCustomers] = useState<Record<string, boolean>>({});
  // Chế độ xem bên trong mỗi Khách hàng ('locations' = Bảng địa điểm như Ảnh 4 | 'days' = Chi tiết ngày như Ảnh 3 | 'products' = Tổng sản phẩm giá TB)
  const [customerViewMode, setCustomerViewMode] = useState<
    Record<string, 'locations' | 'days' | 'products'>
  >({});
  // Chế độ xem bên trong mỗi Địa điểm ('days' = Chi tiết ngày như Ảnh 3 | 'products' = Tổng sản phẩm giá TB)
  const [locationViewMode, setLocationViewMode] = useState<
    Record<string, 'days' | 'products'>
  >({});

  // Danh sách đơn hàng đồng bộ từ hệ thống
  const [allOrders, setAllOrders] = useState<SharedApprovedOrderRecord[]>(() =>
    getUnifiedOrdersList(),
  );

  // Danh sách ID đơn hàng đã thu tiền (thủ công) + đồng bộ từ Phiếu thu công nợ (MySQL)
  const [paidOrderIds, setPaidOrderIds] = useState<Record<string, boolean>>(() =>
    readPaidOrdersMap(),
  );
  const { list: masterCustomers } = useMasterList<MasterCustomer>(MASTER_KEYS.customers);
  const { list: masterLocations } = useMasterList<MasterLocation>(MASTER_KEYS.locations);
  const [debtReceipts, setDebtReceipts] = useState<DebtReceiptRecord[]>([]);
  const [collectModalOpen, setCollectModalOpen] = useState<boolean>(false);
  const [collectModalDefaults, setCollectModalDefaults] =
    useState<DebtReceiptModalDefaults | null>(null);
  const [summaryModalTab, setSummaryModalTab] = useState<
    'total' | 'paid' | 'unpaid' | null
  >(null);

  useEffect(() => {
    if (!summaryModalTab) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSummaryModalTab(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [summaryModalTab]);

  useEffect(() => {
    const fetchReceipts = () => {
      void httpRequest<any[]>('/debt-receipts')
        .then((rows) => {
          if (Array.isArray(rows)) setDebtReceipts(rows);
        })
        .catch(() => {});
    };
    fetchReceipts();

    const reload = () => {
      setAllOrders(getUnifiedOrdersList());
      setPaidOrderIds(readPaidOrdersMap());
      fetchReceipts();
    };
    window.addEventListener(KITCHEN_PRODUCTION_EVENT, reload);
    window.addEventListener(PAID_ORDERS_EVENT, reload);
    window.addEventListener('vt-debt-receipts-changed', fetchReceipts);
    window.addEventListener('storage', reload);
    return () => {
      window.removeEventListener(KITCHEN_PRODUCTION_EVENT, reload);
      window.removeEventListener(PAID_ORDERS_EVENT, reload);
      window.removeEventListener('vt-debt-receipts-changed', fetchReceipts);
      window.removeEventListener('storage', reload);
    };
  }, []);

  const savePaidState = (next: Record<string, boolean>) => {
    setPaidOrderIds(next);
    savePaidOrdersMap(next);
  };

  // Chuẩn hoá tra cứu Khách hàng theo ID ưu tiên -> tên chuẩn hoá (đồng bộ 100% với Báo cáo Tháng)
  const customerResolver = useMemo(() => {
    const custById = new Map<number, MasterCustomer>();
    const custByName = new Map<string, MasterCustomer>();
    masterCustomers.forEach((c) => {
      const idNum = Number(c.id);
      if (Number.isFinite(idNum) && idNum > 0) custById.set(idNum, c);
      custByName.set(c.name.trim().toLowerCase(), c);
    });

    const resolveCustomerName = (
      custId?: number | null,
      custName?: string | null,
    ): string => {
      if (custId && custById.has(Number(custId))) {
        return custById.get(Number(custId))!.name;
      }
      const clean = (custName || 'Khách lẻ').trim();
      const matched = custByName.get(clean.toLowerCase());
      return matched ? matched.name : clean;
    };

    return { custById, custByName, resolveCustomerName };
  }, [masterCustomers]);

  // Tính danh sách PXK đã được thanh toán thông qua Phiếu thu (dùng cho trạng thái cấp từng PXK / ngày)
  const receiptPaidOrderIds = useMemo(() => {
    const paidSet = new Set<string>();
    if (debtReceipts.length === 0) return paidSet;

    const toIso = (dateStr?: string | null): string => {
      const d = parseOrderDate(dateStr || '');
      if (!d) return '';
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };

    const pxkList = allOrders.filter(
      (o) =>
        (o.kind === 'pxk' || o.code.startsWith('PXK')) &&
        (o as any).status !== 'cancelled',
    );

    const openingByCustName = new Map<string, number>();
    masterCustomers.forEach((c) => {
      openingByCustName.set(c.name.trim().toLowerCase(), Number(c.openingDebt ?? 0));
    });

    // 1. Nếu tổng phiếu thu >= (Dư nợ cũ + Tổng toàn bộ PXK) của khách hàng -> toàn bộ PXK của khách là ĐÃ THU
    const billedByCust = new Map<string, number>();
    pxkList.forEach((o) => {
      const k = customerResolver
        .resolveCustomerName((o as any).customerId, o.customerName)
        .toLowerCase();
      billedByCust.set(k, (billedByCust.get(k) ?? 0) + calcOrderTotals(o).afterVat);
    });
    const receivedByCust = new Map<string, number>();
    debtReceipts.forEach((r) => {
      const k = customerResolver
        .resolveCustomerName(r.customerId, r.customerName)
        .toLowerCase();
      receivedByCust.set(k, (receivedByCust.get(k) ?? 0) + Number(r.amount || 0));
    });

    const fullyPaidCustomers = new Set<string>();
    receivedByCust.forEach((rec, custKey) => {
      const totalNeed = (openingByCustName.get(custKey) ?? 0) + (billedByCust.get(custKey) ?? 0);
      if (totalNeed > 0 && rec >= totalNeed - 1) {
        fullyPaidCustomers.add(custKey);
      }
    });

    pxkList.forEach((o) => {
      const ck = customerResolver
        .resolveCustomerName((o as any).customerId, o.customerName)
        .toLowerCase();
      if (fullyPaidCustomers.has(ck)) {
        paidSet.add(o.id);
      }
    });

    // 2. Phiếu thu theo Địa điểm cụ thể hoặc theo Kỳ (periodFrom -> periodTo):
    // Nếu tổng phiếu thu cho (khách/điểm + kỳ) >= tổng PXK của (khách/điểm + kỳ) -> đánh dấu các PXK trong kỳ đó ĐÃ THU
    const groupReceiptSum = new Map<
      string,
      {
        custKey: string;
        locKey: string;
        from: string;
        to: string;
        amount: number;
      }
    >();

    debtReceipts.forEach((r) => {
      const custKey = customerResolver
        .resolveCustomerName(r.customerId, r.customerName)
        .toLowerCase();
      const locKey = (r.locationName || '').trim().toLowerCase();
      const from = r.periodFrom || '';
      const to = r.periodTo || '';
      if (!locKey && !from && !to) return;
      const gKey = `${custKey}|${locKey}|${from}|${to}`;
      const cur = groupReceiptSum.get(gKey);
      if (cur) {
        cur.amount += Number(r.amount || 0);
      } else {
        groupReceiptSum.set(gKey, {
          custKey,
          locKey,
          from,
          to,
          amount: Number(r.amount || 0),
        });
      }
    });

    groupReceiptSum.forEach((g) => {
      const matchedOrders = pxkList.filter((o) => {
        const oCustKey = customerResolver
          .resolveCustomerName((o as any).customerId, o.customerName)
          .toLowerCase();
        if (oCustKey !== g.custKey) return false;
        if (g.locKey && (o.locationName || '').trim().toLowerCase() !== g.locKey) {
          return false;
        }
        const iso = toIso(o.dateStr);
        if (g.from && (!iso || iso < g.from)) return false;
        if (g.to && (!iso || iso > g.to)) return false;
        return true;
      });
      if (matchedOrders.length === 0) return;
      const periodTotal = matchedOrders.reduce(
        (s, o) => s + calcOrderTotals(o).afterVat,
        0,
      );
      if (periodTotal > 0 && g.amount >= periodTotal - 1) {
        matchedOrders.forEach((o) => paidSet.add(o.id));
      }
    });

    return paidSet;
  }, [allOrders, debtReceipts, masterCustomers, customerResolver]);

  const checkPaid = (ord: SharedApprovedOrderRecord): boolean =>
    receiptPaidOrderIds.has(ord.id) || isOrderPaidSynced(allOrders, paidOrderIds, ord);

  // Tính doanh thu theo Phiếu Xuất Kho (PXK-*) để đồng bộ 100% với Báo cáo Lãi/Lỗ & Báo cáo Tháng
  const pghOrders = useMemo(() => {
    return allOrders.filter((o) => o.kind === 'pxk' || o.code.startsWith('PXK'));
  }, [allOrders]);

  // Danh sách toàn bộ Khách hàng / Địa điểm / Ship dùng chung từ Master Store
  const masterFilterOptions = useMasterFilterOptions(filterCustomer);

  // Xử lý chọn tuần
  const handleSelectWeekTab = (key: WeekTabKey, offset: number) => {
    setActiveWeekTab(key);
    setSelectedDayTab(null);
    setDateRange(getWeekRangeByOffset(offset));
  };

  // Xử lý chọn Hôm nay / Ngày mai
  const handleSelectDayTab = (tab: 'today' | 'tomorrow') => {
    setSelectedDayTab(tab);
    setActiveWeekTab(null);
    const target = getSystemToday();
    if (tab === 'tomorrow') {
      target.setDate(target.getDate() + 1);
    }
    setDateRange({
      from: new Date(target.getFullYear(), target.getMonth(), target.getDate(), 0, 0, 0),
      to: new Date(target.getFullYear(), target.getMonth(), target.getDate(), 23, 59, 59),
    });
  };

  // Lọc đơn hàng theo Ngày, Khách hàng, Địa điểm, Ship
  const filteredOrders = useMemo(() => {
    return pghOrders.filter((o) => {
      // 1. Lọc theo ngày
      if (dateRange.from || dateRange.to) {
        const d = parseOrderDate(o.dateStr);
        if (!d) return false;
        const t = d.getTime();
        if (dateRange.from) {
          const f = new Date(
            dateRange.from.getFullYear(),
            dateRange.from.getMonth(),
            dateRange.from.getDate(),
            0,
            0,
            0,
          ).getTime();
          if (t < f) return false;
        }
        if (dateRange.to) {
          const to = new Date(
            dateRange.to.getFullYear(),
            dateRange.to.getMonth(),
            dateRange.to.getDate(),
            23,
            59,
            59,
          ).getTime();
          if (t > to) return false;
        }
      }

      // 2. Lọc theo Khách hàng
      if (filterCustomer && o.customerName !== filterCustomer) return false;

      // 3. Lọc theo Địa điểm
      if (filterLocation && o.locationName !== filterLocation) return false;

      // 4. Lọc theo Người phụ trách (lấy từ điểm giao hàng hoặc bản ghi đơn hàng)
      if (filterSalesPerson) {
        const ordSp = (
          o.salesPerson ||
          masterFilterOptions.locationSalesPersonMap.get(
            (o.locationName || '').trim().toLowerCase(),
          ) ||
          ''
        ).trim();
        if (filterSalesPerson === UNASSIGNED_SALES_PERSON_VALUE) {
          if (ordSp) return false;
        } else if (ordSp.toLowerCase() !== filterSalesPerson.trim().toLowerCase()) {
          return false;
        }
      }

      return true;
    });
  }, [
    pghOrders,
    dateRange,
    filterCustomer,
    filterLocation,
    filterSalesPerson,
    masterFilterOptions.locationSalesPersonMap,
  ]);

  // Bản đồ Người phụ trách theo Khách hàng (để lọc đúng phiếu thu chung "Tất cả điểm" khi đang lọc Người phụ trách)
  const customerSalesPeopleMap = useMemo(() => {
    const map = new Map<string, Set<string>>();
    const addSp = (custName: string, sp: string) => {
      const k = custName.trim().toLowerCase();
      if (!k) return;
      const set = map.get(k) || new Set<string>();
      set.add(sp.trim().toLowerCase());
      map.set(k, set);
    };

    masterLocations.forEach((loc) => {
      const cName = customerResolver.resolveCustomerName(
        loc.customerId ? Number(loc.customerId) : null,
        '',
      );
      const sp = (loc.salesPerson || '').trim();
      addSp(cName, sp || UNASSIGNED_SALES_PERSON_VALUE);
    });

    pghOrders.forEach((o) => {
      const cName = customerResolver.resolveCustomerName(
        (o as any).customerId ? Number((o as any).customerId) : null,
        o.customerName,
      );
      const sp = (
        o.salesPerson ||
        masterFilterOptions.locationSalesPersonMap.get(
          (o.locationName || '').trim().toLowerCase(),
        ) ||
        ''
      ).trim();
      addSp(cName, sp || UNASSIGNED_SALES_PERSON_VALUE);
    });

    return map;
  }, [
    masterLocations,
    pghOrders,
    customerResolver,
    masterFilterOptions.locationSalesPersonMap,
  ]);

  // Lọc Phiếu thu công nợ (debt_receipts) trong cùng kỳ & bộ lọc -> đồng bộ 100% với Báo cáo Tháng
  const filteredReceipts = useMemo(() => {
    const toLocalIso = (d: Date): string =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const fromIso = dateRange.from ? toLocalIso(dateRange.from) : '';
    const toIso = dateRange.to ? toLocalIso(dateRange.to) : '';
    const targetCustLower = filterCustomer.trim().toLowerCase();
    const targetLocLower = filterLocation.trim().toLowerCase();
    const targetSpLower = filterSalesPerson.trim().toLowerCase();

    return debtReceipts.filter((r) => {
      // 1. Lọc theo ngày thu (receiptDate YYYY-MM-DD)
      const rDate = (r.receiptDate || '').slice(0, 10);
      if (fromIso && (!rDate || rDate < fromIso)) return false;
      if (toIso && (!rDate || rDate > toIso)) return false;

      // 2. Lọc theo Khách hàng
      const rCustName = customerResolver.resolveCustomerName(
        r.customerId,
        r.customerName,
      );
      if (targetCustLower && rCustName.toLowerCase() !== targetCustLower) {
        return false;
      }

      // 3. Lọc theo Địa điểm (nếu đang lọc 1 địa điểm cụ thể)
      const rLocLower = (r.locationName || '').trim().toLowerCase();
      if (targetLocLower && rLocLower !== targetLocLower) {
        return false;
      }

      // 4. Lọc theo Người phụ trách
      if (filterSalesPerson) {
        if (rLocLower) {
          const sp = (
            masterFilterOptions.locationSalesPersonMap.get(rLocLower) || ''
          ).trim();
          if (filterSalesPerson === UNASSIGNED_SALES_PERSON_VALUE) {
            if (sp) return false;
          } else if (sp.toLowerCase() !== targetSpLower) {
            return false;
          }
        } else {
          const spSet = customerSalesPeopleMap.get(rCustName.toLowerCase());
          const lookupKey =
            filterSalesPerson === UNASSIGNED_SALES_PERSON_VALUE
              ? UNASSIGNED_SALES_PERSON_VALUE.toLowerCase()
              : targetSpLower;
          if (!spSet || !spSet.has(lookupKey)) return false;
        }
      }

      return true;
    });
  }, [
    debtReceipts,
    dateRange,
    filterCustomer,
    filterLocation,
    filterSalesPerson,
    customerResolver,
    masterFilterOptions.locationSalesPersonMap,
    customerSalesPeopleMap,
  ]);

  // Tổng hợp số tiền thực thu từ Phiếu thu theo Khách hàng & theo Địa điểm
  const receiptSummary = useMemo(() => {
    const paidByCustomer = new Map<string, number>();
    const receiptCountByCustomer = new Map<string, number>();
    const canonicalCustomerName = new Map<string, string>();
    const paidByLocation = new Map<string, number>();

    filteredReceipts.forEach((r) => {
      const amount = Number(r.amount || 0);
      if (amount <= 0) return;
      const cName = customerResolver.resolveCustomerName(
        r.customerId,
        r.customerName,
      );
      const cKey = cName.toLowerCase();
      canonicalCustomerName.set(cKey, cName);
      paidByCustomer.set(cKey, (paidByCustomer.get(cKey) ?? 0) + amount);
      receiptCountByCustomer.set(
        cKey,
        (receiptCountByCustomer.get(cKey) ?? 0) + 1,
      );

      const locKey = (r.locationName || '').trim().toLowerCase();
      if (locKey) {
        const clKey = `${cKey}::${locKey}`;
        paidByLocation.set(clKey, (paidByLocation.get(clKey) ?? 0) + amount);
      }
    });

    return {
      paidByCustomer,
      receiptCountByCustomer,
      canonicalCustomerName,
      paidByLocation,
    };
  }, [filteredReceipts, customerResolver]);

  const resolvePaymentStatus = (
    totalAfterVat: number,
    paidAmount: number,
    allOrdersMarkedPaid: boolean,
  ): PaymentStatus => {
    if (
      allOrdersMarkedPaid ||
      (totalAfterVat > 0 && paidAmount >= totalAfterVat - 1) ||
      (totalAfterVat === 0 && paidAmount > 0)
    ) {
      return 'paid';
    }
    if (paidAmount > 0) return 'partial';
    return 'unpaid';
  };

  // Tổng sản phẩm toàn kỳ (với Giá bán trung bình)
  const overallSummaryProducts = useMemo(
    () => aggregateProductsWithAveragePrice(filteredOrders),
    [filteredOrders],
  );

  // Hàm tạo nhóm theo từng Ngày cho 1 tập đơn hàng
  const buildDailyGroups = (orders: SharedApprovedOrderRecord[]): DailyOrderGroup[] => {
    const byDate = new Map<string, SharedApprovedOrderRecord[]>();
    orders.forEach((o) => {
      const list = byDate.get(o.dateStr) || [];
      list.push(o);
      byDate.set(o.dateStr, list);
    });

    return Array.from(byDate.entries())
      .map(([dateStr, dayOrders]) => {
        let totalBeforeVat = 0;
        let totalVat = 0;
        let totalAfterVat = 0;
        dayOrders.forEach((o) => {
          const t = calcOrderTotals(o);
          totalBeforeVat += t.beforeVat;
          totalVat += t.vat;
          totalAfterVat += t.afterVat;
        });
        const d = parseOrderDate(dateStr);
        return {
          dateStr,
          timestamp: d ? d.getTime() : 0,
          orders: dayOrders,
          products: aggregateProductsWithAveragePrice(dayOrders),
          totalBeforeVat,
          totalVat,
          totalAfterVat,
          isAllPaid: dayOrders.every((o) => checkPaid(o)),
        };
      })
      .sort((a, b) => b.timestamp - a.timestamp);
  };

  // Đếm số địa điểm phát sinh trong kỳ của mỗi khách hàng (để phân bổ phiếu thu chung cho khách 1 điểm)
  const customerPeriodLocationCount = useMemo(() => {
    const map = new Map<string, Set<string>>();
    filteredOrders.forEach((o) => {
      const cName = customerResolver.resolveCustomerName(
        (o as any).customerId ? Number((o as any).customerId) : null,
        o.customerName,
      );
      const cKey = cName.toLowerCase();
      const locKey = (o.locationName || cName).trim().toLowerCase();
      const set = map.get(cKey) || new Set<string>();
      set.add(locKey);
      map.set(cKey, set);
    });
    const counts = new Map<string, number>();
    map.forEach((s, k) => counts.set(k, s.size));
    return counts;
  }, [filteredOrders, customerResolver]);

  // Nhóm 1: DOANH THU THEO ĐỊA ĐIỂM
  const locationGroups: LocationRevenueGroup[] = useMemo(() => {
    const map = new Map<string, SharedApprovedOrderRecord[]>();
    filteredOrders.forEach((o) => {
      const key = o.locationName || o.customerName;
      const list = map.get(key) || [];
      list.push(o);
      map.set(key, list);
    });

    return Array.from(map.entries())
      .map(([locationName, locOrders]) => {
        let totalBeforeVat = 0;
        let totalVat = 0;
        let totalAfterVat = 0;
        let legacyPaidAmount = 0;
        const notesSet = new Set<string>();

        locOrders.forEach((o) => {
          const t = calcOrderTotals(o);
          totalBeforeVat += t.beforeVat;
          totalVat += t.vat;
          totalAfterVat += t.afterVat;
          if (checkPaid(o)) legacyPaidAmount += t.afterVat;
          if (o.note) notesSet.add(o.note);
        });

        const customerName = customerResolver.resolveCustomerName(
          (locOrders[0] as any)?.customerId
            ? Number((locOrders[0] as any).customerId)
            : null,
          locOrders[0]?.customerName || '',
        );
        const cKey = customerName.toLowerCase();
        const locKey = locationName.trim().toLowerCase();
        const locReceiptPaid =
          receiptSummary.paidByLocation.get(`${cKey}::${locKey}`) ?? 0;
        const cusReceiptPaid = receiptSummary.paidByCustomer.get(cKey) ?? 0;
        const isSingleLocationCustomer =
          (customerPeriodLocationCount.get(cKey) ?? 0) === 1;

        const paidAmount =
          locReceiptPaid > 0
            ? locReceiptPaid
            : isSingleLocationCustomer && cusReceiptPaid > 0
              ? cusReceiptPaid
              : legacyPaidAmount;
        const unpaidAmount = Math.max(0, totalAfterVat - paidAmount);
        const priorDebtPaidExtra = Math.max(0, paidAmount - totalAfterVat);
        const allOrdersMarkedPaid =
          locOrders.length > 0 && locOrders.every((o) => checkPaid(o));
        const paymentStatus = resolvePaymentStatus(
          totalAfterVat,
          paidAmount,
          allOrdersMarkedPaid,
        );

        const avgVatRate =
          totalBeforeVat > 0 ? Math.round((totalVat / totalBeforeVat) * 100) : 8;

        return {
          locationName,
          customerName,
          orders: locOrders,
          dailyGroups: buildDailyGroups(locOrders),
          summaryProducts: aggregateProductsWithAveragePrice(locOrders),
          avgVatRate,
          totalBeforeVat,
          totalVat,
          totalAfterVat,
          paidAmount,
          unpaidAmount,
          priorDebtPaidExtra,
          paymentStatus,
          isAllPaid: paymentStatus === 'paid',
          notes: Array.from(notesSet).join('; '),
        };
      })
      .sort((a, b) => a.locationName.localeCompare(b.locationName, 'vi'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    filteredOrders,
    paidOrderIds,
    receiptPaidOrderIds,
    receiptSummary,
    customerPeriodLocationCount,
    customerResolver,
  ]);

  // Nhóm 2: DOANH THU THEO KHÁCH HÀNG (bao gồm cả khách chỉ có Phiếu thu nợ cũ trong kỳ -> khớp 100% Báo cáo Tháng)
  const customerGroups: CustomerRevenueGroup[] = useMemo(() => {
    const map = new Map<
      string,
      { canonicalName: string; orders: SharedApprovedOrderRecord[] }
    >();

    filteredOrders.forEach((o) => {
      const cName = customerResolver.resolveCustomerName(
        (o as any).customerId ? Number((o as any).customerId) : null,
        o.customerName,
      );
      const cKey = cName.toLowerCase();
      const cur = map.get(cKey);
      if (cur) {
        cur.orders.push(o);
      } else {
        map.set(cKey, { canonicalName: cName, orders: [o] });
      }
    });

    // Bổ sung các khách có Phiếu thu trong kỳ nhưng không phát sinh PXK mới trong kỳ
    receiptSummary.paidByCustomer.forEach((amount, cKey) => {
      if (amount > 0 && !map.has(cKey)) {
        map.set(cKey, {
          canonicalName:
            receiptSummary.canonicalCustomerName.get(cKey) || 'Khách hàng',
          orders: [],
        });
      }
    });

    return Array.from(map.entries())
      .map(([cKey, { canonicalName: customerName, orders: cusOrders }]) => {
        let totalBeforeVat = 0;
        let totalVat = 0;
        let totalAfterVat = 0;
        let legacyManualPaid = 0;

        cusOrders.forEach((o) => {
          const t = calcOrderTotals(o);
          totalBeforeVat += t.beforeVat;
          totalVat += t.vat;
          totalAfterVat += t.afterVat;
          if (isOrderPaidSynced(allOrders, paidOrderIds, o)) {
            legacyManualPaid += t.afterVat;
          }
        });

        const receiptPaid = receiptSummary.paidByCustomer.get(cKey) ?? 0;
        const receiptCount = receiptSummary.receiptCountByCustomer.get(cKey) ?? 0;
        // Ưu tiên số tiền thực thu từ Phiếu thu (tránh cộng trùng với tick tay cũ)
        const paidAmount = receiptPaid > 0 ? receiptPaid : legacyManualPaid;
        const unpaidAmount = Math.max(0, totalAfterVat - paidAmount);
        const priorDebtPaidExtra = Math.max(0, paidAmount - totalAfterVat);
        const allOrdersMarkedPaid =
          cusOrders.length > 0 && cusOrders.every((o) => checkPaid(o));
        const paymentStatus = resolvePaymentStatus(
          totalAfterVat,
          paidAmount,
          allOrdersMarkedPaid,
        );

        // Các địa điểm thuộc khách hàng này
        const subLocMap = new Map<string, SharedApprovedOrderRecord[]>();
        cusOrders.forEach((o) => {
          const lk = o.locationName || customerName;
          const l = subLocMap.get(lk) || [];
          l.push(o);
          subLocMap.set(lk, l);
        });

        const isSingleLoc = subLocMap.size === 1;

        const subLocations: LocationRevenueGroup[] = Array.from(subLocMap.entries()).map(
          ([locName, lOrders]) => {
            let lBefore = 0;
            let lVat = 0;
            let lAfter = 0;
            let lLegacyPaid = 0;
            const nSet = new Set<string>();
            lOrders.forEach((o) => {
              const t = calcOrderTotals(o);
              lBefore += t.beforeVat;
              lVat += t.vat;
              lAfter += t.afterVat;
              if (checkPaid(o)) lLegacyPaid += t.afterVat;
              if (o.note) nSet.add(o.note);
            });

            const locKey = locName.trim().toLowerCase();
            const locReceiptPaid =
              receiptSummary.paidByLocation.get(`${cKey}::${locKey}`) ?? 0;
            const lPaid =
              locReceiptPaid > 0
                ? locReceiptPaid
                : isSingleLoc && receiptPaid > 0
                  ? receiptPaid
                  : lLegacyPaid;
            const lUnpaid = Math.max(0, lAfter - lPaid);
            const lExtra = Math.max(0, lPaid - lAfter);
            const lStatus = resolvePaymentStatus(
              lAfter,
              lPaid,
              lOrders.length > 0 && lOrders.every((o) => checkPaid(o)),
            );

            return {
              locationName: locName,
              customerName,
              orders: lOrders,
              dailyGroups: buildDailyGroups(lOrders),
              summaryProducts: aggregateProductsWithAveragePrice(lOrders),
              avgVatRate: lBefore > 0 ? Math.round((lVat / lBefore) * 100) : 8,
              totalBeforeVat: lBefore,
              totalVat: lVat,
              totalAfterVat: lAfter,
              paidAmount: lPaid,
              unpaidAmount: lUnpaid,
              priorDebtPaidExtra: lExtra,
              paymentStatus: lStatus,
              isAllPaid: lStatus === 'paid',
              notes: Array.from(nSet).join('; '),
            };
          },
        );

        return {
          customerName,
          orders: cusOrders,
          locationGroups: subLocations,
          dailyGroups: buildDailyGroups(cusOrders),
          summaryProducts: aggregateProductsWithAveragePrice(cusOrders),
          totalBeforeVat,
          totalVat,
          totalAfterVat,
          paidAmount,
          unpaidAmount,
          priorDebtPaidExtra,
          receiptCount,
          paymentStatus,
          isAllPaid: paymentStatus === 'paid',
        };
      })
      .sort((a, b) => a.customerName.localeCompare(b.customerName, 'vi'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    filteredOrders,
    allOrders,
    paidOrderIds,
    receiptPaidOrderIds,
    receiptSummary,
    customerResolver,
  ]);

  // Tổng hợp doanh thu toàn kỳ — ĐÃ THU đồng bộ 100% theo Phiếu thu thực tế (khớp Báo cáo Tháng)
  const overallTotals = useMemo(() => {
    let totalRevenue = 0;
    let paidRevenue = 0;
    let unpaidRevenue = 0;
    let priorDebtPaidExtra = 0;

    customerGroups.forEach((c) => {
      totalRevenue += c.totalAfterVat;
      paidRevenue += c.paidAmount;
      unpaidRevenue += c.unpaidAmount;
      priorDebtPaidExtra += c.priorDebtPaidExtra;
    });

    return {
      totalRevenue,
      paidRevenue,
      unpaidRevenue,
      priorDebtPaidExtra,
      receiptCount: filteredReceipts.length,
    };
  }, [customerGroups, filteredReceipts.length]);

  // Thu công nợ -> mở Popup Thu nợ nhanh dùng chung (DebtReceiptModal) đã điền sẵn thông tin
  const handleTogglePayOrders = (
    orders: SharedApprovedOrderRecord[],
    targetLabel: string,
    overrideRemainingAmount?: number,
    overrideCustomerName?: string,
  ) => {
    const isPaidByReceiptInPeriod =
      overrideRemainingAmount !== undefined &&
      overrideRemainingAmount <= 0 &&
      (orders.length === 0 ||
        !orders.some((o) => isOrderPaidSynced(allOrders, paidOrderIds, o)));

    if (isPaidByReceiptInPeriod) {
      showNotify(
        'info',
        `Khoản "${targetLabel}" đã được ghi nhận thu đủ trong kỳ qua Phiếu thu — xem hoặc xoá phiếu thu ở mục Báo cáo Tháng.`,
      );
      return;
    }

    const currentlyAllPaid =
      orders.length > 0 &&
      orders.every((o) => checkPaid(o)) &&
      (overrideRemainingAmount === undefined || overrideRemainingAmount <= 0);

    if (currentlyAllPaid) {
      const coveredByReceipt = orders.some((o) => receiptPaidOrderIds.has(o.id));
      if (coveredByReceipt) {
        showNotify(
          'info',
          `Khoản "${targetLabel}" đang được ghi nhận bởi Phiếu thu — hãy xoá phiếu thu ở mục Báo cáo tháng để hoàn tác.`,
        );
        return;
      }
      const next = { ...paidOrderIds };
      orders.forEach((o) => {
        getRelatedOrderKeys(allOrders, o.id).forEach((k) => {
          delete next[k];
        });
        const numId = Number(o.id);
        if (!Number.isNaN(numId) && numId > 0) {
          void httpRequest(`/orders/${numId}/paid`, {
            method: 'PATCH',
            body: JSON.stringify({ isPaid: false }),
          }).catch(() => {});
        }
      });
      savePaidState(next);
      showNotify('success', `Đã chuyển về CHƯA THU: ${targetLabel}`);
      return;
    }

    const unpaidOrders = orders.filter((o) => !checkPaid(o));
    const computedUnpaidAmount = unpaidOrders.reduce(
      (sum, o) => sum + calcOrderTotals(o).afterVat,
      0,
    );
    const unpaidAmount =
      overrideRemainingAmount !== undefined
        ? Math.max(0, overrideRemainingAmount)
        : computedUnpaidAmount;

    const firstCustName = (
      overrideCustomerName ||
      unpaidOrders[0]?.customerName ||
      orders[0]?.customerName ||
      ''
    )
      .trim()
      .toLowerCase();
    const matchedCust = masterCustomers.find(
      (c) =>
        c.name.trim().toLowerCase() === firstCustName ||
        (Number((unpaidOrders[0] as any)?.customerId) > 0 &&
          Number(c.id) === Number((unpaidOrders[0] as any)?.customerId)),
    );

    const distinctLocNames = Array.from(
      new Set(
        unpaidOrders
          .map((o) => (o.locationName || '').trim())
          .filter(Boolean),
      ),
    );
    let matchedLocId: number | null = null;
    if (matchedCust && distinctLocNames.length === 1) {
      const targetLocLower = distinctLocNames[0].toLowerCase();
      const loc = masterLocations.find(
        (l) =>
          String(l.customerId) === String(matchedCust.id) &&
          l.name.trim().toLowerCase() === targetLocLower,
      );
      if (loc && Number(loc.id) > 0) matchedLocId = Number(loc.id);
    }

    const isoDates = unpaidOrders
      .map((o) => {
        const d = parseOrderDate(o.dateStr || '');
        if (!d) return '';
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      })
      .filter(Boolean)
      .sort();

    setCollectModalDefaults({
      customerId: matchedCust ? Number(matchedCust.id) : null,
      locationId: matchedLocId,
      periodFrom: isoDates[0] || undefined,
      periodTo: isoDates[isoDates.length - 1] || undefined,
      suggestedAmount: Math.round(unpaidAmount),
      defaultNote: `Thu từ trang Doanh thu (${targetLabel})`,
    });
    setCollectModalOpen(true);
  };

  const handleOpenViewSlip = (ord: SharedApprovedOrderRecord) => {
    const totals = calcOrderTotals(ord);
    setViewingSlipData({
      orderCode: ord.code,
      createdDate: ord.dateStr,
      customerName: `${ord.customerName}${ord.locationName ? ` (${ord.locationName})` : ''}`,
      address: ord.locationAddress || ord.locationName || '—',
      contactPerson: ord.contactPerson || '—',
      locationName: ord.locationName,
      salesPerson: ord.salesPerson || '',
      shipperName: ord.shipperName || '—',
      note: ord.note || '',
      subtotal: totals.beforeVat,
      vatAmount: totals.vat,
      grandTotal: totals.afterVat,
      items: (ord.items || []).map((it, idx) => ({
        id: it.id || String(idx),
        sku: it.sku,
        name: it.name,
        category: it.category,
        unit: it.unit,
        quantity: it.quantity,
        returnedQty: it.returnedQty || 0,
        price: it.price,
        vatRate: it.vatRate,
        note: it.note,
      })),
    });
  };

  const handleDeletePxkOrder = async (ord: SharedApprovedOrderRecord) => {
    if (!window.confirm(`Bạn có chắc chắn muốn xoá phiếu ${ord.code}?`)) return;
    try {
      await markOrderDeleted(ord.id, ord.code);
      showNotify('success', `Đã xoá phiếu ${ord.code} thành công!`);
    } catch (err: any) {
      showNotify(
        'error',
        `Không xoá được phiếu ${ord.code}: ${err?.message || 'Lỗi kết nối cơ sở dữ liệu'}`,
      );
    }
  };

  // Nhãn hiển thị kỳ báo cáo trên banner đen
  const periodBadgeLabel = useMemo(() => {
    if (selectedDayTab === 'today') return 'Hôm nay';
    if (selectedDayTab === 'tomorrow') return 'Ngày mai';
    if (activeWeekTab === 'w_current') return 'Tuần này';
    if (activeWeekTab === 'w_minus_1') return 'Tuần trước';
    if (activeWeekTab === 'w_minus_2') return '2 tuần trước';
    if (activeWeekTab === 'w_minus_3') return '3 tuần trước';
    if (activeWeekTab === 'w_minus_4') return '4 tuần trước';
    if (activeWeekTab === 'w_next') return 'Tuần tới';
    if (dateRange.from && dateRange.to) {
      const f = dateRange.from;
      const t = dateRange.to;
      const lastDay = new Date(f.getFullYear(), f.getMonth() + 1, 0).getDate();
      if (
        f.getDate() === 1 &&
        t.getFullYear() === f.getFullYear() &&
        t.getMonth() === f.getMonth() &&
        t.getDate() === lastDay
      ) {
        return `Tháng ${f.getMonth() + 1}/${f.getFullYear()}`;
      }
    }
    return 'Tùy chọn';
  }, [selectedDayTab, activeWeekTab, dateRange]);

  const dateRangeText = useMemo(() => {
    const f = dateRange.from ? formatDisplayDate(dateRange.from) : getTodayDateStr();
    const t = dateRange.to ? formatDisplayDate(dateRange.to) : f;
    return `Từ ${f} tới ${t}`;
  }, [dateRange]);

  // Danh sách phiếu dưới cùng lọc theo từ khóa
  const bottomFilteredOrders = useMemo(() => {
    const kw = bottomKeyword.trim().toLowerCase();
    if (!kw) return filteredOrders;
    return filteredOrders.filter(
      (o) =>
        o.code.toLowerCase().includes(kw) ||
        o.customerName.toLowerCase().includes(kw) ||
        o.locationName.toLowerCase().includes(kw) ||
        o.dateStr.toLowerCase().includes(kw),
    );
  }, [filteredOrders, bottomKeyword]);

  // Xuất Excel (.xlsx) công nợ chuẩn định dạng: Sheet 1 Tổng Thanh Toán + Sheet chi tiết từng địa điểm theo ngày
  const handleExportExcel = async () => {
    if (filteredOrders.length === 0) {
      showNotify('warning', 'Không có phiếu PXK nào trong khoảng ngày đang chọn để xuất!');
      return;
    }
    await exportDebtWorkbook({
      orders: filteredOrders,
      isOrderPaid: checkPaid,
      customerName: filterCustomer || undefined,
      locationName: filterLocation || undefined,
      dateFrom: dateRange.from,
      dateTo: dateRange.to,
    });
    showNotify('success', 'Đã xuất file Excel công nợ!');
  };

  // Xuất Biên bản đối chiếu công nợ (.xlsx)
  const handleExportReconciliation = async () => {
    if (filteredOrders.length === 0) {
      showNotify('warning', 'Không có phiếu PXK nào để xuất!');
      return;
    }
    await exportDebtReconciliationWorkbook({
      orders: filteredOrders,
      isOrderPaid: checkPaid,
      customerName: filterCustomer || undefined,
      locationName: filterLocation || undefined,
      dateFrom: dateRange.from,
      dateTo: dateRange.to,
    });
    showNotify('success', 'Đã xuất biên bản công nợ!');
  };

  const WEEK_BUTTONS: Array<{ key: WeekTabKey; label: string; offset: number }> = [
    { key: 'w_minus_4', label: '4 TUẦN TRƯỚC', offset: -4 },
    { key: 'w_minus_3', label: '3 TUẦN TRƯỚC', offset: -3 },
    { key: 'w_minus_2', label: '2 TUẦN TRƯỚC', offset: -2 },
    { key: 'w_minus_1', label: 'TUẦN TRƯỚC', offset: -1 },
    { key: 'w_current', label: 'TUẦN NÀY', offset: 0 },
    { key: 'w_next', label: 'TUẦN TỚI', offset: 1 },
  ];

  return (
    <div className="space-y-4">
      {/* =================================================================== */}
      {/* 1. BANNER ĐEN ĐẦU TRANG (DOANH THU | Tuần này | PHIẾU X)            */}
      {/* =================================================================== */}
      <div className="bg-[#11192e] text-white rounded-2xl px-5 py-3.5 shadow-md flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="w-8 h-8 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center text-blue-400">
            <LineChartOutlined />
          </span>
          <span className="text-base font-extrabold uppercase tracking-wide">
            DOANH THU
          </span>
          <span className="px-3.5 py-1 rounded-full bg-slate-700/80 text-slate-200 text-xs font-bold">
            {periodBadgeLabel}
          </span>
          <span className="px-3 py-1 rounded-full bg-blue-100 text-blue-800 text-xs font-extrabold uppercase">
            PHIẾU {filteredOrders.length}
          </span>
        </div>

        <div className="flex items-center rounded-full bg-slate-800/90 p-1 border border-slate-700 text-xs font-bold">
          <button
            type="button"
            onClick={() => handleSelectDayTab('today')}
            className={`px-3.5 py-1 rounded-full transition cursor-pointer uppercase ${
              selectedDayTab === 'today'
                ? 'bg-white text-slate-900 font-extrabold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            HÔM NAY
          </button>
          <button
            type="button"
            onClick={() => handleSelectDayTab('tomorrow')}
            className={`px-3.5 py-1 rounded-full transition cursor-pointer uppercase ${
              selectedDayTab === 'tomorrow'
                ? 'bg-white text-slate-900 font-extrabold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            NGÀY MAI
          </button>
        </div>
      </div>

      {/* =================================================================== */}
      {/* 2. KHỐI BỘ LỌC (4 Ô LỌC + 6 NÚT TUẦN GIỐNG HỆT ẢNH 1)               */}
      {/* =================================================================== */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-2xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Ô 1: Khoảng ngày */}
          <DateRangePicker
            value={dateRange}
            onChange={(val) => {
              setDateRange(val);
              setActiveWeekTab(null);
              setSelectedDayTab(null);
            }}
            className="w-full"
          />

          {/* Ô 2: Chọn khách hàng (toàn bộ danh mục, có search nhanh) */}
          <SearchableFilterSelect
            value={filterCustomer}
            onChange={(val) => {
              setFilterCustomer(val);
              setFilterLocation('');
            }}
            options={masterFilterOptions.customers}
            placeholder="Chọn khách hàng (Tất cả)"
            searchPlaceholder="Tìm nhanh khách hàng..."
            icon={
              <div className="w-5 h-5 rounded-md bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600">
                <UserOutlined className="text-xs" />
              </div>
            }
          />

          {/* Ô 3: Chọn địa điểm (toàn bộ danh mục, có search nhanh) */}
          <SearchableFilterSelect
            value={filterLocation}
            onChange={setFilterLocation}
            options={masterFilterOptions.locations}
            placeholder="Chọn địa điểm (Tất cả)"
            searchPlaceholder="Tìm nhanh địa điểm, địa chỉ..."
            icon={
              <div className="w-5 h-5 rounded-md bg-rose-50 border border-rose-100 flex items-center justify-center text-rose-500">
                <EnvironmentOutlined className="text-xs" />
              </div>
            }
          />

          {/* Ô 4: Chọn người phụ trách */}
          <SearchableFilterSelect
            value={filterSalesPerson}
            onChange={setFilterSalesPerson}
            options={masterFilterOptions.salesPeople}
            placeholder="Người phụ trách (Tất cả)"
            searchPlaceholder="Tìm nhanh người phụ trách..."
            emptyText="Chưa có người phụ trách nào"
            icon={
              <div className="w-5 h-5 rounded-md bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600">
                <TeamOutlined className="text-xs" />
              </div>
            }
          />
        </div>

        {/* 6 Nút chọn nhanh Tuần */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {WEEK_BUTTONS.map((btn) => {
            const isActive = activeWeekTab === btn.key;
            return (
              <button
                key={btn.key}
                type="button"
                onClick={() => handleSelectWeekTab(btn.key, btn.offset)}
                className={`h-10 rounded-xl text-xs font-extrabold uppercase tracking-wide transition cursor-pointer border ${
                  isActive
                    ? 'bg-[#11192e] text-white border-[#11192e] shadow-xs'
                    : 'bg-slate-50/80 hover:bg-slate-100 text-slate-700 border-slate-200'
                }`}
              >
                {btn.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* =================================================================== */}
      {/* 3. KHỐI XUẤT DOANH THU & 3 THẺ TỔNG DOANH THU / ĐÃ THU / CHƯA THU    */}
      {/* =================================================================== */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            XUẤT DOANH THU THEO KHÁCH HÀNG HOẶC ĐỊA ĐIỂM
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportReconciliation}
              className="px-3.5 py-1.5 rounded-full text-[11px] font-bold uppercase flex items-center gap-1.5 transition cursor-pointer bg-[#0f5143] hover:bg-[#0b3f34] text-white shadow-2xs"
            >
              <FileExcelOutlined />
              <span>XUẤT BIÊN BẢN CÔNG NỢ</span>
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="px-3.5 py-1.5 rounded-full text-[11px] font-bold uppercase flex items-center gap-1.5 transition cursor-pointer bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs"
            >
              <FileExcelOutlined />
              <span>
                {filterCustomer && filterLocation
                  ? `XUẤT EXCEL: ${filterCustomer} - ${filterLocation}`
                  : filterLocation
                    ? `XUẤT EXCEL: ${filterLocation}`
                    : filterCustomer
                      ? `XUẤT EXCEL: ${filterCustomer}`
                      : 'XUẤT EXCEL CÔNG NỢ'}
              </span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {/* TỔNG DOANH THU */}
          <button
            type="button"
            onClick={() => setSummaryModalTab('total')}
            className="text-left rounded-xl bg-slate-50/90 hover:bg-slate-100/90 border border-slate-200/90 hover:border-blue-300 hover:shadow-xs px-4 py-3 flex items-center justify-between gap-3 transition cursor-pointer group"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="text-blue-600 text-base shrink-0">
                <WalletOutlined />
              </span>
              <div className="min-w-0">
                <div className="text-[11px] font-bold uppercase text-slate-500">
                  TỔNG DOANH THU
                </div>
                <div className="text-base font-black text-slate-900">
                  {fmtSpace(overallTotals.totalRevenue)} VNĐ
                </div>
              </div>
            </div>
            <span className="text-[11px] font-bold text-slate-400 group-hover:text-blue-600 flex items-center gap-1 shrink-0 transition">
              <EyeOutlined />
              <span className="hidden sm:inline">Xem</span>
            </span>
          </button>

          {/* ĐÃ THU */}
          <button
            type="button"
            onClick={() => setSummaryModalTab('paid')}
            className="text-left rounded-xl bg-emerald-50/70 hover:bg-emerald-50 border border-emerald-200/80 hover:border-emerald-400 hover:shadow-xs px-4 py-3 flex items-center justify-between gap-3 transition cursor-pointer group"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-extrabold uppercase text-emerald-700">
                  ĐÃ THU
                </span>
                <span className="text-base font-black text-emerald-700">
                  {fmtSpace(overallTotals.paidRevenue)} VNĐ
                </span>
              </div>
              {(overallTotals.receiptCount > 0 || overallTotals.priorDebtPaidExtra > 0) && (
                <div className="text-[11px] font-medium text-emerald-700/80 mt-0.5">
                  {overallTotals.receiptCount > 0 && `${overallTotals.receiptCount} phiếu thu trong kỳ`}
                  {overallTotals.priorDebtPaidExtra > 0 &&
                    `${overallTotals.receiptCount > 0 ? ' • ' : ''}gồm ${fmtSpace(overallTotals.priorDebtPaidExtra)} đ trả nợ kỳ trước`}
                </div>
              )}
            </div>
            <span className="text-[11px] font-bold text-emerald-600/70 group-hover:text-emerald-700 flex items-center gap-1 shrink-0 transition">
              <EyeOutlined />
              <span className="hidden sm:inline">Xem</span>
            </span>
          </button>

          {/* CHƯA THU */}
          <button
            type="button"
            onClick={() => setSummaryModalTab('unpaid')}
            className="text-left rounded-xl bg-amber-50/70 hover:bg-amber-50 border border-amber-200/80 hover:border-amber-400 hover:shadow-xs px-4 py-3 flex items-center justify-between gap-3 transition cursor-pointer group"
          >
            <div className="min-w-0">
              <div className="text-[11px] font-extrabold uppercase text-amber-800">
                CHƯA THU (TRONG KỲ)
              </div>
              <div className="text-base font-black text-amber-900">
                {fmtSpace(overallTotals.unpaidRevenue)} VNĐ
              </div>
            </div>
            <span className="text-[11px] font-bold text-amber-700/70 group-hover:text-amber-900 flex items-center gap-1 shrink-0 transition">
              <EyeOutlined />
              <span className="hidden sm:inline">Xem</span>
            </span>
          </button>
        </div>
      </div>

      {/* =================================================================== */}
      {/* 4. KHỐI HIỂN THỊ BẢNG TỔNG HỢP + DOANH THU ĐỊA ĐIỂM & KHÁCH HÀNG   */}
      {/* =================================================================== */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4 shadow-2xs">
        {/* Thanh Checkbox HIỂN THỊ BẢNG TỔNG HỢP & BẢNG TỔNG CÔNG NỢ THEO KHÁCH HÀNG */}
        <div className="flex flex-wrap items-center justify-between gap-3 border border-slate-200 rounded-xl px-4 py-3 bg-white">
          <div className="flex flex-wrap items-center gap-6">
            <label className="flex items-center gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showSummaryTable}
                onChange={(e) => setShowSummaryTable(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
              />
              <span className="text-xs font-extrabold uppercase text-slate-800">
                HIỂN THỊ BẢNG TỔNG HỢP SẢN PHẨM
              </span>
            </label>

            <label className="flex items-center gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showCustomerDebtTable}
                onChange={(e) => setShowCustomerDebtTable(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500 cursor-pointer"
              />
              <span className="text-xs font-extrabold uppercase text-rose-700">
                HIỂN THỊ BẢNG TỔNG CÔNG NỢ THEO KHÁCH HÀNG
              </span>
            </label>
          </div>
          <span className="text-sm font-black text-slate-900">
            {fmtSpace(overallTotals.totalRevenue)} VNĐ
          </span>
        </div>

        {/* BẢNG TỔNG CÔNG NỢ THEO KHÁCH HÀNG KHI TÍCH CHECKBOX */}
        {showCustomerDebtTable && (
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
                  onClick={handleExportExcel}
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
                              handleTogglePayOrders(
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
        )}

        {/* BẢNG TỔNG HỢP KHI TÍCH CHECKBOX */}
        {showSummaryTable && (
          <div className="rounded-2xl border border-blue-200 bg-blue-50/20 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-extrabold uppercase text-blue-800">
                  BẢNG TỔNG HỢP SẢN PHẨM TOÀN KỲ ({dateRangeText})
                </h3>
                <p className="text-[11px] text-slate-500">
                  * Khi các điểm giao có đơn giá bán khác nhau, cột{' '}
                  <strong className="text-slate-800">GIÁ BÁN (TB)</strong> tự động tính theo{' '}
                  <strong className="text-amber-700">Giá bán trung bình</strong> (= Tổng tiền trước
                  thuế / Tổng số lượng thực giao)
                </p>
              </div>
              <span className="px-3 py-1 rounded-lg bg-blue-100 text-blue-800 text-xs font-bold">
                {overallSummaryProducts.length} mặt hàng
              </span>
            </div>

            <div className="rounded-xl border border-slate-200 overflow-hidden bg-white">
              <GroupedProductTable products={overallSummaryProducts} showAverageHint />
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* PHẦN A: DOANH THU THEO ĐỊA ĐIỂM                                   */}
        {/* ================================================================= */}
        <div className="space-y-2.5">
          <div className="rounded-xl bg-blue-50/70 border border-blue-100 py-2.5 text-center text-xs font-extrabold uppercase tracking-wider text-blue-600">
            DOANH THU THEO ĐỊA ĐIỂM
          </div>

          {locationGroups.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              Không có phiếu giao hàng nào trong khoảng thời gian đã chọn.
            </div>
          ) : (
            locationGroups.map((loc) => {
              const isOpen = !!expandedLocations[loc.locationName];
              const viewMode = locationViewMode[loc.locationName] || 'days';

              return (
                <div
                  key={loc.locationName}
                  className="rounded-2xl border border-slate-200 bg-white overflow-hidden transition"
                >
                  {/* Header Accordion Địa điểm */}
                  <div
                    onClick={() =>
                      setExpandedLocations((prev) => ({
                        ...prev,
                        [loc.locationName]: !prev[loc.locationName],
                      }))
                    }
                    className={`px-5 py-3.5 flex items-center justify-between gap-3 cursor-pointer select-none transition ${
                      isOpen ? 'bg-blue-50/50 border-b border-slate-200' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="font-extrabold text-xs sm:text-[13px] text-slate-900 uppercase">
                      {loc.locationName}
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-xs font-bold text-slate-600 hidden sm:inline">
                        {fmtSpace(loc.totalAfterVat)} VNĐ
                        {loc.paymentStatus === 'partial' && (
                          <span className="ml-1.5 text-emerald-700 font-semibold">
                            (Đã thu {fmtSpace(loc.paidAmount)} đ)
                          </span>
                        )}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase border ${
                          loc.paymentStatus === 'paid'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : loc.paymentStatus === 'partial'
                              ? 'bg-amber-50 text-amber-700 border-amber-200'
                              : 'bg-rose-50 text-rose-600 border-rose-200'
                        }`}
                      >
                        {loc.paymentStatus === 'paid'
                          ? 'ĐÃ THU ĐỦ'
                          : loc.paymentStatus === 'partial'
                            ? 'THU 1 PHẦN'
                            : 'CHƯA THU'}
                      </span>
                      <span className="text-slate-400 text-xs">
                        {isOpen ? <UpOutlined /> : <DownOutlined />}
                      </span>
                    </div>
                  </div>

                  {/* Nội dung khi mở Địa điểm (Giống hệt Ảnh 3) */}
                  {isOpen && (
                    <div className="p-4 space-y-4 bg-white">
                      {/* Thanh nút THU CÔNG NỢ & Chuyển xem Tổng sản phẩm (Giá TB) */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            handleTogglePayOrders(
                              loc.orders,
                              loc.locationName,
                              loc.unpaidAmount,
                              loc.customerName,
                            )
                          }
                          className={`px-4 py-1.5 rounded-full text-xs font-extrabold uppercase flex items-center gap-1.5 cursor-pointer transition shadow-2xs ${
                            loc.isAllPaid
                              ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                              : 'bg-red-600 hover:bg-red-700 text-white'
                          }`}
                        >
                          {loc.isAllPaid ? <CheckCircleOutlined /> : <WalletOutlined />}
                          <span>
                            {loc.isAllPaid
                              ? 'ĐÃ THU CÔNG NỢ'
                              : loc.paymentStatus === 'partial'
                                ? `THU TIẾP (${fmtSpace(loc.unpaidAmount)} đ)`
                                : 'THU CÔNG NỢ'}
                          </span>
                        </button>

                        <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs font-bold gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setLocationViewMode((prev) => ({
                                ...prev,
                                [loc.locationName]: 'days',
                              }))
                            }
                            className={`px-3 py-1 rounded-lg cursor-pointer transition ${
                              viewMode === 'days'
                                ? 'bg-white text-slate-900 shadow-2xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            Chi tiết từng ngày ({loc.dailyGroups.length})
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setLocationViewMode((prev) => ({
                                ...prev,
                                [loc.locationName]: 'products',
                              }))
                            }
                            className={`px-3 py-1 rounded-lg cursor-pointer transition ${
                              viewMode === 'products'
                                ? 'bg-white text-blue-700 shadow-2xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            Xem tổng sản phẩm (Giá TB)
                          </button>
                        </div>
                      </div>

                      {viewMode === 'products' ? (
                        <div className="rounded-xl border border-slate-200 overflow-hidden">
                          <div className="bg-blue-50/60 px-4 py-2.5 border-b border-slate-200 flex items-center justify-between">
                            <span className="text-xs font-extrabold text-blue-700">
                              Tổng hợp sản phẩm tại {loc.locationName} ({dateRangeText})
                            </span>
                            <span className="text-[11px] text-slate-600 font-semibold">
                              Lấy đơn giá trung bình theo sản lượng thực giao
                            </span>
                          </div>
                          <GroupedProductTable products={loc.summaryProducts} showAverageHint />
                        </div>
                      ) : (
                        <div className="space-y-4">
                          {loc.dailyGroups.map((day) => (
                            <div
                              key={day.dateStr}
                              className="rounded-xl border border-slate-200 overflow-hidden"
                            >
                              <div className="bg-slate-50/80 px-4 py-2.5 border-b border-slate-200 flex items-center justify-between">
                                <span className="text-xs font-extrabold text-blue-600">
                                  Ngày: {day.dateStr}
                                </span>
                                <span
                                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase border ${
                                    day.isAllPaid
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                      : 'bg-rose-50 text-rose-600 border-rose-200'
                                  }`}
                                >
                                  {day.isAllPaid ? 'ĐÃ THU' : 'CHƯA THU'}
                                </span>
                              </div>
                              <GroupedProductTable products={day.products} />
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* ================================================================= */}
        {/* PHẦN B: DOANH THU THEO KHÁCH HÀNG                                 */}
        {/* ================================================================= */}
        <div className="space-y-2.5 pt-2">
          <div className="rounded-xl bg-blue-50/70 border border-blue-100 py-2.5 text-center text-xs font-extrabold uppercase tracking-wider text-blue-600">
            DOANH THU THEO KHÁCH HÀNG
          </div>

          {customerGroups
            .filter((cus) => cus.orders.length > 0)
            .map((cus) => {
            const isOpen = !!expandedCustomers[cus.customerName];
            const defaultMode =
              cus.locationGroups.length > 1 ? 'locations' : 'days';
            const mode = customerViewMode[cus.customerName] || defaultMode;

            return (
              <div
                key={cus.customerName}
                className="rounded-2xl border border-slate-200 bg-white overflow-hidden transition"
              >
                {/* Header Accordion Khách hàng */}
                <div
                  onClick={() =>
                    setExpandedCustomers((prev) => ({
                      ...prev,
                      [cus.customerName]: !prev[cus.customerName],
                    }))
                  }
                  className={`px-5 py-3.5 flex items-center justify-between gap-3 cursor-pointer select-none transition ${
                    isOpen ? 'bg-blue-50/50 border-b border-slate-200' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="font-extrabold text-xs sm:text-[13px] text-slate-900 uppercase">
                    {cus.customerName}
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-bold text-slate-600 hidden sm:inline">
                      {fmtSpace(cus.totalAfterVat)} VNĐ
                      {cus.paymentStatus === 'partial' && (
                        <span className="ml-1.5 text-emerald-700 font-semibold">
                          (Đã thu {fmtSpace(cus.paidAmount)} đ)
                        </span>
                      )}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase border ${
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
                    </span>
                    <span className="text-slate-400 text-xs">
                      {isOpen ? <UpOutlined /> : <DownOutlined />}
                    </span>
                  </div>
                </div>

                {/* Nội dung khi mở Khách hàng (Kết hợp Ảnh 3 + Ảnh 4 + Xem tổng sản phẩm giá trung bình) */}
                {isOpen && (
                  <div className="p-4 space-y-4 bg-white">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          handleTogglePayOrders(
                            cus.orders,
                            cus.customerName,
                            cus.unpaidAmount,
                            cus.customerName,
                          )
                        }
                        className={`px-4 py-1.5 rounded-full text-xs font-extrabold uppercase flex items-center gap-1.5 cursor-pointer transition shadow-2xs ${
                          cus.isAllPaid
                            ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                            : 'bg-red-600 hover:bg-red-700 text-white'
                        }`}
                      >
                        {cus.isAllPaid ? <CheckCircleOutlined /> : <WalletOutlined />}
                        <span>
                          {cus.isAllPaid
                            ? 'ĐÃ THU CÔNG NỢ'
                            : cus.paymentStatus === 'partial'
                              ? `THU TIẾP (${fmtSpace(cus.unpaidAmount)} đ)`
                              : 'THU CÔNG NỢ'}
                        </span>
                      </button>

                      {/* 3 Chế độ xem bên trong Khách hàng */}
                      <div className="flex flex-wrap items-center bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs font-bold gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setCustomerViewMode((prev) => ({
                              ...prev,
                              [cus.customerName]: 'locations',
                            }))
                          }
                          className={`px-3 py-1 rounded-lg cursor-pointer transition ${
                            mode === 'locations'
                              ? 'bg-white text-slate-900 shadow-2xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Theo Địa điểm ({cus.locationGroups.length})
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setCustomerViewMode((prev) => ({
                              ...prev,
                              [cus.customerName]: 'products',
                            }))
                          }
                          className={`px-3 py-1 rounded-lg cursor-pointer transition ${
                            mode === 'products'
                              ? 'bg-white text-blue-700 shadow-2xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Xem tổng sản phẩm (Giá TB)
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setCustomerViewMode((prev) => ({
                              ...prev,
                              [cus.customerName]: 'days',
                            }))
                          }
                          className={`px-3 py-1 rounded-lg cursor-pointer transition ${
                            mode === 'days'
                              ? 'bg-white text-slate-900 shadow-2xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Chi tiết từng ngày ({cus.dailyGroups.length})
                        </button>
                      </div>
                    </div>

                    {/* Chế độ 1: Bảng danh sách Địa điểm của Khách hàng (Giống hệt Ảnh 4) */}
                    {mode === 'locations' && (
                      <div className="space-y-3">
                        <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-2.5 text-xs">
                          <span className="font-bold text-slate-500 uppercase">THỜI GIAN: </span>
                          <span className="font-extrabold text-blue-600">{dateRangeText}</span>
                        </div>

                        <div className="rounded-xl border border-slate-200 overflow-hidden">
                          <table className="min-w-full divide-y divide-slate-200 text-xs">
                            <thead className="bg-[#0f172a] text-white font-extrabold uppercase text-[11px]">
                              <tr>
                                <th className="px-4 py-3 text-center w-14">STT</th>
                                <th className="px-4 py-3 text-left">ĐỊA ĐIỂM</th>
                                <th className="px-4 py-3 text-center w-24">VAT</th>
                                <th className="px-4 py-3 text-right w-40">TỔNG (VNĐ)</th>
                                <th className="px-4 py-3 text-left">GHI CHÚ</th>
                                <th className="px-4 py-3 text-center w-32">CÔNG NỢ</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 bg-white">
                              {cus.locationGroups.map((loc, idx) => (
                                <tr key={loc.locationName} className="hover:bg-slate-50">
                                  <td className="px-4 py-3 text-center font-semibold text-slate-600">
                                    {idx + 1}
                                  </td>
                                  <td className="px-4 py-3 font-medium text-slate-900">
                                    {loc.locationName}
                                  </td>
                                  <td className="px-4 py-3 text-center text-slate-700">
                                    {loc.avgVatRate}%
                                  </td>
                                  <td className="px-4 py-3 text-right font-semibold text-slate-900">
                                    {fmtSpace(loc.totalAfterVat)}
                                  </td>
                                  <td className="px-4 py-3 text-slate-500">
                                    {loc.notes || ''}
                                  </td>
                                  <td className="px-4 py-3 text-center">
                                    <span
                                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase border ${
                                        loc.paymentStatus === 'paid'
                                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                          : loc.paymentStatus === 'partial'
                                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                                            : 'bg-rose-50 text-rose-600 border-rose-200'
                                      }`}
                                    >
                                      {loc.paymentStatus === 'paid'
                                        ? 'ĐÃ THU ĐỦ'
                                        : loc.paymentStatus === 'partial'
                                          ? 'THU 1 PHẦN'
                                          : 'CHƯA THU'}
                                    </span>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                            <tfoot className="bg-slate-50 border-t border-slate-200">
                              <tr>
                                <td colSpan={3} className="px-4 py-3 text-right font-bold text-slate-700">
                                  Tổng cộng ({cus.locationGroups.length} điểm giao):
                                </td>
                                <td className="px-4 py-3 text-right font-extrabold text-blue-600 text-sm">
                                  {fmtSpace(cus.totalAfterVat)} VNĐ
                                </td>
                                <td colSpan={2} />
                              </tr>
                            </tfoot>
                          </table>
                        </div>
                      </div>
                    )}

                    {/* Chế độ 2: Xem tổng sản phẩm của Khách hàng (Tính Giá bán Trung Bình giữa các điểm) */}
                    {mode === 'products' && (
                      <div className="rounded-xl border border-slate-200 overflow-hidden">
                        <div className="bg-blue-50/60 px-4 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-extrabold text-blue-700">
                            Tổng hợp sản phẩm của {cus.customerName} ({dateRangeText})
                          </span>
                          <span className="text-[11px] font-semibold text-amber-800">
                            * Các điểm có giá khác nhau được tự động quy về Giá bán trung bình
                          </span>
                        </div>
                        <GroupedProductTable products={cus.summaryProducts} showAverageHint />
                      </div>
                    )}

                    {/* Chế độ 3: Chi tiết từng ngày (Giống hệt Ảnh 3) */}
                    {mode === 'days' && (
                      <div className="space-y-4">
                        {cus.dailyGroups.map((day) => (
                          <div
                            key={day.dateStr}
                            className="rounded-xl border border-slate-200 overflow-hidden"
                          >
                            <div className="bg-slate-50/80 px-4 py-2.5 border-b border-slate-200 flex items-center justify-between">
                              <span className="text-xs font-extrabold text-blue-600">
                                Ngày: {day.dateStr}
                              </span>
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase border ${
                                  day.isAllPaid
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : 'bg-rose-50 text-rose-600 border-rose-200'
                                }`}
                              >
                                {day.isAllPaid ? 'ĐÃ THU' : 'CHƯA THU'}
                              </span>
                            </div>
                            <GroupedProductTable products={day.products} showAverageHint />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* ================================================================= */}
        {/* PHẦN C: TẤT CẢ PHIẾU XUẤT KHO (PXK) THEO BỘ LỌC (SỬA, XOÁ, XEM)   */}
        {/* ================================================================= */}
        <div className="pt-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
              DANH SÁCH TẤT CẢ PXK THEO BỘ LỌC ({bottomFilteredOrders.length} PHIẾU)
            </span>
          </div>

          <div className="relative">
            <SearchOutlined className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 text-sm pointer-events-none" />
            <input
              type="text"
              placeholder="Tìm mã PXK, khách hàng, địa điểm..."
              value={bottomKeyword}
              onChange={(e) => setBottomKeyword(e.target.value)}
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
                {bottomFilteredOrders.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                      Không có Phiếu Xuất Kho (PXK) nào trong kỳ bộ lọc hiện tại.
                    </td>
                  </tr>
                ) : (
                  bottomFilteredOrders.map((ord) => {
                    const t = calcOrderTotals(ord);
                    const isPaid = checkPaid(ord);
                    return (
                      <tr
                        key={ord.id}
                        onClick={() => handleOpenViewSlip(ord)}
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
                              onClick={() => handleDeletePxkOrder(ord)}
                              title="Xoá phiếu"
                              className="h-7 w-7 rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-rose-500 hover:text-rose-600 inline-flex items-center justify-center transition cursor-pointer"
                            >
                              <DeleteOutlined />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                navigate(`/orders/edit/${ord.id}`, {
                                  state: { order: ord },
                                })
                              }
                              title="Sửa phiếu"
                              className="h-7 w-7 rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-amber-500 hover:text-amber-600 inline-flex items-center justify-center transition cursor-pointer"
                            >
                              <EditOutlined />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenViewSlip(ord)}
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
                            onClick={() => handleTogglePayOrders([ord], ord.code)}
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
      </div>

      {/* POPUP XEM NHANH TỔNG DOANH THU / ĐÃ THU / CHƯA THU */}
      {summaryModalTab && (() => {
        const formatIsoToVn = (iso?: string | null) => {
          if (!iso) return '—';
          const parts = iso.slice(0, 10).split('-');
          if (parts.length !== 3) return iso;
          return `${parts[2]}/${parts[1]}/${parts[0]}`;
        };

        const billedCustomers = customerGroups
          .filter((c) => c.orders.length > 0)
          .sort((a, b) => b.totalAfterVat - a.totalAfterVat);

        const unpaidCustomers = customerGroups
          .filter((c) => c.unpaidAmount > 0)
          .sort((a, b) => b.unpaidAmount - a.unpaidAmount);

        const sortedReceipts = [...filteredReceipts].sort((a, b) => {
          const da = (a.receiptDate || '').slice(0, 10);
          const db = (b.receiptDate || '').slice(0, 10);
          if (da !== db) return db.localeCompare(da);
          return Number(b.id || 0) - Number(a.id || 0);
        });

        const legacyPaidCustomers = customerGroups.filter(
          (c) => c.receiptCount === 0 && c.paidAmount > 0,
        );

        const totalBeforeVatSum = billedCustomers.reduce((s, c) => s + c.totalBeforeVat, 0);
        const totalVatSum = billedCustomers.reduce((s, c) => s + c.totalVat, 0);

        return (
          <div
            className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-5"
            onClick={() => setSummaryModalTab(null)}
          >
            <div
              className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-5xl max-h-[86vh] flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header Popup */}
              <div className="bg-[#0f172a] text-white px-5 py-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-extrabold uppercase tracking-wide">
                    {summaryModalTab === 'total'
                      ? 'CHI TIẾT TỔNG DOANH THU'
                      : summaryModalTab === 'paid'
                        ? 'CHI TIẾT ĐÃ THU TRONG KỲ'
                        : 'CHI TIẾT CHƯA THU TRONG KỲ'}
                  </div>
                  <div className="text-[11px] text-slate-300 mt-0.5">
                    {dateRangeText}
                    {filterCustomer ? ` • KH: ${filterCustomer}` : ''}
                    {filterLocation ? ` • Điểm: ${filterLocation}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSummaryModalTab(null)}
                  className="w-8 h-8 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer transition shrink-0"
                  title="Đóng (ESC)"
                >
                  <CloseOutlined />
                </button>
              </div>

              {/* 3 Tab chuyển nhanh ngay trong Popup */}
              <div className="px-5 pt-3 pb-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSummaryModalTab('total')}
                  className={`px-3.5 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer border ${
                    summaryModalTab === 'total'
                      ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  TỔNG DOANH THU: {fmtSpace(overallTotals.totalRevenue)} đ
                </button>
                <button
                  type="button"
                  onClick={() => setSummaryModalTab('paid')}
                  className={`px-3.5 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer border ${
                    summaryModalTab === 'paid'
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                      : 'bg-emerald-50/70 text-emerald-800 border-emerald-200 hover:bg-emerald-100/70'
                  }`}
                >
                  ĐÃ THU: {fmtSpace(overallTotals.paidRevenue)} đ ({sortedReceipts.length} phiếu)
                </button>
                <button
                  type="button"
                  onClick={() => setSummaryModalTab('unpaid')}
                  className={`px-3.5 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer border ${
                    summaryModalTab === 'unpaid'
                      ? 'bg-amber-600 text-white border-amber-600 shadow-2xs'
                      : 'bg-amber-50/80 text-amber-900 border-amber-200 hover:bg-amber-100/70'
                  }`}
                >
                  CHƯA THU: {fmtSpace(overallTotals.unpaidRevenue)} đ ({unpaidCustomers.length} KH)
                </button>
              </div>

              {/* Nội dung cuộn */}
              <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-4">
                {/* TAB 1: TỔNG DOANH THU */}
                {summaryModalTab === 'total' && (
                  <>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                      <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">
                        <div className="text-[10px] font-bold uppercase text-slate-500">Số phiếu PXK</div>
                        <div className="text-sm font-black text-slate-900">{filteredOrders.length} phiếu</div>
                      </div>
                      <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">
                        <div className="text-[10px] font-bold uppercase text-slate-500">Trước VAT</div>
                        <div className="text-sm font-black text-slate-900">{fmtSpace(totalBeforeVatSum)} đ</div>
                      </div>
                      <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">
                        <div className="text-[10px] font-bold uppercase text-slate-500">Thuế VAT</div>
                        <div className="text-sm font-black text-slate-900">{fmtSpace(totalVatSum)} đ</div>
                      </div>
                      <div className="rounded-xl bg-blue-50 border border-blue-200 px-3 py-2">
                        <div className="text-[10px] font-bold uppercase text-blue-700">Tổng sau VAT</div>
                        <div className="text-sm font-black text-blue-800">{fmtSpace(overallTotals.totalRevenue)} đ</div>
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200 overflow-x-auto">
                      <table className="min-w-full divide-y divide-slate-200 text-xs">
                        <thead className="bg-slate-900 text-white font-extrabold uppercase text-[11px]">
                          <tr>
                            <th className="px-3 py-2.5 text-center w-10">STT</th>
                            <th className="px-3 py-2.5 text-left">KHÁCH HÀNG</th>
                            <th className="px-3 py-2.5 text-center">SỐ PXK</th>
                            <th className="px-3 py-2.5 text-right">DOANH THU</th>
                            <th className="px-3 py-2.5 text-right">ĐÃ THU</th>
                            <th className="px-3 py-2.5 text-right">CÒN NỢ</th>
                            <th className="px-3 py-2.5 text-center">TRẠNG THÁI</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 bg-white">
                          {billedCustomers.length === 0 ? (
                            <tr>
                              <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                                Không có phát sinh doanh thu nào trong kỳ đang lọc.
                              </td>
                            </tr>
                          ) : (
                            billedCustomers.map((cus, idx) => (
                              <tr key={cus.customerName} className="hover:bg-slate-50">
                                <td className="px-3 py-2.5 text-center text-slate-400 font-semibold">{idx + 1}</td>
                                <td className="px-3 py-2.5 font-bold text-slate-900 uppercase">{cus.customerName}</td>
                                <td className="px-3 py-2.5 text-center text-slate-600 font-semibold">{cus.orders.length}</td>
                                <td className="px-3 py-2.5 text-right font-bold text-slate-900 whitespace-nowrap">
                                  {fmtSpace(cus.totalAfterVat)} đ
                                </td>
                                <td className="px-3 py-2.5 text-right font-bold text-emerald-700 whitespace-nowrap">
                                  {fmtSpace(cus.paidAmount)} đ
                                </td>
                                <td className={`px-3 py-2.5 text-right font-bold whitespace-nowrap ${cus.unpaidAmount > 0 ? 'text-rose-700' : 'text-slate-400'}`}>
                                  {fmtSpace(cus.unpaidAmount)} đ
                                </td>
                                <td className="px-3 py-2.5 text-center whitespace-nowrap">
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase border ${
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
                                  </span>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}

                {/* TAB 2: ĐÃ THU (DANH SÁCH PHIẾU THU TRONG KỲ) */}
                {summaryModalTab === 'paid' && (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-50/70 border border-emerald-200 px-4 py-2.5 text-xs">
                      <span className="font-bold text-emerald-900">
                        Tổng thực thu trong kỳ:{' '}
                        <strong className="text-sm font-black text-emerald-700">
                          {fmtSpace(overallTotals.paidRevenue)} VNĐ
                        </strong>
                      </span>
                      {overallTotals.priorDebtPaidExtra > 0 && (
                        <span className="px-2.5 py-0.5 rounded-full bg-white border border-emerald-200 text-[11px] font-bold text-emerald-700">
                          Trong đó {fmtSpace(overallTotals.priorDebtPaidExtra)} đ trả nợ kỳ trước
                        </span>
                      )}
                    </div>

                    <div className="rounded-xl border border-slate-200 overflow-x-auto">
                      <table className="min-w-full divide-y divide-slate-200 text-xs">
                        <thead className="bg-slate-900 text-white font-extrabold uppercase text-[11px]">
                          <tr>
                            <th className="px-3 py-2.5 text-left">MÃ PHIẾU</th>
                            <th className="px-3 py-2.5 text-center">NGÀY THU</th>
                            <th className="px-3 py-2.5 text-left">KHÁCH HÀNG</th>
                            <th className="px-3 py-2.5 text-left">ĐỊA ĐIỂM</th>
                            <th className="px-3 py-2.5 text-center">KỲ CÔNG NỢ</th>
                            <th className="px-3 py-2.5 text-left">HÌNH THỨC / GHI CHÚ</th>
                            <th className="px-3 py-2.5 text-right">SỐ TIỀN THU</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 bg-white">
                          {sortedReceipts.length === 0 ? (
                            <tr>
                              <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                                Chưa có phiếu thu nào trong khoảng ngày đang lọc.
                              </td>
                            </tr>
                          ) : (
                            sortedReceipts.map((r) => {
                              const cName = customerResolver.resolveCustomerName(
                                r.customerId,
                                r.customerName,
                              );
                              const periodText =
                                r.periodFrom || r.periodTo
                                  ? `${formatIsoToVn(r.periodFrom)} → ${formatIsoToVn(r.periodTo)}`
                                  : '—';
                              return (
                                <tr key={r.id} className="hover:bg-emerald-50/30">
                                  <td className="px-3 py-2.5 font-mono font-bold text-slate-900 whitespace-nowrap">
                                    {r.code || `PT-${r.id}`}
                                  </td>
                                  <td className="px-3 py-2.5 text-center text-slate-600 whitespace-nowrap">
                                    {formatIsoToVn(r.receiptDate)}
                                  </td>
                                  <td className="px-3 py-2.5 font-bold text-slate-900">
                                    {cName}
                                  </td>
                                  <td className="px-3 py-2.5 text-slate-600">
                                    {r.locationName ? (
                                      <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-100 text-[11px] font-semibold">
                                        {r.locationName}
                                      </span>
                                    ) : (
                                      <span className="italic text-slate-400">Tất cả điểm</span>
                                    )}
                                  </td>
                                  <td className="px-3 py-2.5 text-center text-slate-600 whitespace-nowrap">
                                    {periodText}
                                  </td>
                                  <td className="px-3 py-2.5 text-slate-600">
                                    {r.paymentMethod && (
                                      <span className="inline-block mr-1.5 px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-bold text-[10px]">
                                        {r.paymentMethod === 'bank'
                                          ? 'CK'
                                          : r.paymentMethod === 'cash'
                                            ? 'TM'
                                            : r.paymentMethod}
                                      </span>
                                    )}
                                    <span>{r.note || '—'}</span>
                                  </td>
                                  <td className="px-3 py-2.5 text-right font-extrabold text-emerald-700 whitespace-nowrap">
                                    +{fmtSpace(Number(r.amount || 0))} đ
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                        {sortedReceipts.length > 0 && (
                          <tfoot className="bg-slate-50 border-t border-slate-200 font-extrabold text-xs">
                            <tr>
                              <td colSpan={6} className="px-3 py-2.5 text-right uppercase text-slate-700">
                                TỔNG PHIẾU THU ({sortedReceipts.length} PHIẾU):
                              </td>
                              <td className="px-3 py-2.5 text-right font-black text-emerald-700 whitespace-nowrap">
                                +{fmtSpace(
                                  sortedReceipts.reduce(
                                    (s, r) => s + Number(r.amount || 0),
                                    0,
                                  ),
                                )}{' '}
                                đ
                              </td>
                            </tr>
                          </tfoot>
                        )}
                      </table>
                    </div>

                    {legacyPaidCustomers.length > 0 && (
                      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs space-y-1.5">
                        <div className="font-bold text-slate-700">
                          Đơn đánh dấu đã thu thủ công (không có phiếu thu):
                        </div>
                        {legacyPaidCustomers.map((c) => (
                          <div
                            key={c.customerName}
                            className="flex items-center justify-between text-slate-700"
                          >
                            <span className="font-semibold">{c.customerName}</span>
                            <span className="font-bold text-emerald-700">
                              +{fmtSpace(c.paidAmount)} đ
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}

                {/* TAB 3: CHƯA THU TRONG KỲ */}
                {summaryModalTab === 'unpaid' && (
                  <div className="rounded-xl border border-slate-200 overflow-x-auto">
                    <table className="min-w-full divide-y divide-slate-200 text-xs">
                      <thead className="bg-slate-900 text-white font-extrabold uppercase text-[11px]">
                        <tr>
                          <th className="px-3 py-2.5 text-center w-10">STT</th>
                          <th className="px-3 py-2.5 text-left">KHÁCH HÀNG</th>
                          <th className="px-3 py-2.5 text-center">SỐ PXK</th>
                          <th className="px-3 py-2.5 text-right">PHÁT SINH KỲ</th>
                          <th className="px-3 py-2.5 text-right">ĐÃ THU</th>
                          <th className="px-3 py-2.5 text-right">CÒN NỢ</th>
                          <th className="px-3 py-2.5 text-center">THAO TÁC</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white">
                        {unpaidCustomers.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="px-4 py-8 text-center text-emerald-600 font-semibold">
                              Tất cả khách hàng trong kỳ đã thu đủ!
                            </td>
                          </tr>
                        ) : (
                          unpaidCustomers.map((cus, idx) => (
                            <tr key={cus.customerName} className="hover:bg-amber-50/30">
                              <td className="px-3 py-2.5 text-center text-slate-400 font-semibold">
                                {idx + 1}
                              </td>
                              <td className="px-3 py-2.5 font-bold text-slate-900 uppercase">
                                {cus.customerName}
                              </td>
                              <td className="px-3 py-2.5 text-center text-slate-600 font-semibold">
                                {cus.orders.length}
                              </td>
                              <td className="px-3 py-2.5 text-right font-semibold text-slate-800 whitespace-nowrap">
                                {fmtSpace(cus.totalAfterVat)} đ
                              </td>
                              <td className="px-3 py-2.5 text-right font-semibold text-emerald-700 whitespace-nowrap">
                                {fmtSpace(cus.paidAmount)} đ
                              </td>
                              <td className="px-3 py-2.5 text-right font-extrabold text-rose-700 whitespace-nowrap">
                                {fmtSpace(cus.unpaidAmount)} đ
                              </td>
                              <td className="px-3 py-2.5 text-center whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSummaryModalTab(null);
                                    handleTogglePayOrders(
                                      cus.orders,
                                      cus.customerName,
                                      cus.unpaidAmount,
                                      cus.customerName,
                                    );
                                  }}
                                  className="px-2.5 py-1 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-extrabold uppercase cursor-pointer transition"
                                >
                                  Thu nợ
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                      {unpaidCustomers.length > 0 && (
                        <tfoot className="bg-slate-50 border-t border-slate-200 font-extrabold text-xs">
                          <tr>
                            <td colSpan={5} className="px-3 py-2.5 text-right uppercase text-slate-700">
                              TỔNG CHƯA THU ({unpaidCustomers.length} KHÁCH HÀNG):
                            </td>
                            <td className="px-3 py-2.5 text-right font-black text-rose-700 whitespace-nowrap">
                              {fmtSpace(overallTotals.unpaidRevenue)} đ
                            </td>
                            <td />
                          </tr>
                        </tfoot>
                      )}
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* MODAL XEM PHIẾU KHI ẤN VÀO DÒNG */}
      <DeliverySlipModal
        isOpen={Boolean(viewingSlipData)}
        onClose={() => setViewingSlipData(null)}
        order={viewingSlipData}
      />

      {/* POPUP THU NỢ NHANH DÙNG CHUNG VỚI BÁO CÁO THÁNG */}
      <DebtReceiptModal
        open={collectModalOpen}
        defaults={collectModalDefaults}
        allOrders={allOrders}
        debtReceipts={debtReceipts}
        onClose={() => setCollectModalOpen(false)}
        onCreated={(created) =>
          setDebtReceipts((prev) =>
            prev.some((r) => r.id === created.id) ? prev : [created, ...prev],
          )
        }
      />
    </div>
  );
};
