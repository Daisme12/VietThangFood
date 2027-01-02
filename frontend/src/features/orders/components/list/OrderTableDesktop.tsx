import React from "react";
import {
  CloudUploadOutlined,
  CopyOutlined,
  DeleteOutlined,
  EditOutlined,
  EyeOutlined,
  FileDoneOutlined,
  LoadingOutlined,
  PictureOutlined,
} from "@ant-design/icons";
import { formatDisplayDate } from "../../../../lib/formatters";
import {
  calcOrderTotals,
  getOverdueUndeliveredDays,
  getPghDeliveryState,
  PxkCodeLookup,
  SharedApprovedOrderRecord,
} from "../../../../lib/kitchenProductionStore";
import { renderDeliveryStateBadge } from "./orderListHelpers";

export interface OrderTableDesktopProps {
  filteredOrdersCount: number;
  paginatedOrders: SharedApprovedOrderRecord[];
  selectedOrderIds: string[];
  hoveredOrderId: string | null;
  pxkLookup: PxkCodeLookup;
  uploadingSlipOrderId: string | null;
  togglingDeliveryOrderId: string | null;
  onHoverOrder: (id: string | null) => void;
  onSelectAll: (checked: boolean) => void;
  onToggleSelectRow: (id: string) => void;
  onToggleDeliveryApproval: (ord: SharedApprovedOrderRecord) => void;
  onOpenSlip: (ord: SharedApprovedOrderRecord, autoPrint: boolean) => void;
  onDeleteOrder: (ord: SharedApprovedOrderRecord) => void;
  onEditOrder: (ord: SharedApprovedOrderRecord) => void;
  onCopyOrder: (ord: SharedApprovedOrderRecord) => void;
  onRequestCreatePXK: (ord: SharedApprovedOrderRecord) => void;
  onOpenSlipImage: (ord: SharedApprovedOrderRecord) => void;
  onTriggerSlipUpload: (ord: SharedApprovedOrderRecord) => void;
}

