import React from 'react';
import { SPECIAL_TEA_DATA } from '../data/siteData';
import { HeroBanner, Reveal, SERIF_FONT, SerifHeading } from '../components/ShowcasePrimitives';

export const SpecialTeaPage: React.FC = () => {
  const { featuredMossBlock, alternatingItems } = SPECIAL_TEA_DATA;

  return (
    <div className="bg-white">
      <HeroBanner
        image={SPECIAL_TEA_DATA.heroImage}
        video={SPECIAL_TEA_DATA.heroVideo}
        alt={SPECIAL_TEA_DATA.title}
        heightClass="h-72 sm:h-[480px] md:h-[600px] lg:h-[680px]"
      />

      {/* Intro — rộng ngang header, khoảng cách trên dưới thoáng */}
      <Reveal className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-20 sm:py-28 lg:py-32 text-center">
        <SerifHeading className="text-3xl sm:text-5xl lg:text-[52px]">
          {SPECIAL_TEA_DATA.title}
        </SerifHeading>
        <p className="mt-3 sm:mt-4 text-sm sm:text-base font-medium text-[#8c6b3b] tracking-wide">
          {SPECIAL_TEA_DATA.tagline}
        </p>
        <p className="mt-6 max-w-4xl mx-auto text-sm sm:text-base lg:text-[17px] text-slate-600 leading-relaxed">
          {SPECIAL_TEA_DATA.description}
        </p>
      </Reveal>

      {/* Khối nền xanh rêu sang trọng — hình trong suốt to rõ, khoảng cách trên dưới vừa vặn */}
      <section className="bg-gradient-to-br from-[#4e5d4e] to-[#3b483b] text-white py-10 sm:py-14">
        <Reveal className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 md:grid-cols-12 gap-8 md:gap-12 items-center">
          <div className="md:col-span-6 flex justify-center relative">
            <div className="absolute inset-0 bg-white/10 rounded-full blur-3xl scale-75 pointer-events-none" />
            <img
              src={featuredMossBlock.image}
              alt={featuredMossBlock.name}
              className="relative z-10 h-96 sm:h-[460px] md:h-[520px] w-auto max-w-full object-contain drop-shadow-2xl hover:scale-105 transition duration-300"
            />
          </div>
          <div className="md:col-span-6 space-y-4 text-center md:text-left">
            <span className="inline-block px-3.5 py-1 rounded-full bg-white/15 text-white/90 text-[11px] font-bold tracking-[0.18em] uppercase">
              Ready To Go · 250ml
            </span>
            <h2
              className="text-3xl sm:text-4xl lg:text-5xl font-semibold text-white leading-tight"
              style={{ fontFamily: SERIF_FONT }}
            >
              {featuredMossBlock.name}
            </h2>
            {featuredMossBlock.paragraphs.map((p, i) => (
              <p key={i} className="text-sm sm:text-base lg:text-[17px] text-white/90 leading-relaxed">
                {p}
              </p>
            ))}
          </div>
        </Reveal>
      </section>

      {/* Các khối sản phẩm bên dưới — card tinh tế, hình to rõ, khoảng cách trên dưới gọn đẹp */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-8 sm:space-y-10">
        {alternatingItems.map((item) => {
          const isImgLeft = item.imagePosition === 'left';
          return (
            <Reveal
              key={item.name}
              className="grid grid-cols-1 md:grid-cols-12 gap-8 md:gap-12 items-center rounded-3xl bg-[#faf9f7] border border-slate-100 px-6 sm:px-10 py-8 sm:py-10"
            >
              <div
                className={`md:col-span-5 flex justify-center ${
                  isImgLeft ? 'md:order-1' : 'md:order-2'
                }`}
              >
                <img
                  src={item.image}
                  alt={item.name}
                  className="h-80 sm:h-[420px] md:h-[460px] w-auto max-w-full object-contain drop-shadow-xl hover:scale-105 transition duration-300"
                  decoding="async"
                />
              </div>
              <div
                className={`md:col-span-7 space-y-4 text-center md:text-left ${
                  isImgLeft ? 'md:order-2' : 'md:order-1'
                }`}
              >
                <span className="inline-block px-3.5 py-1 rounded-full bg-[#4e5d4e]/10 text-[#3b483b] text-[11px] font-bold tracking-[0.18em] uppercase">
                  Special Tea · 250ml
                </span>
                <SerifHeading as="h2" className="text-3xl sm:text-4xl lg:text-5xl leading-tight">
                  {item.name}
                </SerifHeading>
                <p className="text-sm sm:text-base lg:text-[17px] text-slate-600 leading-relaxed">
                  {item.description}
                </p>
              </div>
            </Reveal>
          );
        })}
      </div>
    </div>
  );
};
