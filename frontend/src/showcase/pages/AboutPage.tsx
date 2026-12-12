import React, { useState } from 'react';
import { ZoomInOutlined } from '@ant-design/icons';
import { ABOUT_DATA } from '../data/siteData';
import {
  HeroBanner,
  ImageLightbox,
  PillButton,
  Reveal,
  SERIF_FONT,
  SerifHeading,
  StaggerGrid,
  StaggerItem,
} from '../components/ShowcasePrimitives';

const ChapterBadge: React.FC<{ label: string }> = ({ label }) => (
  <div className="inline-flex items-center gap-2 rounded-full border border-[#a88450]/35 bg-[#faf6f0] px-4 py-1 text-[11px] font-semibold tracking-[0.16em] uppercase text-[#8c6b3b]">
    <span className="h-1.5 w-1.5 rounded-full bg-[#a88450]" />
    <span>{label}</span>
  </div>
);

export const AboutPage: React.FC = () => {
  const {
    origin2022,
    philosophy,
    firstGeneration,
    rebrand2324,
    identity2425,
    closingBelief,
  } = ABOUT_DATA;

  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  return (
    <div className="bg-white">
      <HeroBanner
        image={ABOUT_DATA.heroImage}
        video={ABOUT_DATA.heroVideo}
        alt="Về chúng tôi - VietThangFoods"
        heightClass="h-72 sm:h-[460px] md:h-[580px] lg:h-[640px]"
        overlayText={ABOUT_DATA.heroCaption}
      />

      {/* Mở đầu câu chuyện */}
      <section className="max-w-4xl mx-auto px-4 sm:px-6 pt-14 sm:pt-20 pb-10 text-center">
        <Reveal>
          <p className="text-sm sm:text-base text-slate-700 leading-relaxed max-w-3xl mx-auto">
            {ABOUT_DATA.openingParagraph}
          </p>
          <blockquote
            className="mt-5 text-xl sm:text-2xl md:text-3xl italic font-semibold text-slate-900 max-w-2xl mx-auto leading-snug"
            style={{ fontFamily: SERIF_FONT }}
          >
            {ABOUT_DATA.openingQuote}
          </blockquote>
        </Reveal>
      </section>

      {/* Dòng chảy câu chuyện theo trục thời gian */}
      <div className="relative max-w-5xl mx-auto px-4 sm:px-6 pb-16">
        {/* Đường trục dọc dòng chảy thời gian trên desktop */}
        <div
          className="hidden md:block absolute left-1/2 top-4 bottom-24 w-px -translate-x-1/2 bg-gradient-to-b from-[#a88450]/50 via-slate-200 to-transparent"
          aria-hidden="true"
        />

        <div className="space-y-16 sm:space-y-24 relative">
          {/* CHƯƠNG I: 2022 */}
          <article className="relative bg-white/95 rounded-3xl py-4">
            <Reveal className="max-w-3xl mx-auto text-center space-y-4">
              <ChapterBadge label={origin2022.badge} />
              <div className="space-y-4 text-xs sm:text-sm text-slate-700 leading-relaxed pt-2">
                {origin2022.paragraphs.map((p, i) => (
                  <p key={i}>{p}</p>
                ))}
              </div>
            </Reveal>

            <StaggerGrid className="mt-10 grid grid-cols-1 sm:grid-cols-2 gap-6 sm:gap-10 max-w-3xl mx-auto">
              {origin2022.certImages.map((img, idx) => (
                <StaggerItem key={idx}>
                  <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-[#faf9f7] p-2 shadow-sm">
                    <img
                      src={img}
                      alt={`Hồ sơ thành lập & chứng nhận ${idx + 1}`}
                      className="w-full h-auto object-contain rounded-lg"
                      decoding="async"
                    />
                  </div>
                </StaggerItem>
              ))}
            </StaggerGrid>
          </article>

          {/* CHƯƠNG II: CON ĐƯỜNG KHÓ — NGUYÊN LIỆU THẬT */}
          <article className="relative bg-white/95 rounded-3xl py-4">
            <Reveal className="max-w-3xl mx-auto text-center space-y-4">
              <ChapterBadge label={philosophy.badge} />
              <SerifHeading as="h2" className="text-2xl sm:text-4xl pt-1">
                {philosophy.title}
              </SerifHeading>
              <div className="space-y-1.5 text-xs sm:text-sm text-slate-700 italic">
                {philosophy.questions.map((q, i) => (
                  <p key={i}>{q}</p>
                ))}
              </div>
              <p className="pt-2 text-xs sm:text-sm font-semibold text-slate-900">
                {philosophy.lead}
              </p>
              <div className="space-y-1.5 text-xs sm:text-sm text-slate-600 leading-relaxed">
                {philosophy.points.map((pt, i) => (
                  <p key={i}>{pt}</p>
                ))}
              </div>
            </Reveal>

            <StaggerGrid className="mt-8 grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 max-w-4xl mx-auto">
              {philosophy.ingredientImages.map((img, idx) => (
                <StaggerItem key={idx}>
                  <div className="aspect-square overflow-hidden rounded-xl bg-slate-100 shadow-xs">
                    <img
                      src={img}
                      alt={`Nguyên liệu tự nhiên ${idx + 1}`}
                      className="w-full h-full object-cover hover:scale-105 transition duration-500"
                      decoding="async"
                    />
                  </div>
                </StaggerItem>
              ))}
            </StaggerGrid>
          </article>

          {/* CHƯƠNG III: NHỮNG SẢN PHẨM ĐẦU TIÊN */}
          <article className="relative bg-white/95 rounded-3xl py-4">
            <Reveal className="max-w-3xl mx-auto text-center space-y-3">
              <ChapterBadge label={firstGeneration.badge} />
              <div className="space-y-2 text-xs sm:text-sm text-slate-700 leading-relaxed pt-2">
                {firstGeneration.paragraphs.map((p, i) => (
                  <p key={i} className={i === 1 ? 'font-semibold text-slate-900' : ''}>
                    {p}
                  </p>
                ))}
              </div>
            </Reveal>

            <StaggerGrid className="mt-8 grid grid-cols-2 sm:grid-cols-4 gap-5 sm:gap-8 max-w-4xl mx-auto items-center">
              {firstGeneration.images.map((img, idx) => (
                <StaggerItem key={idx} className="flex items-center justify-center">
                  <img
                    src={img}
                    alt={`Sản phẩm giai đoạn đầu ${idx + 1}`}
                    className="h-44 sm:h-52 w-auto object-contain rounded-xl shadow-xs hover:scale-105 transition duration-300"
                    decoding="async"
                  />
                </StaggerItem>
              ))}
            </StaggerGrid>
          </article>

          {/* CHƯƠNG IV: THAY ĐỔI BỘ NHẬN DIỆN THƯƠNG HIỆU 2023–2024 */}
          <article className="relative bg-white/95 rounded-3xl py-4">
            <Reveal className="max-w-3xl mx-auto text-center space-y-3">
              <ChapterBadge label={rebrand2324.badge} />
              <SerifHeading as="h2" className="text-2xl sm:text-4xl pt-1">
                {rebrand2324.title}
              </SerifHeading>
            </Reveal>

            <StaggerGrid className="mt-10 grid grid-cols-2 sm:grid-cols-3 gap-8 sm:gap-12 max-w-4xl mx-auto items-end">
              {rebrand2324.bottleImages.map((img, idx) => (
                <StaggerItem key={idx} className="flex items-center justify-center">
                  <img
                    src={img}
                    alt={`Bộ nhận diện 2023-2024 (${idx + 1})`}
                    className="h-56 sm:h-64 w-auto object-contain rounded-xl hover:scale-105 transition duration-300"
                    decoding="async"
                  />
                </StaggerItem>
              ))}
            </StaggerGrid>

            {/* Dải ảnh hoạt động & sản phẩm giai đoạn 2023–2024 — bấm để phóng to & chuyển tiếp */}
            <StaggerGrid className="mt-10 grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 max-w-6xl mx-auto">
              {rebrand2324.collageImages.map((img, idx) => (
                <StaggerItem key={idx}>
                  <button
                    type="button"
                    onClick={() => setLightboxIdx(idx)}
                    className="group relative w-full aspect-[4/3] overflow-hidden rounded-xl bg-slate-100 cursor-zoom-in block shadow-xs focus:outline-none"
                    aria-label={`Phóng to ảnh ${idx + 1}`}
                  >
                    <img
                      src={img}
                      alt={`Hành trình Hàn Châu 2023-2024 (${idx + 1})`}
                      className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                      decoding="async"
                    />
                    <span className="pointer-events-none absolute inset-0 bg-black/0 group-hover:bg-black/20 transition flex items-center justify-center">
                      <span className="opacity-0 group-hover:opacity-100 transition h-9 w-9 rounded-full bg-white/90 text-slate-900 inline-flex items-center justify-center shadow-md">
                        <ZoomInOutlined />
                      </span>
                    </span>
                  </button>
                </StaggerItem>
              ))}
            </StaggerGrid>
          </article>

          {/* CHƯƠNG V: BỘ NHẬN DIỆN THƯƠNG HIỆU 2024–2025 */}
          <article className="relative bg-white/95 rounded-3xl py-4">
            <Reveal className="max-w-3xl mx-auto text-center space-y-3">
              <ChapterBadge label={identity2425.badge} />
              <SerifHeading as="h2" className="text-2xl sm:text-4xl pt-1">
                {identity2425.title}
              </SerifHeading>
            </Reveal>

            <StaggerGrid className="mt-10 grid grid-cols-2 sm:grid-cols-4 gap-8 sm:gap-10 max-w-5xl mx-auto items-end">
              {identity2425.productImages.map((img, idx) => (
                <StaggerItem
                  key={idx}
                  className="flex items-center justify-center h-48 sm:h-56"
                >
                  <img
                    src={img}
                    alt={`Sản phẩm nhận diện mới ${idx + 1}`}
                    className="max-h-full max-w-full w-auto object-contain hover:scale-105 transition duration-300"
                    decoding="async"
                  />
                </StaggerItem>
              ))}
            </StaggerGrid>
          </article>

          {/* LỜI KẾT: NIỀM TIN — TẦM NHÌN — SỨ MỆNH */}
          <article className="relative bg-[#faf8f4] border border-[#ebe4d7] rounded-3xl px-6 sm:px-10 py-10 sm:py-12 text-center max-w-3xl mx-auto space-y-5">
            <Reveal>
              <SerifHeading as="h2" className="text-2xl sm:text-3xl">
                {closingBelief.title}
              </SerifHeading>
              <div className="mt-4 space-y-2 text-xs sm:text-sm text-slate-700 leading-relaxed">
                {closingBelief.lines.map((ln, i) => (
                  <p key={i}>{ln}</p>
                ))}
              </div>
              <div className="mt-6 pt-6 border-t border-[#e5dac6] space-y-3 text-xs sm:text-sm text-slate-800 leading-relaxed">
                <p className="font-medium">{closingBelief.vision}</p>
                <p className="font-medium">{closingBelief.mission}</p>
              </div>
              <div className="mt-8">
                <PillButton to="/doi-tac">TRỞ THÀNH ĐỐI TÁC</PillButton>
              </div>
            </Reveal>
          </article>
        </div>
      </div>

      <ImageLightbox
        images={rebrand2324.collageImages}
        activeIndex={lightboxIdx}
        onChangeIndex={setLightboxIdx}
        onClose={() => setLightboxIdx(null)}
        altPrefix="Hành trình Hàn Châu 2023-2024"
      />
    </div>
  );
};
