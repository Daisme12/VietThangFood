import React, { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import {
  FireOutlined,
  PrinterOutlined,
  CheckCircleOutlined,
  SearchOutlined,
  EditOutlined,
  CheckOutlined,
  CloseOutlined,
  PlusCircleOutlined,
  ExclamationCircleOutlined,
  InboxOutlined,
  AppstoreOutlined,
} from "@ant-design/icons";
import {
  getSystemToday,
  getTodayDateStr,
  getTomorrowDateStr,
  formatDisplayDate,
} from "../../lib/formatters";
import {
  DateRangePicker,
  DateRangePickerValue,
} from "../../components/ui/DateRangePicker";
import {
  KitchenProductionItem,
  getKitchenProductionList,
  updateMorningStock,
  getSharedDateFilter,
  saveSharedDateFilter,
  getDateFilteredOrders,
  syncOrdersFromBackend,
  KITCHEN_PRODUCTION_EVENT,
} from "../../lib/kitchenProductionStore";
import {
  MASTER_KEYS,
  MasterProduct,
  refreshMasterList,
  useMasterList,
} from "../../lib/masterDataStore";
import { httpRequest } from "../../lib/httpClient";
import { ProductOrderLocationsModal } from "./ProductOrderLocationsModal";
import { showNotify } from "../../lib/notify";

export const KitchenProductionPage: React.FC = () => {
  const navigate = useNavigate();

  // Ngày lọc (Đồng bộ tự động với trang Danh sách đơn hàng)
  const [selectedDayTab, setSelectedDayTab] = useState<
    "today" | "tomorrow" | null
  >(() => getSharedDateFilter().selectedDayTab);
  const [dateRange, setDateRange] = useState<DateRangePickerValue>(() => {
    const shared = getSharedDateFilter();
    return {
      from: shared.from,
      to: shared.to,
    };
  });

  // Lưu bộ lọc ngày dùng chung mỗi khi thay đổi
  useEffect(() => {
    saveSharedDateFilter(dateRange.from, dateRange.to, selectedDayTab);
  }, [dateRange, selectedDayTab]);

  // Tìm kiếm và bộ lọc
  const [searchKeyword, setSearchKeyword] = useState<string>("");
  const [viewMode, setViewMode] = useState<"table" | "split">("table");
  const [pageSize, setPageSize] = useState<50 | 100 | 200>(50);
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Đồng bộ danh mục sản phẩm để luôn lấy đúng Định mức sản xuất mới nhất từ DB
  const masterProducts = useMasterList<MasterProduct>(MASTER_KEYS.products);

  // Giá trị đang nhập trực tiếp trên ô Định mức sản xuất theo từng SKU
  const [quotaDrafts, setQuotaDrafts] = useState<Record<string, string>>({});

  // Modal Sửa nhanh tồn kho buổi sáng
  const [editingStockItem, setEditingStockItem] =
    useState<KitchenProductionItem | null>(null);
  const [inputMorningStock, setInputMorningStock] = useState<string>("0");

  // Modal Chi tiết điểm đặt hàng của món
  const [selectedProductForLocations, setSelectedProductForLocations] =
    useState<KitchenProductionItem | null>(null);

  // State danh sách sản xuất bếp (Tính trực tiếp từ danh sách đơn hàng theo đúng ngày đang lọc)
  const [items, setItems] = useState<KitchenProductionItem[]>(() =>
    getKitchenProductionList(dateRange),
  );
  const [totalApprovedCount, setTotalApprovedCount] = useState<number>(
    () => getDateFilteredOrders(dateRange).length,
  );

  // Tự động tính lại khi đổi ngày hoặc khi có sự kiện cập nhật đơn hàng / tồn kho / định mức
  useEffect(() => {
    void syncOrdersFromBackend();
  }, []);

  useEffect(() => {
    const reload = () => {
      setItems(getKitchenProductionList(dateRange));
      setTotalApprovedCount(getDateFilteredOrders(dateRange).length);
    };
    reload();
    window.addEventListener(KITCHEN_PRODUCTION_EVENT, reload);
    window.addEventListener("storage", reload);
    return () => {
      window.removeEventListener(KITCHEN_PRODUCTION_EVENT, reload);
      window.removeEventListener("storage", reload);
    };
  }, [dateRange, masterProducts.list]);

  // Xử lý chuyển tab Hôm nay / Ngày mai
  const handleToggleDay = (tab: "today" | "tomorrow") => {
    setSelectedDayTab(tab);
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

  // Ngày hiển thị định dạng DD/MM/YYYY
  const activeDateStr = useMemo(() => {
    if (selectedDayTab === "today") return getTodayDateStr();
    if (selectedDayTab === "tomorrow") return getTomorrowDateStr();
    if (dateRange.from) return formatDisplayDate(dateRange.from);
    return getTodayDateStr();
  }, [selectedDayTab, dateRange.from]);

  // Lọc danh sách theo từ khóa (ngày đã được lọc trực tiếp trong getKitchenProductionList(dateRange))
  const filteredItems = useMemo(() => {
    return items.filter((it) => {
      // Lọc từ khóa
      if (searchKeyword.trim()) {
        const kw = searchKeyword.toLowerCase();
        const matchSku = it.sku.toLowerCase().includes(kw);
        const matchName = it.name.toLowerCase().includes(kw);
        const matchCategory = (it.category || "").toLowerCase().includes(kw);
        const matchOrder = it.sourceOrders.some((so) =>
          so.orderCode.toLowerCase().includes(kw),
        );
        if (!matchSku && !matchName && !matchCategory && !matchOrder) {
          return false;
        }
      }

      return true;
    });
  }, [items, searchKeyword]);

  // NGUYÊN TẮC 2: Bật Cảnh báo đỏ "Lệch tồn kho / Chưa nhập kho sản xuất"
  const negativeStockItems = useMemo(() => {
    return filteredItems.filter(
      (it) => it.morningStock < 0 || it.isStockNegative,
    );
  }, [filteredItems]);

  // Tổng hợp số lượng (Tồn kho cộng theo tồn khả dụng thực tế >= 0, không cộng số âm)
  const summary = useMemo(() => {
    return filteredItems.reduce(
      (acc, it) => {
        acc.totalItems += 1;
        acc.totalOrderDelivery += it.orderDeliveryQty || 0;
        acc.totalEffectiveStock += Math.max(0, it.morningStock || 0);
        acc.totalShortage += it.shortageQty || 0;
        acc.totalBuffer += it.safetyBufferQty || 0;
        acc.totalPlan += it.totalPlanQty || 0;
        return acc;
      },
      {
        totalItems: 0,
        totalOrderDelivery: 0,
        totalEffectiveStock: 0,
        totalShortage: 0,
        totalBuffer: 0,
        totalPlan: 0,
      },
    );
  }, [filteredItems]);

  useEffect(() => {
    setCurrentPage(1);
  }, [activeDateStr, searchKeyword, pageSize]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const startIndex = (safeCurrentPage - 1) * pageSize;
  const paginatedItems = useMemo(
    () => filteredItems.slice(startIndex, startIndex + pageSize),
    [filteredItems, startIndex, pageSize],
  );

  // Chia danh sách làm 2 cột nếu chọn view dạng split (như popup xem đơn bếp)
  const { leftItems, rightItems } = useMemo(() => {
    const mid = Math.ceil(paginatedItems.length / 2);
    return {
      leftItems: paginatedItems.slice(0, mid),
      rightItems: paginatedItems.slice(mid),
    };
  }, [paginatedItems]);

  // Chia TOÀN BỘ danh sách thành 2 cột song song cho bản in A4 (tiết kiệm tối đa diện tích giấy)
  const { printLeftItems, printRightItems } = useMemo(() => {
    const mid = Math.ceil(filteredItems.length / 2);
    return {
      printLeftItems: filteredItems.slice(0, mid),
      printRightItems: filteredItems.slice(mid),
    };
  }, [filteredItems]);

  // Mở popup cập nhật tồn thực tế buổi sáng (Nếu đang âm thì gợi ý sẵn 0 để nhập số đếm thực tế)
  const handleOpenEditStock = (item: KitchenProductionItem) => {
    setEditingStockItem(item);
    setInputMorningStock(String(Math.max(0, item.morningStock)));
  };

  const handleSaveStock = async () => {
    if (!editingStockItem) return;
    const val = parseFloat(inputMorningStock);
    const safeVal = isNaN(val) ? 0 : val;
    updateMorningStock(editingStockItem.id, safeVal);

    const skuLower = (editingStockItem.sku || "").trim().toLowerCase();
    const nameLower = (editingStockItem.name || "").trim().toLowerCase();
    const matched = masterProducts.list.find(
      (p) =>
        (p.code || "").trim().toLowerCase() === skuLower ||
        (p.name || "").trim().toLowerCase() === nameLower,
    );

    if (matched && Number(matched.id) > 0) {
      try {
        await httpRequest("/inventory/reconcile-product-stock", {
          method: "POST",
          body: JSON.stringify({
            productId: Number(matched.id),
            wasteQty: 0,
            targetStock: safeVal,
            note: "Cập nhật tồn kho sáng từ Đơn bếp",
          }),
        });
        await refreshMasterList<MasterProduct>(MASTER_KEYS.products);
      } catch (err: any) {
        showNotify("error", err?.message || "Không thể đồng bộ tồn kho lên máy chủ!");
        return;
      }
    }

    showNotify(
      "success",
      `Đã cập nhật tồn kho ${editingStockItem.sku} thành công!`,
    );
    setEditingStockItem(null);
  };

  // Lưu Định mức sản xuất trực tiếp từ bảng Bếp về danh mục Sản phẩm (MySQL)
  const handleCommitProductionQuota = (item: KitchenProductionItem) => {
    const raw = quotaDrafts[item.sku];
    if (raw === undefined) return;

    const currentQuota = Math.max(
      0,
      Number(item.productionQuota ?? item.safetyBufferQty ?? 0),
    );
    const parsed = parseFloat(raw);
    const nextQuota = Math.max(0, isNaN(parsed) ? 0 : parsed);

    setQuotaDrafts((prev) => {
      const copy = { ...prev };
      delete copy[item.sku];
      return copy;
    });

    if (nextQuota === currentQuota) return;

    const skuLower = (item.sku || "").trim().toLowerCase();
    const nameLower = (item.name || "").trim().toLowerCase();
    const matchedProduct =
      masterProducts.list.find(
        (p) => (p.code || "").trim().toLowerCase() === skuLower,
      ) ??
      masterProducts.list.find(
        (p) => (p.name || "").trim().toLowerCase() === nameLower,
      );

    if (!matchedProduct) {
      showNotify(
        "warning",
        `Không tìm thấy sản phẩm "${item.sku}" trong danh mục sản phẩm để lưu định mức.`,
      );
      return;
    }

    masterProducts.upsert({
      ...matchedProduct,
      productionQuota: nextQuota,
    });
    showNotify(
      "success",
      `Đã cập nhật định mức sản xuất ${item.sku} = ${nextQuota.toLocaleString("vi-VN")} ${item.unit}!`,
    );
  };

  // Tính toán xem trước ngay trong popup cập nhật tồn kho
  const modalPreview = useMemo(() => {
    if (!editingStockItem) return null;
    const rawVal = parseFloat(inputMorningStock);
    const enteredStock = isNaN(rawVal) ? 0 : rawVal;
    const effectiveStock = Math.max(0, enteredStock);
    const shortage = Math.max(
      0,
      editingStockItem.orderDeliveryQty - effectiveStock,
    );
    const productionQuota = Math.max(
      0,
      editingStockItem.productionQuota ?? editingStockItem.safetyBufferQty ?? 0,
    );
    const totalCook = shortage + productionQuota;
    return {
      enteredStock,
      effectiveStock,
      shortage,
      productionQuota,
      totalCook,
    };
  }, [editingStockItem, inputMorningStock]);

  return (
    <div className="space-y-4 pb-16">
      {/* CSS CHO BẢN IN A4 NGANG (2 CỘT SONG SONG TIẾT KIỆM TỐI ĐA DIỆN TÍCH GIẤY) */}
      <style>{`
        @media print {
          @page {
            size: A4 landscape;
            margin: 6mm 8mm;
          }
          body * {
            visibility: hidden !important;
          }
          #kitchen-production-printable,
          #kitchen-production-printable * {
            visibility: visible !important;
          }
          .print-hidden,
          .print\\:hidden {
            display: none !important;
          }
          html, body, #root {
            height: auto !important;
            overflow: visible !important;
          }
          body, html {
            background: #fff !important;
            color: #000 !important;
            margin: 0 !important;
            padding: 0 !important;
          }
          #kitchen-production-printable {
            display: block !important;
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            border: none !important;
            box-shadow: none !important;
            margin: 0 !important;
            padding: 0 !important;
          }
          .print-2col-container {
            display: flex !important;
            flex-direction: row !important;
            align-items: flex-start !important;
            justify-content: space-between !important;
            gap: 12px !important;
            width: 100% !important;
          }
          .print-col-50 {
            display: block !important;
            width: 49% !important;
            max-width: 49% !important;
            flex: 0 0 49% !important;
            box-sizing: border-box !important;
          }
          .print-table-compact {
            width: 100% !important;
            border-collapse: collapse !important;
            font-size: 11px !important;
            line-height: 1.3 !important;
          }
          .print-table-compact th,
          .print-table-compact td {
            border: 1px solid #1e293b !important;
            padding: 4px 6px !important;
          }
          .print-table-compact thead th {
            background-color: #0f172a !important;
            color: #ffffff !important;
            font-weight: 800 !important;
            text-transform: uppercase !important;
            font-size: 9.5px !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .print-table-compact tbody tr:nth-child(even) {
            background-color: #f8fafc !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .print-strong-cook {
            font-weight: 900 !important;
            font-size: 12px !important;
            color: #b91c1c !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
        }
      `}</style>

      {/* SUB-HEADER ĐIỀU HƯỚNG NHANH */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 print-hidden">
        <div className="flex items-center gap-1.5 text-xs text-slate-500">
          <span
            onClick={() => navigate("/")}
            className="hover:text-blue-600 cursor-pointer font-medium"
          >
            Home
          </span>
          <span>/</span>
          <span className="font-bold text-slate-800 uppercase tracking-wide">
            KẾ HOẠCH BẾP SẢN XUẤT
          </span>
        </div>

        {/* Cụm điều hướng: Danh sách đơn hàng - Tổng bếp sản xuất - Tạo phiếu mới */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 bg-slate-200/80 p-1 rounded-xl text-xs font-bold border border-slate-300/60 overflow-x-auto whitespace-nowrap">
            <button
              type="button"
              onClick={() => navigate("/orders/list")}
              className="px-3.5 py-1.5 rounded-lg text-slate-600 hover:text-slate-900 font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircleOutlined className="text-emerald-500" />
              <span>Danh sách đơn hàng</span>
              <span className="ml-1 px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px]">
                {totalApprovedCount}
              </span>
            </button>

            <button
              type="button"
              className="px-3.5 py-1.5 rounded-lg bg-white text-slate-900 font-bold shadow-xs flex items-center gap-1.5 cursor-pointer"
            >
              <FireOutlined className="text-rose-600" />
              <span>Tổng bếp sản xuất</span>
              <span className="ml-1 px-1.5 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[10px]">
                {filteredItems.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => navigate("/kitchen/batch")}
              className="px-3.5 py-1.5 rounded-lg text-slate-600 hover:text-slate-900 font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <AppstoreOutlined className="text-blue-600" />
              <span>Quy đổi Mẻ & Nguyên liệu</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => navigate("/orders/add")}
            className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs whitespace-nowrap"
          >
            <PlusCircleOutlined />
            <span>Tạo phiếu hàng</span>
          </button>
        </div>
      </div>

      {/* THANH ĐIỀU HÀNH & THỐNG KÊ (MÀU ĐEN + CÁC BUTTON MÀU SẮC ĐẶC TRƯNG CHUẨN GỐC) */}
      <div className="bg-[#0b1329] border border-slate-800 rounded-2xl px-5 py-3 shadow-md flex items-center justify-between gap-4 overflow-x-auto whitespace-nowrap text-white print-hidden">
        {/* Nhóm bên trái: Icon + Tiêu đề + Các huy hiệu thống kê */}
        <div className="flex items-center gap-3 flex-nowrap shrink-0">
          <div className="flex items-center gap-2.5 shrink-0">
            <FireOutlined className="text-white text-base" />
            <span className="text-sm font-extrabold text-white uppercase tracking-wider">
              Tổng bếp sản xuất
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs flex-nowrap shrink-0">
            <span className="px-2.5 py-1 rounded-lg bg-white/10 text-slate-100 font-bold">
              Tổng <span className="font-extrabold text-white">{summary.totalItems}</span>
            </span>
            <span className="px-3 py-1 rounded-lg bg-rose-500/15 text-rose-300 font-bold">
              Tổng cần nấu:{" "}
              <span className="font-black text-rose-200">
                {summary.totalPlan.toLocaleString("vi-VN")} SP
              </span>
            </span>
          </div>
        </div>

        {/* Nhóm bên phải: Nút Sửa định mức an toàn, In kế hoạch & Toggle Ngày */}
        <div className="flex items-center gap-2 flex-nowrap shrink-0">
          {/* NÚT QUY ĐỔI SANG MẺ SẢN XUẤT */}
          <button
            type="button"
            onClick={() => navigate("/kitchen/batch")}
            className="px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-extrabold transition flex items-center gap-1.5 cursor-pointer shadow-xs border border-amber-400 whitespace-nowrap uppercase tracking-wide"
            title="Chuyển sang bảng quy đổi số lượng cần nấu ra Số Mẻ & Nguyên vật liệu"
          >
            <AppstoreOutlined />
            <span>Quy đổi ra Mẻ sản xuất →</span>
          </button>

          {/* NÚT IN KẾ HOẠCH BẾP (MÀU XANH LÁ NỔI BẬT) */}
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs border border-emerald-500 whitespace-nowrap uppercase tracking-wide"
            title="In bảng kế hoạch nấu cho bếp A4 ngang"
          >
            <PrinterOutlined />
            <span>In kế hoạch bếp</span>
          </button>

          {/* Nút toggle HÔM NAY / NGÀY MAI TRÊN NỀN TỐI */}
          <div className="flex items-center rounded-xl bg-slate-800/90 p-0.5 border border-slate-700/80 text-xs font-semibold shrink-0">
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

      {/* NGUYÊN TẮC 2: CẢNH BÁO ĐỎ KHI CÓ MẶT HÀNG BỊ ÂM TỒN KHO */}
      {negativeStockItems.length > 0 && (
        <div className="bg-rose-50/90 border border-rose-200 text-rose-900 rounded-2xl px-4 py-3 text-xs shadow-2xs flex items-center justify-between gap-4 print-hidden">
          <div className="flex items-center gap-3">
            <div className="h-8 w-8 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center text-base shrink-0">
              <ExclamationCircleOutlined />
            </div>
            <div>
              <div className="font-bold text-rose-950 flex items-center gap-2">
                <span>Cảnh báo lệch tồn kho / Chưa nhập kho sản xuất</span>
                <span className="px-2 py-0.5 rounded-full bg-rose-200/80 text-rose-800 text-[11px] font-extrabold">
                  {negativeStockItems.length} mặt hàng âm tồn
                </span>
              </div>
              <p className="text-[11.5px] text-rose-700 mt-0.5">
                Phát hiện{" "}
                {negativeStockItems
                  .map((i) => `${i.name} (${i.morningStock} ${i.unit})`)
                  .join(", ")}{" "}
                đang âm trên tồn kho. Hệ thống tự động đưa tồn âm về{" "}
                <strong>0</strong>
              </p>
            </div>
          </div>
        </div>
      )}

      {/* KHỐI BỘ LỌC ĐA NĂNG */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-2xs print-hidden">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
          {/* Ô Chọn ngày DateRangePicker */}
          <div className="w-full">
            <DateRangePicker
              value={dateRange}
              onChange={(val) => {
                setDateRange(val);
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

          {/* Chuyển đổi giao diện: Bảng chi tiết vs Bảng 2 cột (popup bếp) */}
          <div className="flex items-center justify-end gap-1.5">
            <span className="text-xs text-slate-500 font-medium">Bố cục:</span>
            <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-xs font-bold">
              <button
                type="button"
                onClick={() => setViewMode("table")}
                className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                  viewMode === "table"
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-600"
                }`}
              >
                Bảng đầy đủ
              </button>
              <button
                type="button"
                onClick={() => setViewMode("split")}
                className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                  viewMode === "split"
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-600"
                }`}
              >
                2 Cột (Popup Bếp)
              </button>
            </div>
          </div>
        </div>

        {/* Thanh tìm kiếm nhanh */}
        <div className="relative pt-1">
          <SearchOutlined className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 text-base pointer-events-none" />
          <input
            type="text"
            placeholder="Tìm nhanh theo mã SP, tên món, nhóm sản phẩm, mã đơn hàng..."
            value={searchKeyword}
            onChange={(e) => setSearchKeyword(e.target.value)}
            className="w-full h-11 pl-11 pr-10 text-[13.5px] font-normal rounded-xl border border-slate-200 bg-white text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none transition shadow-2xs"
          />
          {searchKeyword && (
            <button
              type="button"
              onClick={() => setSearchKeyword("")}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 text-sm font-bold w-6 h-6 flex items-center justify-center rounded-full hover:bg-slate-100 transition cursor-pointer"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {/* BẢN IN & NỘI DUNG CHÍNH */}
      <div id="kitchen-production-printable" className="space-y-4">
        {/* ======================================================== */}
        {/* BẢN IN 2 CỘT TỐI ƯU TIẾT KIỆM DIỆN TÍCH CHO BẾP SẢN XUẤT */}
        {/* ======================================================== */}
        <div className="hidden print:block w-full">
          {/* Header bản in trang trọng & súc tích */}
          <div className="border-b-2 border-slate-900 pb-2 mb-3">
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-base font-black uppercase text-slate-900 tracking-wider">
                  CÔNG TY TNHH THỰC PHẨM VIỆT THẮNG - KẾ HOẠCH NẤU BẾP
                </h1>
                <p className="text-[11px] text-slate-700 font-medium mt-0.5">
                  Ngày thực hiện:{" "}
                  <strong className="text-black">{activeDateStr}</strong> | Giờ
                  in:{" "}
                  {new Date().toLocaleTimeString("vi-VN", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}{" "}
                  {new Date().toLocaleDateString("vi-VN")}
                </p>
              </div>
              <div className="text-right text-[11px] border border-slate-800 rounded-lg px-3 py-1 bg-slate-50">
                <div className="font-bold text-slate-900">
                  Tổng món:{" "}
                  <span className="font-black text-slate-900">
                    {filteredItems.length}
                  </span>{" "}
                  | Đơn giao:{" "}
                  <span className="font-bold">
                    {summary.totalOrderDelivery.toLocaleString("vi-VN")}
                  </span>
                </div>
                <div className="font-black text-xs text-rose-700 uppercase">
                  TỔNG CẦN NẤU: {summary.totalPlan.toLocaleString("vi-VN")}
                </div>
              </div>
            </div>
          </div>

          {/* 2 CỘT SONG SONG TIẾT KIỆM TỐI ĐA DIỆN TÍCH GIẤY */}
          <div className="print-2col-container">
            {/* CỘT TRÁI */}
            <div className="print-col-50">
              <table className="print-table-compact">
                <thead>
                  <tr>
                    <th style={{ width: "22px", textAlign: "center" }}>STT</th>
                    <th style={{ width: "56px", textAlign: "left" }}>MÃ SP</th>
                    <th style={{ textAlign: "left" }}>
                      TÊN MÓN NẤU / QUY CÁCH
                    </th>
                    <th style={{ width: "36px", textAlign: "right" }}>ĐƠN</th>
                    <th style={{ width: "34px", textAlign: "center" }}>TỒN</th>
                    <th style={{ width: "42px", textAlign: "right" }}>NẤU</th>
                  </tr>
                </thead>
                <tbody>
                  {printLeftItems.map((item, idx) => (
                    <tr key={item.id || idx}>
                      <td style={{ textAlign: "center", fontWeight: "bold" }}>
                        {idx + 1}
                      </td>
                      <td style={{ fontWeight: 600 }}>{item.sku}</td>
                      <td>
                        <div
                          style={{
                            fontWeight: "bold",
                            textTransform: "uppercase",
                          }}
                        >
                          {item.name}
                        </div>
                        <div style={{ fontSize: "9px", color: "#64748b" }}>
                          {item.unit} • {item.category}
                        </div>
                      </td>
                      <td style={{ textAlign: "right", fontWeight: 600 }}>
                        {item.orderDeliveryQty}
                      </td>
                      <td style={{ textAlign: "center" }}>
                        {item.morningStock < 0 ? (
                          <span
                            style={{ color: "#b91c1c", fontWeight: "bold" }}
                          >
                            {item.morningStock}
                          </span>
                        ) : (
                          item.morningStock
                        )}
                      </td>
                      <td
                        style={{ textAlign: "right" }}
                        className="print-strong-cook"
                      >
                        {item.totalPlanQty === 0
                          ? "0"
                          : item.totalPlanQty.toLocaleString("vi-VN")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* CỘT PHẢI */}
            <div className="print-col-50">
              <table className="print-table-compact">
                <thead>
                  <tr>
                    <th style={{ width: "22px", textAlign: "center" }}>STT</th>
                    <th style={{ width: "56px", textAlign: "left" }}>MÃ SP</th>
                    <th style={{ textAlign: "left" }}>
                      TÊN MÓN NẤU / QUY CÁCH
                    </th>
                    <th style={{ width: "36px", textAlign: "right" }}>ĐƠN</th>
                    <th style={{ width: "34px", textAlign: "center" }}>TỒN</th>
                    <th style={{ width: "42px", textAlign: "right" }}>NẤU</th>
                  </tr>
                </thead>
                <tbody>
                  {printRightItems.map((item, idx) => (
                    <tr key={item.id || idx}>
                      <td style={{ textAlign: "center", fontWeight: "bold" }}>
                        {printLeftItems.length + idx + 1}
                      </td>
                      <td style={{ fontWeight: 600 }}>{item.sku}</td>
                      <td>
                        <div
                          style={{
                            fontWeight: "bold",
                            textTransform: "uppercase",
                          }}
                        >
                          {item.name}
                        </div>
                        <div style={{ fontSize: "9px", color: "#64748b" }}>
                          {item.unit} • {item.category}
                        </div>
                      </td>
                      <td style={{ textAlign: "right", fontWeight: 600 }}>
                        {item.orderDeliveryQty}
                      </td>
                      <td style={{ textAlign: "center" }}>
                        {item.morningStock < 0 ? (
                          <span
                            style={{ color: "#b91c1c", fontWeight: "bold" }}
                          >
                            {item.morningStock}
                          </span>
                        ) : (
                          item.morningStock
                        )}
                      </td>
                      <td
                        style={{ textAlign: "right" }}
                        className="print-strong-cook"
                      >
                        {item.totalPlanQty === 0
                          ? "0"
                          : item.totalPlanQty.toLocaleString("vi-VN")}
                      </td>
                    </tr>
                  ))}
                  {/* Nếu cột phải ít dòng hơn cột trái thì để trống cho cân xứng */}
                  {Array.from({
                    length: Math.max(
                      0,
                      printLeftItems.length - printRightItems.length,
                    ),
                  }).map((_, i) => (
                    <tr key={`empty-${i}`}>
                      <td style={{ textAlign: "center", color: "#cbd5e1" }}>
                        -
                      </td>
                      <td>&nbsp;</td>
                      <td>&nbsp;</td>
                      <td>&nbsp;</td>
                      <td>&nbsp;</td>
                      <td>&nbsp;</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* NỘI DUNG HIỂN THỊ MÀN HÌNH TƯƠNG TÁC (ẨN KHI IN) */}
        <div className="print-hidden space-y-4">
          {filteredItems.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-400 font-medium shadow-2xs">
              <FireOutlined className="text-4xl text-slate-300 mb-2 block mx-auto" />
              <span>
                Không có món nào cần sản xuất vào ngày {activeDateStr}
              </span>
            </div>
          ) : viewMode === "split" ? (
            /* GIAO DIỆN 2 CỘT GIỐNG POPUP XEM TỔNG ĐƠN HÀNG */
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
              {/* CỘT TRÁI */}
              <div className="bg-white rounded-xl overflow-hidden border border-slate-200 shadow-2xs">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-[#0f172a] text-white font-bold uppercase tracking-wider sticky top-0 z-10 shadow-xs">
                    <tr>
                      <th className="px-3.5 py-3 w-24 text-left">MÃ SP</th>
                      <th className="px-3.5 py-3 text-left">TÊN MÓN NẤU</th>
                      <th className="px-2.5 py-3 w-16 text-right">ĐƠN GIAO</th>
                      <th className="px-2.5 py-3 w-24 text-center">TỒN KHO</th>
                      <th className="px-3 py-3 w-20 text-right text-rose-300">
                        TỔNG NẤU
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {leftItems.map((item, idx) => (
                      <tr
                        key={item.id || idx}
                        onClick={() => setSelectedProductForLocations(item)}
                        className="hover:bg-blue-50/70 cursor-pointer transition-colors group"
                        title="Click để xem chi tiết các điểm đã đặt món này"
                      >
                        <td className="px-3.5 py-2.5 font-medium text-slate-500 text-xs whitespace-nowrap">
                          {item.sku}
                        </td>
                        <td className="px-3.5 py-2.5">
                          <div className="font-bold text-slate-900 uppercase text-xs group-hover:text-blue-600 transition-colors">
                            {item.name}
                          </div>
                          <div className="text-[10px] text-slate-400 font-medium flex items-center justify-between gap-1">
                            <span>
                              {item.category} • {item.unit}
                            </span>
                            <span className="text-[10px] text-blue-600 font-semibold group-hover:underline">
                              {item.sourceOrders?.length || 0} điểm đặt →
                            </span>
                          </div>
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-semibold text-slate-700">
                          {item.orderDeliveryQty}
                        </td>
                        <td className="px-2.5 py-2.5 text-center whitespace-nowrap">
                          {item.morningStock < 0 ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                              <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                              <span>{item.morningStock}</span>
                            </span>
                          ) : (
                            <span className="font-semibold text-slate-700">
                              {item.morningStock}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right font-black text-rose-600 text-sm">
                          {item.totalPlanQty === 0 ? (
                            <span className="text-emerald-600 font-bold text-xs">
                              Đủ hàng
                            </span>
                          ) : (
                            item.totalPlanQty
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* CỘT PHẢI */}
              <div className="bg-white rounded-xl overflow-hidden border border-slate-200 shadow-2xs">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-[#0f172a] text-white font-bold uppercase tracking-wider sticky top-0 z-10 shadow-xs">
                    <tr>
                      <th className="px-3.5 py-3 w-24 text-left">MÃ SP</th>
                      <th className="px-3.5 py-3 text-left">TÊN MÓN NẤU</th>
                      <th className="px-2.5 py-3 w-16 text-right">ĐƠN GIAO</th>
                      <th className="px-2.5 py-3 w-24 text-center">TỒN KHO</th>
                      <th className="px-3 py-3 w-20 text-right text-rose-300">
                        TỔNG NẤU
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rightItems.length > 0 ? (
                      rightItems.map((item, idx) => (
                        <tr
                          key={item.id || idx}
                          onClick={() => setSelectedProductForLocations(item)}
                          className="hover:bg-blue-50/70 cursor-pointer transition-colors group"
                          title="Click để xem chi tiết các điểm đã đặt món này"
                        >
                          <td className="px-3.5 py-2.5 font-medium text-slate-500 text-xs whitespace-nowrap">
                            {item.sku}
                          </td>
                          <td className="px-3.5 py-2.5">
                            <div className="font-bold text-slate-900 uppercase text-xs group-hover:text-blue-600 transition-colors">
                              {item.name}
                            </div>
                            <div className="text-[10px] text-slate-400 font-medium flex items-center justify-between gap-1">
                              <span>
                                {item.category} • {item.unit}
                              </span>
                              <span className="text-[10px] text-blue-600 font-semibold group-hover:underline">
                                {item.sourceOrders?.length || 0} điểm đặt →
                              </span>
                            </div>
                          </td>
                          <td className="px-2.5 py-2.5 text-right font-semibold text-slate-700">
                            {item.orderDeliveryQty}
                          </td>
                          <td className="px-2.5 py-2.5 text-center whitespace-nowrap">
                            {item.morningStock < 0 ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                                <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                                <span>{item.morningStock}</span>
                              </span>
                            ) : (
                              <span className="font-semibold text-slate-700">
                                {item.morningStock}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right font-black text-rose-600 text-sm">
                            {item.totalPlanQty === 0 ? (
                              <span className="text-emerald-600 font-bold text-xs">
                                Đủ hàng
                              </span>
                            ) : (
                              item.totalPlanQty
                            )}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td
                          colSpan={5}
                          className="px-4 py-8 text-center text-slate-400 italic"
                        >
                          Hết danh sách
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            /* GIAO DIỆN BẢNG ĐẦY ĐỦ */
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse print-border-table">
                  <thead className="bg-[#0f172a] text-white font-bold uppercase tracking-wider sticky top-0 z-10 shadow-xs">
                    <tr>
                      <th className="px-3.5 py-3 w-12 text-center">STT</th>
                      <th className="px-3.5 py-3 w-28 text-left">MÃ SP</th>
                      <th className="px-4 py-3 text-left">
                        TÊN SẢN PHẨM / MÓN BẾP NẤU
                      </th>
                      <th className="px-3 py-3 w-16 text-center">ĐVT</th>
                      <th className="px-4 py-3 w-28 text-right font-bold">
                        ĐƠN CẦN GIAO
                      </th>
                      <th className="px-4 py-3 w-36 text-center font-bold text-amber-200">
                        TỒN KHO
                      </th>
                      <th className="px-4 py-3 w-36 text-center font-bold text-amber-300">
                        ĐỊNH MỨC SX
                      </th>
                      <th className="px-4 py-3 w-36 text-right font-black text-rose-300">
                        TỔNG CẦN NẤU
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {paginatedItems.map((item, idx) => (
                      <tr
                        key={item.id || idx}
                        className="hover:bg-slate-50/80 transition-colors group"
                      >
                        {/* STT */}
                        <td className="px-3.5 py-3 text-center text-slate-400 font-semibold">
                          {startIndex + idx + 1}
                        </td>

                        {/* Mã SP */}
                        <td className="px-3.5 py-3 font-semibold text-slate-600 whitespace-nowrap">
                          {item.sku}
                        </td>

                        {/* Tên sản phẩm */}
                        <td
                          className="px-4 py-3 cursor-pointer hover:bg-blue-50/60 transition-colors"
                          onClick={() => setSelectedProductForLocations(item)}
                          title="Click để xem chi tiết các điểm đã đặt món này"
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-slate-900 text-xs uppercase group-hover:text-blue-600 transition-colors">
                              {item.name}
                            </span>
                            <span className="text-[10.5px] px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 font-bold whitespace-nowrap">
                              {item.sourceOrders?.length || 0} điểm đặt
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 font-medium mt-0.5">
                            {item.category} {item.note && `• ${item.note}`}
                          </div>
                        </td>

                        {/* ĐVT */}
                        <td className="px-3 py-3 text-center font-medium text-slate-600">
                          {item.unit}
                        </td>

                        {/* Đơn cần giao */}
                        <td className="px-4 py-3 text-right font-bold text-slate-800 text-sm">
                          {item.orderDeliveryQty.toLocaleString("vi-VN")}
                        </td>

                        {/* Tồn kho thực tế buổi sáng (Thiết kế gọn gàng 1 dòng đồng nhất) */}
                        <td className="px-4 py-3 text-center whitespace-nowrap">
                          {item.morningStock < 0 ? (
                            <button
                              type="button"
                              onClick={() => handleOpenEditStock(item)}
                              className="h-8 min-w-[108px] px-2.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 inline-flex items-center justify-between gap-2 text-xs font-bold transition cursor-pointer whitespace-nowrap shadow-2xs"
                              title="Tồn sổ sách đang âm (Mặc định tính = 0). Click để nhập số đếm thực tế."
                            >
                              <span className="inline-flex items-center gap-1.5">
                                <span className="h-1.5 w-1.5 rounded-full bg-rose-500 shrink-0" />
                                <span className="font-black text-rose-700">
                                  {item.morningStock}
                                </span>
                                <span className="text-[10.5px] font-semibold text-rose-600">
                                  Lệch tồn
                                </span>
                              </span>
                              <EditOutlined className="text-[11px] text-rose-400 shrink-0" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleOpenEditStock(item)}
                              className="h-8 min-w-[108px] px-3 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-800 inline-flex items-center justify-between gap-2 text-xs font-bold transition cursor-pointer whitespace-nowrap"
                              title="Click để cập nhật số lượng thực tế buổi sáng"
                            >
                              <span
                                className={
                                  item.morningStock === 0
                                    ? "text-slate-400 font-semibold"
                                    : "text-slate-800 font-bold text-sm"
                                }
                              >
                                {item.morningStock.toLocaleString("vi-VN")}
                              </span>
                              <EditOutlined className="text-[11px] text-slate-400 shrink-0" />
                            </button>
                          )}
                        </td>

                        {/* Định mức sản xuất (lấy từ danh mục sản phẩm, cho phép sửa trực tiếp) */}
                        <td className="px-4 py-3 text-center whitespace-nowrap">
                          {(() => {
                            const currentQuota = Math.max(
                              0,
                              Number(
                                item.productionQuota ??
                                  item.safetyBufferQty ??
                                  0,
                              ),
                            );
                            const inputVal =
                              quotaDrafts[item.sku] !== undefined
                                ? quotaDrafts[item.sku]
                                : String(currentQuota);
                            return (
                              <input
                                type="number"
                                min={0}
                                step="1"
                                value={inputVal}
                                onChange={(e) =>
                                  setQuotaDrafts((prev) => ({
                                    ...prev,
                                    [item.sku]: e.target.value,
                                  }))
                                }
                                onBlur={() => handleCommitProductionQuota(item)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    (e.currentTarget as HTMLInputElement).blur();
                                  } else if (e.key === "Escape") {
                                    setQuotaDrafts((prev) => {
                                      const copy = { ...prev };
                                      delete copy[item.sku];
                                      return copy;
                                    });
                                    (e.currentTarget as HTMLInputElement).blur();
                                  }
                                }}
                                title="Nhập định mức sản xuất rồi nhấn Enter hoặc click ra ngoài để lưu về Sản phẩm"
                                className={`h-8 w-28 mx-auto px-2.5 rounded-lg border text-center text-xs transition focus:outline-none focus:bg-white focus:border-blue-500 focus:text-slate-900 ${
                                  currentQuota > 0
                                    ? "bg-amber-50/70 border-amber-300 text-amber-800 font-bold text-sm"
                                    : "bg-slate-50 border-slate-200 text-slate-500 font-semibold"
                                }`}
                              />
                            );
                          })()}
                        </td>

                        {/* TỔNG CẦN NẤU (NỔI BẬT NHẤT) */}
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {item.totalPlanQty === 0 ? (
                            <span className="inline-block px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-bold text-xs border border-emerald-200">
                              Đủ hàng (0)
                            </span>
                          ) : (
                            <span className="font-black text-rose-600 text-base">
                              {item.totalPlanQty.toLocaleString("vi-VN")}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>

                  {/* HÀNG TỔNG CỘNG FOOTER */}
                  <tfoot className="bg-slate-900 text-white font-bold text-xs border-t-2 border-slate-700">
                    <tr>
                      <td
                        colSpan={4}
                        className="px-4 py-3 text-right uppercase tracking-wider font-extrabold"
                      >
                        TỔNG CỘNG ({filteredItems.length} MÓN):
                      </td>
                      <td className="px-4 py-3 text-right text-sm font-black text-amber-300">
                        {summary.totalOrderDelivery.toLocaleString("vi-VN")}
                      </td>
                      <td className="px-4 py-3 text-center text-sm font-black text-slate-200">
                        {summary.totalEffectiveStock.toLocaleString("vi-VN")}
                      </td>
                      <td className="px-4 py-3 text-center text-sm font-black text-amber-300">
                        +{summary.totalBuffer.toLocaleString("vi-VN")}
                      </td>
                      <td className="px-4 py-3 text-right text-base font-black text-rose-400">
                        {summary.totalPlan.toLocaleString("vi-VN")}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* THANH PHÂN TRANG (50, 100, 200) */}
              <div className="bg-slate-50/90 border-t border-slate-200 px-4 py-3 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs print-hidden">
                <div className="flex items-center gap-3">
                  <span className="text-slate-600 font-medium">
                    Hiển thị{" "}
                    <strong className="text-slate-900">
                      {filteredItems.length === 0 ? 0 : startIndex + 1}–
                      {Math.min(startIndex + pageSize, filteredItems.length)}
                    </strong>{" "}
                    trên tổng{" "}
                    <strong className="text-slate-900">
                      {filteredItems.length}
                    </strong>{" "}
                    món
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

                  {Array.from({ length: totalPages }, (_, i) => i + 1).map(
                    (page) => (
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
                    ),
                  )}

                  <button
                    type="button"
                    disabled={safeCurrentPage >= totalPages}
                    onClick={() =>
                      setCurrentPage((p) => Math.min(totalPages, p + 1))
                    }
                    className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 font-bold hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer shadow-2xs"
                  >
                    Sau
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* MODAL CẬP NHẬT TỒN KHO THỰC TẾ BUỔI SÁNG (THIẾT KẾ ĐỒNG BỘ, HIỆN ĐẠI, CÓ XEM TRƯỚC KẾT QUẢ) */}
      {editingStockItem && modalPreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 animate-in fade-in duration-150"
          onClick={() => setEditingStockItem(null)}
        >
          <div
            className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header chuẩn đồng bộ với SafetyBufferModal */}
            <header className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-blue-50 text-blue-600 border border-blue-200 flex items-center justify-center text-lg shrink-0">
                  <InboxOutlined />
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-900 uppercase tracking-wide">
                    CẬP NHẬT TỒN KHO THỰC TẾ BUỔI SÁNG
                  </h3>
                  <p className="text-xs text-slate-500 font-medium">
                    Nhập số lượng kiểm đếm thực tế để tính lượng bếp cần nấu bù
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingStockItem(null)}
                className="h-8 w-8 rounded-lg border border-slate-200 text-slate-400 hover:text-slate-600 hover:bg-slate-50 flex items-center justify-center cursor-pointer transition"
              >
                <CloseOutlined />
              </button>
            </header>

            <div className="p-6 space-y-5">
              {/* Thông tin mặt hàng */}
              <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200 flex items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-700 text-[11px] font-bold">
                      {editingStockItem.sku}
                    </span>
                    <span className="text-xs text-slate-500 font-medium">
                      {editingStockItem.category}
                    </span>
                  </div>
                  <h4 className="font-bold text-slate-900 text-sm uppercase mt-1">
                    {editingStockItem.name}
                  </h4>
                </div>
                <div className="text-right shrink-0">
                  <span className="text-[11px] text-slate-500 block">
                    Sổ sách hiện tại
                  </span>
                  {editingStockItem.morningStock < 0 ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold mt-0.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                      <span>
                        {editingStockItem.morningStock} {editingStockItem.unit}{" "}
                        (Lệch tồn)
                      </span>
                    </span>
                  ) : (
                    <span className="text-sm font-bold text-slate-800">
                      {editingStockItem.morningStock} {editingStockItem.unit}
                    </span>
                  )}
                </div>
              </div>

              {/* Ô nhập số lượng kiểm đếm thực tế */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                    Số lượng thực tế có sẵn ({editingStockItem.unit})
                  </label>
                  <span className="text-[11px] text-slate-400">
                    Chọn nhanh hoặc nhập số
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setInputMorningStock(
                        String(
                          Math.max(0, (parseFloat(inputMorningStock) || 0) - 5),
                        ),
                      )
                    }
                    className="h-10 w-10 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold text-base flex items-center justify-center cursor-pointer transition shrink-0"
                  >
                    −
                  </button>
                  <div className="relative flex-1">
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={inputMorningStock}
                      onChange={(e) => setInputMorningStock(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleSaveStock();
                      }}
                      className="w-full h-10 px-4 pr-14 rounded-xl border border-slate-300 text-base font-black text-slate-900 focus:border-blue-600 focus:outline-none text-center"
                      autoFocus
                    />
                    <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                      {editingStockItem.unit}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setInputMorningStock(
                        String(
                          Math.max(0, (parseFloat(inputMorningStock) || 0) + 5),
                        ),
                      )
                    }
                    className="h-10 w-10 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold text-base flex items-center justify-center cursor-pointer transition shrink-0"
                  >
                    +
                  </button>
                </div>

                {/* Các nút chọn nhanh */}
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  {[0, 5, 10, 15, 20, 30, 50].map((num) => {
                    const isSelected =
                      Number(inputMorningStock) === num &&
                      inputMorningStock !== "";
                    return (
                      <button
                        key={num}
                        type="button"
                        onClick={() => setInputMorningStock(String(num))}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer border ${
                          isSelected
                            ? "bg-slate-900 text-white border-slate-900 shadow-2xs"
                            : "bg-white text-slate-700 hover:bg-slate-100 border-slate-200"
                        }`}
                      >
                        {num === 0
                          ? "0 (Hết hàng)"
                          : `${num} ${editingStockItem.unit}`}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Khối Xem trước kết quả tính mẻ nấu trực tiếp */}
              <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-4 flex items-center justify-between text-center text-xs">
                <div>
                  <span className="text-slate-500 block mb-0.5">
                    Đơn cần giao
                  </span>
                  <span className="text-sm font-bold text-slate-800">
                    {editingStockItem.orderDeliveryQty} {editingStockItem.unit}
                  </span>
                </div>
                <div className="text-slate-400 font-bold">−</div>
                <div>
                  <span className="text-slate-500 block mb-0.5">
                    Tồn tính nấu
                  </span>
                  <span className="text-sm font-bold text-emerald-700">
                    {modalPreview.effectiveStock} {editingStockItem.unit}
                  </span>
                </div>
                <div className="text-slate-400 font-bold">+</div>
                <div>
                  <span className="text-amber-700 block mb-0.5">
                    Định mức SX
                  </span>
                  <span className="text-sm font-bold text-amber-600">
                    +{modalPreview.productionQuota} {editingStockItem.unit}
                  </span>
                </div>
                <div className="text-slate-400 font-bold">=</div>
                <div>
                  <span className="text-rose-700 block mb-0.5 font-bold">
                    TỔNG CẦN NẤU
                  </span>
                  <span className="text-base font-black text-rose-600">
                    {modalPreview.totalCook} {editingStockItem.unit}
                  </span>
                </div>
              </div>
            </div>

            <footer className="bg-slate-50 border-t border-slate-200 px-6 py-3.5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingStockItem(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100 text-xs font-bold transition cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleSaveStock}
                className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <CheckOutlined />
                <span>Lưu & Cập nhật mẻ nấu</span>
              </button>
            </footer>
          </div>
        </div>
      )}

      {/* MODAL CHI TIẾT CÁC ĐIỂM ĐÃ ĐẶT SẢN PHẨM */}
      <ProductOrderLocationsModal
        isOpen={!!selectedProductForLocations}
        onClose={() => setSelectedProductForLocations(null)}
        product={selectedProductForLocations}
        sourceOrders={selectedProductForLocations?.sourceOrders || []}
      />
    </div>
  );
};
