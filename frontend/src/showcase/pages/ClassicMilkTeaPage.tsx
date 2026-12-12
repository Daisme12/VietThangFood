import React, { useState } from 'react';
import { LeftOutlined, RightOutlined } from '@ant-design/icons';
import { CLASSIC_MILK_TEA_DATA } from '../data/siteData';
import { HeroBanner, Reveal, SerifHeading } from '../components/ShowcasePrimitives';

export const ClassicMilkTeaPage: React.FC = () => {
  const { flavors } = CLASSIC_MILK_TEA_DATA;
  const [activeIdx, setActiveIdx] = useState(0);

  const handlePrev = () => setActiveIdx((i) => (i === 0 ? flavors.length - 1 : i - 1));
  const handleNext = () => setActiveIdx((i) => (i === flavors.length - 1 ? 0 : i + 1));

  return (
    <div className="bg-white">
      <HeroBanner
        image={CLASSIC_MILK_TEA_DATA.heroImage}
        video={CLASSIC_MILK_TEA_DATA.heroVideo}
        alt={CLASSIC_MILK_TEA_DATA.title}
        heightClass="h-72 sm:h-[480px] md:h-[600px] lg:h-[680px]"
      />

      {/* Phần mở đầu + Slider tương tác rộng ngang header */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
        <Reveal className="text-center max-w-3xl mx-auto">
          <SerifHeading className="text-3xl sm:text-5xl">
            {CLASSIC_MILK_TEA_DATA.title}
          </SerifHeading>
          <p className="mt-4 text-xs sm:text-sm md:text-[15px] text-slate-600 leading-relaxed">
            {CLASSIC_MILK_TEA_DATA.intro}
          </p>
        </Reveal>

        {/* Interactive Flavor Slider */}
        <Reveal delay={0.1} className="mt-10 flex flex-col items-center">
          <div className="w-full max-w-2xl flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={handlePrev}
              className="h-11 w-11 rounded-full border border-slate-200 hover:border-slate-900 inline-flex items-center justify-center text-slate-700 cursor-pointer shrink-0 transition"
              aria-label="Vị trước"
            >
              <LeftOutlined />
            </button>

            <div className="flex flex-col items-center text-center min-h-[340px] justify-center">
              <img
                src={flavors[activeIdx].image}
                alt={flavors[activeIdx].name}
                className="h-72 sm:h-80 md:h-[380px] w-auto object-contain drop-shadow-md transition-all duration-300"
              />
              <div className="mt-4 text-base sm:text-lg font-bold text-slate-900">
                {flavors[activeIdx].name}
              </div>
              <div className="text-xs sm:text-sm text-slate-500 mt-1">
                {flavors[activeIdx].tagline}
              </div>
            </div>

            <button
              type="button"
              onClick={handleNext}
              className="h-11 w-11 rounded-full border border-slate-200 hover:border-slate-900 inline-flex items-center justify-center text-slate-700 cursor-pointer shrink-0 transition"
              aria-label="Vị sau"
            >
              <RightOutlined />
            </button>
          </div>

          {/* Thumbnail selector */}
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            {flavors.map((f, idx) => (
              <button
                key={f.name}
                type="button"
                onClick={() => setActiveIdx(idx)}
                className={`p-2.5 rounded-xl border transition cursor-pointer ${
                  idx === activeIdx
                    ? 'border-[#a88450] bg-[#faf6f0] shadow-xs'
                    : 'border-slate-100 hover:border-slate-300 bg-white'
                }`}
                title={f.name}
              >
                <img src={f.image} alt={f.name} className="h-16 w-12 object-contain" />
              </button>
            ))}
          </div>
        </Reveal>

        {/* Danh sách chi tiết 6 hương vị bên dưới — hình to ngang khung banner/header */}
        <div className="mt-16 sm:mt-20 space-y-12 sm:space-y-16">
          {flavors.map((f, idx) => (
            <Reveal
              key={f.name}
              className="grid grid-cols-1 md:grid-cols-12 gap-8 md:gap-12 items-center rounded-3xl bg-[#faf9f7] border border-slate-100 px-6 sm:px-10 py-8 sm:py-12"
            >
              <div
                className={`md:col-span-5 flex justify-center ${
                  idx % 2 === 1 ? 'md:order-2' : 'md:order-1'
                }`}
              >
                <img
                  src={f.image}
                  alt={f.name}
                  className="h-64 sm:h-80 md:h-[360px] w-auto object-contain drop-shadow-md hover:scale-105 transition duration-300"
                  decoding="async"
                />
              </div>

              <div
                className={`md:col-span-7 space-y-4 text-center md:text-left ${
                  idx % 2 === 1 ? 'md:order-1' : 'md:order-2'
                }`}
              >
                <span className="inline-block px-3 py-1 rounded-full bg-[#a88450]/15 text-[#8c6b3b] text-[11px] font-bold tracking-[0.16em] uppercase">
                  {f.volume} · Classic Milk Tea
                </span>
                <SerifHeading as="h3" className="text-3xl sm:text-4xl">
                  {f.name}
                </SerifHeading>
                <p className="text-xs sm:text-sm md:text-[15px] text-slate-700 leading-relaxed">
                  {f.tagline}
                </p>

                <div className="pt-3 border-t border-slate-200/70 space-y-2 text-xs sm:text-sm text-slate-600 leading-relaxed">
                  <div>
                    <strong className="text-slate-900">Dung tích:</strong> {f.volume}
                  </div>
                  <div>
                    <strong className="text-slate-900">Thành phần:</strong> {f.ingredients}
                  </div>
                  <div>
                    <strong className="text-slate-900">Hướng dẫn bảo quản:</strong> {f.storage}
                  </div>
                </div>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </div>
  );
};
