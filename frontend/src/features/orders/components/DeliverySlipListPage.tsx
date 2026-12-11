import React, { useState, useMemo, useRef } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { Select, MenuItem, FormControl } from "@mui/material";
import { commonSelectSx, commonMenuProps } from "../../../styles/commonUiTheme";
import {
  SearchableFilterSelect,
  useMasterFilterOptions,
} from "../../../components/ui/SearchableFilterSelect";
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
  FilePdfOutlined,
  PictureOutlined,
  CloudUploadOutlined,
  DownloadOutlined,
  LinkOutlined,
  LoadingOutlined,
  UserOutlined,
  EnvironmentOutlined,
  TeamOutlined,
  ShoppingOutlined,
  PlusCircleOutlined,
  ThunderboltOutlined,
  TableOutlined,
} from "@ant-design/icons";
import { DeliverySlipModal, DeliverySlipData } from "./DeliverySlipModal";
import { KitchenReportModal } from "./KitchenReportModal";
import { DeliveryBoardModal } from "./DeliveryBoardModal";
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
  syncOrdersFromBackend,
  calcOrderTotals,
  KITCHEN_PRODUCTION_EVENT,
  ProductionSourceOrder,
  SharedApprovedOrderItem,
  SharedApprovedOrderRecord,
} from "../../../lib/kitchenProductionStore";
import {
  DateRangePicker,
  DateRangePickerValue,
  SingleDatePicker,
} from "../../../components/ui/DateRangePicker";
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
  const toIsoDateLocal = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
      d.getDate(),
    ).padStart(2, "0")}`;
  const isoToDisplayDate = (iso: string) => {
    const parts = (iso || "").split("-");
    return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : iso;
  };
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

  // Reset trang về 1 khi thay đổi bộ lọc
  React.useEffect(() => {
    setCurrentPage(1);
  }, [
    filterType,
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
          `Đã clone ${res.movedCount} PGH từ ${isoToDisplayDate(rolloverSourceIso)} sang ${isoToDisplayDate(rolloverTargetIso)} và ẩn phiếu gốc!`,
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

        {/* Nhóm bên phải: Nút Duyệt GH, Tổng ĐH, In all đơn, Clone PGH & Nút toggle HÔM NAY / NGÀY MAI */}
        <div className="flex flex-wrap lg:flex-nowrap items-center gap-1.5 shrink-0">
          {/* NÚT DUYỆT GIAO HÀNG (POPUP GỘP Ô ĐỊA ĐIỂM - ĐỊA CHỈ - SẢN PHẨM - SL - XÁC NHẬN GIAO) */}
          <button
            type="button"
            onClick={() => setIsDeliveryBoardOpen(true)}
            className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition flex items-center gap-1 cursor-pointer shadow-xs border border-emerald-500 uppercase tracking-wide whitespace-nowrap"
            title="Xem bảng tổng hợp & duyệt giao hàng nhanh (tạo PXK) theo bộ lọc"
          >
            <TableOutlined />
            <span>Duyệt GH</span>
          </button>

          {/* NÚT XEM TỔNG ĐƠN HÀNG (MÀU ĐỎ NỔI BẬT) */}
          <button
            type="button"
            onClick={() => {
              setKitchenModalOrders(null);
              setIsKitchenModalOpen(true);
            }}
            className="px-2.5 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition flex items-center gap-1 cursor-pointer shadow-xs border border-red-500 uppercase tracking-wide whitespace-nowrap"
            title="Xem báo cáo tổng hợp lượng hàng cần chuẩn bị (Tổng đơn hàng)"
          >
            <FireOutlined />
            <span>Tổng ĐH</span>
          </button>

          {/* NÚT XUẤT PDF TẤT CẢ ĐƠN (MẶC ĐỊNH A4 NGANG 2 BẢN/TỜ) */}
          <button
            type="button"
            onClick={handleExportPdfAllOrders}
            className="px-2.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition flex items-center gap-1 cursor-pointer shadow-xs border border-rose-500 uppercase tracking-wide whitespace-nowrap"
            title="Xuất file PDF tất cả PGH đang hiển thị (mặc định 1 tờ A4 ngang 2 bản A5)"
          >
            <FilePdfOutlined />
            <span>Xuất PDF</span>
          </button>

          {/* NÚT CLONE PGH CHƯA CÓ PXK SANG NGÀY KHÁC */}
          <button
            type="button"
            onClick={handleOpenRolloverModal}
            className="px-2.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-extrabold transition flex items-center gap-1 cursor-pointer shadow-xs border border-amber-400 uppercase tracking-wide whitespace-nowrap"
            title="Chọn ngày nguồn & ngày đích để clone toàn bộ PGH chưa có PXK và tự động ẩn phiếu gốc"
          >
            <CopyOutlined />
            <span>CLONE PGH</span>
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

        {/* HÀNG 2: Chọn khách hàng, Chọn địa điểm, Chọn người phụ trách */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <SearchableFilterSelect
            value={filterCustomer}
            onChange={(val) => {
              setFilterCustomer(val);
              setFilterLocation("");
            }}
            options={orderFilterOptions.customers}
            placeholder="Chọn khách hàng (Tất cả)"
            searchPlaceholder="Tìm nhanh khách hàng..."
            emptyText="Chưa có khách hàng nào trong danh mục"
            icon={
              <div className="w-5 h-5 rounded-md bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600">
                <UserOutlined className="text-xs" />
              </div>
            }
          />

          <SearchableFilterSelect
            value={filterLocation}
            onChange={setFilterLocation}
            options={orderFilterOptions.locations}
            placeholder="Chọn địa điểm (Tất cả)"
            searchPlaceholder="Tìm nhanh địa điểm, địa chỉ..."
            emptyText="Chưa có địa điểm nào trong danh mục"
            icon={
              <div className="w-5 h-5 rounded-md bg-rose-50 border border-rose-100 flex items-center justify-center text-rose-500">
                <EnvironmentOutlined className="text-xs" />
              </div>
            }
          />

          <SearchableFilterSelect
            value={filterSalesPerson}
            onChange={setFilterSalesPerson}
            options={orderFilterOptions.salesPeople}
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

        {/* HÀNG 3: THANH TÌM KIẾM CHẠY DÀI TOÀN BỘ (FULL WIDTH) CHO NHANH */}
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
                    {ord.slipImageUrl ? (
                      <button
                        type="button"
                        onClick={() => handleOpenSlipImage(ord)}
                        className="h-8 w-8 flex items-center justify-center rounded-lg text-indigo-600 hover:text-indigo-700 hover:bg-indigo-50 transition cursor-pointer"
                        title="Xem & tải ảnh phiếu gốc"
                      >
                        <PictureOutlined className="text-sm" />
                      </button>
                    ) : isPXK ? (
                      <button
                        type="button"
                        disabled={uploadingSlipOrderId === ord.id}
                        onClick={() => handleTriggerSlipUpload(ord)}
                        className="h-8 w-8 flex items-center justify-center rounded-lg text-sky-600 hover:text-sky-700 hover:bg-sky-50 disabled:opacity-50 transition cursor-pointer"
                        title="Tải ảnh PXK lên Cloudinary"
                      >
                        {uploadingSlipOrderId === ord.id ? (
                          <LoadingOutlined className="text-sm" />
                        ) : (
                          <CloudUploadOutlined className="text-sm" />
                        )}
                      </button>
                    ) : null}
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

                            {/* 4B. NÚT XEM ẢNH PHIẾU GỐC HOẶC UPLOAD ẢNH LÊN CLOUDINARY (CHỈ CHO PXK) */}
                            {ord.slipImageUrl ? (
                              <button
                                type="button"
                                onClick={() => handleOpenSlipImage(ord)}
                                className="w-7 h-7 flex items-center justify-center rounded-lg text-indigo-600 hover:text-indigo-700 hover:bg-indigo-50 transition cursor-pointer"
                                title="Xem & tải ảnh phiếu gốc đã lưu"
                              >
                                <PictureOutlined className="text-sm" />
                              </button>
                            ) : isPXK ? (
                              <button
                                type="button"
                                disabled={uploadingSlipOrderId === ord.id}
                                onClick={() => handleTriggerSlipUpload(ord)}
                                className="w-7 h-7 flex items-center justify-center rounded-lg text-sky-600 hover:text-sky-700 hover:bg-sky-50 disabled:opacity-50 transition cursor-pointer"
                                title="Tải ảnh PXK lên Cloudinary"
                              >
                                {uploadingSlipOrderId === ord.id ? (
                                  <LoadingOutlined className="text-sm" />
                                ) : (
                                  <CloudUploadOutlined className="text-sm" />
                                )}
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

      {/* POPUP XÁC NHẬN XÓA (ẨN) HÀNG LOẠT CÁC PHIẾU ĐÃ TÍCH CHỌN */}
      {isBulkDeleteConfirmOpen && selectedOrders.length > 0 && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
          onClick={() => !isBulkDeleting && setIsBulkDeleteConfirmOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl border border-slate-100 text-center space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto w-12 h-12 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center text-2xl">
              <ExclamationCircleOutlined />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Xác nhận xóa {selectedOrders.length} phiếu đã chọn?
              </h3>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                Bạn có chắc chắn muốn xóa (ẩn) nhanh{" "}
                <strong>{selectedOrders.length} phiếu</strong> đã tích chọn? Thao tác này giống nút xóa từng phiếu và sẽ loại bỏ các phiếu khỏi danh sách.
              </p>
            </div>
            <div className="pt-2 flex items-center justify-center gap-3">
              <button
                type="button"
                disabled={isBulkDeleting}
                onClick={() => setIsBulkDeleteConfirmOpen(false)}
                className="px-4 py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-xl transition cursor-pointer"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                disabled={isBulkDeleting}
                onClick={() => void handleConfirmBulkDelete()}
                className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-50 rounded-xl shadow-xs transition cursor-pointer"
              >
                {isBulkDeleting ? "Đang xóa..." : `Xác nhận xóa (${selectedOrders.length})`}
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
                  void executeCreatePXK(target);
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

            {/* 3B. XUẤT PDF CÁC ĐƠN ĐÃ CHỌN (A4 NGANG 2 BẢN/TỜ) */}
            <button
              type="button"
              onClick={handleExportPdfSelectedOrders}
              className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer shadow-xs"
              title="Xuất file PDF các phiếu giao hàng đã chọn (1 tờ A4 ngang = 2 bản A5)"
            >
              <FilePdfOutlined className="text-xs" />
              <span>Xuất PDF</span>
            </button>

            {/* 4. XÓA (ẨN) NHANH CÁC ĐƠN ĐÃ CHỌN */}
            <button
              type="button"
              onClick={() => setIsBulkDeleteConfirmOpen(true)}
              className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer shadow-xs"
              title="Xóa (ẩn) nhanh tất cả các phiếu đã tích chọn"
            >
              <DeleteOutlined className="text-xs" />
              <span>Xóa đã chọn</span>
            </button>

            {/* 5. NÚT ĐÓNG / BỎ CHỌN */}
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
          setSlipInitialLayout(undefined);
        }}
        order={viewingSlipData}
        batchOrders={viewingBatchSlipData || undefined}
        autoPrint={autoPrintSlip}
        initialLayout={slipInitialLayout}
      />

      {/* POPUP 4B: XEM & TẢI ẢNH PHIẾU GỐC TỪ CLOUDINARY (LAZY LOAD KHI BẤM NÚT) */}
      {viewingSlipImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 backdrop-blur-[2px] p-4"
          onClick={() => setViewingSlipImage(null)}
        >
          <div
            className="w-full max-w-4xl max-h-[92vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#0b1329] text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <PictureOutlined className="text-indigo-300 text-base" />
                  <h3 className="text-sm font-black uppercase tracking-wide truncate">
                    ẢNH PHIẾU GỐC — #{viewingSlipImage.code}
                  </h3>
                </div>
                {viewingSlipImage.locationName && (
                  <p className="text-xs text-slate-300 mt-0.5 truncate">
                    {viewingSlipImage.locationName}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2">
                <a
                  href={viewingSlipImage.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-8 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 transition"
                  title="Mở link ảnh gốc ở tab mới"
                >
                  <LinkOutlined />
                  <span>Mở link</span>
                </a>
                <button
                  type="button"
                  disabled={slipImageDownloading}
                  onClick={() => void handleDownloadSlipImage()}
                  className="h-8 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
                >
                  {slipImageDownloading ? <LoadingOutlined /> : <DownloadOutlined />}
                  <span>Tải ảnh</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewingSlipImage(null)}
                  className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center text-sm font-bold cursor-pointer"
                  title="Đóng"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto bg-slate-100 p-4 flex items-center justify-center min-h-[320px] relative">
              {slipImageLoading && !slipImageError && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-slate-600">
                  <LoadingOutlined className="text-2xl text-indigo-600" />
                  <span className="text-xs font-semibold">Đang tải ảnh phiếu từ Cloudinary...</span>
                </div>
              )}
              {slipImageError ? (
                <div className="text-center space-y-2 py-10">
                  <div className="text-sm font-bold text-rose-600">
                    Không tải được ảnh phiếu từ đường dẫn đã lưu.
                  </div>
                  <a
                    href={viewingSlipImage.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 underline"
                  >
                    <LinkOutlined />
                    <span>Thử mở trực tiếp đường dẫn ảnh</span>
                  </a>
                </div>
              ) : (
                <img
                  src={viewingSlipImage.url}
                  alt={`Ảnh phiếu ${viewingSlipImage.code}`}
                  onLoad={() => setSlipImageLoading(false)}
                  onError={() => {
                    setSlipImageLoading(false);
                    setSlipImageError(true);
                  }}
                  className={`max-w-full max-h-[75vh] object-contain rounded-lg shadow-md bg-white transition-opacity duration-200 ${
                    slipImageLoading ? 'opacity-0' : 'opacity-100'
                  }`}
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* POPUP CLONE PGH CHƯA CÓ PXK SANG NGÀY KHÁC */}
      {isRolloverModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-[2px] p-4"
          onClick={() => !isRollingOver && setIsRolloverModalOpen(false)}
        >
          <div
            className="w-[95vw] max-w-[1440px] max-h-[92vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#0b1329] text-white px-5 py-4 flex items-center justify-between gap-3 shrink-0">
              <div>
                <h3 className="text-sm sm:text-base font-black tracking-wide uppercase">
                  CLONE PGH chưa có PXK sang ngày khác
                </h3>
                <p className="text-[11px] text-slate-300 mt-0.5">
                  Chọn ngày chuyển (lấy PGH chưa có PXK) và ngày copy sang — tự động ẩn phiếu gốc
                </p>
              </div>
              <button
                type="button"
                disabled={isRollingOver}
                onClick={() => setIsRolloverModalOpen(false)}
                className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white text-sm font-bold flex items-center justify-center cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 flex-1">
              {/* Chọn ngày nguồn & ngày đích */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 bg-slate-50 rounded-xl border border-slate-200 p-3.5">
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-extrabold uppercase text-slate-700">
                    Ngày chuyển (lấy PGH chưa có PXK)
                  </label>
                  <SingleDatePicker
                    value={rolloverSourceIso}
                    onChange={(iso) => setRolloverSourceIso(iso)}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-extrabold uppercase text-slate-700">
                    Ngày copy sang
                  </label>
                  <SingleDatePicker
                    value={rolloverTargetIso}
                    onChange={(iso) => setRolloverTargetIso(iso)}
                  />
                </div>
              </div>

              {rolloverSourceIso === rolloverTargetIso && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700">
                  ⚠️ Ngày chuyển và ngày copy sang không được trùng nhau. Vui lòng chọn ngày khác!
                </div>
              )}

              {rolloverUnfulfilledPghs.length === 0 ? (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-6 text-center space-y-1.5">
                  <div className="text-sm font-extrabold text-emerald-800">
                    ✅ Không còn PGH chưa có PXK trong ngày {isoToDisplayDate(rolloverSourceIso)}!
                  </div>
                  <div className="text-xs text-emerald-700">
                    Hãy chọn ngày chuyển khác nếu bạn muốn clone PGH của ngày khác.
                  </div>
                </div>
              ) : (
                <>
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900">
                    Tìm thấy <strong>{rolloverUnfulfilledPghs.length} PGH</strong> ngày{" "}
                    <strong>{isoToDisplayDate(rolloverSourceIso)}</strong> chưa tạo PXK. Khi xác nhận, hệ thống sẽ{" "}
                    <strong>copy toàn bộ sang ngày {isoToDisplayDate(rolloverTargetIso)}</strong> (giữ nguyên ghi chú cũ) và{" "}
                    <strong>tự động ẩn {rolloverUnfulfilledPghs.length} phiếu gốc</strong>.
                  </div>

                  <div className="rounded-xl border border-slate-200 overflow-x-auto">
                    <table className="min-w-full border-collapse text-xs">
                      <thead className="bg-slate-100 text-slate-700 font-extrabold uppercase text-[11px] border-b border-slate-200 sticky top-0 z-10">
                        <tr>
                          <th className="px-2.5 py-2.5 text-center w-9">
                            <input
                              type="checkbox"
                              checked={
                                rolloverUnfulfilledPghs.length > 0 &&
                                selectedRolloverPghs.length === rolloverUnfulfilledPghs.length
                              }
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setRolloverExcludedIds({});
                                } else {
                                  const allEx: Record<string, boolean> = {};
                                  rolloverUnfulfilledPghs.forEach((p) => {
                                    allEx[p.id] = true;
                                  });
                                  setRolloverExcludedIds(allEx);
                                }
                              }}
                              className="cursor-pointer accent-amber-500"
                              title="Chọn / bỏ chọn tất cả"
                            />
                          </th>
                          <th className="px-3 py-2.5 text-center w-10">STT</th>
                          <th className="px-3 py-2.5 text-left whitespace-nowrap">Mã PGH</th>
                          <th className="px-3 py-2.5 text-left min-w-[200px]">Địa điểm giao hàng</th>
                          <th className="px-3 py-2.5 text-left min-w-[320px]">Chi tiết sản phẩm &amp; số lượng</th>
                          <th className="px-3 py-2.5 text-right whitespace-nowrap">Tổng SL</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {rolloverUnfulfilledPghs.map((o, idx) => {
                          const isChecked = !rolloverExcludedIds[o.id];
                          const totalQty = (o.items || []).reduce(
                            (s, it) =>
                              s +
                              Math.max(
                                0,
                                getRolloverItemQty(o.id, it.id, Number(it.quantity) || 0),
                              ),
                            0,
                          );
                          return (
                            <tr
                              key={o.id}
                              className={`hover:bg-slate-50/80 align-top ${!isChecked ? "opacity-45 bg-slate-50" : ""}`}
                            >
                              <td className="px-2.5 py-2.5 text-center">
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={(e) => {
                                    setRolloverExcludedIds((prev) => ({
                                      ...prev,
                                      [o.id]: !e.target.checked,
                                    }));
                                  }}
                                  className="cursor-pointer accent-amber-500"
                                />
                              </td>
                              <td className="px-3 py-2.5 text-center text-slate-500 font-semibold">
                                {idx + 1}
                              </td>
                              <td className="px-3 py-2.5 font-mono font-bold text-slate-900 whitespace-nowrap">
                                {o.code}
                              </td>
                              <td className="px-3 py-2.5 font-semibold text-slate-800">
                                <div>{o.locationName}</div>
                                <div className="text-[11px] text-slate-400 font-normal">
                                  {o.customerName}
                                </div>
                              </td>
                              <td className="px-3 py-2.5">
                                <div className="flex flex-wrap gap-1.5">
                                  {(o.items || []).map((it, itemIdx) => {
                                    const curQty = getRolloverItemQty(
                                      o.id,
                                      it.id,
                                      Number(it.quantity) || 0,
                                    );
                                    const isEdited =
                                      rolloverQtyOverrides[o.id]?.[it.id] !== undefined &&
                                      rolloverQtyOverrides[o.id]?.[it.id] !==
                                        (Number(it.quantity) || 0);
                                    return (
                                      <span
                                        key={`${o.id}-${it.id || itemIdx}`}
                                        className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[11px] ${
                                          curQty <= 0
                                            ? "bg-rose-50/60 border-rose-200 text-rose-400 line-through"
                                            : isEdited
                                              ? "bg-amber-50 border-amber-300 text-slate-900"
                                              : "bg-slate-50 border-slate-200 text-slate-700"
                                        }`}
                                      >
                                        <span className="font-medium">{it.name}</span>
                                        <span className="text-slate-400 font-bold">×</span>
                                        <input
                                          type="number"
                                          min={0}
                                          step="any"
                                          value={curQty}
                                          onFocus={(e) => e.currentTarget.select()}
                                          onChange={(e) =>
                                            handleChangeRolloverItemQty(
                                              o.id,
                                              it.id,
                                              e.target.value,
                                            )
                                          }
                                          title="Sửa nhanh số lượng trước khi clone (nhập 0 để bỏ món này)"
                                          className="w-14 px-1.5 py-0.5 text-right text-xs font-black text-blue-700 bg-white border border-slate-300 rounded-md focus:border-blue-600 focus:outline-none"
                                        />
                                      </span>
                                    );
                                  })}
                                </div>
                              </td>
                              <td className="px-3 py-2.5 text-right font-extrabold text-slate-900 whitespace-nowrap">
                                {totalQty.toLocaleString("vi-VN")}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot className="bg-slate-900 text-white font-extrabold text-xs">
                        <tr>
                          <td colSpan={5} className="px-3 py-2.5 text-right uppercase">
                            TỔNG CỘNG ({selectedRolloverPghs.length}/{rolloverUnfulfilledPghs.length} PGH ĐÃ CHỌN):
                          </td>
                          <td className="px-3 py-2.5 text-right font-black text-amber-300 whitespace-nowrap">
                            {selectedRolloverPghs
                              .reduce(
                                (sum, o) =>
                                  sum +
                                  (o.items || []).reduce(
                                    (s, it) =>
                                      s +
                                      Math.max(
                                        0,
                                        getRolloverItemQty(
                                          o.id,
                                          it.id,
                                          Number(it.quantity) || 0,
                                        ),
                                      ),
                                    0,
                                  ),
                                0,
                              )
                              .toLocaleString("vi-VN")}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </>
              )}
            </div>

            <div className="bg-slate-50 border-t border-slate-200 px-5 py-3 flex items-center justify-end gap-2.5 shrink-0">
              <button
                type="button"
                disabled={isRollingOver}
                onClick={() => setIsRolloverModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Đóng
              </button>
              {rolloverUnfulfilledPghs.length > 0 && (
                <button
                  type="button"
                  disabled={
                    isRollingOver ||
                    rolloverSourceIso === rolloverTargetIso ||
                    selectedRolloverPghs.length === 0
                  }
                  onClick={() => void handleConfirmRolloverToTomorrow()}
                  className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 text-xs font-extrabold cursor-pointer shadow-xs"
                >
                  {isRollingOver
                    ? "Đang clone phiếu..."
                    : `Xác nhận CLONE (${selectedRolloverPghs.length} PGH)`}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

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
