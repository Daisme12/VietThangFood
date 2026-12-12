import React, { useState } from 'react';
import { ZoomInOutlined } from '@ant-design/icons';
import { GINGER_TEA_DATA } from '../data/siteData';
import { HeroBanner, ImageLightbox, Reveal, SerifHeading } from '../components/ShowcasePrimitives';

export const GingerTeaPage: React.FC = () => {
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const posters = GINGER_TEA_DATA.gridImages;

  return (
    <div className="bg-white">
      <HeroBanner
        image={GINGER_TEA_DATA.heroImage}
        video={GINGER_TEA_DATA.heroVideo}
        alt={GINGER_TEA_DATA.title}
        heightClass="h-72 sm:h-[480px] md:h-[600px] lg:h-[680px]"
      />

      {/* Tiêu đề & mô tả — rộng ngang header */}
      <Reveal className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-20 sm:py-28 lg:py-32 text-center">
        <SerifHeading className="text-3xl sm:text-5xl lg:text-[54px]">
          {GINGER_TEA_DATA.title}
        </SerifHeading>
        <p className="mt-6 sm:mt-8 max-w-4xl mx-auto text-sm sm:text-base lg:text-[17px] text-slate-600 leading-relaxed">
          {GINGER_TEA_DATA.subtitle}
        </p>
      </Reveal>

      {/* Banner 100% GỪNG VIỆT KHÔNG HƯƠNG LIỆU (cắt từ phần đầu ảnh gốc) */}
      <section className="bg-[#f1ece2]">
        <Reveal className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <img
            src={GINGER_TEA_DATA.bannerImage}
            alt="100% Gừng Việt Không Hương Liệu - Hàn Châu"
            className="w-full h-auto object-contain mx-auto"
          />
        </Reveal>
      </section>

      {/* Lưới 6 poster độ nét cao (bấm để phóng to & Next) + thông số Ginger Tea */}
      <Reveal className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-24 grid grid-cols-1 md:grid-cols-12 gap-10 md:gap-14 items-center">
        <div className="md:col-span-6 grid grid-cols-3 gap-2.5 sm:gap-3.5">
          {posters.map((img, idx) => (
            <button
              key={img}
              type="button"
              onClick={() => setLightboxIdx(idx)}
              className="group relative overflow-hidden rounded-lg border border-slate-200/80 bg-white shadow-xs cursor-zoom-in focus:outline-none"
              aria-label={`Phóng to poster Trà Gừng ${idx + 1}`}
            >
              <img
                src={img}
                alt={`Poster Trà Gừng Hàn Châu ${idx + 1}`}
                className="w-full h-auto block object-cover group-hover:scale-[1.03] transition duration-300"
                decoding="async"
              />
              <span className="absolute bottom-2 right-2 h-7 w-7 rounded-full bg-black/55 text-white inline-flex items-center justify-center opacity-0 group-hover:opacity-100 transition">
                <ZoomInOutlined className="text-xs" />
              </span>
            </button>
          ))}
        </div>

        <div className="md:col-span-6 space-y-5">
          <h2 className="text-3xl sm:text-4xl lg:text-[42px] font-extrabold text-slate-950 leading-tight">
            {GINGER_TEA_DATA.detailTitle}
          </h2>
          <p className="text-sm sm:text-base lg:text-[17px] text-slate-600 leading-relaxed">
            {GINGER_TEA_DATA.detailIntro}
          </p>
          <ul className="space-y-2 pl-5 list-disc text-sm sm:text-base text-slate-700 leading-relaxed">
            {GINGER_TEA_DATA.highlights.map((h) => (
              <li key={h}>{h}</li>
            ))}
          </ul>

          <div className="pt-4 border-t border-slate-100 space-y-2.5">
            <div className="text-2xl sm:text-3xl font-extrabold text-slate-950">
              Quy cách đóng gói
            </div>
            <div className="text-sm sm:text-base text-slate-700">
              {GINGER_TEA_DATA.packaging}
            </div>
            <div className="text-base sm:text-lg font-bold text-slate-950 pt-1">
              Hướng dẫn sử dụng
            </div>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
              {GINGER_TEA_DATA.usage}
            </p>
          </div>
        </div>
      </Reveal>

      {/* Ảnh hộp trà gừng phóng to ở dưới — không nền, không bóng khung */}
      <Reveal className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pb-16 sm:pb-24 flex justify-center">
        <img
          src={GINGER_TEA_DATA.boxImage}
          alt="Hộp Trà Gừng Hàn Châu"
          className="h-72 sm:h-[400px] md:h-[480px] w-auto max-w-full object-contain hover:scale-105 transition duration-300"
          decoding="async"
        />
      </Reveal>

      <ImageLightbox
        images={posters}
        activeIndex={lightboxIdx}
        onChangeIndex={setLightboxIdx}
        onClose={() => setLightboxIdx(null)}
        altPrefix="Poster Trà Gừng Hàn Châu"
      />
    </div>
  );
};
