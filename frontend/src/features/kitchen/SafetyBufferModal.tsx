import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  SafetyCertificateOutlined,
  CheckOutlined,
  CloseOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import {
  SafetyBufferConfig,
  getSafetyBufferConfig,
  saveSafetyBufferConfig,
  KitchenProductionItem,
} from '../../lib/kitchenProductionStore';

interface SafetyBufferModalProps {
  isOpen: boolean;
  onClose: () => void;
  items: KitchenProductionItem[];
  onSaved?: () => void;
}

export const SafetyBufferModal: React.FC<SafetyBufferModalProps> = ({
  isOpen,
  onClose,
  items,
  onSaved,
}) => {
  const [, setConfig] = useState<SafetyBufferConfig>(getSafetyBufferConfig());
  const [tempDefaultPercent, setTempDefaultPercent] = useState<number>(10);
  const [tempOverrides, setTempOverrides] = useState<Record<string, number>>({});

  useEffect(() => {
    if (isOpen) {
      const current = getSafetyBufferConfig();
      setConfig(current);
      setTempDefaultPercent(current.defaultPercent);
      setTempOverrides({ ...(current.productOverrides || {}) });
    }
  }, [isOpen]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const PRESET_PERCENTS = [0, 5, 10, 15, 20, 25];

  const handleApplyPreset = (pct: number) => {
    setTempDefaultPercent(pct);
  };

  const handleOverrideChange = (sku: string, valStr: string) => {
    const val = parseFloat(valStr);
    setTempOverrides((prev) => {
      if (isNaN(val) || valStr === '') {
        const copy = { ...prev };
        delete copy[sku];
        return copy;
      }
      return { ...prev, [sku]: Math.max(0, val) };
    });
  };

  const handleResetDefaults = () => {
    setTempDefaultPercent(10);
    setTempOverrides({});
  };

  const handleSave = () => {
    const newConfig: SafetyBufferConfig = {
      defaultPercent: Math.max(0, tempDefaultPercent),
      productOverrides: tempOverrides,
    };
    saveSafetyBufferConfig(newConfig);
    if (onSaved) onSaved();
    onClose();
  };

  // Tính thử tổng SL sản xuất trước và sau khi đổi định mức an toàn
  const previewSummary = items.reduce(
    (acc, it) => {
      const pct = tempOverrides[it.sku] !== undefined ? tempOverrides[it.sku] : tempDefaultPercent;
      const baseQty = it.shortageQty !== undefined ? it.shortageQty : it.neededQty;
      const buf = Math.ceil((baseQty * pct) / 100);
      acc.totalNeeded += baseQty;
      acc.totalBuffer += buf;
      acc.totalPlan += baseQty + buf;
      return acc;
    },
    { totalNeeded: 0, totalBuffer: 0, totalPlan: 0 }
  );

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-5 lg:p-6 overflow-y-auto animate-in fade-in duration-150"
      onClick={onClose}
    >
      {/* KHUNG POPUP FULL DÀI NGANG */}
      <div
        className="relative w-full max-w-[95vw] xl:max-w-[1320px] h-[88vh] max-h-[88vh] bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* HEADER MODAL GỌN 1 DÒNG */}
        <header className="bg-white border-b border-slate-200 px-6 py-3.5 flex items-center justify-between gap-4 shrink-0 shadow-2xs">
          {/* Bên trái: Icon & Tiêu đề */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center text-lg shrink-0">
              <SafetyCertificateOutlined />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 whitespace-nowrap">
                <h2 className="text-base font-black text-slate-900 uppercase tracking-wide">
                  CẤU HÌNH ĐỊNH MỨC AN TOÀN
                </h2>
                <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[11px] font-bold">
                  Mặc định +{tempDefaultPercent}%
                </span>
              </div>
              <p className="text-xs text-slate-500 font-medium truncate">
                Tự động cộng thêm tỷ lệ dự phòng hao hụt/đơn phát sinh vào số lượng cần sản xuất
              </p>
            </div>
          </div>

          {/* Bên phải: Thống kê tổng hợp trực tiếp + Cụm nút hành động */}
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="hidden lg:flex items-center gap-2 bg-slate-50 border border-slate-200 px-3.5 py-1.5 rounded-xl text-xs whitespace-nowrap">
              <span className="text-slate-500 font-medium">Cần nấu bù:</span>
              <span className="font-bold text-slate-800">
                {previewSummary.totalNeeded.toLocaleString('vi-VN')} SP
              </span>
              <span className="text-slate-300">+</span>
              <span className="text-slate-500 font-medium">Bù an toàn:</span>
              <span className="font-bold text-amber-600">
                +{previewSummary.totalBuffer.toLocaleString('vi-VN')} SP
              </span>
              <span className="text-slate-300">=</span>
              <span className="text-slate-600 font-bold">TỔNG SẢN XUẤT:</span>
              <span className="font-black text-rose-600 text-sm">
                {previewSummary.totalPlan.toLocaleString('vi-VN')} SP
              </span>
            </div>

            <button
              type="button"
              onClick={handleResetDefaults}
              className="h-9 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 hover:text-slate-900 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              title="Đặt lại mặc định 10% cho tất cả mặt hàng"
            >
              <ReloadOutlined />
              <span>Mặc định (10%)</span>
            </button>

            <button
              type="button"
              onClick={handleSave}
              className="h-9 px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs whitespace-nowrap"
            >
              <CheckOutlined />
              <span>Lưu & Áp dụng ngay</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="h-9 w-9 rounded-xl border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 hover:text-rose-600 text-slate-400 text-sm font-bold transition flex items-center justify-center cursor-pointer shadow-2xs"
              title="Đóng (ESC)"
            >
              <CloseOutlined />
            </button>
          </div>
        </header>

        {/* THANH CHỌN NHANH ĐỊNH MỨC CHUNG NẰM NGANG 1 DÒNG */}
        <div className="bg-slate-50 border-b border-slate-200 px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-extrabold text-slate-800 uppercase tracking-wider whitespace-nowrap">
              Định mức an toàn chung (%):
            </span>

            <div className="flex flex-wrap items-center gap-1.5">
              {PRESET_PERCENTS.map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => handleApplyPreset(pct)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer border whitespace-nowrap ${
                    tempDefaultPercent === pct
                      ? 'bg-amber-500 text-white border-amber-600 shadow-xs'
                      : 'bg-white text-slate-700 hover:bg-slate-100 border-slate-200'
                  }`}
                >
                  +{pct}% {pct === 10 && '(Khuyên dùng)'} {pct === 0 && '(Không bù)'}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 pl-2 border-l border-slate-200">
              <span className="text-xs font-medium text-slate-600 whitespace-nowrap">
                Tùy chỉnh:
              </span>
              <div className="relative w-20">
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="1"
                  value={tempDefaultPercent}
                  onChange={(e) => setTempDefaultPercent(parseFloat(e.target.value) || 0)}
                  className="w-full h-8 px-2 pr-6 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-900 focus:border-amber-500 focus:outline-none text-center"
                />
                <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                  %
                </span>
              </div>
            </div>
          </div>

          <div className="text-xs text-slate-500 font-medium whitespace-nowrap">
            Để trống ô bên dưới sẽ tự động nhận theo mức chung (<strong>+{tempDefaultPercent}%</strong>)
          </div>
        </div>

        {/* NỘI DUNG BẢNG TINH GỌN 7 CỘT (HIỂN THỊ TRỌN VẸN CỘT TỔNG SẢN XUẤT KHÔNG BỊ KHUẤT) */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 bg-slate-100/60">
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#0f172a] text-white font-bold uppercase tracking-wider sticky top-0 z-10 shadow-xs">
                <tr>
                  <th className="px-4 py-3 w-32 text-left whitespace-nowrap">MÃ SP</th>
                  <th className="px-4 py-3 text-left whitespace-nowrap">TÊN SẢN PHẨM / MÓN BẾP NẤU</th>
                  <th className="px-3 py-3 w-20 text-center whitespace-nowrap">ĐVT</th>
                  <th className="px-4 py-3 w-32 text-right whitespace-nowrap">CẦN NẤU BÙ</th>
                  <th className="px-4 py-3 w-40 text-center whitespace-nowrap text-amber-300">ĐỊNH MỨC AT (%)</th>
                  <th className="px-4 py-3 w-32 text-right whitespace-nowrap text-amber-300">BÙ AN TOÀN</th>
                  <th className="px-5 py-3 w-40 text-right whitespace-nowrap text-rose-300">TỔNG SẢN XUẤT</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((it) => {
                  const customPct = tempOverrides[it.sku];
                  const activePct = customPct !== undefined ? customPct : tempDefaultPercent;
                  const baseQty = it.shortageQty !== undefined ? it.shortageQty : it.neededQty;
                  const buf = Math.ceil((baseQty * activePct) / 100);
                  const totalCook = baseQty + buf;

                  return (
                    <tr key={it.id || it.sku} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-4 py-2.5 font-semibold text-slate-500 whitespace-nowrap">
                        {it.sku}
                      </td>
                      <td className="px-4 py-2.5 font-bold text-slate-900 uppercase">
                        {it.name}
                      </td>
                      <td className="px-3 py-2.5 text-center font-medium text-slate-600 whitespace-nowrap">
                        {it.unit}
                      </td>
                      <td className="px-4 py-2.5 text-right font-bold text-slate-800 text-sm whitespace-nowrap">
                        {baseQty.toLocaleString('vi-VN')}
                      </td>
                      <td className="px-4 py-2.5 text-center whitespace-nowrap">
                        <div className="inline-flex items-center justify-center gap-1">
                          <input
                            type="number"
                            min="0"
                            max="100"
                            placeholder={String(tempDefaultPercent)}
                            value={customPct !== undefined ? customPct : ''}
                            onChange={(e) => handleOverrideChange(it.sku, e.target.value)}
                            className={`w-20 h-8 text-center rounded-lg border text-xs font-bold focus:outline-none transition ${
                              customPct !== undefined
                                ? 'border-amber-500 bg-amber-50 text-amber-900'
                                : 'border-slate-300 bg-white text-slate-800 focus:border-amber-500'
                            }`}
                          />
                          <span className="text-slate-400 font-bold">%</span>
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right font-bold text-amber-600 text-sm whitespace-nowrap">
                        +{buf.toLocaleString('vi-VN')}
                      </td>
                      <td className="px-5 py-2.5 text-right font-black text-rose-600 text-base whitespace-nowrap">
                        {totalCook.toLocaleString('vi-VN')}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="bg-slate-100 text-slate-900 font-bold text-xs border-t-2 border-slate-300">
                <tr>
                  <td colSpan={3} className="px-4 py-2.5 text-right uppercase tracking-wider font-extrabold text-slate-800 border border-slate-300">
                    TỔNG CỘNG ({items.length} MÓN):
                  </td>
                  <td className="px-4 py-2.5 text-right text-sm font-black text-slate-900 border border-slate-300">
                    {previewSummary.totalNeeded.toLocaleString('vi-VN')}
                  </td>
                  <td className="px-4 py-2.5 text-center text-slate-500 font-bold border border-slate-300">
                    +{tempDefaultPercent}%
                  </td>
                  <td className="px-4 py-2.5 text-right text-sm font-black text-emerald-700 border border-slate-300">
                    +{previewSummary.totalBuffer.toLocaleString('vi-VN')}
                  </td>
                  <td className="px-5 py-2.5 text-right text-base font-black text-rose-600 border border-slate-300">
                    {previewSummary.totalPlan.toLocaleString('vi-VN')} SP
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
