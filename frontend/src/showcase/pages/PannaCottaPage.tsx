import React from 'react';
import { PANNA_COTTA_DATA } from '../data/siteData';
import { HeroBanner, Reveal, SerifHeading } from '../components/ShowcasePrimitives';

export const PannaCottaPage: React.FC = () => {
  return (
    <div>
      <HeroBanner
        image={PANNA_COTTA_DATA.heroImage}
        alt={PANNA_COTTA_DATA.title}
        heightClass="h-72 sm:h-[480px] md:h-[600px] lg:h-[680px]"
      />

      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-16">
        {/* Giới thiệu nguồn gốc Panna Cotta */}
        <Reveal>
          <SerifHeading className="text-3xl sm:text-5xl text-center mb-10">
            {PANNA_COTTA_DATA.title}
          </SerifHeading>
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
            <div className="md:col-span-7 space-y-4 text-xs sm:text-sm text-slate-600 leading-relaxed">
              {PANNA_COTTA_DATA.storyParagraphs.map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            </div>
            <div className="md:col-span-5 flex justify-center">
              <img
                src={PANNA_COTTA_DATA.singleImage}
                alt="Panna Cotta Hàn Châu"
                className="w-56 sm:w-64 h-56 sm:h-64 object-contain drop-shadow-md"
              />
            </div>
          </div>
        </Reveal>

        {/* Thông tin sản phẩm */}
        <Reveal className="grid grid-cols-1 md:grid-cols-12 gap-8 items-center pt-4 border-t border-slate-100">
          <div className="md:col-span-6 space-y-4">
            <SerifHeading as="h2" className="text-2xl sm:text-4xl">
              Thông tin sản phẩm
            </SerifHeading>
            <div className="space-y-2.5 text-xs sm:text-sm text-slate-700 leading-relaxed">
              {PANNA_COTTA_DATA.specs.map((spec) => (
                <div key={spec.label}>
                  <span className="font-bold text-slate-900">{spec.label}: </span>
                  <span>{spec.value}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="md:col-span-6 flex justify-center">
            <img
              src={PANNA_COTTA_DATA.packImage}
              alt="Hũ Panna Cotta"
              className="max-h-60 sm:max-h-64 w-auto object-contain"
              decoding="async"
            />
          </div>
        </Reveal>
      </div>
    </div>
  );
};
