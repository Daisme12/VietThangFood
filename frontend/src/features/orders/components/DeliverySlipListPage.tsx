import React, { useState, useMemo } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { Select, MenuItem, FormControl, ListSubheader } from "@mui/material";
import { commonSelectSx, commonMenuProps } from "../../../styles/commonUiTheme";
import {
  SearchOutlined,
  EyeOutlined,
  DeleteOutlined,
  EditOutlined,
  CopyOutlined,
  FireOutlined,
  AppstoreOutlined,
  CheckCircleOutlined,
  FileDoneOutlined,
  ExclamationCircleOutlined,
  PrinterOutlined,
  UserOutlined,
  EnvironmentOutlined,
  CarOutlined,
  ShoppingOutlined,
  PlusCircleOutlined,
} from "@ant-design/icons";
import { DeliverySlipModal, DeliverySlipData } from "./DeliverySlipModal";
import { KitchenReportModal } from "./KitchenReportModal";
import {
  getSystemToday,
  getTodayDateStr,
  getTomorrowDateStr,
  parseOrderDate,
  formatDisplayDate,
} from "../../../lib/formatters";
import { showNotify } from "../../../lib/notify";
import { httpRequest } from "../../../lib/httpClient";
import {
  getUnifiedOrdersList,
  markOrderDeleted,
  unmarkOrderDeletedByCode,
  getSharedDateFilter,
  saveSharedDateFilter,
  getEffectiveOrdersForProduction,
  arrangeOrdersWithPXKUnderPGH,
  syncOrdersFromBackend,
  calcOrderTotals,
  KITCHEN_PRODUCTION_EVENT,
  ProductionSourceOrder,
} from "../../../lib/kitchenProductionStore";
import {
  DateRangePicker,
  DateRangePickerValue,
} from "../../../components/ui/DateRangePicker";
import { useOperationalOptions } from "../../../components/ui/OperationalFilterBar";
import {
  MASTER_KEYS,
  MasterRegion,
  useMasterList,
} from "../../../lib/masterDataStore";

export interface ApprovedOrderItem {
  id: string;
  sku: string;
  name: string;
  category: string;
  unit: string;
  quantity: number;
  returnedQty?: number;
  price: number;
  vatRate: number;
  note?: string;
}

export interface ApprovedOrderRecord {
  id: string;
  code: string;
  parentCode?: string;
  kind?: "pgh" | "pxk"; // pgh: Phiếu giao hàng, pxk: Phiếu xuất kho
  dateStr: string;
  customerName: string;
  locationName: string;
  locationAddress: string;
  contactPerson?: string;
  salesPerson?: string;
  shipperName?: string;
  note?: string;
  hasTagE?: boolean;
  totalAmount: number;
  items: ApprovedOrderItem[];
}

