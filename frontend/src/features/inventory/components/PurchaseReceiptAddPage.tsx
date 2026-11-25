import React, { useState, useMemo, useEffect, useCallback } from "react";
import { useNavigate, useLocation, useParams } from "react-router-dom";
import {
  PlusCircleOutlined,
  UnorderedListOutlined,
  SearchOutlined,
  CheckOutlined,
  DeleteOutlined,
  ShopOutlined,
  ArrowLeftOutlined,
  EyeOutlined,
  CloseOutlined,
  InboxOutlined,
  SlidersOutlined,
} from "@ant-design/icons";
import { Select, MenuItem, FormControl, ListSubheader } from "@mui/material";
import { commonSelectSx, commonMenuProps } from "../../../styles/commonUiTheme";
import {
  DateRangePicker,
  DateRangePickerValue,
} from "../../../components/ui/DateRangePicker";
import { format } from "date-fns";
import {
  useCreatePurchaseReceiptMutation,
  useUpdatePurchaseReceiptMutation,
  useInventoryCatalogs,
  usePurchaseReceipts,
} from "../hooks/useInventory";
import {
  convertNumberToVietnameseWords,
  formatCurrencyVnd,
  formatDisplayDate,
  formatQuantity,
  getSystemToday,
  parseOrderDate,
} from "../../../lib/formatters";
import { showNotify } from "../../../lib/notify";
import { PurchaseReceiptGroup } from "../types/inventory.types";

export interface DraftReceiptItem {
  rowKey: string;
  materialId: number;
  materialCode: string;
  materialName: string;
  unit: string;
  qty: string;
  unitPrice: string;
  vatRate: string; // Mặc định là '0' (%)
  note: string;
}

const MATERIAL_CATEGORIES = [
  "Tất cả",
  "Trà & Cốt trà",
  "Bột & Sữa",
  "Topping & Thạch",
  "Siro & Đường",
  "Bao bì & Chai lọ",
];

const DEFAULT_MATERIAL_PRICES: Record<string, number> = {
  "NL-TRA-ASSAM": 220000,
  "NL-TRA-OLONG": 310000,
  "NL-BOT-SUA": 93000,
  "NL-TRANCHAU": 45000,
  "NL-DUONG-MIA": 40000,
  "NL-THACH-DUA": 38000,
  "NL-KEM-BEOCL": 85000,
};

function getMaterialCategory(m: { name: string; code: string }): string {
  const text = `${m.name} ${m.code}`.toLowerCase();
  if (
    text.includes("trà") ||
    text.includes("tra") ||
    text.includes("olong") ||
    text.includes("assam")
  ) {
    return "Trà & Cốt trà";
  }
  if (
    text.includes("bột") ||
    text.includes("bot") ||
    text.includes("sữa") ||
    text.includes("sua") ||
    text.includes("kem")
  ) {
    return "Bột & Sữa";
  }
  if (
    text.includes("trân châu") ||
    text.includes("tranchau") ||
    text.includes("thạch") ||
    text.includes("panna")
  ) {
    return "Topping & Thạch";
  }
  if (
    text.includes("đường") ||
    text.includes("duong") ||
    text.includes("siro") ||
    text.includes("syrup")
  ) {
    return "Siro & Đường";
  }
  if (
    text.includes("bao bì") ||
    text.includes("chai") ||
    text.includes("ly") ||
    text.includes("nắp") ||
    text.includes("túi")
  ) {
    return "Bao bì & Chai lọ";
  }
  return "Trà & Cốt trà";
}

