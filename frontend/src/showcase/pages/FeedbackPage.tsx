import React, { useState } from 'react';
import { CheckCircleOutlined, PhoneOutlined } from '@ant-design/icons';
import { FEEDBACK_DATA, SITE_INFO } from '../data/siteData';
import { HeroBanner, PillButton, Reveal } from '../components/ShowcasePrimitives';

export const FeedbackPage: React.FC = () => {
  const [showForm, setShowForm] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!phone.trim() || !message.trim()) return;
    setSubmitted(true);
  };

  return (
    <div>
      <HeroBanner
        image={FEEDBACK_DATA.heroImage}
        video={FEEDBACK_DATA.heroVideo}
        mediaPositionClass="object-[center_65%]"
        alt="Phản ánh dịch vụ - VietThangFoods"
        heightClass="h-72 sm:h-[460px] md:h-[580px] lg:h-[640px]"
      />

      <Reveal className="max-w-3xl mx-auto px-4 sm:px-6 py-12 sm:py-16 text-center space-y-6">
        <div className="space-y-4 text-xs sm:text-sm text-slate-700 leading-relaxed">
          {FEEDBACK_DATA.paragraphs.map((p, idx) => (
            <p key={idx}>{p}</p>
          ))}
        </div>

        <div className="pt-2 space-y-2.5 text-xs sm:text-sm">
          <div>
            <span className="font-bold text-slate-900">Hotline chăm sóc khách hàng: </span>
            <a
              href={`tel:${SITE_INFO.hotlineRaw}`}
              className="font-semibold text-slate-800 hover:text-[#8c6b3b]"
            >
              {SITE_INFO.hotline}
            </a>
          </div>
          <div className="break-all">
            <span className="font-bold text-slate-900">Facebook: </span>
            <a
              href={SITE_INFO.facebookUrl}
              target="_blank"
              rel="noreferrer"
              className="underline text-slate-700 hover:text-[#8c6b3b]"
            >
              {SITE_INFO.facebookUrl}
            </a>
          </div>
        </div>

        <div className="pt-4">
          <PillButton onClick={() => { setShowForm((v) => !v); setSubmitted(false); }}>
            CONTACT US
          </PillButton>
        </div>

        {showForm && (
          <div className="mt-8 text-left max-w-lg mx-auto rounded-2xl border border-slate-200 bg-[#faf9f7] p-6">
            {submitted ? (
              <div className="text-center py-4 space-y-3">
                <CheckCircleOutlined className="text-3xl text-emerald-600" />
                <div className="text-sm font-bold text-slate-900">
                  Cảm ơn bạn đã gửi phản hồi cho Hàn Châu!
                </div>
                <p className="text-xs text-slate-600">
                  Bộ phận CSKH sẽ liên hệ lại qua số <strong>{phone}</strong> sớm nhất. Trường hợp cần xử lý gấp, vui lòng gọi trực tiếp{' '}
                  <a href={`tel:${SITE_INFO.hotlineRaw}`} className="font-bold underline">
                    {SITE_INFO.hotline}
                  </a>
                  .
                </p>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-3.5">
                <div className="text-sm font-bold text-slate-900">Gửi phản ánh / Góp ý trực tiếp</div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Họ tên / Tên cửa hàng
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="VD: Nguyễn Văn A"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-[#a88450]/40"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Số điện thoại liên hệ *
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="VD: 09xx xxx xxx"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-[#a88450]/40"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Nội dung phản ánh *
                  </label>
                  <textarea
                    required
                    rows={3}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Mô tả vấn đề bạn gặp phải..."
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-[#a88450]/40"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <a
                    href={`tel:${SITE_INFO.hotlineRaw}`}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#8c6b3b]"
                  >
                    <PhoneOutlined /> Gọi ngay {SITE_INFO.hotline}
                  </a>
                  <button
                    type="submit"
                    className="px-6 py-2 rounded-full bg-slate-900 hover:bg-[#8c6b3b] text-white text-xs font-semibold tracking-wider uppercase cursor-pointer"
                  >
                    Gửi phản hồi
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </Reveal>
    </div>
  );
};
