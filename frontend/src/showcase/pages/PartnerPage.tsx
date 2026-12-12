import React, { useEffect, useRef, useState } from "react";
import {
  CheckCircleOutlined,
  CheckOutlined,
  CloseOutlined,
  DownOutlined,
  EnvironmentOutlined,
  MailOutlined,
  PhoneOutlined,
  UserOutlined,
} from "@ant-design/icons";
import { PARTNER_DATA, SITE_INFO } from "../data/siteData";
import {
  PillButton,
  Reveal,
  SerifHeading,
} from "../components/ShowcasePrimitives";

const API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "/api/v1";

const INQUIRY_TOPICS = [
  "Hợp tác đại lý / Nhà phân phối",
  "Giải pháp pha chế 5T cho chuỗi F&B",
  "Đặt hàng sỉ trà sữa & nước ép đóng chai",
  "Tư vấn sản phẩm khác",
];

export const PartnerPage: React.FC = () => {
  const [contactOpen, setContactOpen] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [topic, setTopic] = useState(INQUIRY_TOPICS[0]);
  const [topicOpen, setTopicOpen] = useState(false);
  const topicRef = useRef<HTMLDivElement | null>(null);
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitResult, setSubmitResult] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!topicOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (topicRef.current && !topicRef.current.contains(e.target as Node)) {
        setTopicOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setTopicOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [topicOpen]);

  const handleSubmitInquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phone.trim() || !message.trim() || submitting) return;

    setSubmitting(true);
    setSubmitResult(null);
    try {
      const res = await fetch(`${API_BASE_URL}/telegram/contact-inquiry`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          phone: phone.trim(),
          email: email.trim(),
          topic,
          message: message.trim(),
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        message?: string;
      } | null;
      if (res.ok && json?.ok) {
        setSubmitResult({
          ok: true,
          text:
            json.message ||
            "Đã gửi thông tin thành công! VietThangFoods sẽ liên hệ lại sớm nhất.",
        });
        setName("");
        setPhone("");
        setEmail("");
        setMessage("");
      } else {
        setSubmitResult({
          ok: false,
          text:
            json?.message ||
            "Gửi thông tin chưa thành công, vui lòng thử lại hoặc gọi hotline.",
        });
      }
    } catch {
      setSubmitResult({
        ok: false,
        text: "Không kết nối được máy chủ, vui lòng gọi trực tiếp hotline bên trái.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
      {/* Tiêu đề chính */}
      <Reveal className="max-w-4xl mx-auto">
        <SerifHeading className="text-3xl sm:text-5xl text-center leading-tight whitespace-pre-line">
          {PARTNER_DATA.title}
        </SerifHeading>
      </Reveal>

      {/* Khối ảnh & trích dẫn đối tác */}
      <Reveal
        delay={0.1}
        className="mt-12 max-w-4xl mx-auto grid grid-cols-1 md:grid-cols-12 gap-8 items-center"
      >
        <div className="md:col-span-5 flex justify-center">
          <img
            src={PARTNER_DATA.partnerImage}
            alt={PARTNER_DATA.personName}
            className="w-64 sm:w-72 md:w-full max-w-xs aspect-square object-cover rounded-3xl shadow-md border border-slate-100"
          />
        </div>
        <div className="md:col-span-7 text-center md:text-left space-y-5">
          <p className="text-xs sm:text-sm text-slate-700 leading-relaxed italic">
            {PARTNER_DATA.quote}
          </p>
          <div className="pt-2">
            <div className="text-base sm:text-lg font-bold text-slate-900">
              {PARTNER_DATA.personName}
            </div>
            <div className="text-xs font-semibold text-slate-700 mt-0.5">
              {PARTNER_DATA.personTitle}
            </div>
            <div className="text-xs font-bold text-[#8c6b3b] mt-0.5">
              {PARTNER_DATA.personOrg}
            </div>
          </div>
        </div>
      </Reveal>

      {/* Nội dung hệ sinh thái kinh doanh */}
      <Reveal
        delay={0.15}
        className="mt-14 text-center space-y-4 text-xs sm:text-sm text-slate-700 leading-relaxed max-w-3xl mx-auto"
      >
        {PARTNER_DATA.introParagraphs.map((p, i) => (
          <p key={i}>{p}</p>
        ))}

        <div className="py-3 space-y-2 font-bold text-slate-900">
          {PARTNER_DATA.benefits.map((b) => (
            <div key={b}>{b}</div>
          ))}
        </div>

        <p className="text-slate-600">{PARTNER_DATA.closingLine}</p>

        {/* 2 Nút CTA */}
        <div className="pt-6 flex flex-col sm:flex-row items-center justify-center gap-4 sm:gap-8">
          <PillButton
            onClick={() => setContactOpen(true)}
            className="w-full sm:w-auto min-w-[230px]"
          >
            KẾT NỐI VỚI CHÚNG TÔI
          </PillButton>
          <PillButton
            href={PARTNER_DATA.profilePdfUrl}
            download="Ho-So-Nang-Luc-VietThangFoods-2026.pdf"
            className="w-full sm:w-auto min-w-[230px]"
          >
            HỒ SƠ NĂNG LỰC
          </PillButton>
        </div>
      </Reveal>

      {/* Khu vực Thông Tin Liên Hệ & Form Gửi Tin Nhắn về Telegram */}
      <section id="contact-section">
        <Reveal className="mt-16 sm:mt-20 pt-12 border-t border-slate-200/80 grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-stretch">
        {/* Cột trái: Thông tin liên hệ + Google Maps */}
        <div className="lg:col-span-5 flex flex-col gap-6">
          <div className="rounded-2xl bg-white border border-slate-200/80 shadow-xs p-6 sm:p-8 space-y-6">
            <h2 className="text-xl sm:text-2xl font-bold text-[#8c6b3b]">
              Thông Tin Liên Hệ
            </h2>

              <div className="space-y-4 text-xs sm:text-sm">
                <div className="flex items-start gap-3.5">
                  <EnvironmentOutlined className="text-[#8c6b3b] text-base mt-0.5 shrink-0" />
                  <div>
                    <div className="font-bold text-slate-900">Địa chỉ</div>
                    <div className="text-slate-600 mt-0.5">
                      {SITE_INFO.address}
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-3.5">
                  <PhoneOutlined className="text-[#8c6b3b] text-base mt-0.5 shrink-0" />
                  <div>
                    <div className="font-bold text-slate-900">Điện thoại</div>
                    <a
                      href={`tel:${SITE_INFO.hotlineRaw}`}
                      className="text-slate-600 hover:text-[#8c6b3b] mt-0.5 inline-block"
                    >
                      {SITE_INFO.hotline}
                    </a>
                  </div>
                </div>

                <div className="flex items-start gap-3.5">
                  <MailOutlined className="text-[#8c6b3b] text-base mt-0.5 shrink-0" />
                  <div>
                    <div className="font-bold text-slate-900">Email</div>
                    <a
                      href={`mailto:${SITE_INFO.email}`}
                      className="text-slate-600 hover:text-[#8c6b3b] mt-0.5 inline-block"
                    >
                      {SITE_INFO.email}
                    </a>
                  </div>
                </div>

                <div className="flex items-start gap-3.5">
                  <UserOutlined className="text-[#8c6b3b] text-base mt-0.5 shrink-0" />
                  <div>
                    <div className="font-bold text-slate-900">
                      Người đại diện pháp lý
                    </div>
                    <div className="text-slate-600 mt-0.5">
                      {SITE_INFO.legalRepresentative} · MST: {SITE_INFO.taxCode}
                    </div>
                  </div>
                </div>
              </div>
            </div>

          <div className="rounded-2xl overflow-hidden border border-slate-200/80 shadow-xs bg-slate-100 h-56 lg:h-auto lg:flex-1 lg:min-h-[220px]">
            <iframe
              title="Bản đồ VietThangFoods"
              src="https://maps.google.com/maps?q=T%E1%BB%95+2+M%E1%BA%A1ch+L%C5%A9ng,+%C4%90%E1%BA%A1i+M%E1%BA%A1ch,+%C4%90%C3%B4ng+Anh,+H%C3%A0+N%E1%BB%99i&t=&z=15&ie=UTF8&iwloc=&output=embed"
              className="w-full h-full border-0"
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
            />
          </div>
          </div>

          {/* Cột phải: Form Gửi Tin Nhắn Cho Chúng Tôi */}
          <div className="lg:col-span-7 rounded-2xl bg-white border border-slate-200/80 shadow-xs p-6 sm:p-8">
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900">
              Gửi Tin Nhắn Cho Chúng Tôi
            </h2>
            <p className="mt-1.5 text-xs sm:text-sm text-slate-500">
              Phản hồi của bạn là động lực để chúng tôi hoàn thiện mỗi ngày.
            </p>

            <form onSubmit={handleSubmitInquiry} className="mt-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Họ và tên"
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#8c6b3b]/30 focus:border-[#8c6b3b]"
                />
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Số điện thoại *"
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#8c6b3b]/30 focus:border-[#8c6b3b]"
                />
              </div>

              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email"
                className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#8c6b3b]/30 focus:border-[#8c6b3b]"
              />

              <div ref={topicRef} className="relative">
                <button
                  type="button"
                  onClick={() => setTopicOpen((v) => !v)}
                  className={`w-full px-4 py-3 rounded-xl border bg-white text-sm text-left flex items-center justify-between gap-3 transition cursor-pointer ${
                    topicOpen
                      ? "border-[#8c6b3b] ring-2 ring-[#8c6b3b]/25 text-slate-900"
                      : "border-slate-200 text-slate-800 hover:border-slate-300"
                  }`}
                  aria-haspopup="listbox"
                  aria-expanded={topicOpen}
                >
                  <span className="truncate font-medium">{topic}</span>
                  <DownOutlined
                    className={`text-xs text-slate-500 shrink-0 transition-transform duration-200 ${
                      topicOpen ? "rotate-180 text-[#8c6b3b]" : ""
                    }`}
                  />
                </button>

                {topicOpen && (
                  <div
                    role="listbox"
                    className="absolute left-0 right-0 mt-2 z-30 rounded-xl bg-white border border-slate-200/90 shadow-xl py-1.5 overflow-hidden"
                  >
                    {INQUIRY_TOPICS.map((t) => {
                      const selected = t === topic;
                      return (
                        <button
                          key={t}
                          type="button"
                          role="option"
                          aria-selected={selected}
                          onClick={() => {
                            setTopic(t);
                            setTopicOpen(false);
                          }}
                          className={`w-full px-4 py-2.5 text-left text-sm flex items-center justify-between gap-3 transition cursor-pointer ${
                            selected
                              ? "bg-[#faf6f0] text-[#8c6b3b] font-semibold"
                              : "text-slate-700 hover:bg-slate-50"
                          }`}
                        >
                          <span>{t}</span>
                          {selected && (
                            <CheckOutlined className="text-xs text-[#8c6b3b] shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <textarea
                required
                rows={5}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Nội dung liên hệ *"
                className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#8c6b3b]/30 focus:border-[#8c6b3b] resize-y"
              />

              {submitResult && (
                <div
                  className={`flex items-center gap-2.5 px-4 py-3 rounded-xl text-xs sm:text-sm font-medium ${
                    submitResult.ok
                      ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                      : "bg-rose-50 text-rose-700 border border-rose-200"
                  }`}
                >
                  {submitResult.ok && (
                    <CheckCircleOutlined className="text-emerald-600 text-base shrink-0" />
                  )}
                  <span>{submitResult.text}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center justify-center rounded-xl bg-slate-950 hover:bg-[#8c6b3b] disabled:opacity-60 text-white px-7 py-3 text-sm font-semibold transition cursor-pointer"
              >
                {submitting ? "Đang gửi..." : "Gửi Thông Tin"}
              </button>
            </form>
          </div>
        </Reveal>
      </section>

      {/* Popup thông tin liên hệ nhanh */}
      {contactOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100 relative">
            <button
              type="button"
              onClick={() => setContactOpen(false)}
              className="absolute right-4 top-4 h-8 w-8 rounded-lg hover:bg-slate-100 inline-flex items-center justify-center text-slate-500 cursor-pointer"
            >
              <CloseOutlined />
            </button>
            <SerifHeading as="h2" className="text-2xl">
              Kết nối hợp tác cùng Hàn Châu
            </SerifHeading>
            <p className="mt-2 text-xs text-slate-600 leading-relaxed">
              Liên hệ trực tiếp bộ phận phát triển đối tác &amp; phân phối B2B
              của {SITE_INFO.companyName}:
            </p>
            <div className="mt-5 space-y-3 text-xs">
              <a
                href={`tel:${SITE_INFO.hotlineRaw}`}
                className="flex items-center gap-3 p-3 rounded-xl bg-[#faf6f0] border border-[#eadcc7] font-bold text-slate-900 hover:border-[#a88450]"
              >
                <PhoneOutlined className="text-[#a88450] text-base" />
                <span>Hotline: {SITE_INFO.hotline}</span>
              </a>
              <a
                href={`mailto:${SITE_INFO.email}`}
                className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-800 hover:border-slate-400"
              >
                <MailOutlined className="text-slate-600 text-base" />
                <span>Email: {SITE_INFO.email}</span>
              </a>
            </div>
            <div className="mt-5 flex justify-end">
              <PillButton href={SITE_INFO.facebookUrl} className="w-full">
                NHẮN TIN FACEBOOK
              </PillButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