export const DeliverySlipListPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const {
    customers: DEFAULT_CUSTOMERS,
    locations: DEFAULT_LOCATIONS,
    shippers: DEFAULT_SHIPPING_METHODS,
  } = useOperationalOptions();
  const { list: masterRegions } = useMasterList<MasterRegion>(
    MASTER_KEYS.regions,
  );
  const activeRegions = useMemo(
    () => masterRegions.filter((r) => r.active !== false),
    [masterRegions],
  );

  // Dữ liệu đơn hàng đồng bộ 100% giữa Danh sách đơn hàng và Tổng bếp sản xuất
  const [orders, setOrders] = useState<ApprovedOrderRecord[]>(() =>
    getUnifiedOrdersList(),
  );

  // Tự động đồng bộ các đơn hàng khi có thay đổi hoặc khi bấm nút Làm mới toàn hệ thống
  React.useEffect(() => {
    const handleSync = () => {
      setOrders(getUnifiedOrdersList());
    };
    handleSync();
    void syncOrdersFromBackend();
    window.addEventListener("vietthang_app_global_refresh", handleSync);
    window.addEventListener(KITCHEN_PRODUCTION_EVENT, handleSync);
    window.addEventListener("storage", handleSync);
    return () => {
      window.removeEventListener("vietthang_app_global_refresh", handleSync);
      window.removeEventListener(KITCHEN_PRODUCTION_EVENT, handleSync);
      window.removeEventListener("storage", handleSync);
    };
  }, []);

  // Lưu & khôi phục bộ lọc tìm kiếm của Danh sách phiếu hàng qua sessionStorage
  const ORDER_LIST_FILTER_STORAGE_KEY = "vt_orders_list_filter_v1";
  const initialSavedFilter = useMemo(() => {
    try {
      const raw = sessionStorage.getItem(ORDER_LIST_FILTER_STORAGE_KEY);
      if (raw) {
        return JSON.parse(raw) as Partial<{
          selectedWeek: string | null;
          filterType: string;
          filterRegion: string;
          filterCustomer: string;
          filterLocation: string;
          filterShipper: string;
          searchKeyword: string;
          pageSize: 50 | 100 | 200;
          currentPage: number;
        }>;
      }
    } catch {
      // ignore storage parse error
    }
    return {};
  }, []);

  // Bộ lọc (Đồng bộ ngày đang xem giữa Danh sách đơn hàng & Tổng bếp sản xuất)
  const [selectedDayTab, setSelectedDayTab] = useState<
    "today" | "tomorrow" | null
  >(() => getSharedDateFilter().selectedDayTab);
  const [selectedWeek, setSelectedWeek] = useState<string | null>(
    () => initialSavedFilter.selectedWeek ?? null,
  );
  const [filterType, setFilterType] = useState<string>(
    () => initialSavedFilter.filterType ?? "all",
  );
  const [filterRegion, setFilterRegion] = useState<string>(
    () => initialSavedFilter.filterRegion ?? "",
  );
  const [filterCustomer, setFilterCustomer] = useState<string>(
    () => initialSavedFilter.filterCustomer ?? "",
  );
  const [filterLocation, setFilterLocation] = useState<string>(
    () => initialSavedFilter.filterLocation ?? "",
  );
  const [filterShipper, setFilterShipper] = useState<string>(
    () => initialSavedFilter.filterShipper ?? "",
  );
  const [searchKeyword, setSearchKeyword] = useState<string>(
    () => initialSavedFilter.searchKeyword ?? "",
  );
  const [pageSize, setPageSize] = useState<50 | 100 | 200>(
    () => initialSavedFilter.pageSize ?? 50,
  );
  const [currentPage, setCurrentPage] = useState<number>(
    () => initialSavedFilter.currentPage ?? 1,
  );

  // Bộ chọn ngày chuẩn giống các trang khác
  const [dateRange, setDateRange] = useState<DateRangePickerValue>(() => {
    const shared = getSharedDateFilter();
    return {
      from: shared.from,
      to: shared.to,
    };
  });

  // Lưu bộ lọc ngày dùng chung mỗi khi thay đổi
  React.useEffect(() => {
    saveSharedDateFilter(dateRange.from, dateRange.to, selectedDayTab);
  }, [dateRange, selectedDayTab]);

  // Lưu các bộ lọc tìm kiếm vào sessionStorage để quay lại từ trang Sửa/Tạo không bị mất state
  React.useEffect(() => {
    try {
      sessionStorage.setItem(
        ORDER_LIST_FILTER_STORAGE_KEY,
        JSON.stringify({
          selectedWeek,
          filterType,
          filterRegion,
          filterCustomer,
          filterLocation,
          filterShipper,
          searchKeyword,
          pageSize,
          currentPage,
        }),
      );
    } catch {
      // ignore storage quota error
    }
  }, [
    selectedWeek,
    filterType,
    filterRegion,
    filterCustomer,
    filterLocation,
    filterShipper,
    searchKeyword,
    pageSize,
    currentPage,
  ]);

  // Checkbox chọn đơn
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);

  // Modal xem phiếu giao hàng
  const [viewingSlipData, setViewingSlipData] =
    useState<DeliverySlipData | null>(null);
  const [viewingBatchSlipData, setViewingBatchSlipData] = useState<
    DeliverySlipData[] | null
  >(null);
  const [autoPrintSlip, setAutoPrintSlip] = useState(false);

  // Modal xem đơn bếp (Tổng lượng hàng cần sản xuất)
  const [isKitchenModalOpen, setIsKitchenModalOpen] = useState(false);
  const [kitchenModalOrders, setKitchenModalOrders] = useState<
    ApprovedOrderRecord[] | null
  >(null);

  // Modal xác nhận xóa đơn
  const [deletingOrder, setDeletingOrder] =
    useState<ApprovedOrderRecord | null>(null);

  // Modal xác nhận tạo thêm PXK nếu đơn đã có PXK
  const [confirmingPXK, setConfirmingPXK] = useState<{
    order: ApprovedOrderRecord;
    existingCodes: string;
  } | null>(null);

  // Tự động nhận thông báo và ngày khi vừa Tạo mới hoặc Copy đơn từ /orders/add chuyển về (chặn gọi 2 lần do StrictMode)
  const notifiedCodeRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    const state = location.state as any;
    if (
      state?.newlyCreatedOrderCode &&
      notifiedCodeRef.current !== state.newlyCreatedOrderCode
    ) {
      notifiedCodeRef.current = state.newlyCreatedOrderCode;
      showNotify(
        "success",
        `Đã tạo phiếu ${state.newlyCreatedOrderCode} thành công!`,
      );
      if (state.createdDateStr) {
        const parsedDate = parseOrderDate(state.createdDateStr);
        if (parsedDate) {
          setDateRange({
            from: new Date(
              parsedDate.getFullYear(),
              parsedDate.getMonth(),
              parsedDate.getDate(),
              0,
              0,
              0,
            ),
            to: new Date(
              parsedDate.getFullYear(),
              parsedDate.getMonth(),
              parsedDate.getDate(),
              23,
              59,
              59,
            ),
          });
          if (state.createdDateStr === getTodayDateStr()) {
            setSelectedDayTab("today");
          } else if (state.createdDateStr === getTomorrowDateStr()) {
            setSelectedDayTab("tomorrow");
          } else {
            setSelectedDayTab(null);
          }
        }
      }
      window.history.replaceState({}, document.title);
    }
  }, [location.state]);

  // Hover đồng bộ cả 2 dòng của 1 đơn hàng (tránh bị hover 2 lần)
  const [hoveredOrderId, setHoveredOrderId] = useState<string | null>(null);

  // Search nhanh trong popup dropdown khách hàng & địa điểm (giống các trang khác)
  const [customerSearch, setCustomerSearch] = useState("");
  const [locationSearch, setLocationSearch] = useState("");

  const filteredCustomersList = useMemo(() => {
    return DEFAULT_CUSTOMERS.filter(
      (c) =>
        c.name.toLowerCase().includes(customerSearch.toLowerCase()) ||
        c.location.toLowerCase().includes(customerSearch.toLowerCase()) ||
        (c.address &&
          c.address.toLowerCase().includes(customerSearch.toLowerCase())),
    );
  }, [DEFAULT_CUSTOMERS, customerSearch]);

  // Lọc danh sách địa điểm: Khi đã chọn khách hàng -> Chỉ lọc ra các địa điểm của khách hàng đó
  const filteredLocationsList = useMemo(() => {
    let list = DEFAULT_LOCATIONS;
    if (filterCustomer) {
      const targetCustomer = filterCustomer.toLowerCase();
      // 1. Lọc theo danh mục địa điểm trung tâm
      const matchedFromCatalog = list.filter((l) => {
        if (
          l.customerId &&
          (l.customerId === filterCustomer ||
            l.customerId.toLowerCase() === targetCustomer)
        ) {
          return true;
        }
        if (
          l.customerName &&
          (l.customerName.toLowerCase().includes(targetCustomer) ||
            targetCustomer.includes(l.customerName.toLowerCase()))
        ) {
          return true;
        }
        return false;
      });

      // 2. Lọc thêm các địa điểm xuất hiện trong đơn hàng của khách hàng này (nếu có)
      const customerOrders = orders.filter((o) =>
        o.customerName.toLowerCase().includes(targetCustomer),
      );
      const orderLocNames = new Set(
        customerOrders.map((o) => o.locationName.toLowerCase()),
      );

      const combined = [
        ...matchedFromCatalog,
        ...list.filter(
          (l) =>
            orderLocNames.has(l.name.toLowerCase()) ||
            (l.note && orderLocNames.has(l.note.toLowerCase())) ||
            orderLocNames.has(`${l.name} (${l.note})`.toLowerCase()),
        ),
      ];

      const seen = new Set<string>();
      list = combined.filter((l) => {
        if (seen.has(l.id)) return false;
        seen.add(l.id);
        return true;
      });
    }

    return list.filter(
      (l) =>
        l.name.toLowerCase().includes(locationSearch.toLowerCase()) ||
        l.note.toLowerCase().includes(locationSearch.toLowerCase()) ||
        (l.address &&
          l.address.toLowerCase().includes(locationSearch.toLowerCase())),
    );
  }, [locationSearch, filterCustomer, orders]);

  // Xử lý chọn tuần (theo ngày hệ thống thực tế)
  const handleSelectWeekPreset = (weekId: string) => {
    setSelectedWeek(weekId);
    setSelectedDayTab(null);
    const base = getSystemToday();
    let offsetWeeks = 0;
    if (weekId === "week_4_ago") offsetWeeks = -4;
    else if (weekId === "week_3_ago") offsetWeeks = -3;
    else if (weekId === "week_2_ago") offsetWeeks = -2;
    else if (weekId === "last_week") offsetWeeks = -1;
    else if (weekId === "this_week") offsetWeeks = 0;
    else if (weekId === "next_week") offsetWeeks = 1;

    const dayOfWeek = base.getDay() || 7;
    const monday = new Date(base);
    monday.setDate(base.getDate() - dayOfWeek + 1 + offsetWeeks * 7);
    monday.setHours(0, 0, 0, 0);

    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    sunday.setHours(23, 59, 59, 999);

    setDateRange({ from: monday, to: sunday });
  };

  // Xử lý nút toggle Hôm nay / Ngày mai (theo ngày hệ thống thực tế)
  const handleToggleDay = (tab: "today" | "tomorrow") => {
    setSelectedDayTab(tab);
    setSelectedWeek(null);
    const target = getSystemToday();
    if (tab === "tomorrow") {
      target.setDate(target.getDate() + 1);
    }
    setDateRange({
      from: new Date(
        target.getFullYear(),
        target.getMonth(),
        target.getDate(),
        0,
        0,
        0,
      ),
      to: new Date(
        target.getFullYear(),
        target.getMonth(),
        target.getDate(),
        23,
        59,
        59,
      ),
    });
  };

  // 1. Thao tác XÓA đơn (có popup xác nhận)
  const handleConfirmDelete = () => {
    if (!deletingOrder) return;
    markOrderDeleted(deletingOrder.id, deletingOrder.code);
    setOrders((prev) => prev.filter((o) => o.id !== deletingOrder.id));
    showNotify("success", `Đã xóa phiếu ${deletingOrder.code} thành công!`);
    setDeletingOrder(null);
  };

  // 3. Thao tác COPY đơn: sang trang /orders/add để tạo phiếu có sản phẩm giống hệt
  const handleCopyOrderTomorrow = (order: ApprovedOrderRecord) => {
    navigate("/orders/add", {
      state: {
        copyOrder: order,
        from: "list",
      },
    });
  };

  // 4. Thao tác TẠO PXK từ phiếu
  // PXK sẽ giống nó nhưng khác background xanh lá nhạt, mã PXK, ghi nhận công nợ (PGH thì không), không có chữ E
  // Yêu cầu: PXK tạo ngay dưới phiếu giao hàng; nếu đã có PXK thì hỏi người dùng có muốn tạo thêm.
  const executeCreatePXK = (order: ApprovedOrderRecord) => {
    const basePxkCode = order.code.replace("PGH", "PXK");
    const usedCodes = new Set(orders.map((o) => o.code));
    let pxkCode = basePxkCode;
    if (usedCodes.has(pxkCode)) {
      let seq = 2;
      while (usedCodes.has(`${basePxkCode}-${seq}`)) {
        seq++;
      }
      pxkCode = `${basePxkCode}-${seq}`;
    }
    unmarkOrderDeletedByCode(pxkCode);

    const newOrder: ApprovedOrderRecord = {
      ...order,
      id: `ord_pxk_${Date.now()}`,
      code: pxkCode,
      parentCode: order.code,
      kind: "pxk",
      hasTagE: false, // PXK không cần chữ E
      dateStr: order.dateStr, // Luôn đảm bảo đồng bộ 100% cùng ngày với phiếu giao hàng (PGH)
      items: order.items.map((it) => ({ ...it })),
    };

    setOrders((prev) => {
      const targetIdx = prev.findIndex((o) => o.id === order.id);
      if (targetIdx !== -1) {
        // Chèn ngay dưới phiếu giao hàng (hoặc sau các PXK đã có của phiếu đó)
        let insertIdx = targetIdx + 1;
        while (
          insertIdx < prev.length &&
          (prev[insertIdx].kind === "pxk" ||
            prev[insertIdx].code.startsWith("PXK")) &&
          (prev[insertIdx].parentCode === order.code ||
            prev[insertIdx].code.startsWith(order.code.replace("PGH", "PXK")))
        ) {
          insertIdx++;
        }
        const nextOrders = [...prev];
        nextOrders.splice(insertIdx, 0, newOrder);
        return arrangeOrdersWithPXKUnderPGH(nextOrders);
      }
      return arrangeOrdersWithPXKUnderPGH([newOrder, ...prev]);
    });

    try {
      const storedApproved: any[] = JSON.parse(
        localStorage.getItem("vietthang_approved_orders_v2") || "[]",
      );
      const targetIdx = storedApproved.findIndex(
        (o) => o.code === order.code || o.id === order.id,
      );
      if (targetIdx !== -1) {
        let insertIdx = targetIdx + 1;
        while (
          insertIdx < storedApproved.length &&
          (storedApproved[insertIdx].kind === "pxk" ||
            storedApproved[insertIdx].code?.startsWith("PXK")) &&
          (storedApproved[insertIdx].parentCode === order.code ||
            storedApproved[insertIdx].code?.startsWith(
              order.code.replace("PGH", "PXK"),
            ))
        ) {
          insertIdx++;
        }
        storedApproved.splice(insertIdx, 0, newOrder);
      } else {
        storedApproved.push(newOrder);
      }
      localStorage.setItem(
        "vietthang_approved_orders_v2",
        JSON.stringify(storedApproved),
      );
      window.dispatchEvent(new CustomEvent(KITCHEN_PRODUCTION_EVENT));
    } catch (e) {
      console.error("[DeliverySlipListPage] Lỗi lưu PXK mới vào cache localStorage:", e);
    }

    // Lưu trực tiếp Phiếu xuất kho (PXK) lên Backend MySQL để không bị mất khi F5/load lại web
    const numericOrderId = Number(order.id);
    if (!Number.isNaN(numericOrderId) && numericOrderId > 0) {
      void httpRequest(`/orders/${numericOrderId}/create-pxk`, {
        method: "POST",
        body: JSON.stringify({ code: pxkCode }),
      })
        .then(() => {
          void syncOrdersFromBackend();
        })
        .catch((err) => {
          console.error(
            `[DeliverySlipListPage] Lỗi lưu PXK ${pxkCode} lên Backend POST /orders/${numericOrderId}/create-pxk:`,
            err,
          );
        });
    }

    showNotify("success", `Đã tạo Phiếu xuất kho ${pxkCode} thành công!`);
  };

  const handleRequestCreatePXK = (order: ApprovedOrderRecord) => {
    const existingPXKs = orders.filter(
      (o) =>
        (o.kind === "pxk" || o.code.startsWith("PXK")) &&
        (o.parentCode === order.code ||
          o.code.startsWith(order.code.replace("PGH", "PXK"))),
    );

    if (existingPXKs.length > 0) {
      setConfirmingPXK({
        order,
        existingCodes: existingPXKs.map((p) => p.code).join(", "),
      });
    } else {
      executeCreatePXK(order);
    }
  };

  // Lọc danh sách theo các tiêu chí (Tự động gom nhóm mọi PXK nằm NGAY DƯỚI PGH của thẻ đó)
  const filteredOrders = useMemo(() => {
    const rawFiltered = orders.filter((o) => {
      // 1. Lọc theo Loại phiếu (PGH hoặc PXK)
      if (filterType === "pgh") {
        const isPGH = o.kind === "pgh" || o.code.startsWith("PGH");
        if (!isPGH) return false;
      } else if (filterType === "pxk") {
        const isPXK = o.kind === "pxk" || o.code.startsWith("PXK");
        if (!isPXK) return false;
      }

      // 2. Lọc theo Khoảng ngày (Hỗ trợ chuẩn DD/MM/YYYY, YYYY-MM-DD, ISO)
      if (dateRange.from && dateRange.to) {
        const ordDate = parseOrderDate(o.dateStr);
        if (ordDate) {
          const fromDate = new Date(dateRange.from);
          fromDate.setHours(0, 0, 0, 0);
          const toDate = new Date(dateRange.to);
          toDate.setHours(23, 59, 59, 999);
          if (ordDate < fromDate || ordDate > toDate) {
            return false;
          }
        }
      }

      // 3. Lọc theo Khu vực (đồng bộ theo danh mục Khu vực giao hàng)
      if (filterRegion) {
        const haystack = `${o.locationName} ${o.locationAddress}`.toLowerCase();
        if (filterRegion === "hn") {
          if (!haystack.includes("hà nội")) return false;
        } else if (filterRegion === "tn") {
          if (!haystack.includes("thái nguyên")) return false;
        } else {
          const regionObj = activeRegions.find(
            (r) =>
              r.id === filterRegion ||
              r.code === filterRegion ||
              r.name === filterRegion,
          );
          if (regionObj) {
            const rawTokens = `${regionObj.name},${regionObj.description || ""}`
              .split(/[,;\-/&]+/)
              .map((t) => t.replace(/^khu vực\s+/i, "").trim().toLowerCase())
              .filter((t) => t.length >= 2 && t !== "các tỉnh" && t !== "vùng lân cận");
            // Thêm từ khóa rút gọn (ví dụ "nội thành hà nội" -> "hà nội")
            const extraTokens: string[] = [];
            if (regionObj.name.toLowerCase().includes("hà nội")) {
              extraTokens.push("hà nội");
            }
            if (regionObj.name.toLowerCase().includes("thái nguyên")) {
              extraTokens.push("thái nguyên");
            }
            const tokens = Array.from(new Set([...rawTokens, ...extraTokens]));
            if (tokens.length > 0 && !tokens.some((tok) => haystack.includes(tok))) {
              return false;
            }
          }
        }
      }

      // 4. Lọc theo Khách hàng
      if (
        filterCustomer &&
        !o.customerName.toLowerCase().includes(filterCustomer.toLowerCase())
      ) {
        return false;
      }

      // 5. Lọc theo Địa điểm
      if (filterLocation) {
        const foundLoc = DEFAULT_LOCATIONS.find(
          (l) => l.id === filterLocation || l.name === filterLocation,
        );
        if (foundLoc) {
          const matchNote = foundLoc.note
            ? o.locationName.toLowerCase().includes(foundLoc.note.toLowerCase())
            : false;
          const matchName = o.locationName
            .toLowerCase()
            .includes(foundLoc.name.toLowerCase());
          if (foundLoc.note ? !matchNote : !matchName) {
            return false;
          }
        } else if (
          !o.locationName.toLowerCase().includes(filterLocation.toLowerCase())
        ) {
          return false;
        }
      }

      // 6. Lọc theo Shipper
      if (filterShipper && o.shipperName) {
        const foundShip = DEFAULT_SHIPPING_METHODS.find(
          (s) => s.id === filterShipper,
        );
        if (
          foundShip &&
          !o.shipperName.toLowerCase().includes(foundShip.label.toLowerCase())
        ) {
          return false;
        }
      }

      // 7. Lọc theo từ khóa tìm kiếm chạy dài (Mã đơn, khách hàng, địa điểm, sản phẩm...)
      if (searchKeyword.trim()) {
        const kw = searchKeyword.toLowerCase().trim();
        const matchCode = o.code.toLowerCase().includes(kw);
        const matchCust = o.customerName.toLowerCase().includes(kw);
        const matchLoc =
          o.locationName.toLowerCase().includes(kw) ||
          o.locationAddress.toLowerCase().includes(kw);
        const matchProd = o.items.some(
          (it) =>
            it.name.toLowerCase().includes(kw) ||
            it.sku.toLowerCase().includes(kw),
        );
        if (!matchCode && !matchCust && !matchLoc && !matchProd) return false;
      }
      return true;
    });

    return arrangeOrdersWithPXKUnderPGH(rawFiltered);
  }, [
    orders,
    filterType,
    dateRange,
    filterRegion,
    filterCustomer,
    filterLocation,
    filterShipper,
    searchKeyword,
  ]);

  // Reset trang về 1 khi thay đổi bộ lọc
  React.useEffect(() => {
    setCurrentPage(1);
  }, [
    filterType,
    dateRange,
    filterRegion,
    filterCustomer,
    filterLocation,
    filterShipper,
    searchKeyword,
    pageSize,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const startIndex = (safeCurrentPage - 1) * pageSize;
  const paginatedOrders = useMemo(
    () => filteredOrders.slice(startIndex, startIndex + pageSize),
    [filteredOrders, startIndex, pageSize],
  );

  // Thống kê tổng hợp số liệu tự động cập nhật theo các phiếu đang lọc/hiển thị
  const totalOrdersCount = filteredOrders.length;
  const pghCount = filteredOrders.filter(
    (o) => o.kind !== "pxk" && !o.code.startsWith("PXK"),
  ).length;
  const pxkCount = filteredOrders.filter(
    (o) => o.kind === "pxk" || o.code.startsWith("PXK"),
  ).length;
  const pghTotalAmountVnd = filteredOrders
    .filter((o) => o.kind !== "pxk" && !o.code.startsWith("PXK"))
    .reduce((sum, o) => sum + calcOrderTotals(o).afterVat, 0);
  const pxkTotalAmountVnd = filteredOrders
    .filter((o) => o.kind === "pxk" || o.code.startsWith("PXK"))
    .reduce((sum, o) => sum + calcOrderTotals(o).afterVat, 0);
  const totalAmountVnd =
    filterType === "pxk" ? pxkTotalAmountVnd : pghTotalAmountVnd;

  // Đơn được tích chọn & tổng tiền của các đơn được chọn
  const selectedOrders = useMemo(() => {
    return filteredOrders.filter((o) => selectedOrderIds.includes(o.id));
  }, [filteredOrders, selectedOrderIds]);

  const selectedOrdersTotalAmount = useMemo(() => {
    return selectedOrders.reduce((sum, o) => sum + calcOrderTotals(o).afterVat, 0);
  }, [selectedOrders]);

  // Tính tổng hợp đơn bếp (Toàn bộ sản phẩm cần sản xuất từ các đơn hàng hoặc từ các đơn đã chọn)
  const kitchenSummary = useMemo(() => {
    const map = new Map<
      string,
      {
        sku: string;
        name: string;
        category: string;
        unit: string;
        totalQty: number;
        orderCount: number;
        sourceOrders: ProductionSourceOrder[];
      }
    >();

    const rawList =
      kitchenModalOrders && kitchenModalOrders.length > 0
        ? kitchenModalOrders
        : filteredOrders;
    const targetList = getEffectiveOrdersForProduction(rawList);

    targetList.forEach((o) => {
      o.items.forEach((it) => {
        const key = it.sku || it.name;
        // Yêu cầu: "Xem đơn bếp ở đây là tổng số lượng thực tế đi giao (đã trừ hàng trả)"
        const effectiveQty = Math.max(0, it.quantity - (it.returnedQty || 0));
        if (effectiveQty <= 0) return;

        const sourceItem: ProductionSourceOrder = {
          orderCode: o.code,
          customerName: o.customerName,
          locationName: o.locationName,
          locationAddress: o.locationAddress,
          contactPerson: o.contactPerson,
          shipperName: o.shipperName,
          dateStr: o.dateStr,
          note: o.note,
          kind: o.kind,
          qty: effectiveQty,
        };

        if (!map.has(key)) {
          map.set(key, {
            sku: it.sku,
            name: it.name,
            category: it.category,
            unit: it.unit,
            totalQty: effectiveQty,
            orderCount: 1,
            sourceOrders: [sourceItem],
          });
        } else {
          const item = map.get(key)!;
          item.totalQty += effectiveQty;
          item.orderCount += 1;
          item.sourceOrders.push(sourceItem);
        }
      });
    });

    return Array.from(map.values()).sort((a, b) => b.totalQty - a.totalQty);
  }, [filteredOrders, kitchenModalOrders]);

  // Chuyển đổi dữ liệu đơn sang định dạng phiếu in
  const mapOrderRecordToSlipData = (
    order: ApprovedOrderRecord,
  ): DeliverySlipData => ({
    orderCode: order.code,
    createdDate: order.dateStr,
    customerName: `${order.customerName} (${order.locationName})`,
    locationName: order.locationName,
    address: order.locationAddress,
    contactPerson: order.contactPerson,
    salesPerson: order.salesPerson || "",
    shipperName: order.shipperName || "A Lương",
    note: order.note || "",
    items: order.items.map((it) => ({
      id: it.id,
      sku: it.sku,
      name: it.name,
      category: it.category,
      unit: it.unit,
      quantity: it.quantity,
      returnedQty: it.returnedQty,
      price: it.price,
      vatRate: it.vatRate,
      note: it.note,
    })),
    subtotal:
      (order as any).totalBeforeVat !== undefined
        ? Number((order as any).totalBeforeVat)
        : undefined,
    vatAmount:
      (order as any).totalVat !== undefined
        ? Number((order as any).totalVat)
        : undefined,
    grandTotal: order.totalAmount,
  });

  // Nút 1: Xem tổng đơn đã chọn (đơn bếp của các đơn được chọn)
  const handleOpenSelectedKitchenSummary = () => {
    if (selectedOrders.length === 0) return;
    setKitchenModalOrders(selectedOrders);
    setIsKitchenModalOpen(true);
  };

  // Nút 2: Tạo phiếu xuất kho PXK hàng loạt cho các đơn đã chọn
  const handleBulkCreatePXK = () => {
    const eligiblePGHs = selectedOrders.filter(
      (o) => o.kind !== "pxk" && !o.code.startsWith("PXK"),
    );
    if (eligiblePGHs.length === 0) {
      showNotify("warning", "Các đơn đã chọn đều đã có Phiếu xuất kho (PXK)!");
      return;
    }

    eligiblePGHs.forEach((pgh) => {
      executeCreatePXK(pgh);
    });

    showNotify(
      "success",
      `Đã tạo ${eligiblePGHs.length} Phiếu xuất kho (PXK) thành công!`,
    );
    setSelectedOrderIds([]);
  };

  // Nút 3: In các đơn đã chọn (CHỈ IN PHIẾU GIAO HÀNG PGH, BỎ QUA PXK)
  const handlePrintSelectedOrders = () => {
    const pghOrders = selectedOrders.filter(
      (o) => o.kind !== "pxk" && !o.code.startsWith("PXK"),
    );
    if (pghOrders.length === 0) {
      showNotify("warning", "Chỉ hỗ trợ in Phiếu giao hàng (PGH)!");
      return;
    }
    if (pghOrders.length === 1) {
      handleOpenSlip(pghOrders[0], true);
    } else {
      setViewingBatchSlipData(pghOrders.map(mapOrderRecordToSlipData));
      setAutoPrintSlip(true);
    }
  };

  // Nút In all đơn (CHỈ IN PHIẾU GIAO HÀNG PGH, KHÔNG IN PXK)
  const handlePrintAllOrders = () => {
    const pghOrders = filteredOrders.filter(
      (o) => o.kind !== "pxk" && !o.code.startsWith("PXK"),
    );
    if (pghOrders.length === 0) {
      showNotify("warning", "Không tìm thấy Phiếu giao hàng (PGH) nào để in!");
      return;
    }
    if (pghOrders.length === 1) {
      handleOpenSlip(pghOrders[0], true);
    } else {
      setViewingBatchSlipData(pghOrders.map(mapOrderRecordToSlipData));
      setAutoPrintSlip(true);
    }
  };

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedOrderIds(filteredOrders.map((o) => o.id));
    } else {
      setSelectedOrderIds([]);
    }
  };

  const handleToggleSelectRow = (id: string) => {
    if (selectedOrderIds.includes(id)) {
      setSelectedOrderIds(selectedOrderIds.filter((x) => x !== id));
    } else {
      setSelectedOrderIds([...selectedOrderIds, id]);
    }
  };

  // Xem & in đơn bằng popup DeliverySlipModal
  const handleOpenSlip = (order: ApprovedOrderRecord, autoPrint = false) => {
    setAutoPrintSlip(autoPrint);
    setViewingSlipData(mapOrderRecordToSlipData(order));
  };

  return (
    <div className="space-y-4 w-full pb-16">
      {/* BREADCRUMB VÀ TAB CHUYỂN ĐỔI GIỮA 2 LOẠI DANH SÁCH */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 text-xs">
        <div className="flex items-center gap-2 text-slate-500 font-medium">
          <span
            onClick={() => navigate("/")}
            className="text-blue-600 hover:underline cursor-pointer"
          >
            Home
          </span>
          <span>/</span>
          <span className="font-bold text-slate-800">QL PHIẾU HÀNG</span>
        </div>

        {/* CỤM ĐIỀU HƯỚNG: DANH SÁCH ĐƠN HÀNG - TỔNG BẾP SẢN XUẤT - TẠO PHIẾU MỚI */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center bg-slate-200/80 p-1 rounded-xl flex-wrap sm:flex-nowrap">
            <button
              type="button"
              className="px-2.5 sm:px-3.5 py-1.5 rounded-lg bg-white text-slate-900 font-bold shadow-xs flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircleOutlined className="text-emerald-600" />
              <span>Danh sách đơn hàng</span>
              <span className="ml-1 px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px]">
                {filteredOrders.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => navigate("/kitchen/production")}
              className="px-2.5 sm:px-3.5 py-1.5 rounded-lg text-slate-600 hover:text-slate-900 font-semibold hover:bg-white/60 transition flex items-center gap-1.5 cursor-pointer"
            >
              <FireOutlined className="text-rose-500" />
              <span>Tổng bếp sản xuất</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => navigate("/orders/add")}
            className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <PlusCircleOutlined />
            <span>Tạo phiếu hàng</span>
          </button>
        </div>
      </div>

      {/* THANH ĐIỀU HÀNH & THỐNG KÊ (MÀU ĐEN + CÁC BUTTON MÀU SẮC ĐẶC TRƯNG CHUẨN GỐC) */}
      <div className="bg-[#0b1329] border border-slate-800 rounded-2xl px-3.5 sm:px-5 py-3 shadow-md flex flex-col lg:flex-row lg:items-center justify-between gap-3 lg:gap-4 lg:overflow-x-auto lg:whitespace-nowrap text-white">
        {/* Nhóm bên trái: Icon + Title + Các huy hiệu số liệu */}
        <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 sm:gap-3 shrink-0">
          <div className="flex items-center gap-2 shrink-0">
            <AppstoreOutlined className="text-white text-base" />
            <span className="text-sm font-extrabold text-white uppercase tracking-wider">
              Phiếu hàng
            </span>
          </div>

          <div className="flex flex-wrap lg:flex-nowrap items-center gap-1.5 sm:gap-2 text-xs">
            <span className="px-2.5 py-1 rounded-lg bg-white/10 text-slate-100 font-bold">
              Tổng <span className="font-extrabold text-white">{totalOrdersCount}</span>
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-blue-500/15 text-blue-300 font-bold">
              PGH <span className="font-extrabold text-blue-200">{pghCount}</span>
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 font-bold">
              PXK <span className="font-extrabold text-emerald-200">{pxkCount}</span>
            </span>
            <span className="px-2.5 sm:px-3 py-1 rounded-lg bg-amber-500/15 text-amber-300 font-bold">
              {filterType === "pxk" ? "Dự kiến (PXK):" : "Dự kiến (PGH):"}{" "}
              <span className="font-black text-amber-200">
                {totalAmountVnd.toLocaleString("vi-VN")} đ
              </span>
            </span>
          </div>
        </div>

        {/* Nhóm bên phải: Nút Xem đơn bếp, In all đơn & Nút toggle HÔM NAY / NGÀY MAI */}
        <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 shrink-0">
          {/* NÚT TỔNG BẾP SẢN XUẤT (MÀU TÍM PURPLE SANG TRỌNG) */}
          <button
            type="button"
            onClick={() => navigate("/kitchen/production")}
            className="px-3.5 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs border border-purple-500 uppercase tracking-wide"
            title="Đến trang Tổng Bếp Sản Xuất (đơn cần SX + bù định mức an toàn)"
          >
            <FireOutlined />
            <span>Tổng bếp</span>
          </button>

          {/* NÚT XEM TỔNG ĐƠN HÀNG (MÀU ĐỎ NỔI BẬT) */}
          <button
            type="button"
            onClick={() => {
              setKitchenModalOrders(null);
              setIsKitchenModalOpen(true);
            }}
            className="px-3.5 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs border border-red-500 uppercase tracking-wide"
            title="Xem báo cáo tổng hợp lượng hàng cần chuẩn bị (Tổng đơn hàng)"
          >
            <FireOutlined />
            <span>Xem tổng đơn hàng</span>
          </button>

          {/* NÚT IN ALL ĐƠN (MÀU XANH DƯƠNG NỔI BẬT) */}
          <button
            type="button"
            onClick={handlePrintAllOrders}
            className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs border border-blue-500 uppercase tracking-wide"
            title="In tất cả các đơn hàng đang hiển thị"
          >
            <PrinterOutlined />
            <span>In all đơn</span>
          </button>

          {/* Nút toggle HÔM NAY / NGÀY MAI TRÊN NỀN TỐI */}
          <div className="flex items-center rounded-xl bg-slate-800/90 p-0.5 border border-slate-700/80 text-xs font-semibold">
            <button
              type="button"
              onClick={() => handleToggleDay("today")}
              className={`px-3 py-1 rounded-lg transition cursor-pointer uppercase ${
                selectedDayTab === "today"
                  ? "bg-white text-slate-900 shadow-2xs font-extrabold"
                  : "text-slate-300 hover:text-white font-bold"
              }`}
            >
              Hôm nay
            </button>
            <button
              type="button"
              onClick={() => handleToggleDay("tomorrow")}
              className={`px-3 py-1 rounded-lg transition cursor-pointer uppercase ${
                selectedDayTab === "tomorrow"
                  ? "bg-white text-slate-900 shadow-2xs font-extrabold"
                  : "text-slate-300 hover:text-white font-bold"
              }`}
            >
              Ngày mai
            </button>
          </div>
        </div>
      </div>

      {/* KHỐI BỘ LỌC ĐA NĂNG (GIAO DIỆN CHUẨN CÁC TRANG, KHÔNG BÔI ĐẬM, FONT TO LÊN 1 NẤC) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-2xs">
        {/* HÀNG 1: Loại phiếu (PGH / PXK), Date range chuẩn, Chọn khu vực */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
          <div className="w-full">
            <FormControl fullWidth size="small">
              <Select
                value={filterType}
                onChange={(e) => setFilterType(e.target.value)}
                displayEmpty
                renderValue={(val) => {
                  if (val === "pgh")
                    return (
                      <span className="font-normal text-slate-800">
                        Phiếu giao hàng (PGH)
                      </span>
                    );
                  if (val === "pxk")
                    return (
                      <span className="font-normal text-slate-800">
                        Phiếu xuất kho (PXK)
                      </span>
                    );
                  return (
                    <span className="text-slate-600 font-normal">
                      Chọn loại phiếu (Tất cả)
                    </span>
                  );
                }}
                sx={commonSelectSx}
                MenuProps={commonMenuProps}
              >
                <MenuItem value="all">
                  <span className="font-normal">Chọn loại phiếu (Tất cả)</span>
                </MenuItem>
                <MenuItem value="pgh">
                  <span className="font-normal">Phiếu giao hàng (PGH)</span>
                </MenuItem>
                <MenuItem value="pxk">
                  <span className="font-normal">Phiếu xuất kho (PXK)</span>
                </MenuItem>
              </Select>
            </FormControl>
          </div>

          {/* Ô Chọn ngày chuẩn DateRangePicker giống các trang */}
          <div className="w-full">
            <DateRangePicker
              value={dateRange}
              onChange={(val) => {
                setDateRange(val);
                setSelectedWeek(null);
                const todayStr = getTodayDateStr();
                const tomorrowStr = getTomorrowDateStr();
                const fromStr = val.from ? formatDisplayDate(val.from) : "";
                const toStr = val.to ? formatDisplayDate(val.to) : "";
                if (fromStr === todayStr && toStr === todayStr) {
                  setSelectedDayTab("today");
                } else if (fromStr === tomorrowStr && toStr === tomorrowStr) {
                  setSelectedDayTab("tomorrow");
                } else {
                  setSelectedDayTab(null);
                }
              }}
              className="w-full"
            />
          </div>

          <div className="w-full">
            <FormControl fullWidth size="small">
              <Select
                value={filterRegion}
                onChange={(e) => setFilterRegion(e.target.value)}
                displayEmpty
                renderValue={(val) => {
                  if (!val) {
                    return (
                      <span className="text-slate-600 font-normal">
                        Chọn khu vực (Tất cả)
                      </span>
                    );
                  }
                  const found = activeRegions.find(
                    (r) => r.id === val || r.code === val || r.name === val,
                  );
                  return (
                    <span className="font-normal text-slate-800">
                      {found ? found.name : val}
                    </span>
                  );
                }}
                sx={commonSelectSx}
                MenuProps={commonMenuProps}
              >
                <MenuItem value="">
                  <span className="font-normal">Chọn khu vực (Tất cả)</span>
                </MenuItem>
                {activeRegions.map((r) => (
                  <MenuItem key={r.id} value={r.id}>
                    <div className="flex flex-col py-0.5">
                      <span className="font-semibold text-slate-800 text-[13px]">
                        {r.name}
                      </span>
                      {r.description && (
                        <span className="text-[11px] text-slate-500">
                          {r.description}
                        </span>
                      )}
                    </div>
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </div>
        </div>

        {/* HÀNG 2: Chọn khách hàng (có search), Chọn địa điểm (có search), Chọn ship */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {/* Ô Khách hàng có search nhanh chuẩn ảnh 2 */}
          <div className="w-full">
            <FormControl fullWidth size="small">
              <Select
                value={filterCustomer}
                onChange={(e) => {
                  setFilterCustomer(e.target.value);
                  setFilterLocation("");
                }}
                onClose={() => setCustomerSearch("")}
                displayEmpty
                renderValue={(selected) => {
                  if (!selected) {
                    return (
                      <span className="text-slate-500 font-medium flex items-center gap-2">
                        <div className="w-5 h-5 rounded-md bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600 shrink-0">
                          <UserOutlined className="text-xs" />
                        </div>
                        <span>Chọn khách hàng (Tất cả)</span>
                      </span>
                    );
                  }
                  const found = DEFAULT_CUSTOMERS.find(
                    (c) => c.name === selected || c.id === selected,
                  );
                  return (
                    <span className="font-semibold text-slate-800 truncate flex items-center gap-2">
                      <div className="w-5 h-5 rounded-md bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600 shrink-0">
                        <UserOutlined className="text-xs" />
                      </div>
                      <span>
                        {found
                          ? `${found.name}${found.location ? ` (${found.location})` : ""}`
                          : selected}
                      </span>
                    </span>
                  );
                }}
                sx={commonSelectSx}
                MenuProps={commonMenuProps}
              >
                {/* Search nhanh khách hàng */}
                <ListSubheader
                  disableSticky={false}
                  sx={{
                    p: 1.5,
                    pb: 1,
                    backgroundColor: "#ffffff",
                    borderBottom: "1px solid #f1f5f9",
                    lineHeight: "normal",
                  }}
                >
                  <div
                    className="relative"
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => e.stopPropagation()}
                  >
                    <SearchOutlined className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs pointer-events-none" />
                    <input
                      type="text"
                      placeholder="Tìm nhanh khách hàng (tên, trường)..."
                      value={customerSearch}
                      onChange={(e) => setCustomerSearch(e.target.value)}
                      className="w-full pl-8 pr-7 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-slate-50 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-blue-500 focus:outline-none transition shadow-2xs"
                      autoFocus
                    />
                    {customerSearch && (
                      <button
                        type="button"
                        onClick={() => setCustomerSearch("")}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs font-bold"
                      >
                        ×
                      </button>
                    )}
                  </div>
                </ListSubheader>

                <MenuItem
                  value=""
                  sx={{
                    py: 1.25,
                    px: 2,
                    my: 0.75,
                    mx: 1,
                    borderRadius: "8px",
                    bgcolor: "#f1f5f9",
                    fontWeight: 600,
                    color: "#334155",
                    fontSize: "13px",
                    "&:hover": { bgcolor: "#e2e8f0" },
                    "&.Mui-selected": { bgcolor: "#e2e8f0" },
                  }}
                >
                  Chọn khách hàng (Tất cả)
                </MenuItem>

                {filteredCustomersList.length > 0 ? (
                  filteredCustomersList.map((c) => (
                    <MenuItem
                      key={c.id}
                      value={c.name}
                      sx={{
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "flex-start",
                        justifyContent: "center",
                        py: 1.25,
                        px: 2,
                        mx: 0.5,
                        my: 0.25,
                        borderRadius: "6px",
                        whiteSpace: "normal",
                        borderBottom: "1px solid #f8fafc",
                        "&:last-child": { borderBottom: "none" },
                        "&:hover": { bgcolor: "#f8fafc" },
                        "&.Mui-selected": {
                          bgcolor: "#eff6ff",
                          "&:hover": { bgcolor: "#dbeafe" },
                        },
                      }}
                    >
                      <div className="font-bold text-slate-900 text-[13.5px] leading-tight">
                        {c.name}
                      </div>
                      <div className="text-[11.5px] text-slate-500 font-normal leading-tight mt-0.5 line-clamp-1">
                        {c.address ||
                          (c.location ? `Cơ sở: ${c.location}` : "") ||
                          "Khách hàng"}
                      </div>
                    </MenuItem>
                  ))
                ) : (
                  <div className="py-4 text-center text-xs text-slate-400">
                    Không tìm thấy khách hàng phù hợp
                  </div>
                )}
              </Select>
            </FormControl>
          </div>

          {/* Ô Địa điểm có search nhanh */}
          <div className="w-full">
            <FormControl fullWidth size="small">
              <Select
                value={filterLocation}
                onChange={(e) => setFilterLocation(e.target.value)}
                onClose={() => setLocationSearch("")}
                displayEmpty
                renderValue={(selected) => {
                  if (!selected) {
                    return (
                      <span className="text-slate-500 font-medium flex items-center gap-2">
                        <div className="w-5 h-5 rounded-md bg-rose-50 border border-rose-100 flex items-center justify-center text-rose-500 shrink-0">
                          <EnvironmentOutlined className="text-xs" />
                        </div>
                        <span>Chọn địa điểm (Tất cả)</span>
                      </span>
                    );
                  }
                  const found = DEFAULT_LOCATIONS.find(
                    (l) => l.name === selected || l.id === selected,
                  );
                  return (
                    <span className="font-semibold text-slate-800 truncate flex items-center gap-2">
                      <div className="w-5 h-5 rounded-md bg-rose-50 border border-rose-100 flex items-center justify-center text-rose-500 shrink-0">
                        <EnvironmentOutlined className="text-xs" />
                      </div>
                      <span>
                        {found
                          ? `${found.name}${found.note && found.note !== found.name ? ` (${found.note})` : ""}`
                          : selected}
                      </span>
                    </span>
                  );
                }}
                sx={commonSelectSx}
                MenuProps={commonMenuProps}
              >
                {/* Search nhanh địa điểm */}
                <ListSubheader
                  disableSticky={false}
                  sx={{
                    p: 1.5,
                    pb: 1,
                    backgroundColor: "#ffffff",
                    borderBottom: "1px solid #f1f5f9",
                    lineHeight: "normal",
                  }}
                >
                  <div
                    className="relative"
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => e.stopPropagation()}
                  >
                    <SearchOutlined className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs pointer-events-none" />
                    <input
                      type="text"
                      placeholder="Tìm địa điểm..."
                      value={locationSearch}
                      onChange={(e) => setLocationSearch(e.target.value)}
                      className="w-full pl-8 pr-7 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-slate-50 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-blue-500 focus:outline-none transition shadow-2xs"
                      autoFocus
                    />
                    {locationSearch && (
                      <button
                        type="button"
                        onClick={() => setLocationSearch("")}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs font-bold"
                      >
                        ×
                      </button>
                    )}
                  </div>
                </ListSubheader>

                <MenuItem
                  value=""
                  sx={{
                    py: 1.25,
                    px: 2,
                    my: 0.75,
                    mx: 1,
                    borderRadius: "8px",
                    bgcolor: "#f1f5f9",
                    fontWeight: 600,
                    color: "#334155",
                    fontSize: "13px",
                    "&:hover": { bgcolor: "#e2e8f0" },
                    "&.Mui-selected": { bgcolor: "#e2e8f0" },
                  }}
                >
                  Chọn địa điểm (Tất cả)
                </MenuItem>

                {filteredLocationsList.length > 0 ? (
                  filteredLocationsList.map((l) => (
                    <MenuItem
                      key={l.id}
                      value={l.id}
                      sx={{
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "flex-start",
                        justifyContent: "center",
                        py: 1.25,
                        px: 2,
                        mx: 0.5,
                        my: 0.25,
                        borderRadius: "6px",
                        whiteSpace: "normal",
                        borderBottom: "1px solid #f8fafc",
                        "&:last-child": { borderBottom: "none" },
                        "&:hover": { bgcolor: "#f8fafc" },
                        "&.Mui-selected": {
                          bgcolor: "#eff6ff",
                          "&:hover": { bgcolor: "#dbeafe" },
                        },
                      }}
                    >
                      <div className="font-bold text-slate-900 text-[13.5px] leading-tight">
                        {l.name}
                        {l.note && l.note !== l.name && (
                          <span className="font-semibold text-slate-700 ml-1">
                            ({l.note})
                          </span>
                        )}
                      </div>
                      <div className="text-[11.5px] text-slate-500 font-normal leading-tight mt-0.5 line-clamp-1">
                        {l.address || l.note || "Địa chỉ đang cập nhật"}
                      </div>
                    </MenuItem>
                  ))
                ) : (
                  <div className="py-4 text-center text-xs text-slate-400">
                    Không tìm thấy địa điểm phù hợp
                  </div>
                )}
              </Select>
            </FormControl>
          </div>

          {/* Ô Chọn Ship */}
          <div className="w-full">
            <FormControl fullWidth size="small">
              <Select
                value={filterShipper}
                onChange={(e) => setFilterShipper(e.target.value)}
                displayEmpty
                renderValue={(val) => {
                  const found = DEFAULT_SHIPPING_METHODS.find(
                    (s) => s.id === val,
                  );
                  if (found) {
                    return (
                      <span className="font-normal text-slate-800 truncate flex items-center gap-1.5">
                        <CarOutlined className="text-slate-400" />
                        <span>{found.label}</span>
                      </span>
                    );
                  }
                  return (
                    <span className="text-slate-600 font-normal flex items-center gap-1.5">
                      <CarOutlined className="text-slate-400" />
                      <span>Chọn ship (Tất cả)</span>
                    </span>
                  );
                }}
                sx={commonSelectSx}
                MenuProps={commonMenuProps}
              >
                <MenuItem value="">
                  <em className="text-slate-400 font-normal">
                    Chọn ship (Tất cả)
                  </em>
                </MenuItem>
                {DEFAULT_SHIPPING_METHODS.map((s) => (
                  <MenuItem key={s.id} value={s.id}>
                    <span className="font-normal text-slate-800">
                      {s.label}
                    </span>
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </div>
        </div>

        {/* HÀNG 3: DẢI NÚT TUẦN (CHỮ ĐẬM FONT-BOLD THEO YÊU CẦU) */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2 pt-1 text-xs sm:text-[13.5px] font-bold text-center">
          {[
            { id: "week_4_ago", label: "4 TUẦN TRƯỚC" },
            { id: "week_3_ago", label: "3 TUẦN TRƯỚC" },
            { id: "week_2_ago", label: "2 TUẦN TRƯỚC" },
            { id: "last_week", label: "TUẦN TRƯỚC" },
            { id: "this_week", label: "TUẦN NÀY" },
            { id: "next_week", label: "TUẦN TỚI" },
          ].map((w) => (
            <button
              key={w.id}
              type="button"
              onClick={() => handleSelectWeekPreset(w.id)}
              className={`py-2 rounded-xl transition cursor-pointer border font-bold ${
                selectedWeek === w.id
                  ? "bg-slate-900 text-white border-slate-900 shadow-xs"
                  : "bg-slate-50 text-slate-700 hover:bg-slate-100 border-slate-200"
              }`}
            >
              {w.label}
            </button>
          ))}
        </div>

        {/* HÀNG 4: THANH TÌM KIẾM CHẠY DÀI TOÀN BỘ (FULL WIDTH) CHO NHANH */}
        <div className="pt-1">
          <div className="relative">
            <SearchOutlined className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 text-base pointer-events-none" />
            <input
              type="text"
              placeholder="Tìm nhanh theo mã đơn, khách hàng, địa điểm, tên sản phẩm..."
              value={searchKeyword}
              onChange={(e) => setSearchKeyword(e.target.value)}
              className="w-full h-11 pl-11 pr-10 text-[13.5px] font-normal rounded-xl border border-slate-200 bg-white text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none transition shadow-2xs"
            />
            {searchKeyword && (
              <button
                type="button"
                onClick={() => setSearchKeyword("")}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 text-sm font-bold w-6 h-6 flex items-center justify-center rounded-full hover:bg-slate-100 transition cursor-pointer"
                title="Xóa tìm kiếm"
              >
                ✕
              </button>
            )}
          </div>
        </div>
      </div>

      {/* BẢNG DANH SÁCH ĐƠN HÀNG ĐÃ DUYỆT (CARD CHO ĐIỆN THOẠI + TABLE CHO DESKTOP) */}
      <div className="rounded-2xl border border-slate-200 overflow-hidden bg-white shadow-2xs">
        {/* MOBILE CARD VIEW (< md) */}
        <div className="md:hidden divide-y divide-slate-100">
          <div className="bg-[#0f172a] text-white px-3.5 py-2.5 flex items-center justify-between text-xs font-bold uppercase">
            <span>DANH SÁCH PHIẾU ({filteredOrders.length})</span>
            <label className="flex items-center gap-2 cursor-pointer">
              <span className="text-[11px] text-slate-300 normal-case font-medium">
                Chọn tất cả
              </span>
              <input
                type="checkbox"
                checked={
                  filteredOrders.length > 0 &&
                  selectedOrderIds.length === filteredOrders.length
                }
                onChange={(e) => handleSelectAll(e.target.checked)}
                className="w-4 h-4 rounded text-blue-600 cursor-pointer"
              />
            </label>
          </div>

          {paginatedOrders.length > 0 ? (
            paginatedOrders.map((ord) => {
              const isChecked = selectedOrderIds.includes(ord.id);
              const isPXK = ord.kind === "pxk" || ord.code.startsWith("PXK");
              return (
                <div
                  key={`mob-${ord.id}`}
                  onClick={() => handleOpenSlip(ord, true)}
                  className={`p-3.5 space-y-2 transition-colors cursor-pointer ${
                    isChecked
                      ? isPXK
                        ? "bg-[#d1fae5] border-l-4 border-l-emerald-600"
                        : "bg-blue-50/80 border-l-4 border-l-blue-600"
                      : isPXK
                        ? "bg-[#ecfdf5] border-l-4 border-l-emerald-500"
                        : "bg-white"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`font-black tracking-wide text-sm ${
                          isPXK ? "text-emerald-700 font-mono" : "text-slate-900"
                        }`}
                      >
                        {ord.code}
                      </span>
                      {ord.hasTagE && !isPXK && (
                        <span className="px-1.5 py-0.2 rounded bg-rose-100 text-rose-700 text-[10px] font-black border border-rose-200">
                          E
                        </span>
                      )}
                      <span className="text-[11px] font-semibold text-slate-500">
                        {formatDisplayDate(ord.dateStr)}
                      </span>
                    </div>

                    <div
                      className="flex items-center gap-2.5 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <span className="font-black text-sm text-slate-900">
                        {calcOrderTotals(ord).afterVat.toLocaleString("vi-VN")} đ
                      </span>
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => handleToggleSelectRow(ord.id)}
                        className="w-4 h-4 rounded text-blue-600 cursor-pointer"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="text-xs font-extrabold text-slate-900 uppercase tracking-wide">
                      {ord.customerName}
                    </div>
                    <div className="text-xs font-bold text-slate-700 mt-0.5">
                      {ord.locationName}
                    </div>
                    {ord.locationAddress && (
                      <div className="text-[11px] text-slate-500">
                        {ord.locationAddress}
                      </div>
                    )}
                  </div>

                  <div className="text-[11px] text-slate-500 leading-relaxed">
                    {ord.items
                      .map(
                        (it) =>
                          `${it.name} x${it.quantity}${it.returnedQty ? ` (Trả ${it.returnedQty})` : ""} ${it.unit}`,
                      )
                      .join(" · ")}
                  </div>

                  <div
                    className="flex items-center justify-end gap-1.5 pt-1 border-t border-slate-100/80"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => setDeletingOrder(ord)}
                      className="h-8 w-8 flex items-center justify-center rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                      title="Xóa phiếu"
                    >
                      <DeleteOutlined className="text-sm" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        navigate(`/orders/edit/${ord.id}`, {
                          state: { order: ord, from: "list" },
                        })
                      }
                      className="h-8 w-8 flex items-center justify-center rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition cursor-pointer"
                      title="Sửa phiếu"
                    >
                      <EditOutlined className="text-sm" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopyOrderTomorrow(ord)}
                      className="h-8 w-8 flex items-center justify-center rounded-lg text-slate-500 hover:text-purple-600 hover:bg-purple-50 transition cursor-pointer"
                      title="Sao chép đơn"
                    >
                      <CopyOutlined className="text-sm" />
                    </button>
                    {!isPXK && (
                      <button
                        type="button"
                        onClick={() => handleRequestCreatePXK(ord)}
                        className="h-8 w-8 flex items-center justify-center rounded-lg text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 transition cursor-pointer"
                        title="Tạo Phiếu xuất kho PXK"
                      >
                        <FileDoneOutlined className="text-sm" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleOpenSlip(ord, false)}
                      className="h-8 w-8 flex items-center justify-center rounded-lg text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 transition cursor-pointer"
                      title="Xem trước phiếu"
                    >
                      <EyeOutlined className="text-sm" />
                    </button>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="px-4 py-12 text-center text-xs text-slate-400">
              Không tìm thấy phiếu nào phù hợp với bộ lọc
            </div>
          )}
        </div>

        {/* DESKTOP TABLE VIEW (md+) */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-[#0f172a] text-white font-bold uppercase tracking-wider">
              <tr>
                <th className="px-3 py-3.5 w-44 text-center">THAO TÁC</th>
                <th className="px-4 py-3.5 w-36">MÃ</th>
                <th className="px-3 py-3.5 w-24">NGÀY</th>
                <th className="px-4 py-3.5 min-w-[200px]">KHÁCH HÀNG</th>
                <th className="px-4 py-3.5 min-w-[220px]">ĐỊA ĐIỂM</th>
                <th className="px-4 py-3.5 w-32 text-right">TỔNG</th>
                <th className="px-3 py-3.5 w-12 text-center">
                  <input
                    type="checkbox"
                    checked={
                      filteredOrders.length > 0 &&
                      selectedOrderIds.length === filteredOrders.length
                    }
                    onChange={(e) => handleSelectAll(e.target.checked)}
                    className="w-4 h-4 rounded text-blue-600 cursor-pointer"
                  />
                </th>
              </tr>
            </thead>
            <tbody className="text-slate-800">
              {paginatedOrders.length > 0 ? (
                paginatedOrders.map((ord) => {
                  const isChecked = selectedOrderIds.includes(ord.id);
                  const isPXK =
                    ord.kind === "pxk" || ord.code.startsWith("PXK");
                  const isHovered = hoveredOrderId === ord.id;

                  return (
                    <React.Fragment key={ord.id}>
                      {/* DÒNG 1: THÔNG TIN CHÍNH (Bấm vào ngoài các nút để in phiếu ngay cho nhanh) */}
                      <tr
                        onClick={() => handleOpenSlip(ord, true)}
                        onMouseEnter={() => setHoveredOrderId(ord.id)}
                        onMouseLeave={() => setHoveredOrderId(null)}
                        className={`transition-colors duration-150 cursor-pointer ${
                          isChecked
                            ? isPXK
                              ? "bg-[#d1fae5] border-l-4 border-l-emerald-600"
                              : "bg-blue-50/80 border-l-4 border-l-blue-600"
                            : isPXK
                              ? `${isHovered ? "bg-[#d1fae5]" : "bg-[#ecfdf5]"} border-l-4 border-l-emerald-500`
                              : `${isHovered ? "bg-slate-50" : "bg-white"}`
                        }`}
                        title="Bấm vào để in phiếu ngay"
                      >
                        {/* Cột 1: Thao tác (chặn click lan truyền ra tr) */}
                        <td
                          rowSpan={2}
                          onClick={(e) => e.stopPropagation()}
                          className="px-2 py-3 align-middle text-center w-44 border-b border-slate-100 cursor-default"
                        >
                          <div className="flex items-center gap-2 justify-center">
                            {/* 1. NÚT XÓA */}
                            <button
                              type="button"
                              onClick={() => setDeletingOrder(ord)}
                              className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                              title="Xóa phiếu (có popup xác nhận)"
                            >
                              <DeleteOutlined className="text-sm" />
                            </button>

                            {/* 2. NÚT SỬA (chuyển vào giao diện trang Tạo/Sửa đơn hàng) */}
                            <button
                              type="button"
                              onClick={() =>
                                navigate(`/orders/edit/${ord.id}`, {
                                  state: { order: ord, from: "list" },
                                })
                              }
                              className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition cursor-pointer"
                              title="Sửa phiếu (Vào giao diện tạo đơn hàng)"
                            >
                              <EditOutlined className="text-sm" />
                            </button>

                            {/* 3. NÚT COPY */}
                            <button
                              type="button"
                              onClick={() => handleCopyOrderTomorrow(ord)}
                              className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-purple-600 hover:bg-purple-50 transition cursor-pointer"
                              title="Sao chép đơn sang trang tạo phiếu"
                            >
                              <CopyOutlined className="text-sm" />
                            </button>

                            {/* 4. NÚT TẠO PXK (CHỈ HIỂN THỊ CHO ĐƠN PGH) */}
                            {!isPXK ? (
                              <button
                                type="button"
                                onClick={() => handleRequestCreatePXK(ord)}
                                className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 transition cursor-pointer"
                                title="Tạo Phiếu xuất kho PXK"
                              >
                                <FileDoneOutlined className="text-sm" />
                              </button>
                            ) : null}

                            {/* 5. NÚT XEM ĐƠN (CHỈ XEM KHÔNG TỰ ĐỘNG IN) */}
                            <button
                              type="button"
                              onClick={() => handleOpenSlip(ord, false)}
                              className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 transition cursor-pointer"
                              title={
                                isPXK
                                  ? "Xem trước phiếu xuất kho"
                                  : "Xem trước phiếu giao hàng"
                              }
                            >
                              <EyeOutlined className="text-sm" />
                            </button>
                          </div>
                        </td>

                        {/* Cột 2: Mã PGH / PXK */}
                        <td className="px-4 pt-3 pb-1 align-top whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`font-black tracking-wide text-sm ${
                                isPXK
                                  ? "text-emerald-700 font-mono"
                                  : "text-slate-900"
                              }`}
                            >
                              {ord.code}
                            </span>

                            {ord.hasTagE && !isPXK && (
                              <span className="px-1.5 py-0.2 rounded bg-rose-100 text-rose-700 text-[10px] font-black border border-rose-200">
                                E
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Cột 3: Ngày */}
                        <td className="px-3 pt-3 pb-1 align-top font-semibold text-slate-700 whitespace-nowrap text-xs">
                          {formatDisplayDate(ord.dateStr)}
                        </td>

                        {/* Cột 4: Khách hàng (CHỮ TO LÊN) */}
                        <td className="px-4 pt-3 pb-1 align-top">
                          <div className="text-sm font-extrabold text-slate-900 uppercase tracking-wide">
                            {ord.customerName}
                          </div>
                        </td>

                        {/* Cột 5: Địa điểm (CHỮ TO LÊN) */}
                        <td className="px-4 pt-3 pb-1 align-top">
                          <div className="text-sm font-bold text-slate-900">
                            {ord.locationName}
                          </div>
                          {ord.locationAddress && (
                            <div className="text-[11px] text-slate-500 font-normal mt-0.5">
                              {ord.locationAddress}
                            </div>
                          )}
                        </td>

                        {/* Cột 6: Tổng tiền */}
                        <td className="px-4 pt-3 pb-1 align-top text-right font-black text-sm text-slate-900 whitespace-nowrap">
                          {calcOrderTotals(ord).afterVat.toLocaleString("vi-VN")}
                        </td>

                        {/* Cột 7: Checkbox (chặn click lan truyền ra tr) */}
                        <td
                          rowSpan={2}
                          onClick={(e) => e.stopPropagation()}
                          className="px-3 py-3 align-middle text-center border-b border-slate-100 cursor-default"
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => handleToggleSelectRow(ord.id)}
                            className="w-4 h-4 rounded text-blue-600 cursor-pointer"
                          />
                        </td>
                      </tr>

                      {/* DÒNG 2: SẢN PHẨM (Bấm vào cũng in phiếu ngay cho nhanh) */}
                      <tr
                        onClick={() => handleOpenSlip(ord, true)}
                        onMouseEnter={() => setHoveredOrderId(ord.id)}
                        onMouseLeave={() => setHoveredOrderId(null)}
                        className={`transition-colors duration-150 border-b border-slate-100 cursor-pointer ${
                          isChecked
                            ? isPXK
                              ? "bg-[#d1fae5] border-l-4 border-l-emerald-600"
                              : "bg-blue-50/80 border-l-4 border-l-blue-600"
                            : isPXK
                              ? `${isHovered ? "bg-[#d1fae5]" : "bg-[#ecfdf5]"} border-l-4 border-l-emerald-500`
                              : `${isHovered ? "bg-slate-50" : "bg-white"}`
                        }`}
                        title="Bấm vào để in phiếu ngay"
                      >
                        <td
                          colSpan={5}
                          className="px-4 pb-3 pt-0 text-[11px] text-slate-500 font-normal leading-relaxed border-b border-slate-100"
                        >
                          {ord.items
                            .map(
                              (it) =>
                                `${it.name} x${it.quantity}${it.returnedQty ? ` (Trả ${it.returnedQty})` : ""} ${it.unit}`,
                            )
                            .join(" · ")}
                        </td>
                      </tr>
                    </React.Fragment>
                  );
                })
              ) : (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-12 text-center text-slate-400"
                  >
                    Không tìm thấy phiếu nào phù hợp với bộ lọc
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* THANH PHÂN TRANG (50, 100, 200) */}
        <div className="bg-slate-50/90 border-t border-slate-200 px-3 sm:px-4 py-3 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 sm:gap-3">
            <span className="text-slate-600 font-medium">
              Hiển thị{" "}
              <strong className="text-slate-900">
                {filteredOrders.length === 0 ? 0 : startIndex + 1}–
                {Math.min(startIndex + pageSize, filteredOrders.length)}
              </strong>{" "}
              trên tổng{" "}
              <strong className="text-slate-900">
                {filteredOrders.length}
              </strong>{" "}
              phiếu
            </span>

            <span className="text-slate-300">|</span>

            <div className="flex items-center gap-1.5">
              <span className="text-slate-500 font-medium">Số dòng:</span>
              <div className="flex items-center bg-white p-0.5 rounded-lg border border-slate-200 shadow-2xs">
                {([50, 100, 200] as const).map((size) => (
                  <button
                    key={size}
                    type="button"
                    onClick={() => {
                      setPageSize(size);
                      setCurrentPage(1);
                    }}
                    className={`px-2.5 py-1 rounded-md font-bold transition cursor-pointer ${
                      pageSize === size
                        ? "bg-slate-900 text-white shadow-2xs"
                        : "text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    {size}
                  </button>
                ))}
              </div>
              <span className="text-slate-400">/ trang</span>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safeCurrentPage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 font-bold hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer shadow-2xs"
            >
              Trước
            </button>

            {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
              <button
                key={page}
                type="button"
                onClick={() => setCurrentPage(page)}
                className={`w-8 h-8 rounded-lg font-bold transition cursor-pointer flex items-center justify-center ${
                  safeCurrentPage === page
                    ? "bg-slate-900 text-white shadow-xs"
                    : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
                }`}
              >
                {page}
              </button>
            ))}

            <button
              type="button"
              disabled={safeCurrentPage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 font-bold hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer shadow-2xs"
            >
              Sau
            </button>
          </div>
        </div>
      </div>

      {/* POPUP 1: XÁC NHẬN XÓA ĐƠN HÀNG */}
      {deletingOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-slate-200 text-center space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-100 text-rose-600 text-xl font-bold">
              <ExclamationCircleOutlined />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Xác nhận xóa phiếu {deletingOrder.code}?
              </h3>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                Bạn có chắc chắn muốn xóa phiếu của khách hàng{" "}
                <strong>{deletingOrder.customerName}</strong> (
                {deletingOrder.locationName})? Thao tác này sẽ loại bỏ phiếu
                khỏi danh sách.
              </p>
            </div>
            <div className="pt-2 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setDeletingOrder(null)}
                className="px-4 py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition cursor-pointer"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl shadow-xs transition cursor-pointer"
              >
                Xác nhận xóa
              </button>
            </div>
          </div>
        </div>
      )}

      {/* POPUP XÁC NHẬN TẠO THÊM PXK NẾU ĐÃ CÓ PXK */}
      {confirmingPXK && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-slate-200 text-center space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-600 text-xl font-bold">
              <ExclamationCircleOutlined />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Phiếu đã có Phiếu xuất kho
              </h3>
              <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                Phiếu giao hàng <strong>{confirmingPXK.order.code}</strong> đã
                có{" "}
                <strong className="text-emerald-700">
                  {confirmingPXK.existingCodes}
                </strong>{" "}
                được tạo trước đó.
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Bạn có chắc chắn muốn tạo thêm một Phiếu xuất kho nữa cho phiếu
                này không?
              </p>
            </div>
            <div className="pt-2 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setConfirmingPXK(null)}
                className="px-4 py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition cursor-pointer"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = confirmingPXK.order;
                  setConfirmingPXK(null);
                  executeCreatePXK(target);
                }}
                className="px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-xs transition cursor-pointer flex items-center gap-1.5"
              >
                <FileDoneOutlined />
                <span>Tạo thêm PXK</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* POPUP 3: XEM ĐƠN BẾP (LƯỢNG HÀNG TỔNG BẾP CẦN SẢN XUẤT - GIAO DIỆN BẢNG FULL + IN A4) */}
      <KitchenReportModal
        isOpen={isKitchenModalOpen}
        onClose={() => setIsKitchenModalOpen(false)}
        items={kitchenSummary}
        title="TỔNG HỢP SỐ LƯỢNG THỰC TẾ ĐI GIAO (TỔNG ĐƠN HÀNG)"
        subtitle="Tổng số lượng hàng hóa thực tế cần chuẩn bị đi giao từ các phiếu giao hàng đã duyệt (đã trừ hàng trả)"
        reportDate={getTodayDateStr()}
        deliveryDate={`Hôm nay (${getTodayDateStr()})`}
        totalOrdersCount={
          filteredOrders.filter(
            (o) => o.kind !== "pxk" && !o.code.startsWith("PXK"),
          ).length
        }
      />

      {/* THANH THAO TÁC HÀNG LOẠT KHI TÍCH CHỌN ĐƠN HÀNG (FLOATING ACTION BAR - GÓC PHẢI 1 DÒNG NHỎ) */}
      {selectedOrderIds.length > 0 && (
        <div className="fixed bottom-5 right-6 z-40 bg-slate-900/95 backdrop-blur-md text-white px-3.5 py-2 rounded-xl shadow-2xl flex items-center gap-2.5 border border-slate-700/80 animate-in fade-in slide-in-from-bottom-3 duration-200 whitespace-nowrap flex-nowrap">
          <div className="flex items-center gap-1.5 border-r border-slate-700/80 pr-2.5 text-xs">
            <span className="text-slate-300">Đã chọn:</span>
            <span className="font-bold text-amber-400 bg-amber-400/20 px-1.5 py-0.5 rounded text-xs">
              {selectedOrderIds.length} đơn
            </span>
            <span className="text-slate-600">|</span>
            <span className="text-slate-300">Tổng:</span>
            <span className="font-bold text-emerald-400 text-xs">
              {selectedOrdersTotalAmount.toLocaleString("vi-VN")} đ
            </span>
          </div>

          <div className="flex items-center gap-1.5 flex-nowrap">
            {/* 1. XEM TỔNG ĐƠN ĐÃ CHỌN (ĐƠN BẾP) */}
            <button
              type="button"
              onClick={handleOpenSelectedKitchenSummary}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer border border-slate-600 shadow-2xs"
              title="Xem tổng hợp sản phẩm của các đơn đã chọn"
            >
              <ShoppingOutlined className="text-amber-400 text-xs" />
              <span>Xem tổng đơn</span>
            </button>

            {/* 2. TẠO PHIẾU XUẤT KHO */}
            <button
              type="button"
              onClick={handleBulkCreatePXK}
              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer shadow-xs"
              title="Tạo phiếu xuất kho cho các đơn giao hàng đã chọn"
            >
              <FileDoneOutlined className="text-xs" />
              <span>Tạo PXK</span>
            </button>

            {/* 3. IN CÁC ĐƠN ĐÃ CHỌN */}
            <button
              type="button"
              onClick={handlePrintSelectedOrders}
              className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer shadow-xs"
              title="In tất cả các phiếu giao hàng đã chọn"
            >
              <PrinterOutlined className="text-xs" />
              <span>In đã chọn</span>
            </button>

            {/* 4. NÚT ĐÓNG / BỎ CHỌN */}
            <button
              type="button"
              onClick={() => setSelectedOrderIds([])}
              className="w-6 h-6 flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer text-xs font-bold"
              title="Bỏ chọn tất cả"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* POPUP 4: XEM & IN CHI TIẾT PHIẾU GIAO HÀNG (FULL MÀN HÌNH CHUẨN) */}
      <DeliverySlipModal
        isOpen={!!viewingSlipData || !!viewingBatchSlipData}
        onClose={() => {
          setViewingSlipData(null);
          setViewingBatchSlipData(null);
          setAutoPrintSlip(false);
        }}
        order={viewingSlipData}
        batchOrders={viewingBatchSlipData || undefined}
        autoPrint={autoPrintSlip}
      />
    </div>
  );
};