export const PurchaseReceiptAddPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { code: routeReceiptCode } = useParams<{ code?: string }>();

  const todayStr = useMemo(() => format(getSystemToday(), "yyyy-MM-dd"), []);

  const { data: catalogs } = useInventoryCatalogs();
  const suppliers = catalogs?.suppliers ?? [];
  const materials = catalogs?.materials ?? [];

  // Xác định chế độ: Sửa hay Tạo mới
  const stateReceipt = (location.state as any)?.receipt as
    | PurchaseReceiptGroup
    | undefined;
  const isEditMode = Boolean(routeReceiptCode || stateReceipt);

  const { data: existingReceipts = [] } = usePurchaseReceipts({});
  const editReceipt = useMemo(() => {
    if (stateReceipt) return stateReceipt;
    if (routeReceiptCode) {
      return (
        existingReceipts.find((r) => r.receiptCode === routeReceiptCode) || null
      );
    }
    return null;
  }, [stateReceipt, routeReceiptCode, existingReceipts]);

  // Form states
  const [receiptCode, setReceiptCode] = useState<string>("");
  const [receiptDate, setReceiptDate] = useState<string>(todayStr);
  const [selectedSupplierId, setSelectedSupplierId] = useState<number>(0);
  const [generalNote, setGeneralNote] = useState<string>("");
  const [draftLines, setDraftLines] = useState<DraftReceiptItem[]>([]);

  // Search & Bộ lọc tabs danh mục nguyên vật liệu (Chuẩn giao diện bên tạo đơn)
  const [materialSearch, setMaterialSearch] = useState<string>("");
  const [selectedCategoryTab, setSelectedCategoryTab] =
    useState<string>("Tất cả");
  const [selectedSupplierFilter, setSelectedSupplierFilter] =
    useState<string>("all");

  // Modal xem trước phiếu nhập kho
  const [isPreviewModalOpen, setIsPreviewModalOpen] = useState<boolean>(false);
  const [supplierSearchModal, setSupplierSearchModal] = useState<string>("");

  const filteredSuppliersList = useMemo(() => {
    if (!supplierSearchModal.trim()) return suppliers;
    const q = supplierSearchModal.toLowerCase();
    return suppliers.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q) ||
        (s.phone && s.phone.includes(q)),
    );
  }, [suppliers, supplierSearchModal]);

  const dateRangeValue = useMemo<DateRangePickerValue>(() => {
    const d = parseOrderDate(receiptDate) || getSystemToday();
    return { from: d, to: d };
  }, [receiptDate]);

  const handleDateRangeChange = (val: DateRangePickerValue) => {
    if (val.from) {
      setReceiptDate(format(val.from, "yyyy-MM-dd"));
    }
  };

  // Khởi tạo form khi sửa hoặc tạo mới
  useEffect(() => {
    if (isEditMode && editReceipt) {
      setReceiptCode(editReceipt.receiptCode);
      setReceiptDate(editReceipt.receiptDate);
      setSelectedSupplierId(editReceipt.supplierId);
      setGeneralNote(editReceipt.lines[0]?.note ?? "");
      setDraftLines(
        editReceipt.lines.map((l, idx) => ({
          rowKey: `line-${idx}-${Date.now()}`,
          materialId: l.materialId,
          materialCode: l.materialCode,
          materialName: l.materialName,
          unit: l.unit,
          qty: String(l.qty),
          unitPrice: String(l.unitPrice),
          vatRate: '0',
          note: l.note ?? "",
        })),
      );
    } else if (
      !isEditMode &&
      suppliers.length > 0 &&
      selectedSupplierId === 0
    ) {
      setSelectedSupplierId(suppliers[0]?.id ?? 0);
      if (materials.length > 0 && draftLines.length === 0) {
        const firstMat = materials[0];
        setDraftLines([
          {
            rowKey: `line-${Date.now()}`,
            materialId: firstMat.id,
            materialCode: firstMat.code,
            materialName: firstMat.name,
            unit: firstMat.unit,
            qty: "10",
            unitPrice: String(DEFAULT_MATERIAL_PRICES[firstMat.code] || 50000),
            vatRate: '0',
            note: "",
          },
        ]);
      }
    }
  }, [isEditMode, editReceipt, suppliers, materials]);

  const createReceiptMutation = useCreatePurchaseReceiptMutation();
  const updateReceiptMutation = useUpdatePurchaseReceiptMutation();

  // Tra cứu nguyên liệu theo ID
  const materialMap = useMemo(
    () => new Map(materials.map((m) => [m.id, m])),
    [materials],
  );

  // Lọc danh mục nguyên vật liệu để chọn nhanh
  const filteredCatalogMaterials = useMemo(() => {
    let list = materials;
    if (selectedSupplierFilter !== "all") {
      list = list.filter(
        (m) => String(m.supplierId) === selectedSupplierFilter,
      );
    }
    if (selectedCategoryTab !== "Tất cả") {
      list = list.filter((m) => getMaterialCategory(m) === selectedCategoryTab);
    }
    if (materialSearch.trim()) {
      const q = materialSearch.toLowerCase();
      list = list.filter(
        (m) =>
          m.name.toLowerCase().includes(q) ||
          m.code.toLowerCase().includes(q) ||
          m.unit.toLowerCase().includes(q) ||
          (m.supplierName && m.supplierName.toLowerCase().includes(q)),
      );
    }
    return list;
  }, [materials, selectedSupplierFilter, selectedCategoryTab, materialSearch]);

  // Toggle chọn nguyên liệu vào phiếu (Chuẩn checkbox bên tạo đơn)
  const handleToggleMaterial = (material: (typeof materials)[0]) => {
    const isChecked = draftLines.some((l) => l.materialId === material.id);
    if (isChecked) {
      if (draftLines.length <= 1) {
        showNotify("info", "Phiếu nhập cần có ít nhất 1 dòng nguyên liệu");
        return;
      }
      setDraftLines((prev) => prev.filter((l) => l.materialId !== material.id));
      showNotify("info", `Đã bỏ chọn ${material.name}`);
    } else {
      const defaultPrice = DEFAULT_MATERIAL_PRICES[material.code] || 50000;
      setDraftLines((prev) => [
        ...prev,
        {
          rowKey: `line-${Date.now()}-${prev.length + 1}`,
          materialId: material.id,
          materialCode: material.code,
          materialName: material.name,
          unit: material.unit,
          qty: "10",
          unitPrice: String(defaultPrice),
          vatRate: '0',
          note: "",
        },
      ]);
      showNotify("success", `Đã thêm ${material.name} vào phiếu nhập`);
    }
  };

  // Thêm dòng trống thủ công
  const handleAddEmptyDraftLine = useCallback(() => {
    const defaultMat = materials[0];
    setDraftLines((prev) => [
      ...prev,
      {
        rowKey: `line-${Date.now()}-${prev.length + 1}`,
        materialId: defaultMat?.id ?? 0,
        materialCode: defaultMat?.code ?? '',
        materialName: defaultMat?.name ?? '',
        unit: defaultMat?.unit ?? 'kg',
        qty: '1',
        unitPrice: '0',
        vatRate: '0',
        note: '',
      },
    ]);
  }, [materials]);

  // Xóa dòng
  const handleRemoveDraftLine = useCallback((rowKey: string) => {
    setDraftLines((prev) =>
      prev.length > 1 ? prev.filter((l) => l.rowKey !== rowKey) : prev,
    );
  }, []);

  // Cập nhật trường trong dòng
  const handleUpdateDraftLine = useCallback(
    (
      rowKey: string,
      field: keyof Omit<DraftReceiptItem, "rowKey">,
      value: string | number,
    ) => {
      setDraftLines((prev) =>
        prev.map((line) => {
          if (line.rowKey !== rowKey) return line;
          if (field === "materialId") {
            const mat = materialMap.get(Number(value));
            return {
              ...line,
              materialId: Number(value),
              materialCode: mat?.code ?? line.materialCode,
              materialName: mat?.name ?? line.materialName,
              unit: mat?.unit ?? line.unit,
            };
          }
          return { ...line, [field]: value };
        }),
      );
    },
    [materialMap],
  );

  // Tính tổng
  const draftCalculations = useMemo(() => {
    let subtotal = 0;
    let totalVat = 0;
    let grandTotal = 0;
    let totalQty = 0;

    const lineSubtotals: number[] = [];
    const lineVats: number[] = [];
    const lineTotals: number[] = [];

    draftLines.forEach((line) => {
      const qtyNum = Number(line.qty);
      const priceNum = Number(line.unitPrice);
      const vatNum = Number(line.vatRate !== undefined ? line.vatRate : 0) || 0;
      if (
        Number.isNaN(qtyNum) ||
        Number.isNaN(priceNum) ||
        qtyNum <= 0 ||
        priceNum < 0
      ) {
        lineSubtotals.push(0);
        lineVats.push(0);
        lineTotals.push(0);
        return;
      }
      totalQty += qtyNum;
      const lineSubtotal = Math.round(qtyNum * priceNum * 100) / 100;
      const lineVat = Math.round(lineSubtotal * (vatNum / 100));
      const lineTotal = lineSubtotal + lineVat;

      subtotal += lineSubtotal;
      totalVat += lineVat;
      grandTotal += lineTotal;

      lineSubtotals.push(lineSubtotal);
      lineVats.push(lineVat);
      lineTotals.push(lineTotal);
    });

    return {
      lineSubtotals,
      lineVats,
      lineTotals,
      totalQty,
      subtotal,
      totalVat,
      grandTotal,
    };
  }, [draftLines]);

  const amountInWords = convertNumberToVietnameseWords(
    draftCalculations.grandTotal,
  );
  const selectedSupplierObj = suppliers.find(
    (s) => s.id === selectedSupplierId,
  );

  // Lưu hoặc Cập nhật phiếu nhập
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!selectedSupplierId) {
      showNotify("error", "Vui lòng chọn nhà cung cấp cho phiếu nhập!");
      return;
    }

    if (draftLines.length === 0) {
      showNotify(
        "error",
        "Vui lòng chọn ít nhất 1 nguyên vật liệu để nhập kho!",
      );
      return;
    }

    for (const line of draftLines) {
      if (!line.materialName?.trim()) {
        showNotify(
          "error",
          "Vui lòng nhập tên nguyên vật liệu cho tất cả các dòng!",
        );
        return;
      }
      if (Number(line.qty) <= 0 || Number.isNaN(Number(line.qty))) {
        showNotify(
          "error",
          `Số lượng nhập của "${line.materialName || "nguyên liệu"}" phải lớn hơn 0!`,
        );
        return;
      }
      if (Number(line.unitPrice) < 0 || Number.isNaN(Number(line.unitPrice))) {
        showNotify(
          "error",
          `Đơn giá nhập của "${line.materialName || "nguyên liệu"}" không hợp lệ!`,
        );
        return;
      }
    }

    const payload = {
      receiptCode: receiptCode.trim() || undefined,
      receiptDate,
      supplierId: selectedSupplierId,
      note: generalNote.trim() || undefined,
      items: draftLines.map((l) => {
        const matched = materials.find(
          (m) => m.name.toLowerCase() === l.materialName.trim().toLowerCase(),
        );
        return {
          materialId: matched
            ? matched.id
            : l.materialId || materials[0]?.id || 1,
          qty: String(l.qty),
          unitPrice: String(l.unitPrice),
          note: l.note.trim() || undefined,
        };
      }),
    };

    try {
      if (isEditMode && editReceipt) {
        await updateReceiptMutation.mutateAsync({
          receiptCode: editReceipt.receiptCode,
          payload,
        });
        showNotify(
          "success",
          `Đã cập nhật phiếu nhập ${editReceipt.receiptCode} thành công!`,
        );
      } else {
        const created = await createReceiptMutation.mutateAsync(payload);
        showNotify(
          "success",
          `Đã tạo phiếu nhập ${created.receiptCode} thành công!`,
        );
      }
      navigate("/inventory/purchases");
    } catch (err) {
      console.error('[PurchaseReceiptAddPage] Lỗi lưu phiếu nhập kho:', err);
      showNotify(
        "error",
        err instanceof Error ? err.message : "Không thể lưu phiếu nhập kho.",
      );
    }
  };

  return (
    <div className="space-y-4 w-full pb-16">
      {/* NÚT QUAY LẠI (ĐÃ BỎ DÒNG BREADCRUMB BỊ LẶP 2 LẦN) */}
      <div className="flex items-center justify-end pb-0.5 px-0.5">
        <button
          type="button"
          onClick={() => navigate("/inventory/purchases")}
          className="flex items-center gap-1.5 text-xs text-slate-600 hover:text-slate-900 font-bold hover:underline cursor-pointer transition"
        >
          <ArrowLeftOutlined />
          <span>Về danh sách phiếu nhập</span>
        </button>
      </div>

      {/* FORM CHÍNH */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden"
      >
        {/* HEADER ĐEN CHUẨN TRANG TẠO ĐƠN HÀNG */}
        <div className="bg-[#0f172a] text-white px-5 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <PlusCircleOutlined className="text-base text-emerald-400" />
            <h1 className="text-sm font-extrabold uppercase tracking-wider text-white">
              {isEditMode
                ? `CHỈNH SỬA PHIẾU NHẬP KHO: ${receiptCode || editReceipt?.receiptCode}`
                : "TẠO PHIẾU NHẬP KHO NGUYÊN VẬT LIỆU"}
            </h1>
          </div>
          {draftLines.length > 0 && (
            <div className="text-xs font-semibold text-slate-300 flex items-center gap-2">
              <span>
                Đã chọn{" "}
                <strong className="text-white">{draftLines.length}</strong> dòng
                NL ({draftCalculations.totalQty})
              </span>
              <span>•</span>
              <span>
                Tổng:{" "}
                <strong className="text-emerald-400">
                  {formatCurrencyVnd(draftCalculations.grandTotal)}
                </strong>
              </span>
            </div>
          )}
        </div>

        {/* NỘI DUNG FORM */}
        <div className="p-5 sm:p-6 space-y-6">
          {/* KHỐI 1: THÔNG TIN PHIẾU NHẬP & NHÀ CUNG CẤP */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-3 shadow-2xs">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700">
              <ShopOutlined className="text-blue-600 text-sm" />
              <span>Thông tin nhà cung cấp &amp; phiếu nhập</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {/* Nhà cung cấp - Custom Select chuẩn giao diện hệ thống */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Nhà cung cấp <span className="text-rose-600">*</span>
                </label>
                <FormControl fullWidth size="small">
                  <Select
                    value={selectedSupplierId ? String(selectedSupplierId) : ""}
                    onChange={(e) =>
                      setSelectedSupplierId(Number(e.target.value))
                    }
                    onClose={() => setSupplierSearchModal("")}
                    displayEmpty
                    renderValue={(selected) => {
                      if (!selected || selected === "0") {
                        return (
                          <span className="text-slate-500 font-normal">
                            -- Chọn nhà cung cấp --
                          </span>
                        );
                      }
                      const found = suppliers.find(
                        (s) => String(s.id) === String(selected),
                      );
                      return (
                        <span className="font-semibold text-slate-800 truncate">
                          {found ? `${found.name} (${found.code})` : selected}
                        </span>
                      );
                    }}
                    startAdornment={
                      <div className="w-5 h-5 rounded-md bg-amber-50 border border-amber-100 flex items-center justify-center text-amber-600 mr-2 shrink-0">
                        <ShopOutlined className="text-xs" />
                      </div>
                    }
                    sx={commonSelectSx}
                    MenuProps={commonMenuProps}
                  >
                    {/* Search nhanh nhà cung cấp */}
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
                          placeholder="Tìm nhanh nhà cung cấp..."
                          value={supplierSearchModal}
                          onChange={(e) =>
                            setSupplierSearchModal(e.target.value)
                          }
                          className="w-full pl-8 pr-7 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-slate-50 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-blue-500 focus:outline-none transition shadow-2xs"
                          autoFocus
                        />
                        {supplierSearchModal && (
                          <button
                            type="button"
                            onClick={() => setSupplierSearchModal("")}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs font-bold"
                          >
                            ×
                          </button>
                        )}
                      </div>
                    </ListSubheader>

                    {filteredSuppliersList.map((s) => (
                      <MenuItem
                        key={s.id}
                        value={String(s.id)}
                        sx={{
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "flex-start",
                          py: 1.25,
                          px: 2,
                          my: 0.25,
                          borderRadius: "8px",
                          borderBottom: "1px solid #f8fafc",
                          "&:hover": { bgcolor: "#f8fafc" },
                          "&.Mui-selected": {
                            bgcolor: "#eff6ff",
                            "&:hover": { bgcolor: "#dbeafe" },
                          },
                        }}
                      >
                        <div className="font-bold text-slate-900 text-[13px] leading-tight">
                          {s.name}
                        </div>
                        <div className="text-[11.5px] text-slate-500 font-normal mt-0.5">
                          Mã:{" "}
                          <span className="font-mono text-slate-700 font-semibold">
                            {s.code}
                          </span>
                          {s.phone ? ` · Hotline: ${s.phone}` : ""}
                        </div>
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </div>

              {/* Ngày nhập kho - DateRangePicker đồng bộ chuẩn giao diện */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Ngày nhập kho <span className="text-rose-600">*</span>
                </label>
                <DateRangePicker
                  value={dateRangeValue}
                  onChange={handleDateRangeChange}
                  className="w-full"
                />
              </div>

              {/* Mã phiếu nhập */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Mã phiếu nhập (Bỏ trống để tự sinh)
                </label>
                <input
                  type="text"
                  value={receiptCode}
                  onChange={(e) => setReceiptCode(e.target.value)}
                  placeholder="VD: PN-20261109-01"
                  className="w-full h-[42px] rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-mono font-bold text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none transition shadow-2xs"
                />
              </div>
            </div>

            {/* Ghi chú */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Ghi chú phiếu nhập
              </label>
              <input
                type="text"
                value={generalNote}
                onChange={(e) => setGeneralNote(e.target.value)}
                placeholder="Ghi chú giao nhận, số hóa đơn đỏ NCC, biển số xe giao, lưu ý bảo quản..."
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none shadow-2xs"
              />
            </div>
          </div>

          {/* KHỐI 2: CHỌN NGUYÊN VẬT LIỆU (BỘ LỌC VÀ LIST DANH SÁCH GIỐNG BÊN TẠO ĐƠN) */}
          <div className="rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
            {/* Header đen của Khối Danh mục */}
            <div className="bg-[#0f172a] text-white px-4 py-2.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <UnorderedListOutlined className="text-emerald-400 text-sm" />
                <span className="text-xs font-bold text-white uppercase tracking-wide">
                  Chọn nguyên vật liệu (Bấm để thêm nhanh vào phiếu)
                </span>
              </div>
              <span className="text-[11px] font-medium text-slate-300">
                Hiển thị {filteredCatalogMaterials.length} nguyên liệu (cuộn để
                xem thêm)
              </span>
            </div>

            <div className="p-4 space-y-3 bg-white">
              {/* Ô TÌM KIẾM NGUYÊN LIỆU FULL-WIDTH (GIỐNG BÊN TẠO ĐƠN) */}
              <div className="relative">
                <SearchOutlined className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm pointer-events-none" />
                <input
                  type="text"
                  placeholder="Tìm kiếm nguyên vật liệu theo tên, mã SKU, ĐVT..."
                  value={materialSearch}
                  onChange={(e) => setMaterialSearch(e.target.value)}
                  className="w-full h-10 pl-10 pr-8 text-sm font-semibold rounded-lg border border-slate-200 bg-white text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none transition shadow-2xs"
                />
                {materialSearch && (
                  <button
                    type="button"
                    onClick={() => setMaterialSearch("")}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-sm font-bold cursor-pointer"
                  >
                    ×
                  </button>
                )}
              </div>

              {/* BỘ LỌC CHIP PHÂN LOẠI NHÓM NGUYÊN LIỆU (CHUẨN THEO BÊN TẠO ĐƠN) */}
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 pt-0.5 no-scrollbar">
                  {MATERIAL_CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategoryTab(cat)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                        selectedCategoryTab === cat
                          ? "bg-slate-900 text-white shadow-2xs"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                {/* LỌC THEO NHÀ CUNG CẤP - MUI SELECT ĐỒNG BỘ CHUẨN GIAO DIỆN HỆ THỐNG */}
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-slate-500 font-medium whitespace-nowrap">
                    Lọc NCC:
                  </span>
                  <FormControl size="small" sx={{ minWidth: 200 }}>
                    <Select
                      value={selectedSupplierFilter}
                      onChange={(e) =>
                        setSelectedSupplierFilter(e.target.value)
                      }
                      displayEmpty
                      renderValue={(selected) => {
                        if (!selected || selected === "all") {
                          return (
                            <span className="font-semibold text-slate-700 text-xs">
                              Tất cả nhà cung cấp
                            </span>
                          );
                        }
                        const found = suppliers.find(
                          (s) => String(s.id) === String(selected),
                        );
                        return (
                          <span className="font-bold text-slate-900 text-xs truncate">
                            {found ? `${found.name} (${found.code})` : selected}
                          </span>
                        );
                      }}
                      sx={{
                        ...commonSelectSx,
                        height: "36px",
                        fontSize: "12px",
                        "& .MuiSelect-select": { py: "6px", px: "12px" },
                      }}
                      MenuProps={commonMenuProps}
                    >
                      <MenuItem
                        value="all"
                        sx={{
                          fontSize: "12.5px",
                          fontWeight: 600,
                          borderRadius: "8px",
                          py: 1,
                        }}
                      >
                        Tất cả nhà cung cấp
                      </MenuItem>
                      {suppliers.map((s) => (
                        <MenuItem
                          key={s.id}
                          value={String(s.id)}
                          sx={{
                            fontSize: "12.5px",
                            fontWeight: 500,
                            borderRadius: "8px",
                            py: 1,
                          }}
                        >
                          {s.name} ({s.code})
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                </div>
              </div>

              {/* LIST DANH SÁCH NGUYÊN LIỆU DẠNG CUỘN DÒNG GỌN GÀNG (CHUẨN THEO BÊN TẠO ĐƠN) */}
              <div className="max-h-[230px] overflow-y-auto divide-y divide-slate-100 rounded-lg border border-slate-200 pr-1">
                {filteredCatalogMaterials.length > 0 ? (
                  filteredCatalogMaterials.map((m) => {
                    const isChecked = draftLines.some(
                      (l) => l.materialId === m.id,
                    );
                    const defaultPrice =
                      DEFAULT_MATERIAL_PRICES[m.code] || 50000;

                    return (
                      <div
                        key={m.id}
                        onClick={() => handleToggleMaterial(m)}
                        className={`flex items-center justify-between p-3 transition cursor-pointer ${
                          isChecked
                            ? "bg-blue-50/40 hover:bg-blue-50/70"
                            : "bg-white hover:bg-slate-50"
                        }`}
                      >
                        {/* Cột trái: Tên nguyên liệu & các nhãn tags */}
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-slate-900 text-sm min-w-[160px]">
                            {m.name}
                          </span>

                          {/* Badge Mã NL */}
                          <span className="rounded bg-blue-100 text-blue-700 px-1.5 py-0.5 text-[11px] font-bold">
                            {m.code}
                          </span>

                          {/* Badge Phân loại */}
                          <span className="rounded bg-blue-50 text-blue-600 px-1.5 py-0.5 text-[11px] font-medium border border-blue-200/50">
                            {getMaterialCategory(m)}
                          </span>

                          {/* Badge ĐVT */}
                          <span className="rounded bg-slate-100 text-slate-600 px-1.5 py-0.5 text-[11px] font-medium">
                            ĐVT:{" "}
                            <strong className="text-slate-800">{m.unit}</strong>
                          </span>

                          {/* Badge Nhà cung cấp */}
                          {m.supplierName && (
                            <span className="rounded bg-slate-100 text-slate-500 px-1.5 py-0.5 text-[11px] font-normal truncate max-w-[200px]">
                              {m.supplierName}
                            </span>
                          )}

                          {/* Badge Giá nhập tham khảo */}
                          <span className="rounded bg-emerald-50 text-emerald-700 px-1.5 py-0.5 text-[11px] font-extrabold border border-emerald-200/60">
                            Giá nhập: {formatCurrencyVnd(defaultPrice)}
                          </span>
                        </div>

                        {/* Cột phải: Checkbox màu hồng cánh sen chuẩn bên tạo đơn */}
                        <div
                          className="pl-3"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleMaterial(m);
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => handleToggleMaterial(m)}
                            className="h-4.5 w-4.5 rounded border-slate-300 text-rose-500 focus:ring-rose-400 cursor-pointer accent-rose-500"
                          />
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="p-8 text-center text-slate-400 text-xs font-semibold">
                    Không tìm thấy nguyên vật liệu phù hợp với từ khóa "
                    {materialSearch}"
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* KHỐI 3: NGUYÊN LIỆU ĐÃ CHỌN (GIAO DIỆN CHUẨN CARD VỚI FLOATING LABEL, INPUT NHẬP TAY) */}
          <div className="rounded-2xl border border-slate-200 overflow-hidden bg-white shadow-xs">
            {/* Header phân đoạn: Nguyên liệu đã chọn */}
            <div className="bg-[#0f172a] text-white px-4 py-2.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <SlidersOutlined className="text-slate-300 text-sm" />
                <span className="text-xs font-bold text-white uppercase tracking-wide">
                  Nguyên liệu đã chọn ({draftLines.length})
                </span>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleAddEmptyDraftLine}
                  className="text-[11px] font-semibold text-emerald-400 hover:text-emerald-300 transition flex items-center gap-1 cursor-pointer"
                >
                  <PlusCircleOutlined />
                  <span>+ Thêm dòng thủ công</span>
                </button>
                {draftLines.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setDraftLines([])}
                    className="text-[11px] font-semibold text-rose-400 hover:text-rose-300 underline cursor-pointer"
                  >
                    Xóa tất cả
                  </button>
                )}
              </div>
            </div>

            <div className="p-4 space-y-3">
              {draftLines.length > 0 ? (
                draftLines.map((item) => (
                  <div
                    key={item.rowKey}
                    className="flex flex-col md:flex-row md:items-center gap-3 p-3 rounded-xl border border-slate-200 bg-white hover:border-slate-300 transition"
                  >
                    {/* Cột 1: Tên nguyên liệu - LÀ INPUT CÓ THỂ NHẬP TAY / TỰ GÕ */}
                    <div className="flex-1 relative">
                      <span className="absolute -top-2 left-3 bg-white px-1 text-[10px] font-medium text-slate-500 uppercase z-10">
                        Tên nguyên liệu <span className="text-rose-500">*</span>
                      </span>
                      <input
                        type="text"
                        value={item.materialName}
                        onChange={(e) =>
                          handleUpdateDraftLine(
                            item.rowKey,
                            "materialName",
                            e.target.value,
                          )
                        }
                        placeholder="Nhập tên nguyên liệu..."
                        className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-800 focus:border-blue-500 focus:outline-none transition shadow-2xs"
                      />
                    </div>

                    {/* Cột 2: SỐ LƯỢNG * */}
                    <div className="w-full md:w-32 relative">
                      <span className="absolute -top-2 left-3 bg-white px-1 text-[10px] font-medium text-slate-500 uppercase z-10">
                        SỐ LƯỢNG <span className="text-rose-500">*</span>
                      </span>
                      <input
                        type="number"
                        min="0.001"
                        step="0.001"
                        value={item.qty}
                        onChange={(e) =>
                          handleUpdateDraftLine(
                            item.rowKey,
                            "qty",
                            e.target.value,
                          )
                        }
                        className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-black text-emerald-800 focus:border-blue-500 focus:outline-none transition shadow-2xs text-center"
                      />
                    </div>

                    {/* Cột 3: ĐƠN GIÁ NHẬP * */}
                    <div className="w-full md:w-32 relative">
                      <span className="absolute -top-2 left-3 bg-white px-1 text-[10px] font-medium text-slate-500 uppercase z-10">
                        GIÁ NHẬP <span className="text-rose-500">*</span>
                      </span>
                      <input
                        type="number"
                        min="0"
                        step="500"
                        value={item.unitPrice}
                        onChange={(e) =>
                          handleUpdateDraftLine(
                            item.rowKey,
                            "unitPrice",
                            e.target.value,
                          )
                        }
                        className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-800 focus:border-blue-500 focus:outline-none transition shadow-2xs text-right"
                      />
                    </div>

                    {/* Cột 4: ĐVT */}
                    <div className="w-full md:w-20 relative">
                      <span className="absolute -top-2 left-3 bg-white px-1 text-[10px] font-medium text-slate-500 uppercase z-10">
                        ĐVT
                      </span>
                      <input
                        type="text"
                        value={item.unit}
                        onChange={(e) =>
                          handleUpdateDraftLine(
                            item.rowKey,
                            "unit",
                            e.target.value,
                          )
                        }
                        placeholder="kg, lít..."
                        className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 focus:border-blue-500 focus:outline-none transition shadow-2xs text-center"
                      />
                    </div>

                    {/* Cột 5: VAT (%) - MẶC ĐỊNH 0% */}
                    <div className="w-full md:w-20 relative">
                      <span className="absolute -top-2 left-3 bg-white px-1 text-[10px] font-medium text-slate-500 uppercase z-10">
                        VAT (%)
                      </span>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        value={item.vatRate ?? '0'}
                        onChange={(e) =>
                          handleUpdateDraftLine(item.rowKey, 'vatRate', e.target.value)
                        }
                        className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-black text-blue-700 focus:border-blue-500 focus:outline-none transition shadow-2xs text-center"
                      />
                    </div>

                    {/* Cột 6: GHI CHÚ */}
                    <div className="w-full md:w-40 relative">
                      <span className="absolute -top-2 left-3 bg-white px-1 text-[10px] font-medium text-slate-500 uppercase z-10">
                        Ghi chú dòng
                      </span>
                      <input
                        type="text"
                        value={item.note}
                        placeholder="Số lô, date..."
                        onChange={(e) =>
                          handleUpdateDraftLine(
                            item.rowKey,
                            "note",
                            e.target.value,
                          )
                        }
                        className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-700 focus:border-blue-500 focus:outline-none transition shadow-2xs"
                      />
                    </div>

                    {/* Nút Xóa thùng rác */}
                    <button
                      type="button"
                      onClick={() => handleRemoveDraftLine(item.rowKey)}
                      title="Xóa dòng này"
                      className="h-11 w-11 shrink-0 rounded-xl border border-rose-200/80 bg-white text-rose-500 hover:bg-rose-50 hover:border-rose-300 transition flex items-center justify-center cursor-pointer shadow-2xs"
                    >
                      <DeleteOutlined className="text-base" />
                    </button>
                  </div>
                ))
              ) : (
                <div className="py-8 text-center text-slate-400 text-xs font-semibold border border-dashed border-slate-200 rounded-xl">
                  Chưa có nguyên vật liệu nào được chọn. Hãy tích chọn nguyên
                  liệu ở ô phía trên hoặc bấm "+ Thêm dòng thủ công"!
                </div>
              )}
            </div>
          </div>

          {/* KHỐI 4: XEM TRƯỚC PHIẾU NHẬP KHO (GIỐNG BÊN TẠO ĐƠN HÀNG) */}
          <div className="rounded-2xl border border-slate-200 overflow-hidden shadow-xs bg-white">
            {/* Header đen của Bảng Xem trước */}
            <div className="bg-[#0f172a] text-white px-4 py-2.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <EyeOutlined className="text-slate-300 text-sm" />
                <span className="text-xs font-bold text-white uppercase tracking-wide">
                  XEM TRƯỚC PHIẾU NHẬP KHO
                </span>
              </div>
              {draftLines.length > 0 && (
                <button
                  type="button"
                  onClick={() => setIsPreviewModalOpen(true)}
                  className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white text-[11px] font-semibold transition border border-slate-700 flex items-center gap-1.5 cursor-pointer"
                >
                  <EyeOutlined className="text-[11px] text-blue-400" />
                  <span>Xem phiếu nhập kho</span>
                </button>
              )}
            </div>

            {/* BẢNG TABLE XEM TRƯỚC */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-[#f8fafc] text-slate-700 font-bold uppercase tracking-wider border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3 w-14 text-center">STT</th>
                    <th className="px-4 py-3 w-32">MÃ NL</th>
                    <th className="px-4 py-3 min-w-[200px]">TÊN NGUYÊN VẬT LIỆU</th>
                    <th className="px-4 py-3 w-20 text-center">ĐVT</th>
                    <th className="px-4 py-3 w-24 text-right">SỐ LƯỢNG</th>
                    <th className="px-4 py-3 w-28 text-right">ĐƠN GIÁ</th>
                    <th className="px-4 py-3 w-20 text-center">VAT</th>
                    <th className="px-4 py-3 w-32 text-right">THÀNH TIỀN</th>
                    <th className="px-4 py-3 min-w-[140px]">GHI CHÚ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-800">
                  {draftLines.length > 0 ? (
                    <>
                      {draftLines.map((item, idx) => {
                        const lineTotal =
                          draftCalculations.lineTotals[idx] ?? 0;
                        return (
                          <tr key={item.rowKey} className="hover:bg-slate-50/80 transition">
                            <td className="px-4 py-2.5 text-center text-slate-400 font-semibold">{idx + 1}</td>
                            <td className="px-4 py-2.5 font-mono font-bold text-blue-600">{item.materialCode}</td>
                            <td className="px-4 py-2.5 font-bold text-slate-900">{item.materialName}</td>
                            <td className="px-4 py-2.5 text-center font-bold text-slate-600">{item.unit}</td>
                            <td className="px-4 py-2.5 text-right font-black text-emerald-700">{item.qty}</td>
                            <td className="px-4 py-2.5 text-right font-medium text-slate-700">{formatCurrencyVnd(Number(item.unitPrice) || 0)}</td>
                            <td className="px-4 py-2.5 text-center font-bold text-blue-600">{item.vatRate ?? '0'}%</td>
                            <td className="px-4 py-2.5 text-right font-black text-slate-900">{formatCurrencyVnd(lineTotal)}</td>
                            <td className="px-4 py-2.5 text-slate-500 italic">{item.note || '—'}</td>
                          </tr>
                        );
                      })}
                      {/* DÒNG 1: TỔNG TIỀN TRƯỚC THUẾ */}
                      <tr className="bg-slate-50/90 font-bold border-t border-slate-200">
                        <td colSpan={4} className="px-4 py-2.5 text-right uppercase text-slate-700 font-bold">
                          Tổng số lượng &amp; tiền trước thuế:
                        </td>
                        <td className="px-4 py-2.5 text-right font-black text-emerald-800">
                          {draftCalculations.totalQty}
                        </td>
                        <td colSpan={2} />
                        <td className="px-4 py-2.5 text-right font-extrabold text-slate-800">
                          {formatCurrencyVnd(draftCalculations.subtotal)}
                        </td>
                        <td />
                      </tr>
                      {/* DÒNG 2: TIỀN THUẾ VAT */}
                      <tr className="bg-slate-50/50 font-bold">
                        <td colSpan={7} className="px-4 py-2.5 text-right uppercase text-slate-700 font-bold">
                          Tổng tiền thuế VAT:
                        </td>
                        <td className="px-4 py-2.5 text-right font-extrabold text-blue-700">
                          {formatCurrencyVnd(draftCalculations.totalVat)}
                        </td>
                        <td />
                      </tr>
                      {/* DÒNG 3: TỔNG CỘNG GIÁ TRỊ NHẬP */}
                      <tr className="bg-slate-100 font-bold border-t border-slate-200">
                        <td colSpan={7} className="px-4 py-2.5 text-right uppercase text-slate-900 font-black">
                          TỔNG CỘNG GIÁ TRỊ NHẬP (ĐÃ CÓ VAT):
                        </td>
                        <td className="px-4 py-2.5 text-right font-black text-emerald-700 text-sm">
                          {formatCurrencyVnd(draftCalculations.grandTotal)}
                        </td>
                        <td />
                      </tr>
                      {/* DÒNG SỐ TIỀN BẰNG CHỮ */}
                      <tr>
                        <td colSpan={9} className="px-4 py-3 text-right text-slate-700 bg-white">
                          <span className="font-medium">Số tiền bằng chữ: </span>
                          <span className="font-bold text-slate-800 italic">{amountInWords}</span>
                        </td>
                      </tr>
                    </>
                  ) : (
                    <tr>
                      <td colSpan={9} className="px-4 py-8 text-center text-slate-400 text-xs">
                        Chưa có nguyên vật liệu nào trong phiếu nhập kho
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* FOOTER CÁC NÚT THAO TÁC (CHUẨN GIAO DIỆN TRANG TẠO ĐƠN HÀNG) */}
          <div className="pt-2 flex flex-col-reverse sm:flex-row items-center justify-end gap-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => navigate("/inventory/purchases")}
              className="w-full sm:w-auto h-10 px-5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 transition flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs"
            >
              <CloseOutlined className="text-xs" />
              <span>HỦY BỎ</span>
            </button>

            <button
              type="submit"
              disabled={
                createReceiptMutation.isPending ||
                updateReceiptMutation.isPending
              }
              className="w-full sm:w-auto h-10 px-6 rounded-lg bg-[#3b82f6] text-white text-xs font-extrabold hover:bg-blue-600 transition flex items-center justify-center gap-2 cursor-pointer shadow-sm active:scale-95 disabled:opacity-50"
            >
              <CheckOutlined className="text-xs font-black" />
              <span>
                {isEditMode
                  ? "LƯU THAY ĐỔI PHIẾU NHẬP"
                  : "TẠO — PHIẾU NHẬP KHO"}
              </span>
            </button>
          </div>
        </div>
      </form>

      {/* POPUP MODAL XEM TRƯỚC PHIẾU NHẬP KHO CHUẨN IN ẤN (FULL RỘNG 96VW, LOGO 3 LÁ GỌN GÀNG) */}
      {isPreviewModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2 sm:p-4 backdrop-blur-xs">
          <div className="w-full max-w-[96vw] max-h-[94vh] overflow-y-auto rounded-2xl bg-white shadow-2xl border border-slate-200">
            {/* Header Modal */}
            <div className="bg-[#0b1329] px-6 py-4 flex items-center justify-between text-white rounded-t-2xl">
              <div className="flex items-center gap-3">
                <InboxOutlined className="text-lg text-emerald-400" />
                <h3 className="text-sm font-extrabold uppercase tracking-wider">
                  Xem trước phiếu nhập kho: {receiptCode || "PN-TỰ-SINH"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsPreviewModalOpen(false)}
                className="w-8 h-8 rounded-lg hover:bg-slate-800 text-slate-300 hover:text-white flex items-center justify-center transition cursor-pointer"
                title="Đóng cửa sổ"
              >
                <CloseOutlined />
              </button>
            </div>

            {/* Nội dung Printable của phiếu nhập */}
            <div className="p-6 sm:p-8 space-y-6">
              {/* Header phiếu: Thông tin công ty & Logo 3 lá gọn gàng */}
              <div className="flex items-center gap-3.5 border-b border-slate-200 pb-5">
                <img
                  src="/logo-leaf.png"
                  alt="VietThangFood Icon"
                  className="h-16 w-auto object-contain shrink-0"
                  onError={(e) => {
                    (e.target as HTMLElement).style.display = "none";
                  }}
                />
                <div className="space-y-0.5 text-xs text-slate-700 leading-relaxed">
                  <div>
                    <span className="text-slate-500 font-medium">
                      Đơn vị nhận:{" "}
                    </span>
                    <strong className="text-sm font-black text-slate-900 uppercase">
                      CÔNG TY TNHH VIET THANG FOOD
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500 font-medium">
                      Địa chỉ:{" "}
                    </span>
                    <span className="text-slate-800">
                      Số 215 ngõ 264 Ngọc Thụy, P. Ngọc Thụy, Q. Long Biên, HN.
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 font-medium">MST: </span>
                    <span className="text-slate-800 font-medium">
                      01N8006168
                    </span>
                    <span className="mx-2 text-slate-300">·</span>
                    <span className="text-slate-500 font-medium">
                      Đại diện:{" "}
                    </span>
                    <span className="text-slate-800 font-medium">
                      Nguyễn Văn Thắng
                    </span>
                    <span className="mx-2 text-slate-300">·</span>
                    <span className="text-slate-500 font-medium">
                      Liên hệ:{" "}
                    </span>
                    <span className="text-slate-800 font-semibold">
                      086.709.9978
                    </span>
                  </div>
                </div>
              </div>

              {/* Tiêu đề phiếu & Ngày nhập */}
              <div className="text-center space-y-1">
                <h1 className="text-lg font-black text-slate-900 uppercase tracking-wide">
                  PHIẾU NHẬP KHO NGUYÊN VẬT LIỆU
                </h1>
                <div className="flex items-center justify-center gap-4 text-xs text-slate-600 font-medium">
                  <span>
                    Mã phiếu:{" "}
                    <strong className="font-mono text-slate-900">
                      {receiptCode || "PN-TỰ-SINH"}
                    </strong>
                  </span>
                  <span>·</span>
                  <span>
                    Ngày nhập:{" "}
                    <strong className="text-slate-900">
                      {formatDisplayDate(receiptDate)}
                    </strong>
                  </span>
                </div>
              </div>

              {/* Thông tin nhà cung cấp & Người tạo */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 rounded-xl p-4 text-xs border border-slate-200/80">
                <div>
                  <span className="text-slate-500 font-medium">
                    Nhà cung cấp:
                  </span>
                  <div className="text-sm font-bold text-slate-900 uppercase mt-0.5">
                    {selectedSupplierObj?.name || "Chưa chọn nhà cung cấp"}
                  </div>
                  <div className="text-slate-500 font-mono mt-0.5">
                    Mã NCC: {selectedSupplierObj?.code || "—"}{" "}
                    {selectedSupplierObj?.phone
                      ? `· SĐT: ${selectedSupplierObj.phone}`
                      : ""}
                  </div>
                </div>
                <div>
                  <span className="text-slate-500 font-medium">
                    Người lập phiếu:
                  </span>
                  <div className="text-sm font-bold text-slate-900 mt-0.5">
                    Trần Minh Quân (Thủ kho)
                  </div>
                  <div className="text-slate-500 mt-0.5">
                    Bộ phận: Quản trị kho VietThangFood
                  </div>
                </div>
              </div>

              {/* Bảng chi tiết mặt hàng */}
              <div className="overflow-x-auto rounded-xl border border-slate-300 shadow-2xs">
                <table className="min-w-full border-collapse border border-slate-300 text-xs text-left">
                  <thead className="bg-[#0f172a] text-white font-bold uppercase">
                    <tr>
                      <th className="px-3.5 py-2.5 text-center w-12 border border-slate-700">STT</th>
                      <th className="px-3.5 py-2.5 w-32 border border-slate-700">Mã NL</th>
                      <th className="px-4 py-2.5 border border-slate-700">Tên nguyên vật liệu</th>
                      <th className="px-3.5 py-2.5 text-center w-24 border border-slate-700">ĐVT</th>
                      <th className="px-3.5 py-2.5 text-right w-32 border border-slate-700">Số lượng</th>
                      <th className="px-3.5 py-2.5 text-right w-32 border border-slate-700">Đơn giá</th>
                      <th className="px-3 py-2.5 text-center w-20 border border-slate-700">VAT</th>
                      <th className="px-4 py-2.5 text-right w-40 border border-slate-700">Thành tiền</th>
                      <th className="px-4 py-2.5 border border-slate-700">Ghi chú</th>
                    </tr>
                  </thead>
                  <tbody className="bg-white">
                    {draftLines.map((line, idx) => {
                      const lineTotal = draftCalculations.lineTotals[idx] ?? 0;
                      return (
                        <tr
                          key={line.rowKey}
                          className="hover:bg-slate-50/80 transition"
                        >
                          <td className="px-3.5 py-2.5 text-center text-slate-500 font-semibold border border-slate-200">
                            {idx + 1}
                          </td>
                          <td className="px-3.5 py-2.5 font-mono font-semibold text-slate-600 border border-slate-200">
                            {line.materialCode}
                          </td>
                          <td className="px-4 py-2.5 font-bold text-slate-900 border border-slate-200">
                            {line.materialName}
                          </td>
                          <td className="px-3.5 py-2.5 text-center text-slate-600 font-semibold border border-slate-200">
                            {line.unit}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-black text-emerald-800 border border-slate-200">
                            {formatQuantity(line.qty)}
                          </td>
                          <td className="px-3.5 py-2.5 text-right text-slate-700 font-medium border border-slate-200">
                            {formatCurrencyVnd(line.unitPrice)}
                          </td>
                          <td className="px-3 py-2.5 text-center font-bold text-blue-600 border border-slate-200">
                            {line.vatRate ?? '0'}%
                          </td>
                          <td className="px-4 py-2.5 text-right font-extrabold text-slate-900 border border-slate-200">
                            {formatCurrencyVnd(lineTotal)}
                          </td>
                          <td className="px-4 py-2.5 text-slate-500 border border-slate-200">
                            {line.note || "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="bg-slate-100 font-bold border-t-2 border-slate-300">
                    <tr>
                      <td colSpan={4} className="px-4 py-2 text-right uppercase text-slate-700 font-bold border border-slate-300">
                        Tổng tiền trước thuế:
                      </td>
                      <td className="px-3.5 py-2 text-right font-black text-emerald-800 border border-slate-300">
                        {formatQuantity(draftCalculations.totalQty)}
                      </td>
                      <td colSpan={2} className="border border-slate-300 text-center text-slate-400">—</td>
                      <td className="px-4 py-2 text-right text-slate-800 font-extrabold border border-slate-300">
                        {formatCurrencyVnd(draftCalculations.subtotal)}
                      </td>
                      <td className="border border-slate-300" />
                    </tr>
                    <tr>
                      <td colSpan={7} className="px-4 py-2 text-right uppercase text-slate-700 font-bold border border-slate-300">
                        Tổng tiền thuế VAT:
                      </td>
                      <td className="px-4 py-2 text-right text-blue-700 font-extrabold border border-slate-300">
                        {formatCurrencyVnd(draftCalculations.totalVat)}
                      </td>
                      <td className="border border-slate-300" />
                    </tr>
                    <tr>
                      <td colSpan={7} className="px-4 py-2.5 text-right uppercase text-slate-900 font-black border border-slate-300">
                        TỔNG CỘNG GIÁ TRỊ NHẬP (ĐÃ CÓ VAT):
                      </td>
                      <td className="px-4 py-2.5 text-right text-emerald-800 font-black text-sm border border-slate-300">
                        {formatCurrencyVnd(draftCalculations.grandTotal)}
                      </td>
                      <td className="border border-slate-300" />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            {/* Footer Modal */}
            <div className="bg-slate-50 px-6 py-3 border-t border-slate-200 flex justify-end gap-2 rounded-b-2xl">
              <button
                type="button"
                onClick={() => setIsPreviewModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition cursor-pointer"
              >
                Đóng
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition cursor-pointer shadow-xs"
              >
                In phiếu nhập
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
