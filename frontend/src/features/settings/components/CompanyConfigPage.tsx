import React, { useState, useEffect } from 'react';
import {
  SettingOutlined,
  SaveOutlined,
  EyeOutlined,
  ShopOutlined,
  ReloadOutlined,
  PrinterOutlined,
} from '@ant-design/icons';
import {
  getCompanyDeliveryInfo,
  saveCompanyDeliveryInfo,
  syncCompanyDeliveryInfoFromBackend,
  CompanyDeliveryInfo,
  DEFAULT_COMPANY_DELIVERY_INFO,
  DeliveryPrintLayout,
} from '../../../lib/companySettings';
import { showNotify } from '../../../lib/notify';
import { DeliverySlipModal } from '../../orders/components/DeliverySlipModal';

export const CompanyConfigPage: React.FC = () => {
  const [formData, setFormData] = useState<CompanyDeliveryInfo>(getCompanyDeliveryInfo);
  const [isPreviewModalOpen, setIsPreviewModalOpen] = useState(false);

  useEffect(() => {
    setFormData(getCompanyDeliveryInfo());
    void syncCompanyDeliveryInfoFromBackend().then((synced) => {
      setFormData(synced);
    });
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    saveCompanyDeliveryInfo(formData);
    showNotify('success', 'Đã lưu thông tin Đơn vị giao hàng thành công!');
  };

  const handleResetDefault = () => {
    if (confirm('Bạn có chắc chắn muốn đặt lại thông tin đơn vị giao hàng về mặc định?')) {
      setFormData(DEFAULT_COMPANY_DELIVERY_INFO);
      saveCompanyDeliveryInfo(DEFAULT_COMPANY_DELIVERY_INFO);
      showNotify('success', 'Đã khôi phục thông tin mặc định!');
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-16">
      {/* HEADER TRANG */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <SettingOutlined className="text-xl text-blue-600" />
            <h1 className="text-lg font-bold text-slate-900 uppercase tracking-wide">
              Cấu hình Thông tin Đơn vị Giao hàng
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Thông tin đơn vị giao hàng này sẽ được hiển thị ở góc trên tất cả các Phiếu Giao Hàng (popup xem và bản in).
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setIsPreviewModalOpen(true)}
            className="h-9 px-3.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition flex items-center gap-1.5 shadow-2xs cursor-pointer"
          >
            <EyeOutlined />
            <span>Xem trước phiếu mẫu</span>
          </button>
        </div>
      </div>

      {/* FORM CÀI ĐẶT CHÍNH */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden"
      >
        <div className="bg-[#0f172a] text-white px-5 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShopOutlined className="text-slate-300" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-white">
              Thông tin Doanh nghiệp / Xưởng Giao hàng
            </h2>
          </div>
          <button
            type="button"
            onClick={handleResetDefault}
            className="text-[11px] text-slate-400 hover:text-white underline cursor-pointer flex items-center gap-1"
          >
            <ReloadOutlined className="text-[10px]" />
            <span>Khôi phục mặc định</span>
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
              Tên đơn vị giao hàng <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              value={formData.companyName}
              onChange={(e) => setFormData({ ...formData, companyName: e.target.value })}
              placeholder="Ví dụ: CÔNG TY TNHH THINHPHONGDO..."
              className="w-full h-11 px-3.5 text-xs font-semibold rounded-xl border border-slate-200 bg-white text-slate-900 focus:border-blue-500 focus:outline-none transition shadow-2xs"
            />
            <span className="text-[11px] text-slate-400 mt-1 block">
              Dòng hiển thị đầu tiên trên phiếu: "Đơn vị giao hàng: [Tên công ty]"
            </span>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
              Địa chỉ đơn vị giao hàng <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              value={formData.address}
              onChange={(e) => setFormData({ ...formData, address: e.target.value })}
              placeholder="Ví dụ: Số 215 ngõ 264 Ngọc Thụy, P. Ngọc Thụy, Q. Long Biên, HN."
              className="w-full h-11 px-3.5 text-xs font-semibold rounded-xl border border-slate-200 bg-white text-slate-900 focus:border-blue-500 focus:outline-none transition shadow-2xs"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                Mã số thuế (MST)
              </label>
              <input
                type="text"
                value={formData.taxId}
                onChange={(e) => setFormData({ ...formData, taxId: e.target.value })}
                placeholder="Ví dụ: 01N8006168"
                className="w-full h-11 px-3.5 text-xs font-semibold rounded-xl border border-slate-200 bg-white text-slate-900 focus:border-blue-500 focus:outline-none transition shadow-2xs"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                Người đại diện pháp lý / xưởng
              </label>
              <input
                type="text"
                value={formData.representative}
                onChange={(e) => setFormData({ ...formData, representative: e.target.value })}
                placeholder="Ví dụ: (Bà) Trần Khánh Ly"
                className="w-full h-11 px-3.5 text-xs font-semibold rounded-xl border border-slate-200 bg-white text-slate-900 focus:border-blue-500 focus:outline-none transition shadow-2xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
              Số điện thoại liên hệ / Hotline
            </label>
            <input
              type="text"
              value={formData.phone}
              onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
              placeholder="Ví dụ: 086.709.9978"
              className="w-full h-11 px-3.5 text-xs font-semibold rounded-xl border border-slate-200 bg-white text-slate-900 focus:border-blue-500 focus:outline-none transition shadow-2xs"
            />
          </div>

          {/* CẤU HÌNH KIỂU IN PHIẾU GIAO HÀNG MẶC ĐỊNH */}
          <div className="pt-3 border-t border-slate-100">
            <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 uppercase mb-2">
              <PrinterOutlined className="text-blue-600" />
              <span>Kiểu in Phiếu giao hàng mặc định (In All / In tích chọn / In từng đơn)</span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(
                [
                  {
                    value: 'A4' as DeliveryPrintLayout,
                    title: 'A4 dọc — 1 phiếu / tờ',
                    desc: 'Kiểu cũ: mỗi phiếu in to rõ đầy 1 trang A4 dọc.',
                  },
                  {
                    value: 'A4_2UP' as DeliveryPrintLayout,
                    title: 'A4 ngang — 2 phiếu A5 / tờ',
                    desc: 'Xếp 2 bản in cạnh nhau trên 1 tờ A4 ngang (có đường kẻ cắt đôi thành 2 tờ A5).',
                  },
                  {
                    value: 'A5' as DeliveryPrintLayout,
                    title: 'A5 dọc — 1 phiếu / tờ',
                    desc: 'Thu gọn vừa khuôn giấy A5 dọc (dành cho khay giấy A5).',
                  },
                ] as const
              ).map((opt) => {
                const active = formData.printLayout === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setFormData({ ...formData, printLayout: opt.value })}
                    className={`text-left rounded-xl border p-3.5 transition cursor-pointer ${
                      active
                        ? 'border-blue-600 bg-blue-50/70 ring-2 ring-blue-500/20'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-xs font-extrabold ${
                          active ? 'text-blue-700' : 'text-slate-800'
                        }`}
                      >
                        {opt.title}
                      </span>
                      <span
                        className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                          active ? 'border-blue-600 bg-blue-600' : 'border-slate-300 bg-white'
                        }`}
                      >
                        {active && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                      {opt.desc}
                    </p>
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-slate-400 mt-1.5">
              Cài đặt này đồng bộ toàn hệ thống; bạn vẫn có thể đổi nhanh kiểu in ngay trong cửa sổ xem trước khi bấm In, hoặc quay lại đây để về kiểu cũ bất cứ lúc nào.
            </p>
          </div>

          <div className="pt-4 flex items-center justify-end gap-3 border-t border-slate-100">
            <button
              type="submit"
              className="h-10 px-6 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-2 cursor-pointer shadow-sm transition active:scale-95"
            >
              <SaveOutlined />
              <span>Lưu cấu hình đơn vị</span>
            </button>
          </div>
        </div>
      </form>

      {/* POPUP XEM TRƯỚC PHIẾU */}
      <DeliverySlipModal
        isOpen={isPreviewModalOpen}
        onClose={() => setIsPreviewModalOpen(false)}
      />
    </div>
  );
};

