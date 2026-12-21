import React from 'react';
import {
  CarOutlined,
  DollarOutlined,
  HomeOutlined,
  ReloadOutlined,
  RightOutlined,
  WifiOutlined,
} from '@ant-design/icons';
import { formatSpaceNumber as fmtSpace } from '../../../../lib/formatters';
import { ShipperSalaryGroup } from './types';

interface FixedExpensesPanelProps {
  monthDisplayLabel: string;
  fixed: {
    managementSalary: number;
    rent: number;
    utilities: number;
  };
  totalFixedExpenses: number;
  totalShipSalary: number;
  shipperSalaryGroups: ShipperSalaryGroup[];
  recalculatingShip: boolean;
  onFixedChange: (field: 'managementSalary' | 'rent' | 'utilities', val: string) => void;
  onRecalculateShip: () => void;
  onSelectShipper: (shipperKey: string) => void;
}

export const FixedExpensesPanel: React.FC<FixedExpensesPanelProps> = ({
  monthDisplayLabel,
  fixed,
  totalFixedExpenses,
  totalShipSalary,
  shipperSalaryGroups,
  recalculatingShip,
  onFixedChange,
  onRecalculateShip,
  onSelectShipper,
}) => {
  return (
    <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white shadow-2xs overflow-hidden flex flex-col justify-between">
      <div>
        <div className="bg-[#0f172a] text-white px-5 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <HomeOutlined className="text-amber-400" />
            <span className="text-xs font-extrabold uppercase tracking-wider">
              A. CHI PHÍ CỐ ĐỊNH TRONG THÁNG
            </span>
          </div>
          <span className="text-xs font-black text-amber-300">
            {fmtSpace(totalFixedExpenses)} đ
          </span>
        </div>

        <div className="p-4 space-y-3.5">
          {/* 1. Lương */}
          <div
            title="Chi phí lương cố định hàng tháng (Quản lý / Cố định)"
            className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5"
          >
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-100 text-blue-700 text-sm">
                <DollarOutlined />
              </span>
              <div className="text-xs font-extrabold text-slate-900">1. Lương</div>
            </div>
            <div className="relative w-40">
              <input
                type="text"
                inputMode="numeric"
                value={fixed.managementSalary > 0 ? fmtSpace(fixed.managementSalary) : ''}
                onChange={(e) => onFixedChange('managementSalary', e.target.value)}
                placeholder="0"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 pr-7 text-right text-sm font-black text-slate-900 focus:border-blue-600 focus:outline-none"
              />
              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                đ
              </span>
            </div>
          </div>

          {/* 2. Thuê nhà */}
          <div
            title="Tiền thuê mặt bằng, kho bãi cố định"
            className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5"
          >
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-100 text-amber-700 text-sm">
                <HomeOutlined />
              </span>
              <div className="text-xs font-extrabold text-slate-900">
                2. Thuê nhà / Mặt bằng
              </div>
            </div>
            <div className="relative w-40">
              <input
                type="text"
                inputMode="numeric"
                value={fixed.rent > 0 ? fmtSpace(fixed.rent) : ''}
                onChange={(e) => onFixedChange('rent', e.target.value)}
                placeholder="0"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 pr-7 text-right text-sm font-black text-slate-900 focus:border-blue-600 focus:outline-none"
              />
              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                đ
              </span>
            </div>
          </div>

          {/* 3. Điện, nước, mạng */}
          <div
            title="Chi phí tiện ích vận hành bếp & văn phòng"
            className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5"
          >
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-100 text-cyan-700 text-sm">
                <WifiOutlined />
              </span>
              <div className="text-xs font-extrabold text-slate-900">
                3. Điện, nước, mạng
              </div>
            </div>
            <div className="relative w-40">
              <input
                type="text"
                inputMode="numeric"
                value={fixed.utilities > 0 ? fmtSpace(fixed.utilities) : ''}
                onChange={(e) => onFixedChange('utilities', e.target.value)}
                placeholder="0"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 pr-7 text-right text-sm font-black text-slate-900 focus:border-blue-600 focus:outline-none"
              />
              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                đ
              </span>
            </div>
          </div>

          {/* 4. Lương ship */}
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 overflow-hidden">
            <div
              title="Tự động tính từ tất cả Phiếu Xuất Kho (PXK) trong tháng theo từng anh Ship (Khoán / Theo SL giao)"
              className="flex items-center justify-between gap-3 px-3.5 py-2.5"
            >
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700 text-sm">
                  <CarOutlined />
                </span>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-extrabold text-slate-900">
                      4. Lương ship
                    </span>
                    <button
                      type="button"
                      disabled={recalculatingShip}
                      onClick={onRecalculateShip}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 hover:bg-emerald-200 disabled:opacity-50 text-emerald-800 text-[10px] font-bold transition cursor-pointer"
                      title="Áp dụng bảng giá ship mới (Theo sản phẩm / Khoán điểm) cho toàn bộ PXK trong tháng này"
                    >
                      <ReloadOutlined spin={recalculatingShip} />
                      <span>
                        {recalculatingShip ? 'Đang tính...' : 'Tính lại theo bảng giá mới'}
                      </span>
                    </button>
                  </div>
                  <div className="text-[10px] font-medium text-slate-500">
                    Tự động tổng hợp từ PXK trong tháng ({shipperSalaryGroups.length} ship • chỉ tính SL giao)
                  </div>
                </div>
              </div>
              <div className="px-3 py-1.5 rounded-xl bg-white border border-emerald-200 text-right text-sm font-black text-emerald-700 min-w-[140px]">
                {fmtSpace(totalShipSalary)} đ
              </div>
            </div>

            {shipperSalaryGroups.length > 0 ? (
              <div className="border-t border-emerald-200/70 divide-y divide-emerald-100 bg-white/80">
                {shipperSalaryGroups.map((g) => (
                  <button
                    key={g.key}
                    type="button"
                    onClick={() => onSelectShipper(g.key)}
                    className="w-full px-3.5 py-2 flex items-center justify-between gap-2 text-left hover:bg-emerald-50/70 transition cursor-pointer group"
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-800 truncate group-hover:text-emerald-800">
                        {g.shipperName}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                          g.feeType === 'per_qty'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-blue-100 text-blue-800'
                        }`}
                      >
                        {g.feeType === 'per_qty' ? 'Theo SL' : 'Khoán'}
                      </span>
                      <span className="text-[11px] text-slate-400 shrink-0">
                        {g.tripCount} chuyến • {fmtSpace(g.totalQty)} chai
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-xs font-black text-slate-900 group-hover:text-emerald-700">
                        {fmtSpace(g.totalSalary)} đ
                      </span>
                      <RightOutlined className="text-[10px] text-slate-400 group-hover:text-emerald-600" />
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div className="border-t border-emerald-200/70 px-3.5 py-2 text-[11px] text-slate-400 bg-white/60">
                Chưa có PXK nào gắn ship trong {monthDisplayLabel.toLowerCase()}.
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="bg-slate-100 border-t border-slate-200 px-5 py-3 flex items-center justify-between text-xs">
        <span className="font-extrabold uppercase text-slate-700">
          TỔNG CHI PHÍ CỐ ĐỊNH:
        </span>
        <span className="text-base font-black text-slate-900">
          {fmtSpace(totalFixedExpenses)} đ
        </span>
      </div>
    </div>
  );
};
