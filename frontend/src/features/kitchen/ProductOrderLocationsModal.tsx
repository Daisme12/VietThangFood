import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  EnvironmentOutlined,
  CloseOutlined,
} from '@ant-design/icons';
import { ProductionSourceOrder } from '../../lib/kitchenProductionStore';

export interface ProductOrderLocationsModalProps {
  isOpen: boolean;
  onClose: () => void;
  product: {
    sku: string;
    name: string;
    unit?: string;
    category?: string;
    totalQty?: number;
  } | null;
  sourceOrders: ProductionSourceOrder[];
}

export const ProductOrderLocationsModal: React.FC<ProductOrderLocationsModalProps> = ({
  isOpen,
  onClose,
  product,
  sourceOrders,
}) => {
  // Đóng khi nhấn phím ESC
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !product) return null;

  const totalQtyOrdered = sourceOrders.reduce((sum, o) => sum + (o.qty || 0), 0);

  return createPortal(
    <div
      className="fixed inset-0 z-[1500] flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-5 lg:p-6 overflow-y-auto animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[88vh] animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* HEADER MODAL TINH GỌN (CHỈ TÊN SẢN PHẨM & TỔNG SỐ LƯỢNG) */}
        <header className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 uppercase tracking-tight truncate">
              {product.name}
            </h2>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {/* THỐNG KÊ GỌN */}
            <div className="flex items-center gap-1.5 text-xs">
              <span className="px-3 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold">
                Tổng: <strong className="font-black text-emerald-700">{totalQtyOrdered.toLocaleString('vi-VN')} {product.unit || 'SP'}</strong>
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 border border-slate-200 font-semibold">
                {sourceOrders.length} điểm
              </span>
            </div>

            {/* Nút Đóng */}
            <button
              type="button"
              onClick={onClose}
              className="h-8 w-8 rounded-xl border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 hover:text-rose-600 text-slate-400 text-sm font-bold transition flex items-center justify-center cursor-pointer shadow-2xs"
              title="Đóng (ESC)"
            >
              <CloseOutlined />
            </button>
          </div>
        </header>

        {/* NỘI DUNG BẢNG TINH GỌN DÀI RỘNG NGANG (CHỈ KHÁCH HÀNG, ĐỊA CHỈ, SỐ LƯỢNG) */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 bg-slate-50/60">
          {sourceOrders.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-slate-400 text-xs font-medium">
              Chưa có thông tin điểm giao hàng cho sản phẩm này.
            </div>
          ) : (
            <div className="bg-white rounded-xl border border-slate-300 overflow-hidden shadow-2xs">
              <table className="w-full text-left text-xs border-collapse border border-slate-300">
                <thead className="bg-[#0f172a] text-white font-bold uppercase tracking-wider">
                  <tr>
                    <th className="px-3 py-2.5 w-12 text-center text-slate-300 border border-slate-700">STT</th>
                    <th className="px-4 py-2.5 min-w-[200px] text-left border border-slate-700">KHÁCH HÀNG / ĐIỂM GIAO</th>
                    <th className="px-4 py-2.5 text-left border border-slate-700">ĐỊA CHỈ GIAO HÀNG</th>
                    <th className="px-4 py-2.5 w-32 text-right font-black text-amber-300 border border-slate-700">SỐ LƯỢNG</th>
                  </tr>
                </thead>
                <tbody className="text-slate-800 bg-white">
                  {sourceOrders.map((ord, idx) => {
                    const primaryName = ord.customerName || ord.locationName || 'Khách hàng';
                    const secondaryName = ord.locationName && ord.locationName !== primaryName ? ord.locationName : null;

                    return (
                      <tr key={ord.orderCode + idx} className="hover:bg-blue-50/40 transition-colors">
                        {/* STT */}
                        <td className="px-3 py-2.5 text-center text-slate-500 font-semibold border border-slate-200">
                          {idx + 1}
                        </td>

                        {/* KHÁCH HÀNG */}
                        <td className="px-4 py-2.5 border border-slate-200">
                          <div className="font-bold text-slate-900 uppercase text-xs tracking-tight">
                            {primaryName}
                          </div>
                          {secondaryName && (
                            <div className="text-[11px] text-slate-500 font-medium mt-0.5">
                              {secondaryName}
                            </div>
                          )}
                          {ord.note && (
                            <div className="text-[11px] text-slate-500 font-normal mt-1">
                              <span className="text-slate-400">Ghi chú:</span> {ord.note}
                            </div>
                          )}
                        </td>

                        {/* ĐỊA CHỈ */}
                        <td className="px-4 py-2.5 text-slate-600 border border-slate-200">
                          {ord.locationAddress ? (
                            <div className="flex items-start gap-1.5 text-xs">
                              <EnvironmentOutlined className="text-slate-400 text-xs mt-0.5 shrink-0" />
                              <span className="leading-snug">{ord.locationAddress}</span>
                            </div>
                          ) : (
                            <span className="text-slate-400 italic">Theo hợp đồng cơ sở</span>
                          )}
                        </td>

                        {/* SỐ LƯỢNG */}
                        <td className="px-4 py-2.5 text-right whitespace-nowrap border border-slate-200">
                          <span className="inline-flex items-center justify-end gap-1 px-3 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 font-black text-sm">
                            {ord.qty.toLocaleString('vi-VN')}
                            <span className="text-[11px] font-bold text-emerald-600">
                              {product.unit || 'SP'}
                            </span>
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>

                {/* HÀNG TỔNG CỘNG (KẺ BẢNG NỀN XÁM THAY VÌ MÀU ĐEN) */}
                <tfoot className="bg-slate-100 text-slate-900 font-bold text-xs border-t-2 border-slate-300">
                  <tr>
                    <td colSpan={3} className="px-4 py-2.5 text-right uppercase tracking-wider font-extrabold text-slate-800 border border-slate-300">
                      TỔNG CỘNG ({sourceOrders.length} ĐIỂM ĐẶT):
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap border border-slate-300">
                      <span className="text-sm font-black text-emerald-800">
                        {totalQtyOrdered.toLocaleString('vi-VN')} {product.unit || 'SP'}
                      </span>
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>

        {/* FOOTER MODAL (ĐÃ BỎ DÒNG ESC) */}
        <footer className="bg-white border-t border-slate-200 px-6 py-3 flex items-center justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition cursor-pointer shadow-xs"
          >
            Đóng
          </button>
        </footer>
      </div>
    </div>,
    document.body
  );
};
