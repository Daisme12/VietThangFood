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

export interface OrderListMobileProps {
  filteredOrdersCount: number;
  paginatedOrders: SharedApprovedOrderRecord[];
  selectedOrderIds: string[];
  pxkLookup: PxkCodeLookup;
  uploadingSlipOrderId: string | null;
  togglingDeliveryOrderId: string | null;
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

export const OrderListMobile: React.FC<OrderListMobileProps> = ({
  filteredOrdersCount,
  paginatedOrders,
  selectedOrderIds,
  pxkLookup,
  uploadingSlipOrderId,
  togglingDeliveryOrderId,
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
    <div className="md:hidden divide-y divide-slate-100">
      <div className="bg-[#0f172a] text-white px-3.5 py-2.5 flex items-center justify-between text-xs font-bold uppercase">
        <span>DANH SÁCH PHIẾU ({filteredOrdersCount})</span>
        <label className="flex items-center gap-2 cursor-pointer">
          <span className="text-[11px] text-slate-300 normal-case font-medium">
            Chọn tất cả
          </span>
          <input
            type="checkbox"
            checked={
              filteredOrdersCount > 0 &&
              selectedOrderIds.length === filteredOrdersCount
            }
            onChange={(e) => onSelectAll(e.target.checked)}
            className="w-4 h-4 rounded text-blue-600 cursor-pointer"
          />
        </label>
      </div>

      {paginatedOrders.length > 0 ? (
        paginatedOrders.map((ord) => {
          const isChecked = selectedOrderIds.includes(ord.id);
          const isPXK = ord.kind === "pxk" || ord.code.startsWith("PXK");
          const deliveryState = !isPXK
            ? getPghDeliveryState(ord, pxkLookup)
            : null;
          const overdueDays = !isPXK
            ? getOverdueUndeliveredDays(ord, pxkLookup)
            : 0;
          const isPghYellow = !isPXK && deliveryState !== "pending";

          return (
            <div
              key={`mob-${ord.id}`}
              onClick={() => onOpenSlip(ord, true)}
              className={`p-3.5 space-y-2 transition-colors cursor-pointer ${
                isChecked
                  ? isPXK
                    ? "bg-[#d1fae5] border-l-4 border-l-emerald-600"
                    : "bg-blue-50/80 border-l-4 border-l-blue-600"
                  : isPXK
                    ? "bg-[#ecfdf5] border-l-4 border-l-emerald-500"
                    : isPghYellow
                      ? "bg-amber-50/80 border-l-4 border-l-amber-400"
                      : overdueDays > 0
                        ? "bg-rose-50/90 border-l-4 border-l-rose-500"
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
                  {!isPXK &&
                    renderDeliveryStateBadge(
                      false,
                      deliveryState,
                      overdueDays,
                      true,
                      () => onToggleDeliveryApproval(ord),
                      togglingDeliveryOrderId === ord.id,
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
                    onChange={() => onToggleSelectRow(ord.id)}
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
                  onClick={() => onDeleteOrder(ord)}
                  className="h-8 w-8 flex items-center justify-center rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                  title="Xóa phiếu"
                >
                  <DeleteOutlined className="text-sm" />
                </button>
                <button
                  type="button"
                  onClick={() => onEditOrder(ord)}
                  className="h-8 w-8 flex items-center justify-center rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition cursor-pointer"
                  title="Sửa phiếu"
                >
                  <EditOutlined className="text-sm" />
                </button>
                <button
                  type="button"
                  onClick={() => onCopyOrder(ord)}
                  className="h-8 w-8 flex items-center justify-center rounded-lg text-slate-500 hover:text-purple-600 hover:bg-purple-50 transition cursor-pointer"
                  title="Sao chép đơn"
                >
                  <CopyOutlined className="text-sm" />
                </button>
                {!isPXK && (
                  <button
                    type="button"
                    onClick={() => onRequestCreatePXK(ord)}
                    className="h-8 w-8 flex items-center justify-center rounded-lg text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 transition cursor-pointer"
                    title="Tạo Phiếu xuất kho PXK"
                  >
                    <FileDoneOutlined className="text-sm" />
                  </button>
                )}
                {ord.slipImageUrl ? (
                  <button
                    type="button"
                    onClick={() => onOpenSlipImage(ord)}
                    className="h-8 w-8 flex items-center justify-center rounded-lg text-indigo-600 hover:text-indigo-700 hover:bg-indigo-50 transition cursor-pointer"
                    title="Xem & tải ảnh phiếu gốc"
                  >
                    <PictureOutlined className="text-sm" />
                  </button>
                ) : isPXK ? (
                  <button
                    type="button"
                    disabled={uploadingSlipOrderId === ord.id}
                    onClick={() => onTriggerSlipUpload(ord)}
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
                  onClick={() => onOpenSlip(ord, false)}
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
  );
};
