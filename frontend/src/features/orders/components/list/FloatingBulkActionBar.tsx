import React from 'react';
import {
  DeleteOutlined,
  FileDoneOutlined,
  FilePdfOutlined,
  PrinterOutlined,
  ShoppingOutlined,
} from '@ant-design/icons';

interface FloatingBulkActionBarProps {
  selectedCount: number;
  selectedTotalAmount: number;
  onOpenKitchenSummary: () => void;
  onBulkCreatePXK: () => void;
  onPrintSelected: () => void;
  onExportPdfSelected: () => void;
  onOpenBulkDelete: () => void;
  onClearSelection: () => void;
}

export const FloatingBulkActionBar: React.FC<FloatingBulkActionBarProps> = ({
  selectedCount,
  selectedTotalAmount,
  onOpenKitchenSummary,
  onBulkCreatePXK,
  onPrintSelected,
  onExportPdfSelected,
  onOpenBulkDelete,
  onClearSelection,
}) => {
  if (selectedCount <= 0) return null;

  return (
    <div className="fixed bottom-5 right-6 z-40 bg-slate-900/95 backdrop-blur-md text-white px-3.5 py-2 rounded-xl shadow-2xl flex items-center gap-2.5 border border-slate-700/80 animate-in fade-in slide-in-from-bottom-3 duration-200 whitespace-nowrap flex-nowrap">
      <div className="flex items-center gap-1.5 border-r border-slate-700/80 pr-2.5 text-xs">
        <span className="text-slate-300">Đã chọn:</span>
        <span className="font-bold text-amber-400 bg-amber-400/20 px-1.5 py-0.5 rounded text-xs">
          {selectedCount} đơn
        </span>
        <span className="text-slate-600">|</span>
        <span className="text-slate-300">Tổng:</span>
        <span className="font-bold text-emerald-400 text-xs">
          {selectedTotalAmount.toLocaleString('vi-VN')} đ
        </span>
      </div>

      <div className="flex items-center gap-1.5 flex-nowrap">
        <button
          type="button"
          onClick={onOpenKitchenSummary}
          className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer border border-slate-600 shadow-2xs"
          title="Xem tổng hợp sản phẩm của các đơn đã chọn"
        >
          <ShoppingOutlined className="text-amber-400 text-xs" />
          <span>Xem tổng đơn</span>
        </button>

        <button
          type="button"
          onClick={onBulkCreatePXK}
          className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer shadow-xs"
          title="Tạo phiếu xuất kho cho các đơn giao hàng đã chọn"
        >
          <FileDoneOutlined className="text-xs" />
          <span>Tạo PXK</span>
        </button>

        <button
          type="button"
          onClick={onPrintSelected}
          className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer shadow-xs"
          title="In tất cả các phiếu giao hàng đã chọn"
        >
          <PrinterOutlined className="text-xs" />
          <span>In đã chọn</span>
        </button>

        <button
          type="button"
          onClick={onExportPdfSelected}
          className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer shadow-xs"
          title="Xuất file PDF các phiếu giao hàng đã chọn (1 tờ A4 ngang = 2 bản A5)"
        >
          <FilePdfOutlined className="text-xs" />
          <span>Xuất PDF</span>
        </button>

        <button
          type="button"
          onClick={onOpenBulkDelete}
          className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer shadow-xs"
          title="Xóa (ẩn) nhanh tất cả các phiếu đã tích chọn"
        >
          <DeleteOutlined className="text-xs" />
          <span>Xóa đã chọn</span>
        </button>

        <button
          type="button"
          onClick={onClearSelection}
          className="w-6 h-6 flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer text-xs font-bold"
          title="Bỏ chọn tất cả"
        >
          ✕
        </button>
      </div>
    </div>
  );
};
