import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  ShopOutlined,
  EnvironmentOutlined,
  UserOutlined,
  PhoneOutlined,
  PrinterOutlined,
  FilePdfOutlined,
  LoadingOutlined,
} from '@ant-design/icons';
import { jsPDF } from 'jspdf';
import { toPng } from 'html-to-image';
import { showNotify } from '../../../lib/notify';
import {
  getCompanyDeliveryInfo,
  getDeliveryPrintLayout,
  syncCompanyDeliveryInfoFromBackend,
  CompanyDeliveryInfo,
  DeliveryPrintLayout,
} from '../../../lib/companySettings';
import { convertNumberToVietnameseWords, getTodayDateStr } from '../../../lib/formatters';
import {
  MASTER_KEYS,
  MasterLocation,
  readMasterList,
} from '../../../lib/masterDataStore';

export interface DeliverySlipItem {
  id: string;
  sku: string;
  name: string;
  category?: string;
  unit: string;
  quantity: number | string;
  returnedQty?: number | string;
  price: number | string;
  vatRate: number | string;
  note?: string;
}

export interface DeliverySlipData {
  orderCode: string;
  createdDate: string;
  customerName: string;
  address: string;
  salesPerson?: string;
  contactPerson?: string;
  shipperName?: string;
  note?: string;
  items: DeliverySlipItem[];
  subtotal?: number | string;
  vatAmount?: number | string;
  grandTotal?: number | string;
  copyLabel?: string;
  copyIndex?: number;
  totalCopies?: number;
  locationName?: string;
  hideVat?: boolean;
}

export interface DeliverySlipModalProps {
  isOpen: boolean;
  onClose: () => void;
  order?: DeliverySlipData | null;
  batchOrders?: DeliverySlipData[];
  autoPrint?: boolean;
  autoExportPdf?: boolean;
  initialLayout?: DeliveryPrintLayout;
  onOpenSettingsPage?: () => void;
}

export const DEFAULT_PREVIEW_SLIP: DeliverySlipData = {
  orderCode: 'PGH-09618',
  createdDate: getTodayDateStr(),
  customerName: 'UBF_THCS NHA TRANG - THÁI NGUYÊN',
  address: 'Tổ 18, Phường Phan Đình Phùng, Thành phố Thái Nguyên, Tỉnh Thái Nguyên',
  salesPerson: '',
  contactPerson: 'Dung - 097.484.6310',
  shipperName: 'Ship_UBF_TN',
  note: '',
  items: [
    {
      id: 'p1',
      sku: 'TS_NUONG_330',
      name: 'Trà Sữa Nướng Hàn Châu 330ml',
      category: 'TRÀ SỮA 330ML',
      unit: 'Chai',
      quantity: 40,
      price: 22000,
      vatRate: 8,
    },
    {
      id: 'p2',
      sku: 'TS_HONG_330',
      name: 'Hồng Trà Sữa Hàn Châu 330ml',
      category: 'TRÀ SỮA 330ML',
      unit: 'Chai',
      quantity: 40,
      price: 20000,
      vatRate: 8,
    },
  ],
};

