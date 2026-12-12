import React from 'react';
import { FRESH_JUICE_DATA } from '../data/siteData';
import { Reveal, SerifHeading } from '../components/ShowcasePrimitives';

export const FreshJuicePage: React.FC = () => {
  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-12 sm:space-y-14">
      {/* Banner Fresh Juice to ngang bằng header */}
      <Reveal className="rounded-2xl overflow-hidden shadow-md">
        <img
          src={FRESH_JUICE_DATA.heroImage}
          alt="Fresh Juice - Detox Tea and Fruit"
          className="w-full h-auto block object-cover"
        />
      </Reveal>

      {/* Câu chuyện Trà xanh Lai Châu — căn thẳng hàng với header */}
      <Reveal className="space-y-4">
        <div className="text-sm sm:text-base font-bold text-slate-900">
          {FRESH_JUICE_DATA.introTitle}
        </div>
        <p className="text-xs sm:text-sm md:text-[15px] text-slate-700 leading-relaxed">
          {FRESH_JUICE_DATA.introText}
        </p>

        <SerifHeading as="h2" className="pt-3 text-2xl sm:text-4xl">
          {FRESH_JUICE_DATA.teaOriginTitle}
        </SerifHeading>
        <div className="space-y-3 text-xs sm:text-sm md:text-[15px] text-slate-700 leading-relaxed">
          {FRESH_JUICE_DATA.teaOriginParagraphs.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </div>
      </Reveal>

      {/* Hình mockup điện thoại nguyên bản — không bọc viền ngoài */}
      <Reveal className="flex justify-center py-2">
        <img
          src={FRESH_JUICE_DATA.phoneImage}
          alt="Lục Trà Chanh Leo"
          className="h-80 sm:h-[440px] w-auto object-contain mx-auto"
          decoding="async"
        />
      </Reveal>

      {/* Câu chuyện cốt trái cây lên men tự nhiên */}
      <Reveal className="space-y-4">
        <SerifHeading as="h2" className="text-2xl sm:text-4xl">
          {FRESH_JUICE_DATA.fruitTitle}
        </SerifHeading>
        <p className="text-xs sm:text-sm md:text-[15px] text-slate-700 leading-relaxed">
          {FRESH_JUICE_DATA.fruitIntro}
        </p>
        <ul className="space-y-2 pl-5 list-disc text-xs sm:text-sm md:text-[15px] text-slate-800 font-medium">
          {FRESH_JUICE_DATA.bullets.map((b) => (
            <li key={b}>{b}</li>
          ))}
        </ul>
        <div className="space-y-3 text-xs sm:text-sm md:text-[15px] text-slate-700 leading-relaxed pt-2">
          {FRESH_JUICE_DATA.closingParagraphs.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </div>
      </Reveal>

      {/* Banner Best Seller cuối trang dưới đoạn text Chanh leo */}
      <Reveal className="rounded-2xl overflow-hidden shadow-md">
        <img
          src={FRESH_JUICE_DATA.bestsellerImage}
          alt="Best Seller This Summer - Lục Trà Chanh Leo & Trà Dâu Tằm"
          className="w-full h-auto block object-cover"
          decoding="async"
        />
      </Reveal>
    </div>
  );
};