export const OrderTableDesktop: React.FC<OrderTableDesktopProps> = ({
  filteredOrdersCount,
  paginatedOrders,
  selectedOrderIds,
  hoveredOrderId,
  pxkLookup,
  uploadingSlipOrderId,
  togglingDeliveryOrderId,
  onHoverOrder,
  onSelectAll,
  onToggleSelectRow,
  onToggleDeliveryApproval,
  onOpenSlip,
  onDeleteOrder,
  onEditOrder,
  onCopyOrder,
  onRequestCreatePXK,
  onOpenSlipImage,
  onTriggerSlipUpload,
}) => {
  return (
    <div className="hidden md:block overflow-x-auto">
      <table className="w-full text-left text-xs border-collapse">
        <thead className="bg-[#0f172a] text-white font-bold uppercase tracking-wider">
          <tr>
            <th className="px-3 py-3.5 w-44 text-center">THAO TÁC</th>
            <th className="px-4 py-3.5 w-36">MÃ</th>
            <th className="px-3 py-3.5 w-24">NGÀY</th>
            <th className="px-4 py-3.5 min-w-[200px]">KHÁCH HÀNG</th>
            <th className="px-4 py-3.5 min-w-[220px]">ĐỊA ĐIỂM</th>
            <th className="px-3 py-3.5 w-32 text-center">DỰ KIẾN GIAO</th>
            <th className="px-4 py-3.5 w-32 text-right">TỔNG</th>
            <th className="px-3 py-3.5 w-12 text-center">
              <input
                type="checkbox"
                checked={
                  filteredOrdersCount > 0 &&
                  selectedOrderIds.length === filteredOrdersCount
                }
                onChange={(e) => onSelectAll(e.target.checked)}
                className="w-4 h-4 rounded text-blue-600 cursor-pointer"
              />
            </th>
          </tr>
        </thead>
        <tbody className="text-slate-800">
          {paginatedOrders.length > 0 ? (
            paginatedOrders.map((ord) => {
              const isChecked = selectedOrderIds.includes(ord.id);
              const isPXK = ord.kind === "pxk" || ord.code.startsWith("PXK");
              const isHovered = hoveredOrderId === ord.id;
              const deliveryState = !isPXK
                ? getPghDeliveryState(ord, pxkLookup)
                : null;
              const overdueDays = !isPXK
                ? getOverdueUndeliveredDays(ord, pxkLookup)
                : 0;
              const isPghYellow = !isPXK && deliveryState !== "pending";
              const rowBgClass = isChecked
                ? isPXK
                  ? "bg-[#d1fae5] border-l-4 border-l-emerald-600"
                  : "bg-blue-50/80 border-l-4 border-l-blue-600"
                : isPXK
                  ? `${isHovered ? "bg-[#d1fae5]" : "bg-[#ecfdf5]"} border-l-4 border-l-emerald-500`
                  : isPghYellow
                    ? `${isHovered ? "bg-amber-100/70" : "bg-amber-50/75"} border-l-4 border-l-amber-400`
                    : overdueDays > 0
                      ? `${isHovered ? "bg-rose-100/80" : "bg-rose-50/85"} border-l-4 border-l-rose-500`
                      : `${isHovered ? "bg-slate-50" : "bg-white"}`;

              return (
                <React.Fragment key={ord.id}>
                  {/* DÒNG 1: THÔNG TIN CHÍNH */}
                  <tr
                    onClick={() => onOpenSlip(ord, true)}
                    onMouseEnter={() => onHoverOrder(ord.id)}
                    onMouseLeave={() => onHoverOrder(null)}
                    className={`transition-colors duration-150 cursor-pointer ${rowBgClass}`}
                    title="Bấm vào để in phiếu ngay"
                  >
                    <td
                      rowSpan={2}
                      onClick={(e) => e.stopPropagation()}
                      className="px-2 py-3 align-middle text-center w-44 border-b border-slate-100 cursor-default"
                    >
                      <div className="flex items-center gap-2 justify-center">
                        <button
                          type="button"
                          onClick={() => onDeleteOrder(ord)}
                          className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                          title="Xóa phiếu (có popup xác nhận)"
                        >
                          <DeleteOutlined className="text-sm" />
                        </button>

                        <button
                          type="button"
                          onClick={() => onEditOrder(ord)}
                          className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition cursor-pointer"
                          title="Sửa phiếu (Vào giao diện tạo đơn hàng)"
                        >
                          <EditOutlined className="text-sm" />
                        </button>

                        <button
                          type="button"
                          onClick={() => onCopyOrder(ord)}
                          className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-purple-600 hover:bg-purple-50 transition cursor-pointer"
                          title="Sao chép đơn sang trang tạo phiếu"
                        >
                          <CopyOutlined className="text-sm" />
                        </button>

                        {!isPXK ? (
                          <button
                            type="button"
                            onClick={() => onRequestCreatePXK(ord)}
                            className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 transition cursor-pointer"
                            title="Tạo Phiếu xuất kho PXK"
                          >
                            <FileDoneOutlined className="text-sm" />
                          </button>
                        ) : null}

                        {ord.slipImageUrl ? (
                          <button
                            type="button"
                            onClick={() => onOpenSlipImage(ord)}
                            className="w-7 h-7 flex items-center justify-center rounded-lg text-indigo-600 hover:text-indigo-700 hover:bg-indigo-50 transition cursor-pointer"
                            title="Xem & tải ảnh phiếu gốc đã lưu"
                          >
                            <PictureOutlined className="text-sm" />
                          </button>
                        ) : isPXK ? (
                          <button
                            type="button"
                            disabled={uploadingSlipOrderId === ord.id}
                            onClick={() => onTriggerSlipUpload(ord)}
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

                        <button
                          type="button"
                          onClick={() => onOpenSlip(ord, false)}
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

                    <td className="px-3 pt-3 pb-1 align-top font-semibold text-slate-700 whitespace-nowrap text-xs">
                      {formatDisplayDate(ord.dateStr)}
                    </td>

                    <td className="px-4 pt-3 pb-1 align-top">
                      <div className="text-sm font-extrabold text-slate-900 uppercase tracking-wide">
                        {ord.customerName}
                      </div>
                    </td>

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

                    <td
                      onClick={(e) => e.stopPropagation()}
                      className="px-3 pt-3 pb-1 align-top text-center whitespace-nowrap cursor-default"
                    >
                      {renderDeliveryStateBadge(
                        isPXK,
                        deliveryState,
                        overdueDays,
                        false,
                        () => onToggleDeliveryApproval(ord),
                        togglingDeliveryOrderId === ord.id,
                      )}
                    </td>

                    <td className="px-4 pt-3 pb-1 align-top text-right font-black text-sm text-slate-900 whitespace-nowrap">
                      {calcOrderTotals(ord).afterVat.toLocaleString("vi-VN")}
                    </td>

                    <td
                      rowSpan={2}
                      onClick={(e) => e.stopPropagation()}
                      className="px-3 py-3 align-middle text-center border-b border-slate-100 cursor-default"
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => onToggleSelectRow(ord.id)}
                        className="w-4 h-4 rounded text-blue-600 cursor-pointer"
                      />
                    </td>
                  </tr>

                  {/* DÒNG 2: SẢN PHẨM */}
                  <tr
                    onClick={() => onOpenSlip(ord, true)}
                    onMouseEnter={() => onHoverOrder(ord.id)}
                    onMouseLeave={() => onHoverOrder(null)}
                    className={`transition-colors duration-150 border-b border-slate-100 cursor-pointer ${rowBgClass}`}
                    title="Bấm vào để in phiếu ngay"
                  >
                    <td
                      colSpan={6}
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
              <td colSpan={8} className="px-4 py-12 text-center text-slate-400">
                Không tìm thấy phiếu nào phù hợp với bộ lọc
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
};
