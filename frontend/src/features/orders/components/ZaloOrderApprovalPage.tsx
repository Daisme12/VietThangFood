import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowLeftOutlined,
  CheckCircleOutlined,
  CheckOutlined,
  CloseOutlined,
  DeleteOutlined,
  EditOutlined,
  FileTextOutlined,
  LinkOutlined,
  PlusOutlined,
  ReloadOutlined,
  SaveOutlined,
  SettingOutlined,
} from "@ant-design/icons";
import {
  formatCurrencyVnd,
  getTodayDateStr,
} from "../../../lib/formatters";
import { getApiBaseUrl, httpRequest } from "../../../lib/httpClient";
import {
  getUnifiedOrdersList,
  syncOrdersFromBackend,
} from "../../../lib/kitchenProductionStore";
import { subscribeRealtimeChanges } from "../../../lib/realtimeClient";
import { SearchableFilterSelect } from "../../../components/ui/SearchableFilterSelect";
import { ZaloIcon } from "../../../components/ui/ZaloIcon";
import {
  MASTER_KEYS,
  MasterCustomer,
  MasterLocation,
  MasterProduct,
  useMasterList,
} from "../../../lib/masterDataStore";
import { showNotify } from "../../../lib/notify";

interface BackendOrderItem {
  id: string;
  productId: number;
  productCode: string;
  productName: string;
  unit: string;
  qtyOrdered: string;
  qtyReturned: string;
  unitPrice: string;
  vatRate: string;
}

interface BackendOrderRow {
  id: string;
  code: string;
  orderDate: string;
  status: string;
  customerId: number;
  customerName: string;
  locationId: number;
  locationName: string;
  note: string | null;
  totalAmount: string;
  items: BackendOrderItem[];
}

interface ZaloSourceRow {
  id: number;
  zaloSourceId: string;
  sourceName: string;
  chatType: string;
  groupType: string;
  customerId: number | null;
  locationId: number | null;
  autoReplyZalo: boolean;
  replyDelaySec: number;
  maxWaitSec: number;
  isActive: boolean;
  customer?: { id: number; name: string } | null;
  location?: { id: number; name: string } | null;
}

interface ZaloChatLogRow {
  id: string;
  msgId: string;
  zaloSourceId: string;
  sourceName: string;
  senderName: string;
  inputType: string;
  rawContent: string;
  fileName: string | null;
  fileBackupUrl: string | null;
  locationResolved: string | null;
  erpOrderId: string | null;
  erpOrderCode: string | null;
  status: string;
  isRead?: boolean;
  errorMessage: string | null;
  createdAt: string;
}

