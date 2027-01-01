import React from "react";
import {
  AppstoreOutlined,
  CopyOutlined,
  FilePdfOutlined,
  FireOutlined,
  TableOutlined,
} from "@ant-design/icons";

export interface OrderToolbarHeaderProps {
  totalOrdersCount: number;
  pghCount: number;
  pxkCount: number;
  filterType: string;
  totalAmountVnd: number;
  onlyUndelivered: boolean;
  undeliveredPghCount: number;
  selectedDayTab: "today" | "tomorrow" | null;
  onToggleOnlyUndelivered: () => void;
  onOpenDeliveryBoard: () => void;
  onOpenKitchenReport: () => void;
  onExportPdfAll: () => void;
  onOpenRolloverModal: () => void;
  onToggleDay: (tab: "today" | "tomorrow") => void;
}

export const OrderToolbarHeader: React.FC<OrderToolbarHeaderProps> = ({
  totalOrdersCount,
  pghCount,
  pxkCount,
  filterType,
  totalAmountVnd,
  onlyUndelivered,
  undeliveredPghCount,
  selectedDayTab,
  onToggleOnlyUndelivered,
  onOpenDeliveryBoard,
  onOpenKitchenReport,
  onExportPdfAll,
  onOpenRolloverModal,
  onToggleDay,
}) => {
  return (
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
            Tổng{" "}
            <span className="font-extrabold text-white">{totalOrdersCount}</span>
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-blue-500/15 text-blue-300 font-bold">
            PGH <span className="font-extrabold text-blue-200">{pghCount}</span>
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 font-bold">
            PXK{" "}
            <span className="font-extrabold text-emerald-200">{pxkCount}</span>
          </span>
          <span className="px-2.5 sm:px-3 py-1 rounded-lg bg-amber-500/15 text-amber-300 font-bold">
            {filterType === "pxk" ? "Dự kiến (PXK):" : "Dự kiến (PGH):"}{" "}
            <span className="font-black text-amber-200">
              {totalAmountVnd.toLocaleString("vi-VN")} đ
            </span>
          </span>
        </div>
      </div>

      {/* Nhóm bên phải: Nút Lọc chưa giao, Duyệt GH, Tổng ĐH, Xuất PDF, Clone PGH & Toggle HÔM NAY / NGÀY MAI */}
      <div className="flex flex-wrap lg:flex-nowrap items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onToggleOnlyUndelivered}
          className={`px-2.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1 cursor-pointer shadow-xs border uppercase tracking-wide whitespace-nowrap ${
            onlyUndelivered
              ? "bg-amber-400 text-slate-950 border-amber-300"
              : "bg-slate-800 hover:bg-slate-700 text-amber-200 border-slate-600"
          }`}
          title="Lọc nhanh các đơn PGH chưa duyệt giao và chưa tạo PXK"
        >
          <span>Chưa giao ({undeliveredPghCount})</span>
        </button>

        <button
          type="button"
          onClick={onOpenDeliveryBoard}
          className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition flex items-center gap-1 cursor-pointer shadow-xs border border-emerald-500 uppercase tracking-wide whitespace-nowrap"
          title="Xem bảng tổng hợp & duyệt giao hàng theo bộ lọc"
        >
          <TableOutlined />
          <span>Duyệt GH</span>
        </button>

        <button
          type="button"
          onClick={onOpenKitchenReport}
          className="px-2.5 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition flex items-center gap-1 cursor-pointer shadow-xs border border-red-500 uppercase tracking-wide whitespace-nowrap"
          title="Xem báo cáo tổng hợp lượng hàng cần chuẩn bị (Tổng đơn hàng)"
        >
          <FireOutlined />
          <span>Tổng ĐH</span>
        </button>

        <button
          type="button"
          onClick={onExportPdfAll}
          className="px-2.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition flex items-center gap-1 cursor-pointer shadow-xs border border-rose-500 uppercase tracking-wide whitespace-nowrap"
          title="Xuất file PDF tất cả PGH đang hiển thị (mặc định 1 tờ A4 ngang 2 bản A5)"
        >
          <FilePdfOutlined />
          <span>Xuất PDF</span>
        </button>

        <button
          type="button"
          onClick={onOpenRolloverModal}
          className="px-2.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-extrabold transition flex items-center gap-1 cursor-pointer shadow-xs border border-amber-400 uppercase tracking-wide whitespace-nowrap"
          title="Chọn ngày nguồn & ngày đích để clone toàn bộ PGH chưa có PXK và tự động ẩn phiếu gốc"
        >
          <CopyOutlined />
          <span>CLONE PGH</span>
        </button>

        <div className="flex items-center rounded-xl bg-slate-800/90 p-0.5 border border-slate-700/80 text-xs font-semibold">
          <button
            type="button"
            onClick={() => onToggleDay("today")}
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
            onClick={() => onToggleDay("tomorrow")}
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
  );
};
