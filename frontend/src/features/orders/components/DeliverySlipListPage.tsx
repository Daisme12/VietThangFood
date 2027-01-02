import React, { useState, useMemo, useRef } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { commonSelectSx, commonMenuProps } from "../../../styles/commonUiTheme";
import { useMasterFilterOptions } from "../../../components/ui/SearchableFilterSelect";
import {
  FireOutlined,
  AppstoreOutlined,
  CheckCircleOutlined,
  PlusCircleOutlined,
  ThunderboltOutlined,
} from "@ant-design/icons";
import { DeliverySlipModal, DeliverySlipData } from "./DeliverySlipModal";
import { KitchenReportModal } from "./KitchenReportModal";
import { DeliveryBoardModal } from "./DeliveryBoardModal";
import { SlipPhotoViewerModal } from "./list/SlipPhotoViewerModal";
import { ClonePghModal } from "./list/ClonePghModal";
import { OrderConfirmModals } from "./list/OrderConfirmModals";
import { FloatingBulkActionBar } from "./list/FloatingBulkActionBar";
import { OrderToolbarHeader } from "./list/OrderToolbarHeader";
import { OrderFilterBar } from "./list/OrderFilterBar";
import { OrderListMobile } from "./list/OrderListMobile";
import { OrderTableDesktop } from "./list/OrderTableDesktop";
import { isoToDisplayDate, toIsoDateLocal } from "./list/orderListHelpers";
import {
  getSystemToday,
  getTodayDateStr,
  getTomorrowDateStr,
  parseOrderDate,
  formatDisplayDate,
} from "../../../lib/formatters";
import { showNotify } from "../../../lib/notify";
import { httpRequest } from "../../../lib/httpClient";
import { UNASSIGNED_SALES_PERSON_VALUE } from "../../../lib/salesPeopleStore";
import {
  getUnifiedOrdersList,
  markOrderDeleted,
  getSharedDateFilter,
  saveSharedDateFilter,
  getEffectiveOrdersForProduction,
  arrangeOrdersWithPXKUnderPGH,
  buildPxkCodeLookup,
  getPghDeliveryState,
  syncOrdersFromBackend,
  calcOrderTotals,
  KITCHEN_PRODUCTION_EVENT,
  ProductionSourceOrder,
  SharedApprovedOrderItem,
  SharedApprovedOrderRecord,
} from "../../../lib/kitchenProductionStore";
import { DateRangePickerValue } from "../../../components/ui/DateRangePicker";
import { useOperationalOptions } from "../../../components/ui/OperationalFilterBar";
import {
  MASTER_KEYS,
  MasterLocation,
  MasterRegion,
  useMasterList,
} from "../../../lib/masterDataStore";

export type ApprovedOrderItem = SharedApprovedOrderItem;
export type ApprovedOrderRecord = SharedApprovedOrderRecord;