export const DeliverySlipSingleView: React.FC<{
  order: DeliverySlipData;
  companyInfo: CompanyDeliveryInfo;
}> = ({ order: activeOrder, companyInfo }) => {
  // Tự động tra cứu Địa điểm giao hàng để lấy Địa chỉ, Người liên hệ, Phụ trách bán hàng & Cấu hình VAT
  const matchedLocation = useMemo(() => {
    const locations = readMasterList<MasterLocation>(MASTER_KEYS.locations);
    const locNameTarget = (activeOrder.locationName || '').trim().toLowerCase();
    const custNameTarget = (activeOrder.customerName || '').trim().toLowerCase();
    const addrTarget = (activeOrder.address || '').trim().toLowerCase();
    const contactTarget = (activeOrder.contactPerson || '').trim().toLowerCase();

    return locations.find((l) => {
      const lName = (l.name || '').trim().toLowerCase();
      const lAddr = (l.address || '').trim().toLowerCase();
      if (locNameTarget && lName === locNameTarget) return true;
      if (custNameTarget && lName === custNameTarget) return true;
      if (addrTarget && lAddr && lAddr === addrTarget) return true;
      if (contactTarget && lName && contactTarget.includes(lName)) return true;
      return false;
    });
  }, [activeOrder]);

  const shouldShowPrice = useMemo(() => {
    return matchedLocation?.showPriceOnSlip === true;
  }, [matchedLocation]);

  const shouldHideVat = useMemo(() => {
    if (activeOrder.hideVat !== undefined) return activeOrder.hideVat;
    return matchedLocation ? matchedLocation.applyVat === false : false;
  }, [activeOrder.hideVat, matchedLocation]);

  const effectiveAddress = matchedLocation?.address || activeOrder.address;
  const effectiveContactPerson =
    matchedLocation?.contactName || activeOrder.contactPerson;
  const effectiveSalesPerson =
    matchedLocation?.salesPerson || activeOrder.salesPerson;

  const subtotalPrice = useMemo(() => {
    if (!shouldShowPrice) return 0;
    return activeOrder.items.reduce((sum, item) => {
      const priceNum = Number(item.price) || 0;
      const qtyNum = Number(item.quantity) || 0;
      const returnedNum = Number(item.returnedQty) || 0;
      const effectiveQty = returnedNum > 0 ? Math.max(0, qtyNum - returnedNum) : qtyNum;
      return sum + priceNum * effectiveQty;
    }, 0);
  }, [activeOrder, shouldShowPrice]);

  const totalVat = useMemo(() => {
    if (!shouldShowPrice || shouldHideVat) return 0;
    return activeOrder.items.reduce((sum, item) => {
      const priceNum = Number(item.price) || 0;
      const qtyNum = Number(item.quantity) || 0;
      const returnedNum = Number(item.returnedQty) || 0;
      const effectiveQty = returnedNum > 0 ? Math.max(0, qtyNum - returnedNum) : qtyNum;
      return (
        sum +
        Math.round(priceNum * effectiveQty * ((Number(item.vatRate) || 0) / 100))
      );
    }, 0);
  }, [activeOrder, shouldShowPrice, shouldHideVat]);

  const grandTotal = useMemo(() => subtotalPrice + totalVat, [subtotalPrice, totalVat]);

  const amountInWords = useMemo(
    () => (shouldShowPrice ? convertNumberToVietnameseWords(grandTotal) : ''),
    [grandTotal, shouldShowPrice],
  );

  // Gom ghi chú nếu có ở từng item hoặc ở order level
  const slipNote = useMemo(() => {
    if (activeOrder.note && activeOrder.note.trim()) {
      return activeOrder.note.trim();
    }
    const itemNotes = activeOrder.items
      .map((it) => it.note?.trim())
      .filter((n): n is string => Boolean(n));
    if (itemNotes.length > 0) {
      return itemNotes.join('; ');
    }
    return '';
  }, [activeOrder]);

  return (
    <div className="space-y-3 print:space-y-2 text-slate-800 text-xs">
      {/* PHẦN 1: LOGO FULL CĂN GIỮA PHÍA TRÊN & THÔNG TIN CÔNG TY CĂN GIỮA PHÍA DƯỚI */}
      <div className="flex flex-col items-center text-center space-y-4 print:space-y-3 pb-2.5 border-b border-slate-300 print:border-slate-700 print:pb-2">
        <img
          src="/logo-full.png"
          alt="VietThangFoods Logo"
          className="slip-logo h-5 sm:h-6 w-auto object-contain"
        />
        <div className="slip-company-info space-y-0.5 text-slate-700 leading-snug text-xs text-center">
          <div className="slip-company-name text-sm sm:text-base font-black uppercase tracking-wide text-[#133827]">
            {companyInfo.companyName}
          </div>
          <div className="text-slate-700">
            <strong className="font-bold text-slate-800">Địa chỉ: </strong>
            <span>{companyInfo.address}</span>
          </div>
          <div className="text-slate-700">
            <strong className="font-bold text-slate-800">Mã số thuế: </strong>
            <span>{companyInfo.taxId}</span>
            <span className="mx-1.5 text-slate-400">|</span>
            <strong className="font-bold text-slate-800">Hotline: </strong>
            <span>{companyInfo.phone}</span>
          </div>
        </div>
      </div>

      {/* PHẦN 2: TIÊU ĐỀ PHIẾU GIAO HÀNG (KHI IN BỎ KHUNG VIỀN NỀN XÁM) */}
      <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-4 text-center space-y-1 shadow-2xs print-no-box">
        <div className="flex items-center justify-center gap-2 text-slate-800">
          <h2 className="text-base sm:text-lg font-black uppercase tracking-wider text-slate-900">
            {activeOrder.orderCode.startsWith('PXK') ? 'PHIẾU XUẤT KHO' : 'PHIẾU GIAO HÀNG'}
          </h2>
        </div>
        <div className={`slip-order-code text-base sm:text-[17px] font-black tracking-wider flex items-center justify-center gap-2 flex-wrap ${activeOrder.orderCode.startsWith('PXK') ? 'text-emerald-700' : 'text-rose-600'}`}>
          <span>{activeOrder.orderCode}</span>
        </div>
        <div className="text-[13px] font-medium text-slate-500 flex items-center justify-center gap-1.5">
          <span>Ngày tạo phiếu: {activeOrder.createdDate}</span>
        </div>
      </div>

      {/* PHẦN 3: THÔNG TIN KHÁCH HÀNG & ĐỊA ĐIỂM GIAO HÀNG (KHI IN BỎ KHUNG VIỀN NỀN XÁM) */}
      <div className="rounded-xl border border-slate-200/80 bg-slate-50/40 p-3 space-y-1 shadow-2xs print-no-box">
        <div className="flex items-center gap-2 text-slate-900 font-extrabold text-xs uppercase tracking-wide">
          <ShopOutlined className="text-slate-900 text-sm" />
          <span>{activeOrder.locationName || activeOrder.customerName}</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 items-start gap-x-2 gap-y-1 text-xs text-slate-700 leading-snug">
          <div className="flex items-start gap-1.5">
            <EnvironmentOutlined className="text-slate-600 mt-0.5 shrink-0" />
            <span>
              <strong>Địa chỉ : </strong> {effectiveAddress}
            </span>
          </div>

          {effectiveContactPerson ? (
            <div className="flex items-start gap-1.5">
              <PhoneOutlined className="text-slate-600 mt-0.5 shrink-0" />
              <span>
                <strong>Liên hệ : </strong> {effectiveContactPerson}
              </span>
            </div>
          ) : effectiveSalesPerson ? (
            <div className="flex items-start gap-1.5">
              <UserOutlined className="text-slate-600 mt-0.5 shrink-0" />
              <span>
                <strong>Phụ trách bán hàng : </strong> {effectiveSalesPerson}
              </span>
            </div>
          ) : null}

          {effectiveSalesPerson && effectiveContactPerson && (
            <div className="flex items-start gap-1.5">
              <UserOutlined className="text-slate-600 mt-0.5 shrink-0" />
              <span>
                <strong>Phụ trách bán hàng : </strong> {effectiveSalesPerson}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* PHẦN 4: BẢNG SẢN PHẨM (MẶC ĐỊNH 6 CỘT KHÔNG GIÁ CÓ GHI CHÚ | TÍCH CHỌN ĐIỂM IN GIÁ -> KIỂU CŨ CÓ GIÁ & VAT, BỎ GHI CHÚ) */}
      <div className="rounded-xl border border-slate-200 overflow-hidden print-no-box">
        {shouldShowPrice ? (
          <table className="w-full text-left text-xs border-collapse table-fixed">
            <thead className="bg-[#f8fafc] text-slate-700 font-bold uppercase tracking-wider print:tracking-normal border-b border-slate-200">
              <tr>
                <th className="w-[6%] px-1 py-3.5 text-center">STT</th>
                <th className={`${shouldHideVat ? 'w-[44%]' : 'w-[38%]'} px-2.5 py-3.5 text-center`}>TÊN SẢN PHẨM</th>
                <th className="w-[8%] px-1 py-3.5 text-center">ĐVT</th>
                <th className="w-[9%] px-1 py-3.5 text-center">SL GIAO</th>
                <th className="w-[9%] px-1 py-3.5 text-center">
                  {activeOrder.orderCode.startsWith('PXK') ? 'SL TRẢ' : 'SL THỰC'}
                </th>
                <th className="w-[11%] px-2 py-3.5 text-center">GIÁ</th>
                {!shouldHideVat && (
                  <th className="w-[6%] px-1 py-3.5 text-center">VAT</th>
                )}
                <th className="w-[13%] px-2 py-3.5 text-center">THÀNH TIỀN</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-800 font-medium">
              {activeOrder.items.length > 0 ? (
                activeOrder.items.map((item, idx) => {
                  const priceNum = Number(item.price) || 0;
                  const qtyNum = Number(item.quantity) || 0;
                  const returnedNum = Number(item.returnedQty) || 0;
                  const effectiveQty = returnedNum > 0 ? Math.max(0, qtyNum - returnedNum) : qtyNum;
                  const lineTotal = priceNum * effectiveQty;
                  return (
                    <tr key={item.id || idx} className="hover:bg-slate-50/60 transition">
                      <td className="px-1 py-2.5 text-center text-slate-600">
                        {idx + 1}
                      </td>
                      <td className="px-2.5 py-2.5 font-bold text-slate-900 break-words">
                        {item.name}
                      </td>
                      <td className="px-1 py-2.5 text-center text-slate-600">
                        {item.unit}
                      </td>
                      <td className="px-1 py-2.5 text-center font-bold text-slate-900">
                        {item.quantity}
                      </td>
                      <td className="px-1 py-2.5 text-center text-slate-700 font-bold">
                        {activeOrder.orderCode.startsWith('PXK') ? (item.returnedQty || '') : ''}
                      </td>
                      <td className="px-2 py-2.5 text-right font-semibold text-slate-900 whitespace-nowrap">
                        {priceNum.toLocaleString('vi-VN')}
                      </td>
                      {!shouldHideVat && (
                        <td className="px-1 py-2.5 text-center font-semibold text-slate-800">
                          {item.vatRate}%
                        </td>
                      )}
                      <td className="px-2 py-2.5 text-right font-bold text-slate-900 whitespace-nowrap">
                        {lineTotal.toLocaleString('vi-VN')}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={shouldHideVat ? 7 : 8} className="px-4 py-8 text-center text-slate-400">
                    Chưa có mặt hàng nào trong phiếu
                  </td>
                </tr>
              )}

              {!shouldHideVat && (
                <>
                  <tr className="border-t border-slate-200 bg-slate-50/40">
                    <td colSpan={5} className="px-3 py-2 text-left font-bold text-slate-800">
                      Tổng giá trị trước thuế:
                    </td>
                    <td colSpan={3} className="px-3 py-2 text-right font-bold text-slate-900">
                      {subtotalPrice.toLocaleString('vi-VN')} đ
                    </td>
                  </tr>
                  <tr className="bg-slate-50/40">
                    <td colSpan={5} className="px-3 py-2 text-left font-bold text-slate-800">
                      Tổng VAT:
                    </td>
                    <td colSpan={3} className="px-3 py-2 text-right font-bold text-slate-900">
                      {totalVat.toLocaleString('vi-VN')} đ
                    </td>
                  </tr>
                </>
              )}

              <tr className="bg-slate-100/60 border-t border-slate-200">
                <td colSpan={shouldHideVat ? 4 : 5} className="px-3 py-2 text-left font-black text-slate-900">
                  Tổng giá trị đơn hàng:
                </td>
                <td colSpan={3} className="px-3 py-2 text-right font-black text-slate-900">
                  {grandTotal.toLocaleString('vi-VN')} đ
                </td>
              </tr>

              <tr className="bg-slate-50/20">
                <td colSpan={shouldHideVat ? 7 : 8} className="px-4 py-2.5 text-right text-slate-700">
                  <span className="font-semibold text-slate-800">Số tiền bằng chữ: </span>
                  <span className="font-bold text-slate-900 italic">{amountInWords}</span>
                </td>
              </tr>
            </tbody>
          </table>
        ) : (
          <table className="w-full text-left text-xs border-collapse table-fixed">
            <thead className="bg-[#f8fafc] text-slate-700 font-bold uppercase tracking-wider print:tracking-normal border-b border-slate-200">
              <tr>
                <th className="w-[7%] px-2 py-3.5 text-center">STT</th>
                <th className="w-[42%] px-3 py-3.5 text-center">TÊN SẢN PHẨM</th>
                <th className="w-[9%] px-2 py-3.5 text-center">ĐVT</th>
                <th className="w-[11%] px-2 py-3.5 text-center">SL GIAO</th>
                <th className="w-[11%] px-2 py-3.5 text-center">
                  {activeOrder.orderCode.startsWith('PXK') ? 'SL TRẢ' : 'SL THỰC'}
                </th>
                <th className="w-[20%] px-2 py-3.5 text-center">GHI CHÚ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-800 font-medium">
              {activeOrder.items.length > 0 ? (
                activeOrder.items.map((item, idx) => (
                  <tr key={item.id || idx} className="hover:bg-slate-50/60 transition">
                    <td className="px-2 py-2.5 text-center text-slate-600">
                      {idx + 1}
                    </td>
                    <td className="px-3 py-2.5 font-bold text-slate-900 break-words">
                      {item.name}
                    </td>
                    <td className="px-2 py-2.5 text-center text-slate-600">
                      {item.unit}
                    </td>
                    <td className="px-2 py-2.5 text-center font-bold text-slate-900">
                      {item.quantity}
                    </td>
                    <td className="px-2 py-2.5 text-center text-slate-700 font-bold">
                      {activeOrder.orderCode.startsWith('PXK') ? (item.returnedQty || '') : ''}
                    </td>
                    <td className="px-2 py-2.5 text-left text-slate-700 break-words">
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    Chưa có mặt hàng nào trong phiếu
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>

      {/* PHẦN 5: CHÂN PHIẾU - GHI CHÚ & NGÀY THÁNG SÁT LÊN TRÊN & CHỮ KÝ */}
      <div className="!mt-2 space-y-1.5">
        {/* HÀNG TRÊN: BÊN TRÁI LÀ GHI CHÚ, BÊN PHẢI LÀ NGÀY THÁNG SÁT LÊN TRÊN */}
        <div className="grid grid-cols-2 gap-8 items-baseline">
          <div className="text-base text-slate-700">
            {slipNote ? (
              <>
                <span className="font-bold">Ghi chú: </span>
                <span>{slipNote}</span>
              </>
            ) : ''}
          </div>

          <div className="text-center text-slate-600 text-[12px] italic">
            Hà Nội, ngày {activeOrder.createdDate ? activeOrder.createdDate.split('/')[0] : '12'} tháng {activeOrder.createdDate ? activeOrder.createdDate.split('/')[1] : '11'} năm {activeOrder.createdDate ? activeOrder.createdDate.split('/')[2] : '2026'}
          </div>
        </div>

        {/* HÀNG DƯỚI: KHỐI CHỮ KÝ 2 BÊN (THẲNG HÀNG NGANG TUYỆT ĐỐI) */}
        <div className="grid grid-cols-2 gap-8 pt-1">
          <div className="text-center space-y-1">
            <div className="font-bold text-slate-900 text-xs uppercase tracking-wide">
              BÊN MUA HÀNG
            </div>
            <div className="text-[11px] text-slate-400 italic">(Ký, ghi rõ họ tên)</div>
            <div className="slip-sig-gap h-16" />
          </div>

          <div className="text-center space-y-1">
            <div className="font-bold uppercase tracking-wide text-slate-900 text-xs">
              NHÂN VIÊN GIAO HÀNG
            </div>
            <div className="text-[11px] text-slate-400 italic">(Ký, ghi rõ họ tên)</div>
            <div className="slip-sig-gap-sm h-12" />
            <div className="font-bold text-slate-900 text-xs min-h-[16px]">
              {activeOrder.shipperName && activeOrder.shipperName !== 'Chưa chọn ship'
                ? activeOrder.shipperName
                : ''}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const DeliverySlipModal: React.FC<DeliverySlipModalProps> = ({
  isOpen,
  onClose,
  order,
  batchOrders,
  autoPrint = false,
  autoExportPdf = false,
  initialLayout,
}) => {
  // Thông tin đơn vị giao hàng lấy từ Cài đặt hệ thống (mặc định cấu hình ở trang Cài đặt)
  const [companyInfo, setCompanyInfo] = useState<CompanyDeliveryInfo>(getCompanyDeliveryInfo);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const printableAreaRef = useRef<HTMLDivElement | null>(null);
  const autoExportTriggeredRef = useRef(false);

  // Mặc định in 1 bản/phiếu (có thể chọn đổi sang 2, 3, 4 bản ngay trên thanh công cụ)
  const [customCopies, setCustomCopies] = useState<number | null>(null);
  const activeCopies = customCopies !== null ? customCopies : 1;

  // Reset custom copies khi mở phiếu mới
  useEffect(() => {
    setCustomCopies(null);
  }, [isOpen, order, batchOrders]);

  const [paperSize, setPaperSize] = useState<DeliveryPrintLayout>(getDeliveryPrintLayout);

  const is2Up = paperSize === 'A4_2UP';
  const isCompact = paperSize === 'A5' || is2Up;

  const ordersToRender = useMemo(() => {
    const baseList = batchOrders && batchOrders.length > 0 ? batchOrders : [order || DEFAULT_PREVIEW_SLIP];
    const expanded: DeliverySlipData[] = [];

    baseList.forEach((ord) => {
      // Mặc định 1 bản/phiếu (hoặc theo số bản người dùng chọn trên thanh công cụ)
      const copiesForThisOrder = customCopies !== null ? customCopies : 1;
      const safeCopies = Math.max(1, copiesForThisOrder);

      for (let i = 1; i <= safeCopies; i++) {
        expanded.push({
          ...ord,
          copyIndex: i,
          totalCopies: safeCopies,
        });
      }
    });

    return expanded;
  }, [batchOrders, order, customCopies]);

  // Ghép thành từng cặp 2 phiếu trên 1 tờ A4 ngang khi chọn kiểu A4_2UP
  const slipPairs = useMemo(() => {
    const pairs: [DeliverySlipData, DeliverySlipData | null][] = [];
    for (let i = 0; i < ordersToRender.length; i += 2) {
      pairs.push([ordersToRender[i], ordersToRender[i + 1] || null]);
    }
    return pairs;
  }, [ordersToRender]);

  // Tự động mở hộp thoại in ngay khi mở phiếu với autoPrint = true
  useEffect(() => {
    if (isOpen && autoPrint && !autoExportPdf && ordersToRender.length > 0) {
      const timer = setTimeout(() => {
        window.print();
      }, 250);
      return () => clearTimeout(timer);
    }
  }, [isOpen, autoPrint, autoExportPdf, ordersToRender]);

  // Hàm xuất file PDF trực tiếp (mặc định 1 tờ A4 ngang = 2 bản in A5 giống hệt bản in)
  const handleExportPdf = useCallback(
    async (closeAfterDone = false) => {
      if (isExportingPdf) return;
      try {
        setIsExportingPdf(true);
        // Mặc định luôn chuyển về kiểu A4 ngang 2 bản/tờ khi xuất PDF
        if (paperSize !== 'A4_2UP') {
          setPaperSize('A4_2UP');
        }
        // Chờ DOM render xong ở trạng thái .pdf-capturing và ảnh (logo/QR) load xong
        await new Promise((r) => setTimeout(r, 120));
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );

        const container = printableAreaRef.current;
        if (!container) {
          throw new Error('Không tìm thấy vùng dữ liệu phiếu giao hàng để xuất PDF.');
        }

        const imgs = Array.from(container.querySelectorAll('img'));
        await Promise.all(
          imgs.map(
            (img) =>
              img.complete
                ? Promise.resolve()
                : new Promise<void>((res) => {
                    img.onload = () => res();
                    img.onerror = () => res();
                    setTimeout(() => res(), 1500);
                  }),
          ),
        );

        const sheets = Array.from(
          container.querySelectorAll<HTMLElement>('.a4-2up-sheet'),
        );
        if (sheets.length === 0) {
          throw new Error('Không có trang phiếu nào để xuất PDF.');
        }

        const pdf = new jsPDF({
          orientation: 'landscape',
          unit: 'mm',
          format: 'a4',
          compress: true,
        });
        const pageW = 297;
        const pageH = 210;
        const marginX = 5;
        const marginY = 5;
        const maxW = pageW - marginX * 2;
        const maxH = pageH - marginY * 2;

        for (let i = 0; i < sheets.length; i++) {
          const sheetEl = sheets[i];
          const dataUrl = await toPng(sheetEl, {
            pixelRatio: 2,
            backgroundColor: '#ffffff',
            cacheBust: true,
            width: sheetEl.offsetWidth,
            height: sheetEl.scrollHeight,
          });

          const imgRatio = sheetEl.offsetWidth / Math.max(1, sheetEl.scrollHeight);
          let drawW = maxW;
          let drawH = drawW / imgRatio;
          if (drawH > maxH) {
            drawH = maxH;
            drawW = drawH * imgRatio;
          }
          const offsetX = marginX + (maxW - drawW) / 2;

          if (i > 0) pdf.addPage('a4', 'landscape');
          pdf.addImage(dataUrl, 'PNG', offsetX, marginY, drawW, drawH, undefined, 'FAST');
        }

        const dateTag = getTodayDateStr().replace(/\//g, '-');
        const singleCode =
          !batchOrders || batchOrders.length === 0
            ? (order?.orderCode || 'PGH').replace(/[^a-zA-Z0-9_-]/g, '')
            : `${batchOrders.length}don`;
        const fileName = `PhieuGiaoHang-A4-2Ban-${singleCode}-${dateTag}.pdf`;
        pdf.save(fileName);
        showNotify(
          'success',
          `Đã xuất PDF thành công (${sheets.length} tờ A4 ngang — ${ordersToRender.length} bản in)!`,
        );
        if (closeAfterDone) {
          onClose();
        }
      } catch (err: any) {
        console.error('Export PDF error:', err);
        showNotify('error', err?.message || 'Không thể xuất file PDF, vui lòng thử lại!');
      } finally {
        setIsExportingPdf(false);
      }
    },
    [isExportingPdf, paperSize, batchOrders, order, ordersToRender.length, onClose],
  );

  // Tự động xuất PDF khi mở modal từ nút "Xuất PDF" ngoài danh sách đơn
  useEffect(() => {
    if (!isOpen) {
      autoExportTriggeredRef.current = false;
      return;
    }
    if (autoExportPdf && ordersToRender.length > 0 && !autoExportTriggeredRef.current) {
      autoExportTriggeredRef.current = true;
      setPaperSize('A4_2UP');
      const timer = setTimeout(() => {
        void handleExportPdf(true);
      }, 220);
      return () => clearTimeout(timer);
    }
  }, [isOpen, autoExportPdf, ordersToRender.length, handleExportPdf]);

  // Đồng bộ cấu hình công ty & kiểu in mặc định từ MySQL ngay khi mount
  useEffect(() => {
    void syncCompanyDeliveryInfoFromBackend();
  }, []);

  // Lắng nghe sự kiện cập nhật cấu hình công ty & kiểu in từ Setting
  useEffect(() => {
    const handleUpdate = () => {
      setCompanyInfo(getCompanyDeliveryInfo());
      setPaperSize(getDeliveryPrintLayout());
    };
    window.addEventListener('company_info_updated', handleUpdate);
    return () => window.removeEventListener('company_info_updated', handleUpdate);
  }, []);

  useEffect(() => {
    if (isOpen) {
      setCompanyInfo(getCompanyDeliveryInfo());
      setPaperSize(
        initialLayout || (autoExportPdf ? 'A4_2UP' : getDeliveryPrintLayout()),
      );
    }
  }, [isOpen, autoExportPdf, initialLayout]);

  // Hỗ trợ phím ESC để đóng modal
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    },
    [onClose]
  );

  useEffect(() => {
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
    }
  }, [isOpen, handleKeyDown]);

  if (!isOpen) return null;

  return createPortal(
    <div
      className="delivery-slip-modal-root fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-2 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <style>{`
        @media print {
          @page {
            size: ${is2Up ? 'A4 landscape' : `${paperSize} portrait`};
            margin: ${is2Up ? '5mm 5mm' : paperSize === 'A5' ? '6mm 6mm' : '10mm 12mm'};
          }
          /* Ẩn hoàn toàn cây DOM bên ngoài modal in */
          body > *:not(.delivery-slip-modal-root) {
            display: none !important;
          }
          html, body {
            width: 100% !important;
            height: auto !important;
            min-height: auto !important;
            margin: 0 !important;
            padding: 0 !important;
            background: #ffffff !important;
            overflow: visible !important;
          }
          .delivery-slip-modal-root {
            position: static !important;
            display: block !important;
            width: 100% !important;
            height: auto !important;
            min-height: auto !important;
            margin: 0 !important;
            padding: 0 !important;
            background: #ffffff !important;
            overflow: visible !important;
            inset: auto !important;
            z-index: auto !important;
          }
          .delivery-slip-modal-card {
            display: block !important;
            width: 100% !important;
            max-width: 100% !important;
            max-height: none !important;
            height: auto !important;
            overflow: visible !important;
            margin: 0 !important;
            padding: 0 !important;
            border: none !important;
            border-radius: 0 !important;
            box-shadow: none !important;
            background: #ffffff !important;
          }
          #delivery-slip-printable-area {
            position: static !important;
            display: block !important;
            width: 100% !important;
            max-width: 100% !important;
            height: auto !important;
            margin: 0 !important;
            padding: 0 !important;
            box-shadow: none !important;
            border: none !important;
            max-height: none !important;
            overflow: visible !important;
            font-size: ${is2Up ? '9.5px' : paperSize === 'A5' ? '10px' : '13px'} !important;
          }
          #delivery-slip-printable-area .slip-logo {
            height: ${is2Up ? '5mm' : paperSize === 'A5' ? '5.5mm' : '8mm'} !important;
            width: auto !important;
          }
          #delivery-slip-printable-area .slip-company-name {
            font-size: ${is2Up ? '12px' : paperSize === 'A5' ? '13px' : '18px'} !important;
            line-height: 1.25 !important;
          }
          #delivery-slip-printable-area .slip-company-info {
            font-size: ${is2Up ? '9px' : paperSize === 'A5' ? '9.5px' : '12.5px'} !important;
            line-height: ${is2Up ? '1.3' : paperSize === 'A5' ? '1.35' : '1.45'} !important;
          }
          #delivery-slip-printable-area h2 {
            font-size: ${is2Up ? '14px' : paperSize === 'A5' ? '15px' : '21px'} !important;
          }
          #delivery-slip-printable-area .slip-order-code {
            font-size: ${is2Up ? '14px' : paperSize === 'A5' ? '15px' : '20px'} !important;
            line-height: 1.2 !important;
          }
          #delivery-slip-printable-area .slip-sig-gap {
            height: ${is2Up ? '28px' : paperSize === 'A5' ? '36px' : '64px'} !important;
          }
          #delivery-slip-printable-area .slip-sig-gap-sm {
            height: ${is2Up ? '20px' : paperSize === 'A5' ? '28px' : '48px'} !important;
          }
          /* MỖI PHIẾU GIAO HÀNG ĐƯỢC IN TRÊN 1 TRANG RIÊNG BIỆT (A5 THU GỌN / A4 TO RÕ) */
          .single-slip-page {
            display: block !important;
            width: 100% !important;
            box-sizing: border-box !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
            margin: 0 !important;
            padding: 0 !important;
            border: none !important;
          }
          .single-slip-page:not(:last-child) {
            page-break-after: always !important;
            break-after: page !important;
          }
          /* KIỂU A4 NGANG 2-UP: 2 PHIẾU A5 CẠNH NHAU TRÊN 1 TỜ A4 NGANG + ĐƯỜNG KẺ CẮT ĐÔI */
          .a4-2up-sheet {
            display: grid !important;
            grid-template-columns: 1fr 1fr !important;
            column-gap: 0 !important;
            width: 100% !important;
            box-sizing: border-box !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
            margin: 0 !important;
            padding: 0 !important;
            border: none !important;
          }
          .a4-2up-sheet:not(:last-child) {
            page-break-after: always !important;
            break-after: page !important;
          }
          .a4-2up-cell-left {
            padding-right: 4.5mm !important;
            border-right: 1px dashed #94a3b8 !important;
            box-sizing: border-box !important;
            min-width: 0 !important;
          }
          .a4-2up-cell-right {
            padding-left: 4.5mm !important;
            box-sizing: border-box !important;
            min-width: 0 !important;
          }
          /* BẢNG IN: ĐƯỜNG KẺ MÀU ĐEN SẮC NÉT, KHOẢNG CÁCH RỘNG THOÁNG THEO KHỔ A4 / A4_2UP / A5 */
          #delivery-slip-printable-area table {
            border-collapse: collapse !important;
            border: 1px solid #000 !important;
            width: 100% !important;
            font-size: ${is2Up ? '10.5px' : paperSize === 'A5' ? '11px' : '13.5px'} !important;
          }
          #delivery-slip-printable-area th,
          #delivery-slip-printable-area td {
            border: 1px solid #000 !important;
            padding: ${is2Up ? '6px 5px' : paperSize === 'A5' ? '7px 6px' : '10px 10px'} !important;
            line-height: ${is2Up ? '1.35' : paperSize === 'A5' ? '1.4' : '1.5'} !important;
          }
          #delivery-slip-printable-area thead th {
            background-color: #f1f5f9 !important;
            color: #000 !important;
            font-weight: 700 !important;
            font-size: ${is2Up ? '9.5px' : paperSize === 'A5' ? '10px' : '12.5px'} !important;
            padding: ${is2Up ? '8px 4px' : paperSize === 'A5' ? '9px 5px' : '11px 8px'} !important;
            letter-spacing: 0 !important;
            line-height: 1.2 !important;
            vertical-align: middle !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          /* BỎ MẤY CÁI KHUNG VIỀN KHI IN */
          .print-no-box {
            border: none !important;
            background: transparent !important;
            box-shadow: none !important;
            border-radius: 0 !important;
            padding-left: 0 !important;
            padding-right: 0 !important;
            padding-top: ${isCompact ? '2px' : '5px'} !important;
            padding-bottom: ${isCompact ? '2px' : '5px'} !important;
          }
        }

        /* CHẾ ĐỘ XUẤT FILE PDF A4 NGANG 2 BẢN/TỜ (Y HỆT BẢN IN) */
        #delivery-slip-printable-area.pdf-capturing {
          width: 1122px !important;
          max-width: none !important;
          max-height: none !important;
          padding: 0 !important;
          margin: 0 !important;
          background: #ffffff !important;
          box-shadow: none !important;
          border: none !important;
          border-radius: 0 !important;
          font-size: 9.5px !important;
        }
        #delivery-slip-printable-area.pdf-capturing .a4-2up-sheet {
          display: grid !important;
          grid-template-columns: 1fr 1fr !important;
          column-gap: 0 !important;
          width: 1122px !important;
          box-sizing: border-box !important;
          padding: 8px 6px !important;
          margin: 0 !important;
          border: none !important;
          background: #ffffff !important;
        }
        #delivery-slip-printable-area.pdf-capturing .a4-2up-cell-left {
          padding-right: 16px !important;
          border-right: 1px dashed #94a3b8 !important;
          box-sizing: border-box !important;
          min-width: 0 !important;
        }
        #delivery-slip-printable-area.pdf-capturing .a4-2up-cell-right {
          padding-left: 16px !important;
          box-sizing: border-box !important;
          min-width: 0 !important;
        }
        #delivery-slip-printable-area.pdf-capturing .slip-logo {
          height: 18px !important;
          width: auto !important;
        }
        #delivery-slip-printable-area.pdf-capturing .slip-company-name {
          font-size: 12.5px !important;
          line-height: 1.25 !important;
        }
        #delivery-slip-printable-area.pdf-capturing .slip-company-info {
          font-size: 9px !important;
          line-height: 1.3 !important;
        }
        #delivery-slip-printable-area.pdf-capturing h2 {
          font-size: 14px !important;
        }
        #delivery-slip-printable-area.pdf-capturing .slip-order-code {
          font-size: 14.5px !important;
          line-height: 1.2 !important;
        }
        #delivery-slip-printable-area.pdf-capturing .slip-sig-gap {
          height: 28px !important;
        }
        #delivery-slip-printable-area.pdf-capturing .slip-sig-gap-sm {
          height: 20px !important;
        }
        #delivery-slip-printable-area.pdf-capturing table {
          border-collapse: collapse !important;
          border: 1px solid #000000 !important;
          width: 100% !important;
          font-size: 10.5px !important;
        }
        #delivery-slip-printable-area.pdf-capturing th,
        #delivery-slip-printable-area.pdf-capturing td {
          border: 1px solid #000000 !important;
          padding: 6px 5px !important;
          line-height: 1.35 !important;
        }
        #delivery-slip-printable-area.pdf-capturing thead th {
          background-color: #f1f5f9 !important;
          color: #000000 !important;
          font-weight: 700 !important;
          font-size: 9.5px !important;
          padding: 8px 4px !important;
          letter-spacing: 0 !important;
          line-height: 1.2 !important;
          vertical-align: middle !important;
        }
        #delivery-slip-printable-area.pdf-capturing .print-no-box {
          border: none !important;
          background: transparent !important;
          box-shadow: none !important;
          border-radius: 0 !important;
          padding-left: 0 !important;
          padding-right: 0 !important;
          padding-top: 2px !important;
          padding-bottom: 2px !important;
        }
      `}</style>
      {isExportingPdf && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/60 backdrop-blur-[2px] print:hidden"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="bg-white rounded-2xl px-6 py-4 shadow-2xl border border-slate-200 flex items-center gap-3 text-slate-800">
            <LoadingOutlined className="text-xl text-rose-600" />
            <div>
              <div className="text-sm font-black">Đang xuất file PDF (A4 ngang — 2 bản/tờ)...</div>
              <div className="text-xs text-slate-500 mt-0.5">
                Vui lòng đợi giây lát để trình duyệt tải file PDF xuống máy
              </div>
            </div>
          </div>
        </div>
      )}
      <div
        className="delivery-slip-modal-card relative w-full max-w-[96vw] max-h-[96vh] bg-white rounded-xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden print:block print:max-w-none print:max-h-none print:overflow-visible print:border-none print:shadow-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* THANH CÔNG CỤ CỐ ĐỊNH SÁT MÉP TRÊN CÙNG (KHÔNG BAO GIỜ CHE NỘI DUNG, ẨN KHI IN / XUẤT PDF) */}
        <div className="shrink-0 z-20 px-6 sm:px-8 py-3 bg-white border-b border-slate-200 flex flex-wrap items-center justify-end gap-2.5 print:hidden">
          {/* Chọn kiểu in (Đồng bộ mặc định từ Cài đặt hệ thống) */}
          <div className="flex items-center gap-1.5 bg-slate-100 px-2.5 py-1 rounded-lg text-xs font-semibold text-slate-700 border border-slate-200">
            <span>Kiểu in:</span>
            <select
              value={paperSize}
              onChange={(e) => {
                const v = e.target.value;
                setPaperSize(v === 'A4_2UP' ? 'A4_2UP' : v === 'A5' ? 'A5' : 'A4');
              }}
              className="bg-white border border-slate-300 rounded px-1.5 py-0.5 text-xs font-bold text-slate-800 cursor-pointer focus:outline-none"
            >
              <option value="A4">A4 dọc (1 phiếu/tờ)</option>
              <option value="A4_2UP">A4 ngang — 2 phiếu A5 (cắt đôi)</option>
              <option value="A5">A5 dọc (1 phiếu/tờ)</option>
            </select>
          </div>

          {/* Tùy chỉnh số bản in */}
          <div className="flex items-center gap-1.5 bg-slate-100 px-2.5 py-1 rounded-lg text-xs font-semibold text-slate-700 border border-slate-200">
            <span>Bản in/phiếu:</span>
            <select
              value={activeCopies}
              onChange={(e) => setCustomCopies(Number(e.target.value))}
              className="bg-white border border-slate-300 rounded px-1.5 py-0.5 text-xs font-bold text-slate-800 cursor-pointer focus:outline-none"
            >
              <option value={1}>1 bản (Mặc định)</option>
              <option value={2}>2 bản</option>
              <option value={3}>3 bản</option>
              <option value={4}>4 bản</option>
            </select>
          </div>

          <button
            type="button"
            disabled={isExportingPdf}
            onClick={() => void handleExportPdf(false)}
            className="h-8 px-3.5 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs"
            title="Xuất file PDF trực tiếp (mặc định 1 tờ A4 ngang 2 bản A5)"
          >
            {isExportingPdf ? (
              <LoadingOutlined className="text-sm" />
            ) : (
              <FilePdfOutlined className="text-sm" />
            )}
            <span>
              Xuất PDF ({slipPairs.length} trang)
            </span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="h-8 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs"
            title="In phiếu ngay (Ctrl + P)"
          >
            <PrinterOutlined className="text-sm" />
            <span>
              {is2Up
                ? `In (${slipPairs.length} trang · ${ordersToRender.length} bản)`
                : ordersToRender.length > 1
                  ? `In (${ordersToRender.length} trang)`
                  : 'In phiếu'}
            </span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-800 text-2xl font-light hover:scale-110 transition cursor-pointer w-8 h-8 flex items-center justify-center rounded-full hover:bg-slate-100"
            title="Đóng (ESC)"
          >
            ✕
          </button>
        </div>

        <div
          ref={printableAreaRef}
          id="delivery-slip-printable-area"
          className={`flex-1 overflow-y-auto p-6 sm:p-8 print:p-0 print:overflow-visible space-y-8 print:space-y-0 ${
            isExportingPdf ? 'pdf-capturing' : ''
          }`}
        >
        {/* NỘI DUNG TỪNG PHIẾU GIAO HÀNG (HỖ TRỢ IN GỘP NHIỀU ĐƠN + A4 NGANG 2 PHIẾU A5) */}
        {is2Up
          ? slipPairs.map(([leftOrder, rightOrder], pairIdx) => (
              <div
                key={`pair-${leftOrder.orderCode || 'slip'}-${pairIdx}`}
                className="a4-2up-sheet grid grid-cols-1 lg:grid-cols-2 gap-6 pb-8 mb-8 border-b-2 border-dashed border-slate-300 print:border-none print:pb-0 print:mb-0 print:m-0"
              >
                <div className="a4-2up-cell-left lg:pr-6 lg:border-r lg:border-dashed lg:border-slate-300 min-w-0">
                  <DeliverySlipSingleView order={leftOrder} companyInfo={companyInfo} />
                </div>
                <div className="a4-2up-cell-right min-w-0">
                  {rightOrder ? (
                    <DeliverySlipSingleView order={rightOrder} companyInfo={companyInfo} />
                  ) : null}
                </div>
              </div>
            ))
          : ordersToRender.map((ord, idx) => (
              <div
                key={`${ord.orderCode || 'slip'}-${idx}`}
                className="single-slip-page pb-8 mb-8 border-b-2 border-dashed border-slate-300 print:border-none print:pb-0 print:mb-0 print:m-0"
              >
                <DeliverySlipSingleView order={ord} companyInfo={companyInfo} />
              </div>
            ))}
        </div>
      </div>
    </div>,
    document.body
  );
};
