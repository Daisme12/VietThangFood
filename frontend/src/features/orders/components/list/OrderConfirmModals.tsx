import React from 'react';
import { ExclamationCircleOutlined, FileDoneOutlined } from '@ant-design/icons';
import { SharedApprovedOrderRecord } from '../../../../lib/kitchenProductionStore';

interface OrderConfirmModalsProps {
  deletingOrder: SharedApprovedOrderRecord | null;
  onCancelDelete: () => void;
  onConfirmDelete: () => void;
  isBulkDeleteConfirmOpen: boolean;
  selectedOrdersCount: number;
  isBulkDeleting: boolean;
  onCancelBulkDelete: () => void;
  onConfirmBulkDelete: () => void;
  confirmingPXK: {
    order: SharedApprovedOrderRecord;
    existingCodes: string;
  } | null;
  onCancelConfirmPXK: () => void;
  onConfirmCreatePXK: (order: SharedApprovedOrderRecord) => void;
}

export const OrderConfirmModals: React.FC<OrderConfirmModalsProps> = ({
  deletingOrder,
  onCancelDelete,
  onConfirmDelete,
  isBulkDeleteConfirmOpen,
  selectedOrdersCount,
  isBulkDeleting,
  onCancelBulkDelete,
  onConfirmBulkDelete,
  confirmingPXK,
  onCancelConfirmPXK,
  onConfirmCreatePXK,
}) => {
  return (
    <>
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
                Bạn có chắc chắn muốn xóa phiếu của khách hàng{' '}
                <strong>{deletingOrder.customerName}</strong> (
                {deletingOrder.locationName})? Thao tác này sẽ loại bỏ phiếu
                khỏi danh sách.
              </p>
            </div>
            <div className="pt-2 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={onCancelDelete}
                className="px-4 py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition cursor-pointer"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                onClick={onConfirmDelete}
                className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl shadow-xs transition cursor-pointer"
              >
                Xác nhận xóa
              </button>
            </div>
          </div>
        </div>
      )}

      {/* POPUP XÁC NHẬN XÓA (ẨN) HÀNG LOẠT CÁC PHIẾU ĐÃ TÍCH CHỌN */}
      {isBulkDeleteConfirmOpen && selectedOrdersCount > 0 && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
          onClick={() => !isBulkDeleting && onCancelBulkDelete()}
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
                Xác nhận xóa {selectedOrdersCount} phiếu đã chọn?
              </h3>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                Bạn có chắc chắn muốn xóa (ẩn) nhanh{' '}
                <strong>{selectedOrdersCount} phiếu</strong> đã tích chọn? Thao tác này giống nút xóa từng phiếu và sẽ loại bỏ các phiếu khỏi danh sách.
              </p>
            </div>
            <div className="pt-2 flex items-center justify-center gap-3">
              <button
                type="button"
                disabled={isBulkDeleting}
                onClick={onCancelBulkDelete}
                className="px-4 py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-xl transition cursor-pointer"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                disabled={isBulkDeleting}
                onClick={onConfirmBulkDelete}
                className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-50 rounded-xl shadow-xs transition cursor-pointer"
              >
                {isBulkDeleting ? 'Đang xóa...' : `Xác nhận xóa (${selectedOrdersCount})`}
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
                Phiếu giao hàng <strong>{confirmingPXK.order.code}</strong> đã có{' '}
                <strong className="text-emerald-700">
                  {confirmingPXK.existingCodes}
                </strong>{' '}
                được tạo trước đó.
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Bạn có chắc chắn muốn tạo thêm một Phiếu xuất kho nữa cho phiếu này không?
              </p>
            </div>
            <div className="pt-2 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={onCancelConfirmPXK}
                className="px-4 py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition cursor-pointer"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                onClick={() => onConfirmCreatePXK(confirmingPXK.order)}
                className="px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-xs transition cursor-pointer flex items-center gap-1.5"
              >
                <FileDoneOutlined />
                <span>Tạo thêm PXK</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
