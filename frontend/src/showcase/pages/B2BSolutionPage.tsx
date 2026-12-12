import React, { useState } from 'react';
import { ZoomInOutlined } from '@ant-design/icons';
import { B2B_SOLUTION_DATA } from '../data/siteData';
import {
  ImageLightbox,
  Reveal,
  SerifHeading,
  StaggerGrid,
  StaggerItem,
} from '../components/ShowcasePrimitives';

export const B2BSolutionPage: React.FC = () => {
  const { problemSection, solutionSection, fiveTSection, menuSection } = B2B_SOLUTION_DATA;
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  return (
    <div className="bg-white">
      {/* Khối 1: Bạn đang đánh đổi điều gì để duy trì một quầy pha chế đồ uống ? */}
      <section className="bg-white pt-12 sm:pt-16 pb-4 sm:pb-6">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <Reveal className="space-y-4">
            <SerifHeading className="text-3xl sm:text-5xl leading-tight max-w-3xl mx-auto">
              {problemSection.title}
            </SerifHeading>
            <div className="space-y-3 text-xs sm:text-sm text-slate-700 leading-relaxed max-w-4xl mx-auto pt-2">
              {problemSection.paragraphs.map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            </div>
          </Reveal>

          <Reveal delay={0.1} className="mt-8 sm:mt-10">
            <img
              src={problemSection.diagramImage}
              alt={problemSection.title}
              className="w-full max-w-6xl h-auto object-contain mx-auto"
            />
          </Reveal>
        </div>
      </section>

      {/* Khối 2: GIẢI PHÁP TỪ SỰ THẤU HIỂU & KHOA HỌC VẬN HÀNH */}
      <section className="bg-white pt-4 sm:pt-8 pb-12 sm:pb-16">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 text-center">
          <Reveal className="space-y-4">
            <SerifHeading as="h2" className="text-2xl sm:text-4xl leading-snug whitespace-pre-line">
              {solutionSection.title}
            </SerifHeading>
            <div className="space-y-3 text-xs sm:text-sm text-slate-700 leading-relaxed max-w-4xl mx-auto pt-2">
              {solutionSection.paragraphs.map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            </div>
          </Reveal>

          <Reveal delay={0.1} className="mt-8 sm:mt-10">
            <img
              src={solutionSection.diagramImage}
              alt="Giải pháp V5 và 5T - Giảm 15% chi phí, giảm 80% thời gian pha chế"
              className="w-full max-w-5xl h-auto object-contain mx-auto"
              decoding="async"
            />
          </Reveal>
        </div>
      </section>

      {/* Khối 3: Giải pháp 5T - 5 Trụ cột kiến tạo sự tự do trong kinh doanh */}
      <section className="bg-[#f4f3f0] py-14 sm:py-20">
        <div className="max-w-5xl mx-auto px-4 sm:px-6">
          <Reveal className="text-center space-y-2">
            <SerifHeading as="h2" className="text-2xl sm:text-4xl leading-snug max-w-3xl mx-auto">
              {fiveTSection.title}
            </SerifHeading>
            <p className="text-xs sm:text-sm tracking-[0.14em] uppercase text-slate-600 pt-1">
              {fiveTSection.subtitle}
            </p>
          </Reveal>

          <Reveal delay={0.08} className="mt-8 sm:mt-10 max-w-4xl mx-auto">
            <ul className="space-y-2.5 pl-5 list-disc text-xs sm:text-sm text-slate-800 leading-relaxed">
              {fiveTSection.pillars.map((p) => (
                <li key={p.title}>
                  <strong className="font-bold text-slate-950">{p.title}</strong> {p.desc}
                </li>
              ))}
            </ul>
          </Reveal>

          <Reveal delay={0.14} className="mt-10 sm:mt-12 max-w-4xl mx-auto">
            <img
              src={fiveTSection.cupsImage}
              alt="Giải pháp đồ uống VietThangFoods"
              className="w-full h-auto rounded-2xl shadow-sm object-cover mx-auto"
              decoding="async"
            />
          </Reveal>
        </div>
      </section>

      {/* Khối 4: Hơn 200 nhà hàng vận hành chuỗi đang sử dụng Menu của chúng tôi */}
      <section className="bg-white py-14 sm:py-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <Reveal className="space-y-3">
            <SerifHeading as="h2" className="text-2xl sm:text-4xl leading-snug max-w-3xl mx-auto">
              {menuSection.title}
            </SerifHeading>
            <div className="space-y-1.5 text-xs sm:text-sm text-slate-600 leading-relaxed max-w-4xl mx-auto pt-1">
              {menuSection.sublines.map((line, i) => (
                <p key={i}>{line}</p>
              ))}
            </div>
          </Reveal>

          <StaggerGrid className="mt-10 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3 sm:gap-4">
            {menuSection.menuCards.map((img, idx) => (
              <StaggerItem key={idx}>
                <button
                  type="button"
                  onClick={() => setLightboxIdx(idx)}
                  className="group relative w-full overflow-hidden rounded-lg border border-slate-200/80 bg-[#faf8f4] shadow-xs cursor-zoom-in block focus:outline-none"
                  aria-label={`Phóng to Menu đồ uống ${idx + 1}`}
                >
                  <img
                    src={img}
                    alt={`Menu đồ uống ${idx + 1}`}
                    className="w-full h-auto block object-cover group-hover:scale-[1.03] transition duration-300"
                    decoding="async"
                  />
                  <span className="absolute bottom-2 right-2 h-7 w-7 rounded-full bg-black/55 text-white inline-flex items-center justify-center opacity-0 group-hover:opacity-100 transition">
                    <ZoomInOutlined className="text-xs" />
                  </span>
                </button>
              </StaggerItem>
            ))}
          </StaggerGrid>

          <Reveal delay={0.12} className="mt-10 max-w-4xl mx-auto">
            <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
              {menuSection.closingText}
            </p>
          </Reveal>
        </div>
      </section>

      <ImageLightbox
        images={menuSection.menuCards}
        activeIndex={lightboxIdx}
        onChangeIndex={setLightboxIdx}
        onClose={() => setLightboxIdx(null)}
        altPrefix="Menu đồ uống"
      />
    </div>
  );
};
