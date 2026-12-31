import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { httpRequest } from '../../../lib/httpClient';
import {
  LineChartOutlined,
  UserOutlined,
  EnvironmentOutlined,
  TeamOutlined,
  FileExcelOutlined,
  WalletOutlined,
  EyeOutlined,
  CompassOutlined,
  SyncOutlined,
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
  createCustomerResolver,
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
  toLocalIsoDate,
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
  syncOrdersFromBackend,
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
import {
  WeekTabKey,
  PaymentStatus,
  DailyOrderGroup,
  LocationRevenueGroup,
  CustomerRevenueGroup,
} from './revenue/types';
import {
  getWeekRangeByOffset,
  aggregateProductsWithAveragePrice,
} from './revenue/revenueHelpers';
import { GroupedProductTable } from './revenue/GroupedProductTable';
import { RevenueCustomerDebtTable } from './revenue/RevenueCustomerDebtTable';
import { RevenueSummaryQuickModal } from './revenue/RevenueSummaryQuickModal';
import { LocationRevenueAccordion } from './revenue/LocationRevenueAccordion';
import { CustomerRevenueAccordion } from './revenue/CustomerRevenueAccordion';
import { RevenuePxkOrdersTable } from './revenue/RevenuePxkOrdersTable';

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

  // Bộ lọc Khách hàng, Địa điểm, Khu vực, Người phụ trách, Từ khóa
  const [filterCustomer, setFilterCustomer] = useState<string>('');
  const [filterLocation, setFilterLocation] = useState<string>('');
  const [filterRegion, setFilterRegion] = useState<string>('');
  const [filterSalesPerson, setFilterSalesPerson] = useState<string>('');
  const [bottomKeyword, setBottomKeyword] = useState<string>('');

  // Checkbox "HIỂN THỊ BẢNG TỔNG HỢP!" & "BẢNG TỔNG CÔNG NỢ THEO KHÁCH HÀNG"
  const [showSummaryTable, setShowSummaryTable] = useState<boolean>(false);
  const [showCustomerDebtTable, setShowCustomerDebtTable] = useState<boolean>(false);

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
  const [syncingDebtCustomers, setSyncingDebtCustomers] = useState(false);

  const handleSyncDebtCustomers = async () => {
    if (syncingDebtCustomers) return;
    const confirmed = window.confirm(
      'Cập nhật lại Khách hàng cho toàn bộ đơn hàng (PGH/PXK), phiếu thu công nợ và nguồn Zalo theo danh sách Địa điểm hiện tại?',
    );
    if (!confirmed) return;
    setSyncingDebtCustomers(true);
    try {
      const res = await httpRequest<{
        updatedOrders: number;
        updatedDebtReceipts: number;
        updatedZaloSources: number;
      }>('/customers/locations/sync-customers', { method: 'POST' });
      await syncOrdersFromBackend();
      window.dispatchEvent(new Event('vt-debt-receipts-changed'));
      const total =
        (res?.updatedOrders ?? 0) +
        (res?.updatedDebtReceipts ?? 0) +
        (res?.updatedZaloSources ?? 0);
      if (total > 0) {
        showNotify(
          'success',
          `Đã cập nhật công nợ theo danh sách mới: ${res.updatedOrders} đơn hàng, ${res.updatedDebtReceipts} phiếu thu, ${res.updatedZaloSources} nguồn Zalo.`,
        );
      } else {
        showNotify(
          'info',
          'Toàn bộ đơn hàng và công nợ đã khớp danh sách địa điểm hiện tại (0 mục cần cập nhật).',
        );
      }
    } catch (err: any) {
      showNotify(
        'error',
        err?.message || 'Không thể đồng bộ công nợ theo danh sách địa điểm.',
      );
    } finally {
      setSyncingDebtCustomers(false);
    }
  };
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

  // Chuẩn hoá tra cứu Khách hàng theo ID ưu tiên -> tên chuẩn hoá (dùng chung với Báo cáo Tháng)
  const customerResolver = useMemo(
    () => createCustomerResolver(masterCustomers),
    [masterCustomers],
  );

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

  // Danh sách toàn bộ Khách hàng / Khu vực / Địa điểm / Ship dùng chung từ Master Store
  const masterFilterOptions = useMasterFilterOptions(filterCustomer, filterRegion);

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

  // Lọc đơn hàng theo Ngày, Khách hàng, Địa điểm, Khu vực, Người phụ trách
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

      // 4. Lọc theo Khu vực giao hàng
      if (filterRegion) {
        const locId = (o as any).locationId ? String((o as any).locationId) : '';
        const ordRegionId =
          (locId ? masterFilterOptions.locationRegionById.get(locId) : undefined) ||
          masterFilterOptions.locationRegionByName.get(
            (o.locationName || '').trim().toLowerCase(),
          ) ||
          '';
        if (ordRegionId !== filterRegion) return false;
      }

      // 5. Lọc theo Người phụ trách (lấy từ điểm giao hàng hoặc bản ghi đơn hàng)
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
    filterRegion,
    filterSalesPerson,
    masterFilterOptions.locationSalesPersonMap,
    masterFilterOptions.locationRegionById,
    masterFilterOptions.locationRegionByName,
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
    const fromIso = dateRange.from ? toLocalIsoDate(dateRange.from) : '';
    const toIso = dateRange.to ? toLocalIsoDate(dateRange.to) : '';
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

      // 4. Lọc theo Khu vực giao hàng
      if (filterRegion) {
        if (rLocLower) {
          const locRegionId = masterFilterOptions.locationRegionByName.get(rLocLower) || '';
          if (locRegionId !== filterRegion) return false;
        } else {
          const rSet = masterFilterOptions.customerRegions.get(rCustName.toLowerCase());
          if (!rSet || !rSet.has(filterRegion)) return false;
        }
      }

      // 5. Lọc theo Người phụ trách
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
    filterRegion,
    filterSalesPerson,
    customerResolver,
    masterFilterOptions.locationSalesPersonMap,
    customerSalesPeopleMap,
    masterFilterOptions.locationRegionByName,
    masterFilterOptions.customerRegions,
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
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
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

          {/* Ô 3: Chọn khu vực giao hàng */}
          <SearchableFilterSelect
            value={filterRegion}
            onChange={(val) => {
              setFilterRegion(val);
              if (
                val &&
                filterLocation &&
                masterFilterOptions.locationRegionByName.get(filterLocation.trim().toLowerCase()) !== val
              ) {
                setFilterLocation('');
              }
            }}
            options={masterFilterOptions.regions}
            placeholder="Chọn khu vực (Tất cả)"
            searchPlaceholder="Tìm nhanh khu vực..."
            emptyText="Chưa có khu vực nào"
            icon={
              <div className="w-5 h-5 rounded-md bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600">
                <CompassOutlined className="text-xs" />
              </div>
            }
          />

          {/* Ô 4: Chọn địa điểm (tự lọc theo khách hàng & khu vực nếu đang chọn) */}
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

          {/* Ô 5: Chọn người phụ trách */}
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
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              XUẤT DOANH THU THEO KHÁCH HÀNG HOẶC ĐỊA ĐIỂM
            </span>
            <button
              type="button"
              disabled={syncingDebtCustomers}
              onClick={handleSyncDebtCustomers}
              className="px-3.5 py-1.5 rounded-full text-[11px] font-bold uppercase flex items-center gap-1.5 transition cursor-pointer bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white shadow-2xs"
              title="Đồng bộ lại Khách hàng của tất cả đơn hàng và phiếu thu công nợ theo danh sách Địa điểm hiện tại"
            >
              <SyncOutlined spin={syncingDebtCustomers} />
              <span>{syncingDebtCustomers ? 'ĐANG CẬP NHẬT...' : 'CẬP NHẬT CÔNG NỢ'}</span>
            </button>
          </div>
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
          <RevenueCustomerDebtTable
            dateRangeText={dateRangeText}
            customerGroups={customerGroups}
            overallTotals={overallTotals}
            onExportExcel={handleExportExcel}
            onTogglePayOrders={handleTogglePayOrders}
          />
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

        {/* PHẦN A: DOANH THU THEO ĐỊA ĐIỂM */}
        <LocationRevenueAccordion
          locationGroups={locationGroups}
          dateRangeText={dateRangeText}
          onTogglePayOrders={handleTogglePayOrders}
        />

        {/* PHẦN B: DOANH THU THEO KHÁCH HÀNG */}
        <CustomerRevenueAccordion
          customerGroups={customerGroups}
          dateRangeText={dateRangeText}
          onTogglePayOrders={handleTogglePayOrders}
        />

        {/* PHẦN C: TẤT CẢ PHIẾU XUẤT KHO (PXK) THEO BỘ LỌC */}
        <RevenuePxkOrdersTable
          orders={bottomFilteredOrders}
          keyword={bottomKeyword}
          onChangeKeyword={setBottomKeyword}
          checkPaid={checkPaid}
          onViewSlip={handleOpenViewSlip}
          onEditOrder={(ord) =>
            navigate(`/orders/edit/${ord.id}`, { state: { order: ord } })
          }
          onDeleteOrder={(ord) => void handleDeletePxkOrder(ord)}
          onTogglePayOrder={(ord) => handleTogglePayOrders([ord], ord.code)}
        />
      </div>

      {/* POPUP XEM NHANH TỔNG DOANH THU / ĐÃ THU / CHƯA THU */}
      <RevenueSummaryQuickModal
        activeTab={summaryModalTab}
        onChangeTab={setSummaryModalTab}
        dateRangeText={dateRangeText}
        filterCustomer={filterCustomer}
        filterRegionName={
          filterRegion
            ? masterFilterOptions.regionNameById.get(filterRegion) || filterRegion
            : undefined
        }
        filterLocation={filterLocation}
        filteredOrdersCount={filteredOrders.length}
        customerGroups={customerGroups}
        filteredReceipts={filteredReceipts}
        overallTotals={overallTotals}
        resolveCustomerName={customerResolver.resolveCustomerName}
        onTogglePayOrders={handleTogglePayOrders}
      />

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
