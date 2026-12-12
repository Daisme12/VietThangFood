import React from 'react';
import { NEW_WAVES_DATA } from '../data/siteData';
import { Reveal, SerifHeading, StaggerGrid, StaggerItem } from '../components/ShowcasePrimitives';

export const NewWavesPage: React.FC = () => {
  const { coffeeSection, tcddSection, lyChuaSection, senVaiSection } = NEW_WAVES_DATA;

  return (
    <div className="bg-white">
      {/* Header + Hero Photo — rộng ngang bằng header (max-w-6xl) */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 sm:pt-14 pb-12 sm:pb-16">
        <Reveal className="text-center space-y-5">
          <SerifHeading className="text-3xl sm:text-4xl lg:text-[44px] leading-snug">
            {NEW_WAVES_DATA.title}
          </SerifHeading>
          <div className="space-y-3 text-xs sm:text-sm md:text-[15px] text-slate-700 leading-relaxed">
            {NEW_WAVES_DATA.introParagraphs.map((p, idx) => (
              <p key={idx}>{p}</p>
            ))}
          </div>
        </Reveal>

        <Reveal delay={0.1} className="mt-8 sm:mt-10 overflow-hidden rounded-xl sm:rounded-2xl shadow-md">
          <img
            src={NEW_WAVES_DATA.heroImage}
            alt="Tinh Hoa Bắc Việt — BST Hè 2026"
            className="w-full h-auto block object-cover"
          />
        </Reveal>
      </section>

      {/* 1. Café Trứng Muối — Trái chữ, Phải chai + hạt cà phê */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-16">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
          <Reveal className="md:col-span-6 space-y-3 text-left">
            <SerifHeading as="h2" className="text-2xl sm:text-3xl leading-snug">
              {coffeeSection.sectionTitle}
            </SerifHeading>
            <h3 className="text-lg sm:text-xl font-bold text-slate-900">
              {coffeeSection.itemTitle}
            </h3>
            <p className="text-xs sm:text-sm md:text-[15px] text-slate-700 leading-relaxed">
              {coffeeSection.description}
            </p>
          </Reveal>

          <Reveal delay={0.1} className="md:col-span-6 flex justify-center">
            <div className="relative flex flex-col items-center">
              <img
                src={coffeeSection.bottleImage}
                alt={coffeeSection.itemTitle}
                className="relative z-10 h-64 sm:h-72 w-auto object-contain drop-shadow-md hover:scale-105 transition duration-300"
                decoding="async"
              />
              <img
                src={coffeeSection.beansImage}
                alt="Hạt cà phê rang"
                className="-mt-16 w-72 sm:w-96 h-auto object-contain pointer-events-none"
                decoding="async"
              />
            </div>
          </Reveal>
        </div>
      </section>

      {/* 2. Trà Sữa Trân Châu Đường Đen — Tiêu đề giữa + ảnh nghệ thuật lớn */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 text-center">
        <Reveal className="space-y-4">
          <SerifHeading as="h2" className="text-2xl sm:text-4xl leading-snug">
            {tcddSection.title}
          </SerifHeading>
          <p className="text-xs sm:text-sm md:text-[15px] text-slate-700 leading-relaxed">
            {tcddSection.description}
          </p>
        </Reveal>

        <Reveal delay={0.12} className="mt-8 sm:mt-10">
          <img
            src={tcddSection.image}
            alt={tcddSection.title}
            className="w-full max-w-5xl max-h-[560px] object-contain mx-auto hover:scale-[1.015] transition duration-500"
            decoding="async"
          />
        </Reveal>
      </section>

      {/* 3. Trà Lý Chua Đen */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 text-center">
        <Reveal className="space-y-4">
          <SerifHeading as="h2" className="text-2xl sm:text-4xl leading-snug">
            {lyChuaSection.title}
          </SerifHeading>
          <p className="text-xs sm:text-sm md:text-[15px] text-slate-700 leading-relaxed">
            {lyChuaSection.description}
          </p>
        </Reveal>

        <Reveal delay={0.12} className="mt-8 sm:mt-10 flex justify-center">
          <img
            src={lyChuaSection.image}
            alt={lyChuaSection.title}
            className="h-72 sm:h-96 w-auto object-contain drop-shadow-md hover:scale-105 transition duration-300"
            decoding="async"
          />
        </Reveal>
      </section>

      {/* 4. Trà Sen Vải Phúc Kiến */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 text-center">
        <Reveal className="space-y-4">
          <SerifHeading as="h2" className="text-2xl sm:text-4xl leading-snug">
            {senVaiSection.title}
          </SerifHeading>
          <p className="text-xs sm:text-sm md:text-[15px] text-slate-700 leading-relaxed">
            {senVaiSection.description}
          </p>
        </Reveal>

        <Reveal delay={0.12} className="mt-8 sm:mt-10 flex flex-col items-center">
          <img
            src={senVaiSection.image}
            alt={senVaiSection.title}
            className="h-72 sm:h-96 w-auto object-contain drop-shadow-md hover:scale-105 transition duration-300"
            decoding="async"
          />
          <p className="mt-4 text-xs sm:text-sm text-slate-600">{senVaiSection.caption}</p>
        </Reveal>
      </section>

      {/* Lời Tri Ân Từ Hàn Châu */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 text-center">
        <Reveal className="space-y-4">
          <SerifHeading as="h2" className="text-2xl sm:text-4xl">
            {NEW_WAVES_DATA.gratitudeTitle}
          </SerifHeading>
          <div className="space-y-3 text-xs sm:text-sm md:text-[15px] text-slate-700 leading-relaxed">
            {NEW_WAVES_DATA.gratitudeParagraphs.map((p, idx) => (
              <p key={idx}>{p}</p>
            ))}
          </div>
        </Reveal>
      </section>

      {/* Dải 4 ly trà cuối trang giống ảnh mẫu */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-12">
        <StaggerGrid className="grid grid-cols-2 sm:grid-cols-4 gap-6 sm:gap-8 items-end">
          {NEW_WAVES_DATA.bottomStrip.map((item) => (
            <StaggerItem key={item.name} className="flex flex-col items-center text-center">
              <img
                src={item.image}
                alt={item.name}
                className="h-52 sm:h-64 w-auto object-contain hover:scale-105 transition duration-300"
                decoding="async"
              />
              <span className="mt-3 text-xs sm:text-sm font-medium text-slate-800">
                {item.name}
              </span>
            </StaggerItem>
          ))}
        </StaggerGrid>
      </section>
    </div>
  );
};