export const DeliverySlipListPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const {
    customers: DEFAULT_CUSTOMERS,
    locations: DEFAULT_LOCATIONS,
  } = useOperationalOptions();
  const { list: masterRegions } = useMasterList<MasterRegion>(
    MASTER_KEYS.regions,
  );
  const { list: masterLocations } = useMasterList<MasterLocation>(
    MASTER_KEYS.locations,
  );
  const activeRegions = useMemo(
    () => masterRegions.filter((r) => r.active !== false),
    [masterRegions],
  );
  const locationRegionMap = useMemo(() => {
    const map = new Map<string, string>();
    masterLocations.forEach((loc) => {
      if (loc.name && loc.regionId !== undefined && loc.regionId !== null && String(loc.regionId).trim() !== "") {
        map.set(loc.name.trim().toLowerCase(), String(loc.regionId));
      }
    });
    return map;
  }, [masterLocations]);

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
          filterSalesPerson: string;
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
  const [onlyUndelivered, setOnlyUndelivered] = useState<boolean>(false);
  const [togglingDeliveryOrderId, setTogglingDeliveryOrderId] = useState<
    string | null
  >(null);
  const [filterRegion, setFilterRegion] = useState<string>(
    () => initialSavedFilter.filterRegion ?? "",
  );
  const [filterCustomer, setFilterCustomer] = useState<string>(
    () => initialSavedFilter.filterCustomer ?? "",
  );
  const [filterLocation, setFilterLocation] = useState<string>(
    () => initialSavedFilter.filterLocation ?? "",
  );
  const [filterSalesPerson, setFilterSalesPerson] = useState<string>(
    () => initialSavedFilter.filterSalesPerson ?? "",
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
          filterSalesPerson,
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
    activeRegions,
    locationRegionMap,
    filterCustomer,
    filterLocation,
    filterSalesPerson,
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
  const [slipInitialLayout, setSlipInitialLayout] = useState<'A4' | 'A4_2UP' | 'A5' | undefined>(undefined);
  const [viewingSlipImage, setViewingSlipImage] = useState<{
    code: string;
    locationName: string;
    url: string;
  } | null>(null);
  const [slipImageLoading, setSlipImageLoading] = useState(false);
  const [slipImageError, setSlipImageError] = useState(false);
  const [slipImageDownloading, setSlipImageDownloading] = useState(false);
  const [uploadingSlipOrderId, setUploadingSlipOrderId] = useState<string | null>(null);
  const slipUploadInputRef = useRef<HTMLInputElement | null>(null);
  const slipUploadTargetRef = useRef<ApprovedOrderRecord | null>(null);

  const handleOpenSlipImage = (ord: ApprovedOrderRecord) => {
    if (!ord.slipImageUrl) return;
    setSlipImageLoading(true);
    setSlipImageError(false);
    setViewingSlipImage({
      code: ord.code,
      locationName: ord.locationName || ord.customerName || '',
      url: ord.slipImageUrl,
    });
  };

  const handleTriggerSlipUpload = (ord: ApprovedOrderRecord) => {
    if (uploadingSlipOrderId) return;
    slipUploadTargetRef.current = ord;
    if (slipUploadInputRef.current) {
      slipUploadInputRef.current.value = '';
      slipUploadInputRef.current.click();
    }
  };

  const compressImageFileToBase64 = (
    file: File,
  ): Promise<{ base64: string; mimeType: string }> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Không đọc được file ảnh'));
      reader.onload = () => {
        const dataUrl = String(reader.result || '');
        const img = new Image();
        img.onerror = () => {
          const commaIdx = dataUrl.indexOf(',');
          resolve({
            base64: commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl,
            mimeType: file.type || 'image/jpeg',
          });
        };
        img.onload = () => {
          const maxSide = 2000;
          const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            const commaIdx = dataUrl.indexOf(',');
            resolve({
              base64: commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl,
              mimeType: file.type || 'image/jpeg',
            });
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          const outUrl = canvas.toDataURL('image/jpeg', 0.92);
          const commaIdx = outUrl.indexOf(',');
          resolve({
            base64: commaIdx >= 0 ? outUrl.slice(commaIdx + 1) : outUrl,
            mimeType: 'image/jpeg',
          });
        };
        img.src = dataUrl;
      };
      reader.readAsDataURL(file);
    });

  const handleSlipFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetOrd = slipUploadTargetRef.current;
    e.target.value = '';
    if (!file || !targetOrd) return;

    const numericId = Number(targetOrd.id);
    if (!Number.isFinite(numericId) || numericId <= 0) {
      showNotify('warning', 'Phiếu này chưa đồng bộ MySQL nên chưa thể tải ảnh lên Cloudinary.');
      return;
    }

    setUploadingSlipOrderId(targetOrd.id);
    try {
      const { base64, mimeType } = await compressImageFileToBase64(file);
      const res = await httpRequest<{ id: string; code: string; slipImageUrl: string }>(
        `/orders/${numericId}/slip-image`,
        {
          method: 'POST',
          body: JSON.stringify({ imageBase64: base64, mimeType }),
        },
      );
      setOrders((prev) =>
        prev.map((o) =>
          o.id === targetOrd.id ? { ...o, slipImageUrl: res.slipImageUrl } : o,
        ),
      );
      void syncOrdersFromBackend().then(() => {
        setOrders(getUnifiedOrdersList());
      });
      showNotify('success', `Đã tải ảnh phiếu #${targetOrd.code} lên Cloudinary!`);
    } catch (err: any) {
      showNotify('error', err?.message || 'Lỗi khi tải ảnh phiếu lên Cloudinary.');
    } finally {
      setUploadingSlipOrderId(null);
      slipUploadTargetRef.current = null;
    }
  };

  const handleDownloadSlipImage = async () => {
    if (!viewingSlipImage || slipImageDownloading) return;
    const safeCode = (viewingSlipImage.code || 'PXK').replace(/[^a-zA-Z0-9_-]/g, '');
    const extMatch = viewingSlipImage.url.match(/\.([a-z0-9]{2,5})(?:[?#]|$)/i);
    const ext = extMatch?.[1]?.toLowerCase() || 'webp';
    const fileName = `AnhPhieu-${safeCode}.${ext}`;
    try {
      setSlipImageDownloading(true);
      const res = await fetch(viewingSlipImage.url);
      if (!res.ok) throw new Error('Fetch failed');
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(objUrl);
    } catch {
      // Fallback dùng Cloudinary fl_attachment để ép tải trực tiếp
      const downloadUrl = viewingSlipImage.url.includes('/image/upload/')
        ? viewingSlipImage.url.replace('/image/upload/', '/image/upload/fl_attachment/')
        : viewingSlipImage.url;
      window.open(downloadUrl, '_blank', 'noopener,noreferrer');
    } finally {
      setSlipImageDownloading(false);
    }
  };

  // Modal xem đơn bếp (Tổng lượng hàng cần sản xuất)
  const [isKitchenModalOpen, setIsKitchenModalOpen] = useState(false);
  const [isDeliveryBoardOpen, setIsDeliveryBoardOpen] = useState(false);
  const [isBulkDeleteConfirmOpen, setIsBulkDeleteConfirmOpen] = useState(false);
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);
  const [isRolloverModalOpen, setIsRolloverModalOpen] = useState(false);
  const [isRollingOver, setIsRollingOver] = useState(false);
  const [rolloverSourceIso, setRolloverSourceIso] = useState<string>(() =>
    toIsoDateLocal(getSystemToday()),
  );
  const [rolloverTargetIso, setRolloverTargetIso] = useState<string>(() => {
    const d = getSystemToday();
    d.setDate(d.getDate() + 1);
    return toIsoDateLocal(d);
  });
  // Lưu số lượng chỉnh sửa nhanh trong popup CLONE PGH: { [orderId]: { [itemId]: qty } }
  const [rolloverQtyOverrides, setRolloverQtyOverrides] = useState<
    Record<string, Record<string, number>>
  >({});
  // Danh sách ID PGH bị bỏ tích trong popup CLONE PGH
  const [rolloverExcludedIds, setRolloverExcludedIds] = useState<Record<string, boolean>>({});
  const [kitchenModalOrders, setKitchenModalOrders] = useState<
    ApprovedOrderRecord[] | null
  >(null);
  const [kitchenDeliveryFilter, setKitchenDeliveryFilter] = useState<
    "all" | "approved" | "undelivered"
  >("all");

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

  // Lấy toàn bộ danh mục Khách hàng / Địa điểm / Ship dùng chung từ Master Store
  const orderFilterOptions = useMasterFilterOptions(filterCustomer);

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

  // 1. Thao tác XÓA đơn (có popup xác nhận) - Xoá trực tiếp trên MySQL, lỗi thì báo ngay
  const handleConfirmDelete = async () => {
    if (!deletingOrder) return;
    const target = deletingOrder;
    try {
      await markOrderDeleted(target.id, target.code);
      setOrders((prev) => prev.filter((o) => o.id !== target.id));
      showNotify("success", `Đã xóa phiếu ${target.code} thành công!`);
      setDeletingOrder(null);
    } catch (err: any) {
      showNotify(
        "error",
        `Không xóa được phiếu ${target.code}: ${err?.message || "Lỗi kết nối cơ sở dữ liệu"}`,
      );
    }
  };

  // 1b. Thao tác XÓA (ẨN) NHANH hàng loạt các phiếu đã tích chọn — dùng chung markOrderDeleted (PATCH /orders/:id/hide)
  const handleConfirmBulkDelete = async () => {
    if (isBulkDeleting || selectedOrders.length === 0) return;
    setIsBulkDeleting(true);
    const deletedIds = new Set<string>();
    const failedCodes: string[] = [];

    for (const ord of selectedOrders) {
      try {
        await markOrderDeleted(ord.id, ord.code);
        deletedIds.add(ord.id);
      } catch {
        failedCodes.push(ord.code);
      }
    }

    if (deletedIds.size > 0) {
      setOrders((prev) => prev.filter((o) => !deletedIds.has(o.id)));
      setSelectedOrderIds((prev) => prev.filter((id) => !deletedIds.has(id)));
      showNotify("success", `Đã xóa (ẩn) ${deletedIds.size} phiếu đã chọn thành công!`);
    }
    if (failedCodes.length > 0) {
      showNotify("error", `Không thể xóa ${failedCodes.length} phiếu: ${failedCodes.join(", ")}`);
    }

    setIsBulkDeleting(false);
    setIsBulkDeleteConfirmOpen(false);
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

  // 4. Thao tác TẠO PXK từ phiếu - Lưu trực tiếp lên Backend MySQL, không ghi tạm localStorage
  const executeCreatePXK = async (
    order: ApprovedOrderRecord,
    opts?: { silent?: boolean },
  ): Promise<boolean> => {
    const numericOrderId = Number(order.id);
    if (Number.isNaN(numericOrderId) || numericOrderId <= 0) {
      if (!opts?.silent) {
        showNotify(
          "error",
          `Phiếu ${order.code} chưa tồn tại trên cơ sở dữ liệu, không thể tạo PXK!`,
        );
      }
      return false;
    }

    try {
      const createdPxk = await httpRequest<{ code?: string }>(
        `/orders/${numericOrderId}/create-pxk`,
        {
          method: "POST",
          body: JSON.stringify({}),
        },
      );
      if (!opts?.silent) {
        await syncOrdersFromBackend(true);
        showNotify(
          "success",
          `Đã tạo Phiếu xuất kho ${createdPxk?.code || ""} thành công!`,
        );
      }
      return true;
    } catch (err: any) {
      console.error(
        `[DeliverySlipListPage] Lỗi lưu PXK lên Backend POST /orders/${numericOrderId}/create-pxk:`,
        err,
      );
      if (!opts?.silent) {
        showNotify(
          "error",
          `Không tạo được Phiếu xuất kho: ${err?.message || "Lỗi kết nối cơ sở dữ liệu"}`,
        );
      }
      return false;
    }
  };

  const handleRequestCreatePXK = (order: ApprovedOrderRecord) => {
    const existingPXKs = orders.filter(
      (o) =>
        (o.kind === "pxk" || o.code.startsWith("PXK")) &&
        (o.parentCode === order.code ||
          o.code.startsWith(order.code.replace(/^(PGH|DH)/, "PXK"))),
    );

    if (existingPXKs.length > 0) {
      setConfirmingPXK({
        order,
        existingCodes: existingPXKs.map((p) => p.code).join(", "),
      });
    } else {
      void executeCreatePXK(order);
    }
  };

  const pxkLookup = useMemo(() => buildPxkCodeLookup(orders), [orders]);

  const handleToggleDeliveryApproval = async (ord: ApprovedOrderRecord) => {
    const isPXK = ord.kind === "pxk" || ord.code.startsWith("PXK");
    if (isPXK || togglingDeliveryOrderId === ord.id) return;
    const state = getPghDeliveryState(ord, pxkLookup);
    if (state === "pxk_created") return;

    const numId = Number(ord.id);
    if (!Number.isInteger(numId) || numId <= 0) return;

    const nextApproved = state !== "approved";
    setTogglingDeliveryOrderId(ord.id);
    // Cập nhật giao diện tức thì (optimistic)
    setOrders((prev) =>
      prev.map((o) =>
        o.id === ord.id ? { ...o, isDeliveryApproved: nextApproved } : o,
      ),
    );
    try {
      await httpRequest("/orders/delivery-approval", {
        method: "PATCH",
        body: JSON.stringify({
          orderIds: [numId],
          approved: nextApproved,
        }),
      });
      void syncOrdersFromBackend(true).then(() => {
        setOrders(getUnifiedOrdersList());
      });
      showNotify(
        "success",
        nextApproved
          ? `Đã chuyển #${ord.code} sang Dự kiến giao!`
          : `Đã chuyển #${ord.code} về Chưa giao.`,
      );
    } catch (err: any) {
      setOrders((prev) =>
        prev.map((o) =>
          o.id === ord.id ? { ...o, isDeliveryApproved: !nextApproved } : o,
        ),
      );
      showNotify(
        "error",
        err?.message || `Không thể cập nhật trạng thái giao cho #${ord.code}.`,
      );
    } finally {
      setTogglingDeliveryOrderId(null);
    }
  };

  // Lọc danh sách theo các tiêu chí cơ sở (chưa áp dụng nút lọc "Chưa giao")
  const baseFilteredOrders = useMemo(() => {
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

      // 3. Lọc theo Khu vực (ưu tiên khớp chính xác regionId của Điểm giao hàng trong MySQL)
      if (filterRegion) {
        const regionObj = activeRegions.find(
          (r) =>
            String(r.id) === String(filterRegion) ||
            r.code === filterRegion ||
            r.name === filterRegion,
        );
        if (regionObj) {
          const ordLocRegionId = locationRegionMap.get(
            (o.locationName || "").trim().toLowerCase(),
          );
          if (ordLocRegionId !== undefined) {
            if (ordLocRegionId !== String(regionObj.id)) {
              return false;
            }
          } else {
            // Fallback cho đơn cũ chưa có điểm giao trong danh mục
            const haystack = `${o.locationName} ${o.locationAddress}`.toLowerCase();
            const rawTokens = `${regionObj.name},${regionObj.description || ""}`
              .split(/[,;\-/&]+/)
              .map((t) => t.replace(/^khu vực\s+/i, "").trim().toLowerCase())
              .filter((t) => t.length >= 2 && t !== "các tỉnh" && t !== "vùng lân cận");
            const tokens = Array.from(new Set(rawTokens));
            if (tokens.length > 0 && !tokens.some((tok) => haystack.includes(tok))) {
              return false;
            }
          }
        }
      }

      // 4. Lọc theo Khách hàng (khớp chính xác để "Tập đoàn Aladdin" không dính "Tập đoàn Aladdin Chi nhánh Hồ Chí Minh")
      if (filterCustomer) {
        const foundCust = DEFAULT_CUSTOMERS.find(
          (c) => c.id === filterCustomer || c.name === filterCustomer,
        );
        const targetCustName = (foundCust?.name || filterCustomer).trim().toLowerCase();
        if ((o.customerName || "").trim().toLowerCase() !== targetCustName) {
          return false;
        }
      }

      // 5. Lọc theo Địa điểm (khớp chính xác để "Tianlong 1" không dính "Tianlong 11")
      if (filterLocation) {
        const foundLoc = DEFAULT_LOCATIONS.find(
          (l) => l.id === filterLocation || l.name === filterLocation,
        );
        const targetLocName = (foundLoc?.name || filterLocation).trim().toLowerCase();
        if ((o.locationName || "").trim().toLowerCase() !== targetLocName) {
          return false;
        }
      }

      // 6. Lọc theo Người phụ trách (lấy từ điểm giao hàng hoặc bản ghi đơn hàng)
      if (filterSalesPerson) {
        const ordSp = (
          o.salesPerson ||
          orderFilterOptions.locationSalesPersonMap.get(
            (o.locationName || "").trim().toLowerCase(),
          ) ||
          ""
        ).trim();
        if (filterSalesPerson === UNASSIGNED_SALES_PERSON_VALUE) {
          if (ordSp) return false;
        } else if (ordSp.toLowerCase() !== filterSalesPerson.trim().toLowerCase()) {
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
    activeRegions,
    locationRegionMap,
    filterCustomer,
    filterLocation,
    filterSalesPerson,
    orderFilterOptions.locationSalesPersonMap,
    searchKeyword,
  ]);

  const undeliveredPghCount = useMemo(
    () =>
      baseFilteredOrders.filter((o) => {
        const isPXK = o.kind === "pxk" || o.code.startsWith("PXK");
        return !isPXK && getPghDeliveryState(o, pxkLookup) === "pending";
      }).length,
    [baseFilteredOrders, pxkLookup],
  );

  // Lọc dữ liệu cuối cùng (thêm chế độ chỉ hiện đơn PGH chưa giao nếu đang bật)
  const filteredOrders = useMemo(() => {
    if (!onlyUndelivered) return baseFilteredOrders;
    return baseFilteredOrders.filter((o) => {
      const isPXK = o.kind === "pxk" || o.code.startsWith("PXK");
      return !isPXK && getPghDeliveryState(o, pxkLookup) === "pending";
    });
  }, [baseFilteredOrders, onlyUndelivered, pxkLookup]);

  // Reset trang về 1 khi thay đổi bộ lọc
  React.useEffect(() => {
    setCurrentPage(1);
  }, [
    filterType,
    onlyUndelivered,
    dateRange,
    filterRegion,
    activeRegions,
    locationRegionMap,
    filterCustomer,
    filterLocation,
    filterSalesPerson,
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

  // Danh sách PGH chưa có PXK của ngày nguồn đang chọn trong popup CLONE PGH
  const rolloverUnfulfilledPghs = useMemo(() => {
    const sourceDisplay = isoToDisplayDate(rolloverSourceIso);
    const normCode = (c?: string | null) =>
      (c || "").trim().toUpperCase().replace(/^(?:PXK|PGH)[-_]?/, "");

    const pxkCodes = new Set<string>();
    const pxkNormCodes = new Set<string>();
    const pxkParentCodes = new Set<string>();
    const orphanSameDayLocationNames = new Set<string>();

    const sourcePghNormCodes = new Set<string>();
    orders.forEach((o) => {
      const isPXK = o.kind === "pxk" || o.code.trim().toUpperCase().startsWith("PXK");
      if (!isPXK && o.dateStr === sourceDisplay) {
        const nc = normCode(o.code);
        if (nc) sourcePghNormCodes.add(nc);
      }
    });

    orders.forEach((o) => {
      const isPXK = o.kind === "pxk" || o.code.trim().toUpperCase().startsWith("PXK");
      if (isPXK) {
        pxkCodes.add(o.code.trim().toUpperCase());
        const nc = normCode(o.code);
        if (nc) pxkNormCodes.add(nc);
        if (o.parentCode) {
          pxkParentCodes.add(o.parentCode.trim().toUpperCase());
          const pnc = normCode(o.parentCode);
          if (pnc) pxkNormCodes.add(pnc);
        }
        if (
          o.dateStr === sourceDisplay &&
          !o.parentCode &&
          !sourcePghNormCodes.has(nc) &&
          o.locationName
        ) {
          orphanSameDayLocationNames.add(o.locationName.trim().toUpperCase());
        }
      }
    });

    return orders.filter((o) => {
      const isPXK = o.kind === "pxk" || o.code.trim().toUpperCase().startsWith("PXK");
      if (isPXK) return false;
      if (o.dateStr !== sourceDisplay) return false;
      const upperCode = o.code.trim().toUpperCase();
      const nc = normCode(o.code);
      if (pxkCodes.has(upperCode) || pxkParentCodes.has(upperCode)) return false;
      if (nc && pxkNormCodes.has(nc)) return false;
      if (
        o.locationName &&
        orphanSameDayLocationNames.has(o.locationName.trim().toUpperCase())
      ) {
        return false;
      }
      return true;
    });
  }, [orders, rolloverSourceIso]);

  const selectedRolloverPghs = useMemo(
    () => rolloverUnfulfilledPghs.filter((o) => !rolloverExcludedIds[o.id]),
    [rolloverUnfulfilledPghs, rolloverExcludedIds],
  );

  const handleOpenRolloverModal = () => {
    const baseDate = dateRange.from ? new Date(dateRange.from) : getSystemToday();
    const nextDate = new Date(baseDate);
    nextDate.setDate(nextDate.getDate() + 1);
    setRolloverSourceIso(toIsoDateLocal(baseDate));
    setRolloverTargetIso(toIsoDateLocal(nextDate));
    setRolloverQtyOverrides({});
    setRolloverExcludedIds({});
    setIsRolloverModalOpen(true);
    // Đồng bộ lại ngay với MySQL để đảm bảo PXK vừa tạo từ Telegram/tab khác không bị clone nhầm
    void syncOrdersFromBackend().then(() => {
      setOrders(getUnifiedOrdersList());
    });
  };

  const getRolloverItemQty = (orderId: string, itemId: string, fallbackQty: number) => {
    const ov = rolloverQtyOverrides[orderId]?.[itemId];
    return ov !== undefined ? ov : fallbackQty;
  };

  const handleChangeRolloverItemQty = (
    orderId: string,
    itemId: string,
    rawValue: string,
  ) => {
    const parsed = Math.max(0, Number(rawValue.replace(",", ".")) || 0);
    setRolloverQtyOverrides((prev) => ({
      ...prev,
      [orderId]: {
        ...(prev[orderId] || {}),
        [itemId]: parsed,
      },
    }));
  };

  const handleConfirmRolloverToTomorrow = async () => {
    if (isRollingOver) return;
    if (!rolloverSourceIso || !rolloverTargetIso) {
      showNotify("warning", "Vui lòng chọn đầy đủ ngày chuyển và ngày copy sang!");
      return;
    }
    if (rolloverSourceIso === rolloverTargetIso) {
      showNotify("warning", "Ngày chuyển và ngày copy sang không được trùng nhau!");
      return;
    }
    if (selectedRolloverPghs.length === 0) {
      showNotify("warning", "Vui lòng chọn ít nhất 1 PGH để clone!");
      return;
    }
    try {
      setIsRollingOver(true);
      const res = await httpRequest<{
        sourceDate: string;
        targetDate: string;
        movedCount: number;
      }>("/orders/rollover-unfulfilled", {
        method: "POST",
        body: JSON.stringify({
          sourceDate: rolloverSourceIso,
          targetDate: rolloverTargetIso,
          qtyOverrides: rolloverQtyOverrides,
          orderIds: selectedRolloverPghs.map((o) => o.id),
        }),
      });
      await syncOrdersFromBackend();
      setOrders(getUnifiedOrdersList());
      setIsRolloverModalOpen(false);
      if (res.movedCount > 0) {
        showNotify(
          "success",
          `Đã chuyển ngày ${res.movedCount} PGH từ ${isoToDisplayDate(rolloverSourceIso)} sang ${isoToDisplayDate(rolloverTargetIso)} (giữ nguyên mã đơn)!`,
        );
      } else {
        showNotify(
          "info",
          `Không còn PGH nào của ngày ${isoToDisplayDate(rolloverSourceIso)} chưa có PXK.`,
        );
      }
    } catch (err: any) {
      showNotify(
        "error",
        err?.message || "Không thể clone PGH chưa có PXK sang ngày đã chọn!",
      );
    } finally {
      setIsRollingOver(false);
    }
  };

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

  // Danh sách nguồn cho popup Tổng ĐH bếp + bộ lọc Tất cả / Đã duyệt / Chưa giao
  const {
    kitchenEffectiveOrders,
    kitchenAllPghCount,
    kitchenApprovedPghCount,
    kitchenUndeliveredPghCount,
  } = useMemo(() => {
    const rawList =
      kitchenModalOrders && kitchenModalOrders.length > 0
        ? kitchenModalOrders
        : filteredOrders;
    const baseEffective = getEffectiveOrdersForProduction(rawList);
    const allPghs = rawList.filter(
      (o) => o.kind !== "pxk" && !o.code.startsWith("PXK"),
    );
    const approvedPghs = allPghs.filter(
      (o) => getPghDeliveryState(o, pxkLookup) !== "pending",
    );
    const undeliveredPghs = allPghs.filter(
      (o) => getPghDeliveryState(o, pxkLookup) === "pending",
    );

    const scoped =
      kitchenDeliveryFilter === "approved"
        ? approvedPghs
        : kitchenDeliveryFilter === "undelivered"
          ? undeliveredPghs
          : baseEffective;

    return {
      kitchenEffectiveOrders: scoped,
      kitchenAllPghCount: allPghs.length,
      kitchenApprovedPghCount: approvedPghs.length,
      kitchenUndeliveredPghCount: undeliveredPghs.length,
    };
  }, [kitchenModalOrders, filteredOrders, kitchenDeliveryFilter, pxkLookup]);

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

    const targetList = kitchenEffectiveOrders;

    targetList.forEach((o) => {
      o.items.forEach((it) => {
        const key = it.sku || it.name;
        // Tổng số lượng thực tế cần chuẩn bị đi giao (bao gồm cả chai bù đổi date 1-1)
        const effectiveQty = Math.max(0, Number(it.quantity) || 0);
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
  }, [kitchenEffectiveOrders]);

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
    shipperName: order.shipperName || "",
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
  const handleBulkCreatePXK = async () => {
    const eligiblePGHs = selectedOrders.filter(
      (o) => o.kind !== "pxk" && !o.code.startsWith("PXK"),
    );
    if (eligiblePGHs.length === 0) {
      showNotify("warning", "Các đơn đã chọn đều đã có Phiếu xuất kho (PXK)!");
      return;
    }

    let okCount = 0;
    let failCount = 0;
    for (const pgh of eligiblePGHs) {
      const ok = await executeCreatePXK(pgh, { silent: true });
      if (ok) okCount += 1;
      else failCount += 1;
    }

    if (okCount > 0) {
      await syncOrdersFromBackend(true);
      showNotify(
        "success",
        `Đã tạo ${okCount} Phiếu xuất kho (PXK) thành công!`,
      );
      setSelectedOrderIds([]);
    }
    if (failCount > 0) {
      showNotify(
        "error",
        `Có ${failCount} phiếu không tạo được PXK trên cơ sở dữ liệu!`,
      );
    }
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
    setSlipInitialLayout(undefined);
    if (pghOrders.length === 1) {
      handleOpenSlip(pghOrders[0], true);
    } else {
      setViewingBatchSlipData(pghOrders.map(mapOrderRecordToSlipData));
      setAutoPrintSlip(true);
    }
  };

  // Nút Xuất PDF các đơn đã chọn -> mở trình xem trước mặc định A4 ngang 2 bản/tờ (chọn In hoặc Xuất PDF)
  const handleExportPdfSelectedOrders = () => {
    const pghOrders = selectedOrders.filter(
      (o) => o.kind !== "pxk" && !o.code.startsWith("PXK"),
    );
    if (pghOrders.length === 0) {
      showNotify("warning", "Chỉ hỗ trợ xuất PDF Phiếu giao hàng (PGH)!");
      return;
    }
    setAutoPrintSlip(false);
    setSlipInitialLayout("A4_2UP");
    if (pghOrders.length === 1) {
      setViewingSlipData(mapOrderRecordToSlipData(pghOrders[0]));
    } else {
      setViewingBatchSlipData(pghOrders.map(mapOrderRecordToSlipData));
    }
  };

  // Nút Xuất PDF tất cả đơn đang hiển thị -> mở trình xem trước mặc định A4 ngang 2 bản/tờ (chọn In hoặc Xuất PDF)
  const handleExportPdfAllOrders = () => {
    const pghOrders = filteredOrders.filter(
      (o) => o.kind !== "pxk" && !o.code.startsWith("PXK"),
    );
    if (pghOrders.length === 0) {
      showNotify("warning", "Không tìm thấy Phiếu giao hàng (PGH) nào để xuất PDF!");
      return;
    }
    setAutoPrintSlip(false);
    setSlipInitialLayout("A4_2UP");
    if (pghOrders.length === 1) {
      setViewingSlipData(mapOrderRecordToSlipData(pghOrders[0]));
    } else {
      setViewingBatchSlipData(pghOrders.map(mapOrderRecordToSlipData));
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

        {/* CỤM ĐIỀU HƯỚNG: DANH SÁCH ĐƠN HÀNG - TỔNG BẾP SẢN XUẤT - QUY ĐỔI MẺ - TẠO PHIẾU MỚI */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-slate-200/80 p-1 rounded-xl text-xs border border-slate-300/60 overflow-x-auto whitespace-nowrap">
            <button
              type="button"
              className="h-8 px-3.5 rounded-lg bg-white text-slate-900 text-xs font-bold shadow-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition"
            >
              <CheckCircleOutlined className="text-emerald-600" />
              <span>Danh sách đơn hàng</span>
            </button>

            <button
              type="button"
              onClick={() => navigate("/kitchen/production")}
              className="h-8 px-3.5 rounded-lg text-slate-600 hover:text-slate-900 text-xs font-semibold hover:bg-white/60 transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <FireOutlined className="text-rose-500" />
              <span>Tổng bếp sản xuất</span>
            </button>

            <button
              type="button"
              onClick={() => navigate("/kitchen/batch")}
              className="h-8 px-3.5 rounded-lg text-slate-600 hover:text-slate-900 text-xs font-semibold hover:bg-white/60 transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <AppstoreOutlined className="text-blue-600" />
              <span>Quy đổi Mẻ &amp; Nguyên liệu</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => navigate("/orders/zalo-approval")}
            className="h-11 px-5 rounded-xl bg-[#0068FF] hover:bg-[#0056d6] text-white text-sm font-extrabold transition flex items-center gap-2 cursor-pointer shadow-sm whitespace-nowrap"
          >
            <span>Duyệt Zalo</span>
          </button>

          <button
            type="button"
            onClick={() => navigate("/orders/ai-import")}
            className="h-11 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-extrabold transition flex items-center gap-2 cursor-pointer shadow-sm whitespace-nowrap"
          >
            <ThunderboltOutlined className="text-base" />
            <span>Nhập đơn AI</span>
          </button>

          <button
            type="button"
            onClick={() => navigate("/orders/add")}
            className="h-10 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs whitespace-nowrap"
          >
            <PlusCircleOutlined />
            <span>Tạo phiếu hàng</span>
          </button>
        </div>
      </div>

      {/* THANH ĐIỀU HÀNH & THỐNG KÊ */}
      <OrderToolbarHeader
        totalOrdersCount={totalOrdersCount}
        pghCount={pghCount}
        pxkCount={pxkCount}
        filterType={filterType}
        totalAmountVnd={totalAmountVnd}
        onlyUndelivered={onlyUndelivered}
        undeliveredPghCount={undeliveredPghCount}
        selectedDayTab={selectedDayTab}
        onToggleOnlyUndelivered={() => setOnlyUndelivered((v) => !v)}
        onOpenDeliveryBoard={() => setIsDeliveryBoardOpen(true)}
        onOpenKitchenReport={() => {
          setKitchenModalOrders(null);
          setKitchenDeliveryFilter("all");
          setIsKitchenModalOpen(true);
        }}
        onExportPdfAll={handleExportPdfAllOrders}
        onOpenRolloverModal={handleOpenRolloverModal}
        onToggleDay={handleToggleDay}
      />

      {/* KHỐI BỘ LỌC ĐA NĂNG */}
      <OrderFilterBar
        filterType={filterType}
        onChangeFilterType={setFilterType}
        dateRange={dateRange}
        onChangeDateRange={(val) => {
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
        filterRegion={filterRegion}
        onChangeFilterRegion={setFilterRegion}
        activeRegions={activeRegions}
        filterCustomer={filterCustomer}
        onChangeFilterCustomer={(val) => {
          setFilterCustomer(val);
          setFilterLocation("");
        }}
        filterLocation={filterLocation}
        onChangeFilterLocation={setFilterLocation}
        filterSalesPerson={filterSalesPerson}
        onChangeFilterSalesPerson={setFilterSalesPerson}
        customerOptions={orderFilterOptions.customers}
        locationOptions={orderFilterOptions.locations}
        salesPeopleOptions={orderFilterOptions.salesPeople}
        searchKeyword={searchKeyword}
        onChangeSearchKeyword={setSearchKeyword}
        commonSelectSx={commonSelectSx}
        commonMenuProps={commonMenuProps}
      />

      {/* BẢNG DANH SÁCH ĐƠN HÀNG (MOBILE + DESKTOP) */}
      <div className="rounded-2xl border border-slate-200 overflow-hidden bg-white shadow-2xs">
        <OrderListMobile
          filteredOrdersCount={filteredOrders.length}
          paginatedOrders={paginatedOrders}
          selectedOrderIds={selectedOrderIds}
          pxkLookup={pxkLookup}
          uploadingSlipOrderId={uploadingSlipOrderId}
          togglingDeliveryOrderId={togglingDeliveryOrderId}
          onSelectAll={handleSelectAll}
          onToggleSelectRow={handleToggleSelectRow}
          onToggleDeliveryApproval={(ord) =>
            void handleToggleDeliveryApproval(ord)
          }
          onOpenSlip={handleOpenSlip}
          onDeleteOrder={setDeletingOrder}
          onEditOrder={(ord) =>
            navigate(`/orders/edit/${ord.id}`, {
              state: { order: ord, from: "list" },
            })
          }
          onCopyOrder={handleCopyOrderTomorrow}
          onRequestCreatePXK={handleRequestCreatePXK}
          onOpenSlipImage={handleOpenSlipImage}
          onTriggerSlipUpload={handleTriggerSlipUpload}
        />

        <OrderTableDesktop
          filteredOrdersCount={filteredOrders.length}
          paginatedOrders={paginatedOrders}
          selectedOrderIds={selectedOrderIds}
          hoveredOrderId={hoveredOrderId}
          pxkLookup={pxkLookup}
          uploadingSlipOrderId={uploadingSlipOrderId}
          togglingDeliveryOrderId={togglingDeliveryOrderId}
          onHoverOrder={setHoveredOrderId}
          onSelectAll={handleSelectAll}
          onToggleSelectRow={handleToggleSelectRow}
          onToggleDeliveryApproval={(ord) =>
            void handleToggleDeliveryApproval(ord)
          }
          onOpenSlip={handleOpenSlip}
          onDeleteOrder={setDeletingOrder}
          onEditOrder={(ord) =>
            navigate(`/orders/edit/${ord.id}`, {
              state: { order: ord, from: "list" },
            })
          }
          onCopyOrder={handleCopyOrderTomorrow}
          onRequestCreatePXK={handleRequestCreatePXK}
          onOpenSlipImage={handleOpenSlipImage}
          onTriggerSlipUpload={handleTriggerSlipUpload}
        />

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

      {/* POPUP 1 + XÓA HÀNG LOẠT + XÁC NHẬN TẠO THÊM PXK */}
      <OrderConfirmModals
        deletingOrder={deletingOrder}
        onCancelDelete={() => setDeletingOrder(null)}
        onConfirmDelete={handleConfirmDelete}
        isBulkDeleteConfirmOpen={isBulkDeleteConfirmOpen}
        selectedOrdersCount={selectedOrders.length}
        isBulkDeleting={isBulkDeleting}
        onCancelBulkDelete={() => setIsBulkDeleteConfirmOpen(false)}
        onConfirmBulkDelete={() => void handleConfirmBulkDelete()}
        confirmingPXK={confirmingPXK}
        onCancelConfirmPXK={() => setConfirmingPXK(null)}
        onConfirmCreatePXK={(target) => {
          setConfirmingPXK(null);
          void executeCreatePXK(target);
        }}
      />

      {/* POPUP 3: XEM ĐƠN BẾP (LƯỢNG HÀNG TỔNG BẾP CẦN SẢN XUẤT - GIAO DIỆN BẢNG FULL + IN A4) */}
      <KitchenReportModal
        isOpen={isKitchenModalOpen}
        onClose={() => setIsKitchenModalOpen(false)}
        items={kitchenSummary}
        title={
          kitchenDeliveryFilter === "approved"
            ? "TỔNG ĐƠN — ĐÃ DUYỆT"
            : kitchenDeliveryFilter === "undelivered"
              ? "TỔNG ĐƠN — CHƯA GIAO"
              : "TỔNG ĐƠN HÀNG"
        }
        subtitle="Số lượng hàng cần chuẩn bị đi giao (đã trừ hàng trả)"
        reportDate={getTodayDateStr()}
        deliveryDate={`Hôm nay (${getTodayDateStr()})`}
        totalOrdersCount={
          kitchenDeliveryFilter === "approved"
            ? kitchenApprovedPghCount
            : kitchenDeliveryFilter === "undelivered"
              ? kitchenUndeliveredPghCount
              : kitchenAllPghCount
        }
        headerFilterNode={
          <div className="flex items-center rounded-xl bg-slate-100 p-1 border border-slate-200 text-xs font-bold">
            <button
              type="button"
              onClick={() => setKitchenDeliveryFilter("all")}
              className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                kitchenDeliveryFilter === "all"
                  ? "bg-slate-900 text-white shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Tất cả ({kitchenAllPghCount})
            </button>
            <button
              type="button"
              onClick={() => setKitchenDeliveryFilter("approved")}
              className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                kitchenDeliveryFilter === "approved"
                  ? "bg-amber-500 text-white shadow-2xs"
                  : "text-slate-600 hover:text-amber-700"
              }`}
            >
              Đã duyệt ({kitchenApprovedPghCount})
            </button>
            <button
              type="button"
              onClick={() => setKitchenDeliveryFilter("undelivered")}
              className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                kitchenDeliveryFilter === "undelivered"
                  ? "bg-rose-600 text-white shadow-2xs"
                  : "text-slate-600 hover:text-rose-700"
              }`}
            >
              Chưa giao ({kitchenUndeliveredPghCount})
            </button>
          </div>
        }
      />

      {/* THANH THAO TÁC HÀNG LOẠT KHI TÍCH CHỌN ĐƠN HÀNG */}
      <FloatingBulkActionBar
        selectedCount={selectedOrderIds.length}
        selectedTotalAmount={selectedOrdersTotalAmount}
        onOpenKitchenSummary={handleOpenSelectedKitchenSummary}
        onBulkCreatePXK={handleBulkCreatePXK}
        onPrintSelected={handlePrintSelectedOrders}
        onExportPdfSelected={handleExportPdfSelectedOrders}
        onOpenBulkDelete={() => setIsBulkDeleteConfirmOpen(true)}
        onClearSelection={() => setSelectedOrderIds([])}
      />

      {/* POPUP 4: XEM & IN CHI TIẾT PHIẾU GIAO HÀNG (FULL MÀN HÌNH CHUẨN) */}
      <DeliverySlipModal
        isOpen={!!viewingSlipData || !!viewingBatchSlipData}
        onClose={() => {
          setViewingSlipData(null);
          setViewingBatchSlipData(null);
          setAutoPrintSlip(false);
          setSlipInitialLayout(undefined);
        }}
        order={viewingSlipData}
        batchOrders={viewingBatchSlipData || undefined}
        autoPrint={autoPrintSlip}
        initialLayout={slipInitialLayout}
      />

      {/* POPUP 4B: XEM & TẢI ẢNH PHIẾU GỐC TỪ CLOUDINARY (LAZY LOAD KHI BẤM NÚT) */}
      <SlipPhotoViewerModal
        viewingSlipImage={viewingSlipImage}
        loading={slipImageLoading}
        error={slipImageError}
        downloading={slipImageDownloading}
        onLoadDone={() => setSlipImageLoading(false)}
        onLoadError={() => {
          setSlipImageLoading(false);
          setSlipImageError(true);
        }}
        onDownload={() => void handleDownloadSlipImage()}
        onClose={() => setViewingSlipImage(null)}
      />

      {/* POPUP CLONE PGH CHƯA CÓ PXK SANG NGÀY KHÁC */}
      <ClonePghModal
        open={isRolloverModalOpen}
        isRollingOver={isRollingOver}
        sourceIso={rolloverSourceIso}
        targetIso={rolloverTargetIso}
        unfulfilledPghs={rolloverUnfulfilledPghs}
        selectedPghs={selectedRolloverPghs}
        excludedIds={rolloverExcludedIds}
        qtyOverrides={rolloverQtyOverrides}
        isoToDisplayDate={isoToDisplayDate}
        getItemQty={getRolloverItemQty}
        onChangeSourceIso={setRolloverSourceIso}
        onChangeTargetIso={setRolloverTargetIso}
        onChangeExcludedIds={setRolloverExcludedIds}
        onChangeItemQty={handleChangeRolloverItemQty}
        onConfirm={() => void handleConfirmRolloverToTomorrow()}
        onClose={() => setIsRolloverModalOpen(false)}
      />

      {/* INPUT ẨN DÙNG CHUNG ĐỂ UPLOAD ẢNH PHIẾU LÊN CLOUDINARY */}
      <input
        ref={slipUploadInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => void handleSlipFileSelected(e)}
        className="hidden"
      />

      {/* POPUP BẢNG GIAO HÀNG THEO ĐỊA ĐIỂM (PGH THEO BỘ LỌC) */}
      <DeliveryBoardModal
        isOpen={isDeliveryBoardOpen}
        onClose={() => setIsDeliveryBoardOpen(false)}
        orders={filteredOrders}
        allOrders={orders}
        onPxkCreated={() => setOrders(getUnifiedOrdersList())}
        onOpenKitchenReport={(mode) => {
          setKitchenModalOrders(null);
          setKitchenDeliveryFilter(mode);
          setIsKitchenModalOpen(true);
        }}
        dateLabel={
          dateRange.from && dateRange.to
            ? formatDisplayDate(dateRange.from) === formatDisplayDate(dateRange.to)
              ? formatDisplayDate(dateRange.from)
              : `${formatDisplayDate(dateRange.from)} - ${formatDisplayDate(dateRange.to)}`
            : undefined
        }
      />
    </div>
  );
};