const LOG_STATUS_MAP: Record<string, { label: string; cls: string }> = {
  draft_created: {
    label: "Đã tạo đơn nháp",
    cls: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  approved: {
    label: "Đã duyệt",
    cls: "bg-teal-50 text-teal-700 border-teal-200",
  },
  queued: {
    label: "Đang chờ AI",
    cls: "bg-sky-50 text-sky-700 border-sky-200",
  },
  processing: {
    label: "Đang đọc AI",
    cls: "bg-blue-50 text-blue-700 border-blue-200",
  },
  context_only: {
    label: "Ngữ cảnh text (0 token)",
    cls: "bg-slate-50 text-slate-600 border-slate-200",
  },
  ignored_non_order: {
    label: "Không phải đơn",
    cls: "bg-slate-50 text-slate-500 border-slate-200",
  },
  duplicate: {
    label: "Trùng lặp",
    cls: "bg-amber-50 text-amber-700 border-amber-200",
  },
  error: {
    label: "Cần kiểm tra",
    cls: "bg-rose-50 text-rose-700 border-rose-200",
  },
};

const GROUP_TYPE_LABEL: Record<string, { label: string; cls: string }> = {
  unassigned: { label: "Chờ gán", cls: "bg-amber-100 text-amber-800" },
  customer_order: {
    label: "Khách đặt hàng",
    cls: "bg-emerald-100 text-emerald-800",
  },
  shipper: { label: "Nhóm Ship", cls: "bg-sky-100 text-sky-800" },
  internal: { label: "Nội bộ", cls: "bg-purple-100 text-purple-800" },
};

export const ZaloOrderApprovalPage: React.FC = () => {
  const navigate = useNavigate();
  const customers = useMasterList<MasterCustomer>(MASTER_KEYS.customers);
  const locations = useMasterList<MasterLocation>(MASTER_KEYS.locations);
  const products = useMasterList<MasterProduct>(MASTER_KEYS.products);

  const [activeTab, setActiveTab] = useState<"pending" | "logs" | "sources">(
    "pending",
  );
  const [loading, setLoading] = useState(false);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [bulkApproving, setBulkApproving] = useState(false);

  // Sửa trực tiếp địa điểm, sản phẩm & số lượng ngay trên thẻ đơn
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [editingLocationId, setEditingLocationId] = useState<number>(0);
  const [editingCustomerId, setEditingCustomerId] = useState<number>(0);
  const [editingItems, setEditingItems] = useState<
    Array<{ key: string; productId: number; qty: number }>
  >([]);

  const [draftOrders, setDraftOrders] = useState<BackendOrderRow[]>([]);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [logs, setLogs] = useState<ZaloChatLogRow[]>([]);
  const [logStatusFilter, setLogStatusFilter] = useState("");
  const [busyLogId, setBusyLogId] = useState<string | null>(null);
  const [bulkLogBusy, setBulkLogBusy] = useState(false);
  const [sources, setSources] = useState<ZaloSourceRow[]>([]);

  // Form thêm / sửa nguồn Zalo nhanh
  const [editingSourceId, setEditingSourceId] = useState<number | null>(null);
  const [newSourceId, setNewSourceId] = useState("");
  const [newSourceName, setNewSourceName] = useState("");
  const [newChatType, setNewChatType] = useState<"group" | "personal">("group");
  const [newGroupType, setNewGroupType] = useState<
    "customer_order" | "shipper" | "internal"
  >("customer_order");
  const [newCustomerId, setNewCustomerId] = useState("");
  const [newLocationId, setNewLocationId] = useState("");
  const [newDelaySec, setNewDelaySec] = useState("150");
  const [savingSource, setSavingSource] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [pendingRes, draftRes, logsRes, sourcesRes] = await Promise.all([
        httpRequest<BackendOrderRow[]>("/orders?status=pending"),
        httpRequest<BackendOrderRow[]>("/orders?status=draft"),
        httpRequest<ZaloChatLogRow[]>("/zalo/logs?limit=150"),
        httpRequest<ZaloSourceRow[]>("/zalo/sources"),
      ]);
      const mergedMap = new Map<string, BackendOrderRow>();
      [
        ...(Array.isArray(pendingRes) ? pendingRes : []),
        ...(Array.isArray(draftRes) ? draftRes : []),
      ].forEach((o) => mergedMap.set(o.id, o));
      setDraftOrders(Array.from(mergedMap.values()));
      setLogs(Array.isArray(logsRes) ? logsRes : []);
      setSources(Array.isArray(sourcesRes) ? sourcesRes : []);
    } catch (err) {
      showNotify(
        "error",
        err instanceof Error
          ? err.message
          : "Không tải được dữ liệu duyệt đơn Zalo.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Tự động đồng bộ realtime qua SSE mỗi khi có đơn Zalo mới, duyệt đơn trên Telegram/tab khác hoặc cập nhật nguồn Zalo
  useEffect(() => {
    let debounceTimer: number | null = null;
    const unsubscribe = subscribeRealtimeChanges((evt) => {
      const mod = (evt.module || "").toLowerCase();
      const p = (evt.path || "").toLowerCase();
      if (
        mod === "orders" ||
        mod === "zalo" ||
        p.includes("/orders") ||
        p.includes("/zalo")
      ) {
        if (debounceTimer) window.clearTimeout(debounceTimer);
        debounceTimer = window.setTimeout(() => {
          void loadAll();
        }, 350);
      }
    });
    return () => {
      unsubscribe();
      if (debounceTimer) window.clearTimeout(debounceTimer);
    };
  }, [loadAll]);

  // Map erpOrderId -> fileBackupUrl từ zalo_chat_logs để mở ảnh gốc ngay trên thẻ duyệt đơn
  const orderFileMap = useMemo(() => {
    const map = new Map<string, { url: string; fileName: string | null }>();
    logs.forEach((l) => {
      if (l.erpOrderId && l.fileBackupUrl) {
        map.set(l.erpOrderId, { url: l.fileBackupUrl, fileName: l.fileName });
      }
    });
    return map;
  }, [logs]);

  const visibleDraftOrders = useMemo(() => {
    return draftOrders.filter(
      (o) =>
        (o.note || "").toLowerCase().includes("[zalo") ||
        orderFileMap.has(o.id),
    );
  }, [draftOrders, orderFileMap]);

  // Phát hiện địa điểm bị ra đơn >= 2 lần (trùng trong danh sách chờ duyệt Zalo hoặc đã có đơn hôm nay trên hệ thống)
  const duplicateWarningByOrderId = useMemo(() => {
    const byLocId = new Map<number, BackendOrderRow[]>();
    for (const ord of visibleDraftOrders) {
      const list = byLocId.get(ord.locationId) || [];
      list.push(ord);
      byLocId.set(ord.locationId, list);
    }

    const todayStr = getTodayDateStr();
    const todayPghByLocName = new Map<string, string[]>();
    for (const u of getUnifiedOrdersList()) {
      if (u.kind === "pxk" || u.code.startsWith("PXK")) continue;
      if (u.dateStr !== todayStr) continue;
      const normName = (u.locationName || "").trim().toLowerCase();
      if (!normName) continue;
      const arr = todayPghByLocName.get(normName) || [];
      arr.push(u.code);
      todayPghByLocName.set(normName, arr);
    }

    const result = new Map<
      string,
      { otherCodes: string[]; totalCount: number }
    >();
    for (const ord of visibleDraftOrders) {
      const samePending = (byLocId.get(ord.locationId) || []).filter(
        (x) => x.id !== ord.id,
      );
      const normName = (ord.locationName || "").trim().toLowerCase();
      const sameTodayCodes = (todayPghByLocName.get(normName) || []).filter(
        (code) => code !== ord.code,
      );
      const otherCodes = Array.from(
        new Set([...samePending.map((x) => x.code), ...sameTodayCodes]),
      );
      if (otherCodes.length > 0) {
        result.set(ord.id, {
          otherCodes,
          totalCount: otherCodes.length + 1,
        });
      }
    }
    return result;
  }, [visibleDraftOrders]);

  const filteredLogs = useMemo(() => {
    if (!logStatusFilter) return logs;
    if (logStatusFilter === "needs_check") {
      return logs.filter(
        (l) => l.status === "error" || l.status === "edit_request",
      );
    }
    if (logStatusFilter === "unread") {
      return logs.filter((l) => !l.isRead);
    }
    if (logStatusFilter === "created") {
      return logs.filter(
        (l) => l.status === "draft_created" || l.status === "approved",
      );
    }
    if (logStatusFilter === "noise") {
      return logs.filter((l) =>
        ["context_only", "ignored_non_order", "duplicate"].includes(l.status),
      );
    }
    return logs.filter((l) => l.status === logStatusFilter);
  }, [logs, logStatusFilter]);

  const unassignedCount = useMemo(
    () => sources.filter((s) => s.groupType === "unassigned").length,
    [sources],
  );

  const errorLogCount = useMemo(
    () =>
      logs.filter(
        (l) =>
          (l.status === "error" || l.status === "edit_request") && !l.isRead,
      ).length,
    [logs],
  );

  const needsCheckTotalCount = useMemo(
    () =>
      logs.filter((l) => l.status === "error" || l.status === "edit_request")
        .length,
    [logs],
  );

  const unreadLogCount = useMemo(
    () => logs.filter((l) => !l.isRead).length,
    [logs],
  );

  const createdLogCount = useMemo(
    () =>
      logs.filter(
        (l) => l.status === "draft_created" || l.status === "approved",
      ).length,
    [logs],
  );

  const noiseLogCount = useMemo(
    () =>
      logs.filter((l) =>
        ["context_only", "ignored_non_order", "duplicate"].includes(l.status),
      ).length,
    [logs],
  );

  const handleToggleLogRead = async (log: ZaloChatLogRow) => {
    const nextRead = !log.isRead;
    setBusyLogId(log.id);
    setLogs((prev) =>
      prev.map((x) => (x.id === log.id ? { ...x, isRead: nextRead } : x)),
    );
    try {
      await httpRequest(`/zalo/logs/${log.id}/read`, {
        method: "PATCH",
        body: JSON.stringify({ isRead: nextRead }),
      });
    } catch (err) {
      setLogs((prev) =>
        prev.map((x) => (x.id === log.id ? { ...x, isRead: !nextRead } : x)),
      );
      showNotify(
        "error",
        err instanceof Error ? err.message : "Không thể cập nhật trạng thái đọc.",
      );
    } finally {
      setBusyLogId(null);
    }
  };

  const handleMarkAllFilteredLogsRead = async () => {
    const unreadIds = filteredLogs.filter((l) => !l.isRead).map((l) => l.id);
    if (unreadIds.length === 0 || bulkLogBusy) return;
    setBulkLogBusy(true);
    try {
      await httpRequest("/zalo/logs/read-all", {
        method: "PATCH",
        body: JSON.stringify({ ids: unreadIds }),
      });
      const idSet = new Set(unreadIds);
      setLogs((prev) =>
        prev.map((x) => (idSet.has(x.id) ? { ...x, isRead: true } : x)),
      );
      showNotify("success", `Đã đánh dấu đã đọc ${unreadIds.length} tin nhắn.`);
    } catch (err) {
      showNotify(
        "error",
        err instanceof Error ? err.message : "Lỗi đánh dấu đã đọc tất cả.",
      );
    } finally {
      setBulkLogBusy(false);
    }
  };

  const handleDeleteLog = async (log: ZaloChatLogRow) => {
    setBusyLogId(log.id);
    try {
      await httpRequest(`/zalo/logs/${log.id}`, { method: "DELETE" });
      setLogs((prev) => prev.filter((x) => x.id !== log.id));
      showNotify("success", "Đã xoá tin nhắn khỏi lịch sử.");
    } catch (err) {
      showNotify(
        "error",
        err instanceof Error ? err.message : "Không thể xoá tin nhắn.",
      );
    } finally {
      setBusyLogId(null);
    }
  };

  const handleDeleteNoiseLogs = async () => {
    if (noiseLogCount === 0 || bulkLogBusy) return;
    const confirmed = window.confirm(
      `Xoá tất cả ${noiseLogCount} tin nhắn rác (Ngữ cảnh text / Không phải đơn / Trùng lặp) khỏi lịch sử?`,
    );
    if (!confirmed) return;
    setBulkLogBusy(true);
    try {
      const res = await httpRequest<{ deletedCount: number }>(
        "/zalo/logs?mode=noise",
        { method: "DELETE" },
      );
      setLogs((prev) =>
        prev.filter(
          (l) =>
            !["context_only", "ignored_non_order", "duplicate"].includes(
              l.status,
            ),
        ),
      );
      showNotify(
        "success",
        `Đã xoá ${res?.deletedCount ?? noiseLogCount} tin nhắn rác.`,
      );
    } catch (err) {
      showNotify(
        "error",
        err instanceof Error ? err.message : "Không thể xoá tin nhắn rác.",
      );
    } finally {
      setBulkLogBusy(false);
    }
  };

  const filteredNewLocations = useMemo(() => {
    if (!newCustomerId) return [];
    return locations.list.filter(
      (l) => l.active !== false && String(l.customerId) === newCustomerId,
    );
  }, [locations.list, newCustomerId]);

  const resolveFileHref = (url: string) => {
    if (url.startsWith("http://") || url.startsWith("https://")) return url;
    const base = getApiBaseUrl().replace(/\/api\/v1\/?$/, "");
    return `${base}${url}`;
  };

  const activeProducts = useMemo(
    () => products.list.filter((p) => p.active !== false),
    [products.list],
  );

  const getProductOptionsForCustomer = useCallback(
    (customerId: number) => {
      const cus = customers.list.find(
        (c) => Number(c.id) === Number(customerId),
      );
      const allowed = cus?.allowedProductIds;
      if (allowed && allowed.length > 0) {
        const allowedSet = new Set(allowed.map(Number));
        const preferred = activeProducts.filter((p) =>
          allowedSet.has(Number(p.id)),
        );
        const others = activeProducts.filter(
          (p) => !allowedSet.has(Number(p.id)),
        );
        return [...preferred, ...others];
      }
      return activeProducts;
    },
    [customers.list, activeProducts],
  );

  const activeLocationOptions = useMemo(() => {
    const cusNameMap = new Map(
      customers.list.map((c) => [String(c.id), c.name]),
    );
    return locations.list
      .filter((l) => l.active !== false)
      .map((l) => ({
        value: String(l.id),
        label: l.name,
        subLabel: cusNameMap.get(String(l.customerId)) || "",
      }));
  }, [locations.list, customers.list]);

  const handleStartEditOrder = (ord: BackendOrderRow) => {
    setEditingOrderId(ord.id);
    setEditingLocationId(Number(ord.locationId) || 0);
    setEditingCustomerId(Number(ord.customerId) || 0);
    setEditingItems(
      ord.items.map((it, idx) => ({
        key: `${it.id}_${idx}`,
        productId: Number(it.productId),
        qty: Math.max(1, Number(it.qtyOrdered) || 1),
      })),
    );
  };

  const handleCancelEditOrder = () => {
    setEditingOrderId(null);
    setEditingLocationId(0);
    setEditingCustomerId(0);
    setEditingItems([]);
  };

  const handleAddEditItem = (customerId: number) => {
    const opts = getProductOptionsForCustomer(customerId);
    const usedIds = new Set(editingItems.map((i) => i.productId));
    const pick = opts.find((p) => !usedIds.has(Number(p.id))) || opts[0];
    if (!pick) return;
    setEditingItems((prev) => [
      ...prev,
      {
        key: `new_${Date.now()}_${prev.length}`,
        productId: Number(pick.id),
        qty: 1,
      },
    ]);
  };

  const handleSaveEditOrder = async (
    ord: BackendOrderRow,
    approveAfter = false,
  ) => {
    const cleanItems = editingItems.filter(
      (it) => it.productId > 0 && it.qty > 0,
    );
    if (cleanItems.length === 0) {
      showNotify(
        "error",
        "Đơn hàng phải có ít nhất 1 sản phẩm với số lượng > 0.",
      );
      return;
    }
    if (!editingLocationId || !editingCustomerId) {
      showNotify("error", "Vui lòng chọn địa điểm giao hàng hợp lệ.");
      return;
    }
    setBusyOrderId(ord.id);
    try {
      await httpRequest(`/orders/${ord.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          locationId: editingLocationId,
          customerId: editingCustomerId,
          items: cleanItems.map((it) => ({
            productId: it.productId,
            qtyOrdered: String(it.qty),
          })),
        }),
      });
      const updatedLocName =
        locations.list.find((l) => Number(l.id) === editingLocationId)?.name ||
        ord.locationName;
      if (approveAfter) {
        await httpRequest(`/orders/${ord.id}/approve`, { method: "POST" });
        void syncOrdersFromBackend(true);
        showNotify(
          "success",
          `Đã lưu và duyệt phiếu #${ord.code} (${updatedLocName}).`,
        );
      } else {
        showNotify(
          "success",
          `Đã cập nhật địa điểm & sản phẩm phiếu #${ord.code}.`,
        );
      }
      handleCancelEditOrder();
      await loadAll();
    } catch (err) {
      showNotify(
        "error",
        err instanceof Error ? err.message : "Lỗi cập nhật đơn hàng.",
      );
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleApproveOrder = async (ord: BackendOrderRow) => {
    setBusyOrderId(ord.id);
    try {
      await httpRequest(`/orders/${ord.id}/approve`, { method: "POST" });
      void syncOrdersFromBackend(true);
      showNotify(
        "success",
        `Đã duyệt phiếu #${ord.code} (${ord.locationName}).`,
      );
      setDraftOrders((prev) => prev.filter((x) => x.id !== ord.id));
    } catch (err) {
      showNotify(
        "error",
        err instanceof Error ? err.message : "Lỗi duyệt đơn hàng.",
      );
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleHideOrder = async (ord: BackendOrderRow) => {
    if (
      !window.confirm(`Huỷ / ẩn đơn nháp #${ord.code} (${ord.locationName})?`)
    )
      return;
    setBusyOrderId(ord.id);
    try {
      await httpRequest(`/orders/${ord.id}/hide`, {
        method: "PATCH",
        body: JSON.stringify({ isHidden: true }),
      });
      showNotify("success", `Đã huỷ đơn nháp #${ord.code}.`);
      setDraftOrders((prev) => prev.filter((x) => x.id !== ord.id));
    } catch (err) {
      showNotify(
        "error",
        err instanceof Error ? err.message : "Lỗi huỷ đơn hàng.",
      );
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleHideAllVisible = async () => {
    if (visibleDraftOrders.length === 0) return;
    if (
      !window.confirm(
        `Xác nhận xoá/huỷ toàn bộ ${visibleDraftOrders.length} đơn Zalo đang chờ duyệt? (Chỉ xoá đơn từ Zalo, không ảnh hưởng đơn tạo tay)`,
      )
    ) {
      return;
    }
    setBulkDeleting(true);
    let okCount = 0;
    let failCount = 0;
    for (const ord of visibleDraftOrders) {
      try {
        await httpRequest(`/orders/${ord.id}/hide`, {
          method: "PATCH",
          body: JSON.stringify({ isHidden: true }),
        });
        okCount += 1;
      } catch {
        failCount += 1;
      }
    }
    setBulkDeleting(false);
    showNotify(
      failCount > 0 ? "warning" : "success",
      `Đã xoá ${okCount} đơn Zalo${failCount > 0 ? `, lỗi ${failCount} đơn` : ""}.`,
    );
    await loadAll();
  };

  const handleApproveAllVisible = async () => {
    if (visibleDraftOrders.length === 0) return;
    if (
      !window.confirm(
        `Xác nhận duyệt toàn bộ ${visibleDraftOrders.length} đơn đang hiển thị?`,
      )
    )
      return;
    setBulkApproving(true);
    let okCount = 0;
    let failCount = 0;
    for (const ord of visibleDraftOrders) {
      try {
        await httpRequest(`/orders/${ord.id}/approve`, { method: "POST" });
        okCount += 1;
      } catch {
        failCount += 1;
      }
    }
    setBulkApproving(false);
    showNotify(
      failCount > 0 ? "warning" : "success",
      `Đã duyệt ${okCount} đơn${failCount > 0 ? `, lỗi ${failCount} đơn` : ""}.`,
    );
    void syncOrdersFromBackend(true);
    await loadAll();
  };

  const resetSourceForm = () => {
    setEditingSourceId(null);
    setNewSourceId("");
    setNewSourceName("");
    setNewChatType("group");
    setNewGroupType("customer_order");
    setNewCustomerId("");
    setNewLocationId("");
    setNewDelaySec("150");
  };

  const handleStartEditSource = (src: ZaloSourceRow) => {
    setEditingSourceId(src.id);
    setNewSourceId(src.zaloSourceId);
    setNewSourceName(src.sourceName || "");
    setNewChatType(src.chatType === "personal" ? "personal" : "group");
    setNewGroupType(
      src.groupType === "shipper" || src.groupType === "internal"
        ? src.groupType
        : "customer_order",
    );
    setNewCustomerId(src.customerId ? String(src.customerId) : "");
    setNewLocationId(src.locationId ? String(src.locationId) : "");
    setNewDelaySec(String(src.replyDelaySec || 150));
  };

  const handleCreateSource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSourceId.trim()) {
      showNotify("error", "Vui lòng nhập Group ID / UID Zalo.");
      return;
    }
    setSavingSource(true);
    try {
      const delay = Math.max(15, Number(newDelaySec) || 150);
      const payload = {
        sourceName:
          newSourceName.trim() || `Nguồn ${newSourceId.trim().slice(-6)}`,
        chatType: newChatType,
        groupType: newGroupType,
        customerId: newCustomerId ? Number(newCustomerId) : null,
        locationId: newLocationId ? Number(newLocationId) : null,
        replyDelaySec: delay,
        maxWaitSec: Math.max(60, delay * 2),
        isActive: true,
      };
      if (editingSourceId) {
        await httpRequest(`/zalo/sources/${editingSourceId}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        showNotify("success", "Đã cập nhật nguồn Zalo.");
      } else {
        await httpRequest("/zalo/sources", {
          method: "POST",
          body: JSON.stringify({
            zaloSourceId: newSourceId.trim(),
            autoReplyZalo: true,
            ...payload,
          }),
        });
        showNotify("success", "Đã lưu nguồn Zalo.");
      }
      resetSourceForm();
      await loadAll();
    } catch (err) {
      showNotify(
        "error",
        err instanceof Error ? err.message : "Lỗi lưu nguồn Zalo.",
      );
    } finally {
      setSavingSource(false);
    }
  };

  const handleQuickAssignCustomer = async (
    src: ZaloSourceRow,
    cusIdStr: string,
  ) => {
    if (!cusIdStr) return;
    try {
      await httpRequest(`/zalo/sources/${src.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          groupType: "customer_order",
          customerId: Number(cusIdStr),
          isActive: true,
        }),
      });
      showNotify(
        "success",
        `Đã gán "${src.sourceName || src.zaloSourceId}" thành công.`,
      );
      await loadAll();
    } catch (err) {
      showNotify(
        "error",
        err instanceof Error ? err.message : "Lỗi gán khách hàng.",
      );
    }
  };

  const handleToggleAutoReply = async (src: ZaloSourceRow) => {
    try {
      await httpRequest(`/zalo/sources/${src.id}`, {
        method: "PATCH",
        body: JSON.stringify({ autoReplyZalo: !src.autoReplyZalo }),
      });
      await loadAll();
    } catch (err) {
      showNotify("error", err instanceof Error ? err.message : "Lỗi cập nhật.");
    }
  };

  const handleDeleteSource = async (src: ZaloSourceRow) => {
    if (
      !window.confirm(`Xoá nguồn Zalo "${src.sourceName || src.zaloSourceId}"?`)
    )
      return;
    try {
      await httpRequest(`/zalo/sources/${src.id}`, { method: "DELETE" });
      showNotify("success", "Đã xoá nguồn Zalo.");
      await loadAll();
    } catch (err) {
      showNotify(
        "error",
        err instanceof Error ? err.message : "Lỗi xoá nguồn Zalo.",
      );
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
        <div className="flex items-center gap-3">
          <ZaloIcon size={40} className="shadow-sm" />
          <div>
            <h1 className="text-base font-bold text-slate-900">
              DUYỆT ĐƠN ZALO & ĐỐI CHIẾU LỊCH SỬ
            </h1>
            <p className="text-xs text-slate-500">
              Duyệt đơn AI đọc từ nhóm/cá nhân Zalo, đối chiếu file gốc và quản
              lý gán nhóm khách hàng.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => navigate("/orders")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer transition"
          >
            <ArrowLeftOutlined />
            Về Phiếu hàng
          </button>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer transition"
          >
            <ReloadOutlined spin={loading} />
            Tải lại
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
        <button
          type="button"
          onClick={() => setActiveTab("pending")}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition ${
            activeTab === "pending"
              ? "bg-sky-600 text-white shadow-sm"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          <CheckCircleOutlined />
          Đơn chờ duyệt ({visibleDraftOrders.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("logs")}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition ${
            activeTab === "logs"
              ? "bg-sky-600 text-white shadow-sm"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          <FileTextOutlined />
          Lịch sử chat & File gốc ({logs.length})
          {errorLogCount > 0 && (
            <span className="ml-1 rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] text-white">
              {errorLogCount} lỗi
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("sources")}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition ${
            activeTab === "sources"
              ? "bg-sky-600 text-white shadow-sm"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          <SettingOutlined />
          Nhóm / Cá nhân Zalo ({sources.length})
          {unassignedCount > 0 && (
            <span className="ml-1 rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] text-white">
              {unassignedCount} chờ gán
            </span>
          )}
        </button>
      </div>

      {/* TAB 1: ĐƠN CHỜ DUYỆT */}
      {activeTab === "pending" && (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600">
              Chỉ hiển thị các đơn mới đẩy từ <b>Zalo</b> đang chờ duyệt.
            </span>
            {visibleDraftOrders.length > 0 && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={bulkDeleting || bulkApproving}
                  onClick={() => void handleHideAllVisible()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-1.5 text-xs font-bold text-rose-600 hover:bg-rose-100 disabled:opacity-50"
                >
                  <DeleteOutlined />
                  {bulkDeleting
                    ? "Đang xoá..."
                    : `Xoá hết (${visibleDraftOrders.length} đơn Zalo)`}
                </button>
                <button
                  type="button"
                  disabled={bulkApproving || bulkDeleting}
                  onClick={() => void handleApproveAllVisible()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <CheckCircleOutlined />
                  {bulkApproving
                    ? "Đang duyệt..."
                    : `Duyệt tất cả (${visibleDraftOrders.length} đơn)`}
                </button>
              </div>
            )}
          </div>

          {visibleDraftOrders.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 py-12 text-center text-xs text-slate-400">
              Hiện không có đơn Zalo nào đang chờ duyệt.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {visibleDraftOrders.map((ord) => {
                const fileInfo = orderFileMap.get(ord.id);
                const isBusy = busyOrderId === ord.id;
                const dupInfo = duplicateWarningByOrderId.get(ord.id);
                return (
                  <div
                    key={ord.id}
                    className={`flex flex-col justify-between rounded-xl p-4 transition ${
                      dupInfo
                        ? "border-2 border-rose-500 bg-rose-50/50 shadow-sm"
                        : "border border-slate-200 bg-slate-50/40 hover:border-sky-300"
                    }`}
                  >
                    <div>
                      {dupInfo && (
                        <div className="mb-2.5 flex items-center justify-between gap-2 rounded-lg border border-rose-300 bg-rose-100 px-3 py-1.5 text-xs font-bold text-rose-800">
                          <span>
                            ⚠️ CẢNH BÁO TRÙNG ĐỊA ĐIỂM ({dupInfo.totalCount} đơn): Trùng với{" "}
                            {dupInfo.otherCodes.map((c) => `#${c}`).join(", ")}
                          </span>
                        </div>
                      )}
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-sm font-bold text-sky-700">
                              #{ord.code}
                            </span>
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                              Chờ duyệt
                            </span>
                            <span className="text-[11px] text-slate-500">
                              {ord.orderDate}
                            </span>
                          </div>
                          <div className="mt-1 text-sm font-bold text-slate-900">
                            {ord.locationName}
                          </div>
                          <div className="text-xs text-slate-500">
                            {ord.customerName}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-sm font-bold text-emerald-700">
                            {formatCurrencyVnd(Number(ord.totalAmount || 0))}
                          </div>
                          {fileInfo && (
                            <a
                              href={resolveFileHref(fileInfo.url)}
                              target="_blank"
                              rel="noreferrer"
                              className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-sky-600 hover:underline"
                            >
                              <LinkOutlined />
                              Xem ảnh/file gốc
                            </a>
                          )}
                        </div>
                      </div>

                      {ord.note && (
                        <div className="mt-2 rounded-md bg-white px-2.5 py-1 text-[11px] text-slate-600 border border-slate-100">
                          {ord.note}
                        </div>
                      )}

                      {editingOrderId === ord.id ? (
                        <div className="mt-2.5 space-y-2 border-t border-sky-200 pt-2.5">
                          <div className="border-b border-sky-200 pb-3">
                            <div className="mb-1 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                              Địa điểm giao hàng
                            </div>
                            <SearchableFilterSelect
                              value={editingLocationId ? String(editingLocationId) : ""}
                              onChange={(locIdStr) => {
                                const nextLocId = Number(locIdStr) || 0;
                                setEditingLocationId(nextLocId);
                                const foundLoc = locations.list.find(
                                  (l) => Number(l.id) === nextLocId,
                                );
                                if (foundLoc && Number(foundLoc.customerId) > 0) {
                                  setEditingCustomerId(Number(foundLoc.customerId));
                                }
                              }}
                              placeholder="Chọn địa điểm giao hàng..."
                              searchPlaceholder="Tìm địa điểm hoặc khách hàng..."
                              options={activeLocationOptions}
                              className="w-full"
                            />
                          </div>
                          <div className="pt-1 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                            Danh sách sản phẩm
                          </div>
                          {editingItems.map((item, idx) => {
                            const opts = getProductOptionsForCustomer(
                              editingCustomerId || ord.customerId,
                            );
                            return (
                              <div
                                key={item.key}
                                className="flex items-center gap-2"
                              >
                                <SearchableFilterSelect
                                  value={String(item.productId)}
                                  onChange={(pid) => {
                                    setEditingItems((prev) =>
                                      prev.map((x, i) =>
                                        i === idx
                                          ? { ...x, productId: Number(pid) }
                                          : x,
                                      ),
                                    );
                                  }}
                                  placeholder="Chọn sản phẩm..."
                                  searchPlaceholder="Tìm sản phẩm..."
                                  options={opts.map((p) => ({
                                    value: String(p.id),
                                    label: p.name,
                                    subLabel: p.unit || "Chai",
                                  }))}
                                  className="min-w-0 flex-1"
                                />
                                <input
                                  type="number"
                                  min={1}
                                  step={1}
                                  value={item.qty}
                                  onChange={(e) => {
                                    const q = Math.max(
                                      0,
                                      Number(e.target.value) || 0,
                                    );
                                    setEditingItems((prev) =>
                                      prev.map((x, i) =>
                                        i === idx ? { ...x, qty: q } : x,
                                      ),
                                    );
                                  }}
                                  className="h-[42px] w-24 rounded-xl border border-slate-300 bg-white px-3 text-right font-mono text-sm font-bold text-slate-900 focus:border-sky-500 focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditingItems((prev) =>
                                      prev.filter((_, i) => i !== idx),
                                    )
                                  }
                                  className="rounded p-1 text-rose-500 hover:bg-rose-50"
                                  title="Xoá món này"
                                >
                                  <CloseOutlined />
                                </button>
                              </div>
                            );
                          })}
                          <button
                            type="button"
                            onClick={() =>
                              handleAddEditItem(
                                editingCustomerId || ord.customerId,
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-dashed border-sky-300 bg-sky-50/60 px-2.5 py-1 text-[11px] font-bold text-sky-700 hover:bg-sky-100"
                          >
                            <PlusOutlined />
                            Thêm sản phẩm
                          </button>
                        </div>
                      ) : (
                        <div className="mt-2.5 space-y-1 border-t border-slate-200/70 pt-2">
                          {ord.items.map((it) => (
                            <div
                              key={it.id}
                              className="flex items-center justify-between text-xs text-slate-700"
                            >
                              <span className="truncate pr-2">
                                {it.productName}
                              </span>
                              <span className="whitespace-nowrap font-mono font-bold text-slate-900">
                                {Number(it.qtyOrdered)} {it.unit}
                                {Number(it.qtyReturned) > 0 && (
                                  <span className="ml-1.5 rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-600">
                                    Trả: {Number(it.qtyReturned)}
                                  </span>
                                )}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="mt-3.5 flex flex-wrap items-center justify-end gap-2 border-t border-slate-200/70 pt-3">
                      {editingOrderId === ord.id ? (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={handleCancelEditOrder}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                          >
                            Huỷ sửa
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleSaveEditOrder(ord, false)}
                            className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-sky-700 disabled:opacity-50"
                          >
                            <SaveOutlined />
                            Lưu thay đổi
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleSaveEditOrder(ord, true)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                          >
                            <CheckCircleOutlined />
                            Lưu & Duyệt
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleHideOrder(ord)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                          >
                            <DeleteOutlined />
                            Huỷ
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStartEditOrder(ord)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <EditOutlined />
                            Sửa đơn
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleApproveOrder(ord)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                          >
                            <CheckCircleOutlined />
                            {isBusy ? "Đang duyệt..." : "Duyệt đơn"}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: LỊCH SỬ CHAT & FILE GỐC */}
      {activeTab === "logs" && (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setLogStatusFilter("")}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  logStatusFilter === ""
                    ? "bg-slate-800 text-white shadow-xs"
                    : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                Tất cả ({logs.length})
              </button>
              <button
                type="button"
                onClick={() => setLogStatusFilter("needs_check")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  logStatusFilter === "needs_check"
                    ? "bg-rose-600 text-white shadow-xs"
                    : "border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                }`}
              >
                Cần kiểm tra ({needsCheckTotalCount})
                {errorLogCount > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] font-extrabold ${
                      logStatusFilter === "needs_check"
                        ? "bg-white/25 text-white"
                        : "bg-rose-600 text-white"
                    }`}
                  >
                    {errorLogCount} mới
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setLogStatusFilter("unread")}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  logStatusFilter === "unread"
                    ? "bg-sky-600 text-white shadow-xs"
                    : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                Chưa đọc ({unreadLogCount})
              </button>
              <button
                type="button"
                onClick={() => setLogStatusFilter("created")}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  logStatusFilter === "created"
                    ? "bg-emerald-600 text-white shadow-xs"
                    : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                Đã tạo đơn ({createdLogCount})
              </button>
              <button
                type="button"
                onClick={() => setLogStatusFilter("noise")}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  logStatusFilter === "noise"
                    ? "bg-slate-600 text-white shadow-xs"
                    : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                Tin rác ({noiseLogCount})
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={
                  bulkLogBusy ||
                  filteredLogs.every((l) => l.isRead)
                }
                onClick={() => void handleMarkAllFilteredLogsRead()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-100 disabled:opacity-45 cursor-pointer transition"
              >
                <CheckOutlined />
                Đánh dấu đã đọc tất cả
              </button>
              {noiseLogCount > 0 && (
                <button
                  type="button"
                  disabled={bulkLogBusy}
                  onClick={() => void handleDeleteNoiseLogs()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-45 cursor-pointer transition"
                >
                  <DeleteOutlined />
                  Xoá tin rác ({noiseLogCount})
                </button>
              )}
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">Thời gian</th>
                  <th className="px-3 py-2">Nhóm / Người gửi</th>
                  <th className="px-3 py-2">Loại</th>
                  <th className="px-3 py-2">Nội dung / File gốc</th>
                  <th className="px-3 py-2">Mã đơn / Địa điểm</th>
                  <th className="px-3 py-2">Trạng thái</th>
                  <th className="px-3 py-2 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredLogs.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-3 py-8 text-center text-slate-400"
                    >
                      Chưa có dữ liệu lịch sử chat Zalo.
                    </td>
                  </tr>
                ) : (
                  filteredLogs.map((l) => {
                    const badge = LOG_STATUS_MAP[l.status] || {
                      label: l.status,
                      cls: "bg-slate-100 text-slate-600 border-slate-200",
                    };
                    const isRowBusy = busyLogId === l.id;
                    return (
                      <tr
                        key={l.id}
                        className={`transition ${
                          l.isRead
                            ? "bg-slate-50/80 opacity-45 hover:opacity-75"
                            : "hover:bg-slate-50/70"
                        }`}
                      >
                        <td className="whitespace-nowrap px-3 py-2 text-[11px] text-slate-500">
                          {new Date(l.createdAt).toLocaleString("vi-VN")}
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-semibold text-slate-800">
                            {l.sourceName || l.zaloSourceId}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {l.senderName}
                          </div>
                        </td>
                        <td className="px-3 py-2 uppercase text-[10px] font-bold text-slate-600">
                          {l.inputType}
                        </td>
                        <td className="max-w-[280px] px-3 py-2">
                          {l.rawContent && (
                            <div
                              className="truncate text-slate-700"
                              title={l.rawContent}
                            >
                              {l.rawContent}
                            </div>
                          )}
                          {l.fileBackupUrl && (
                            <a
                              href={resolveFileHref(l.fileBackupUrl)}
                              target="_blank"
                              rel="noreferrer"
                              className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-sky-600 hover:underline"
                            >
                              <LinkOutlined />
                              {l.fileName || "Xem file gốc"}
                            </a>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          {l.erpOrderCode && (
                            <div className="font-mono font-bold text-emerald-700">
                              #{l.erpOrderCode}
                            </div>
                          )}
                          {l.locationResolved && (
                            <div className="text-[11px] text-slate-600">
                              {l.locationResolved}
                            </div>
                          )}
                          {l.errorMessage && (
                            <div className="text-[11px] text-rose-600">
                              {l.errorMessage}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isRowBusy}
                              onClick={() => void handleToggleLogRead(l)}
                              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold transition cursor-pointer ${
                                l.isRead
                                  ? "border-slate-200 bg-white text-slate-500 hover:bg-slate-100"
                                  : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                              }`}
                              title={
                                l.isRead
                                  ? "Bấm để bỏ đánh dấu đã đọc"
                                  : "Xác nhận đã đọc / đã kiểm tra"
                              }
                            >
                              <CheckOutlined />
                              {l.isRead ? "Đã đọc" : "Xác nhận đọc"}
                            </button>
                            <button
                              type="button"
                              disabled={isRowBusy}
                              onClick={() => void handleDeleteLog(l)}
                              className="inline-flex items-center justify-center rounded-md border border-rose-200 bg-white p-1 text-rose-600 hover:bg-rose-50 disabled:opacity-45 cursor-pointer transition"
                              title="Xoá tin nhắn này"
                            >
                              <DeleteOutlined />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: QUẢN LÝ NGUỒN ZALO */}
      {activeTab === "sources" && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <form
            onSubmit={handleCreateSource}
            className="grid grid-cols-1 gap-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 sm:grid-cols-12"
          >
            <div className="sm:col-span-2">
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                Group ID / UID *
              </label>
              <input
                type="text"
                value={newSourceId}
                onChange={(e) => setNewSourceId(e.target.value)}
                disabled={Boolean(editingSourceId)}
                placeholder="979624756890604765"
                className="h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 focus:border-sky-500 focus:outline-none disabled:bg-slate-100 disabled:text-slate-500"
                required
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                Tên nhóm / khách
              </label>
              <input
                type="text"
                value={newSourceName}
                onChange={(e) => setNewSourceName(e.target.value)}
                placeholder="VD: Test-RaDon"
                className="h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                Phân loại nhóm
              </label>
              <SearchableFilterSelect
                value={newGroupType}
                onChange={(val) =>
                  setNewGroupType(
                    (val || "customer_order") as
                      | "customer_order"
                      | "shipper"
                      | "internal",
                  )
                }
                placeholder="Khách đặt hàng"
                options={[
                  { value: "customer_order", label: "Khách đặt hàng" },
                  { value: "shipper", label: "Nhóm Ship" },
                  { value: "internal", label: "Nội bộ" },
                ]}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                Khách hàng
              </label>
              <SearchableFilterSelect
                value={newCustomerId}
                onChange={(val) => {
                  setNewCustomerId(val);
                  setNewLocationId("");
                }}
                placeholder="Chọn khách hàng"
                searchPlaceholder="Tìm khách hàng..."
                options={customers.list
                  .filter((c) => c.active !== false)
                  .map((c) => ({ value: String(c.id), label: c.name }))}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                Cơ sở cố định
              </label>
              <SearchableFilterSelect
                value={newLocationId}
                onChange={(val) => setNewLocationId(val)}
                placeholder="Cả chuỗi (AI tự nhận)"
                searchPlaceholder="Tìm cơ sở..."
                options={filteredNewLocations.map((l) => ({
                  value: String(l.id),
                  label: l.name,
                }))}
              />
            </div>
            <div className="sm:col-span-1">
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                Loại
              </label>
              <SearchableFilterSelect
                value={newChatType}
                onChange={(val) =>
                  setNewChatType(val === "personal" ? "personal" : "group")
                }
                placeholder="Nhóm"
                options={[
                  { value: "group", label: "Nhóm" },
                  { value: "personal", label: "Cá nhân" },
                ]}
              />
            </div>
            <div className="sm:col-span-1">
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                Chờ (s)
              </label>
              <input
                type="number"
                min={15}
                max={600}
                value={newDelaySec}
                onChange={(e) => setNewDelaySec(e.target.value)}
                className="h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 focus:border-sky-500 focus:outline-none"
              />
            </div>
            <div className="flex items-center justify-end gap-2 sm:col-span-12">
              {editingSourceId && (
                <button
                  type="button"
                  onClick={resetSourceForm}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                >
                  Huỷ sửa
                </button>
              )}
              <button
                type="submit"
                disabled={savingSource}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-sky-700 disabled:opacity-50"
              >
                {editingSourceId ? <EditOutlined /> : <PlusOutlined />}
                {editingSourceId ? "Lưu cập nhật" : "Thêm nguồn Zalo"}
              </button>
            </div>
          </form>

          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">Tên nhóm / nguồn</th>
                  <th className="px-3 py-2">Zalo ID</th>
                  <th className="px-3 py-2">Phân loại</th>
                  <th className="px-3 py-2">Khách hàng / Cơ sở</th>
                  <th className="px-3 py-2 text-center">Chờ gom</th>
                  <th className="px-3 py-2 text-center">Tự trả lời Zalo</th>
                  <th className="px-3 py-2 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sources.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-3 py-8 text-center text-slate-400"
                    >
                      Chưa có nguồn Zalo nào. Khi có nhóm nhắn tin tới, nó sẽ tự
                      hiện ở đây để bạn gán 1-click!
                    </td>
                  </tr>
                ) : (
                  sources.map((s) => {
                    const gBadge = GROUP_TYPE_LABEL[s.groupType] || {
                      label: s.groupType,
                      cls: "bg-slate-100 text-slate-700",
                    };
                    return (
                      <tr key={s.id} className="hover:bg-slate-50/70">
                        <td className="px-3 py-2 font-semibold text-slate-800">
                          {s.sourceName || "—"}
                          <span className="ml-1.5 rounded bg-slate-100 px-1 py-0.5 text-[10px] font-normal text-slate-500">
                            {s.chatType === "personal" ? "Cá nhân" : "Nhóm"}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px] text-slate-600">
                          {s.zaloSourceId}
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${gBadge.cls}`}
                          >
                            {gBadge.label}
                          </span>
                        </td>
                        <td className="px-3 py-2">
                          {s.groupType === "unassigned" ? (
                            <SearchableFilterSelect
                              value=""
                              onChange={(val) =>
                                void handleQuickAssignCustomer(s, val)
                              }
                              placeholder="Gán nhanh vào Khách hàng"
                              searchPlaceholder="Tìm khách hàng..."
                              className="!w-56"
                              options={customers.list
                                .filter((c) => c.active !== false)
                                .map((c) => ({
                                  value: String(c.id),
                                  label: c.name,
                                }))}
                            />
                          ) : (
                            <div>
                              <div className="font-semibold text-slate-800">
                                {s.customer?.name || "—"}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {s.location?.name || "Cả chuỗi (AI tự nhận)"}
                              </div>
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2 text-center font-mono">
                          {s.replyDelaySec}s
                        </td>
                        <td className="px-3 py-2 text-center">
                          <button
                            type="button"
                            onClick={() => void handleToggleAutoReply(s)}
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              s.autoReplyZalo
                                ? "bg-emerald-100 text-emerald-700"
                                : "bg-slate-100 text-slate-500"
                            }`}
                          >
                            {s.autoReplyZalo ? "Bật" : "Tắt"}
                          </button>
                        </td>
                        <td className="px-3 py-2 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleStartEditSource(s)}
                              className="rounded p-1 text-sky-600 hover:bg-sky-50"
                              title="Chỉnh sửa nguồn Zalo"
                            >
                              <EditOutlined />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteSource(s)}
                              className="rounded p-1 text-rose-500 hover:bg-rose-50"
                              title="Xoá nguồn Zalo"
                            >
                              <DeleteOutlined />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
