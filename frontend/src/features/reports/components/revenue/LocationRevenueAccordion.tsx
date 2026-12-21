import React, { useState } from 'react';
import {
  CheckCircleOutlined,
  DownOutlined,
  UpOutlined,
  WalletOutlined,
} from '@ant-design/icons';
import { formatSpaceNumber as fmtSpace } from '../../../../lib/formatters';
import { SharedApprovedOrderRecord } from '../../../../lib/kitchenProductionStore';
import { GroupedProductTable } from './GroupedProductTable';
import { LocationRevenueGroup } from './types';

interface LocationRevenueAccordionProps {
  locationGroups: LocationRevenueGroup[];
  dateRangeText: string;
  onTogglePayOrders: (
    orders: SharedApprovedOrderRecord[],
    targetLabel: string,
    overrideRemainingAmount?: number,
    overrideCustomerName?: string,
  ) => void;
}

export const LocationRevenueAccordion: React.FC<LocationRevenueAccordionProps> = ({
  locationGroups,
  dateRangeText,
  onTogglePayOrders,
}) => {
  const [expandedLocations, setExpandedLocations] = useState<Record<string, boolean>>({});
  const [locationViewMode, setLocationViewMode] = useState<
    Record<string, 'days' | 'products'>
  >({});

  return (
    <div className="space-y-2.5">
      <div className="rounded-xl bg-blue-50/70 border border-blue-100 py-2.5 text-center text-xs font-extrabold uppercase tracking-wider text-blue-600">
        DOANH THU THEO ĐỊA ĐIỂM
      </div>

      {locationGroups.length === 0 ? (
        <div className="p-8 text-center text-xs text-slate-400">
          Không có phiếu giao hàng nào trong khoảng thời gian đã chọn.
        </div>
      ) : (
        locationGroups.map((loc) => {
          const isOpen = !!expandedLocations[loc.locationName];
          const viewMode = locationViewMode[loc.locationName] || 'days';

          return (
            <div
              key={loc.locationName}
              className="rounded-2xl border border-slate-200 bg-white overflow-hidden transition"
            >
              <div
                onClick={() =>
                  setExpandedLocations((prev) => ({
                    ...prev,
                    [loc.locationName]: !prev[loc.locationName],
                  }))
                }
                className={`px-5 py-3.5 flex items-center justify-between gap-3 cursor-pointer select-none transition ${
                  isOpen ? 'bg-blue-50/50 border-b border-slate-200' : 'hover:bg-slate-50'
                }`}
              >
                <div className="font-extrabold text-xs sm:text-[13px] text-slate-900 uppercase">
                  {loc.locationName}
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs font-bold text-slate-600 hidden sm:inline">
                    {fmtSpace(loc.totalAfterVat)} VNĐ
                    {loc.paymentStatus === 'partial' && (
                      <span className="ml-1.5 text-emerald-700 font-semibold">
                        (Đã thu {fmtSpace(loc.paidAmount)} đ)
                      </span>
                    )}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase border ${
                      loc.paymentStatus === 'paid'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : loc.paymentStatus === 'partial'
                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                          : 'bg-rose-50 text-rose-600 border-rose-200'
                    }`}
                  >
                    {loc.paymentStatus === 'paid'
                      ? 'ĐÃ THU ĐỦ'
                      : loc.paymentStatus === 'partial'
                        ? 'THU 1 PHẦN'
                        : 'CHƯA THU'}
                  </span>
                  <span className="text-slate-400 text-xs">
                    {isOpen ? <UpOutlined /> : <DownOutlined />}
                  </span>
                </div>
              </div>

              {isOpen && (
                <div className="p-4 space-y-4 bg-white">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onTogglePayOrders(
                          loc.orders,
                          loc.locationName,
                          loc.unpaidAmount,
                          loc.customerName,
                        )
                      }
                      className={`px-4 py-1.5 rounded-full text-xs font-extrabold uppercase flex items-center gap-1.5 cursor-pointer transition shadow-2xs ${
                        loc.isAllPaid
                          ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                          : 'bg-red-600 hover:bg-red-700 text-white'
                      }`}
                    >
                      {loc.isAllPaid ? <CheckCircleOutlined /> : <WalletOutlined />}
                      <span>
                        {loc.isAllPaid
                          ? 'ĐÃ THU CÔNG NỢ'
                          : loc.paymentStatus === 'partial'
                            ? `THU TIẾP (${fmtSpace(loc.unpaidAmount)} đ)`
                            : 'THU CÔNG NỢ'}
                      </span>
                    </button>

                    <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs font-bold gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setLocationViewMode((prev) => ({
                            ...prev,
                            [loc.locationName]: 'days',
                          }))
                        }
                        className={`px-3 py-1 rounded-lg cursor-pointer transition ${
                          viewMode === 'days'
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Chi tiết từng ngày ({loc.dailyGroups.length})
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setLocationViewMode((prev) => ({
                            ...prev,
                            [loc.locationName]: 'products',
                          }))
                        }
                        className={`px-3 py-1 rounded-lg cursor-pointer transition ${
                          viewMode === 'products'
                            ? 'bg-white text-blue-700 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Xem tổng sản phẩm (Giá TB)
                      </button>
                    </div>
                  </div>

                  {viewMode === 'products' ? (
                    <div className="rounded-xl border border-slate-200 overflow-hidden">
                      <div className="bg-blue-50/60 px-4 py-2.5 border-b border-slate-200 flex items-center justify-between">
                        <span className="text-xs font-extrabold text-blue-700">
                          Tổng hợp sản phẩm tại {loc.locationName} ({dateRangeText})
                        </span>
                        <span className="text-[11px] text-slate-600 font-semibold">
                          Lấy đơn giá trung bình theo sản lượng thực giao
                        </span>
                      </div>
                      <GroupedProductTable products={loc.summaryProducts} showAverageHint />
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {loc.dailyGroups.map((day) => (
                        <div
                          key={day.dateStr}
                          className="rounded-xl border border-slate-200 overflow-hidden"
                        >
                          <div className="bg-slate-50/80 px-4 py-2.5 border-b border-slate-200 flex items-center justify-between">
                            <span className="text-xs font-extrabold text-blue-600">
                              Ngày: {day.dateStr}
                            </span>
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase border ${
                                day.isAllPaid
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-rose-50 text-rose-600 border-rose-200'
                              }`}
                            >
                              {day.isAllPaid ? 'ĐÃ THU' : 'CHƯA THU'}
                            </span>
                          </div>
                          <GroupedProductTable products={day.products} />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
};
