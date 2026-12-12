import React from 'react';
import { GOOD_PRICE_250_DATA } from '../data/siteData';
import {
  HeroBanner,
  PillButton,
  Reveal,
  SerifHeading,
  StaggerGrid,
  StaggerItem,
} from '../components/ShowcasePrimitives';

export const GoodPrice250Page: React.FC = () => {
  const scrollToDetail = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  return (
    <div className="bg-white">
      <HeroBanner
        image={GOOD_PRICE_250_DATA.heroImage}
        video={GOOD_PRICE_250_DATA.heroVideo}
        alt={GOOD_PRICE_250_DATA.title}
        heightClass="h-72 sm:h-[480px] md:h-[600px] lg:h-[680px]"
      />

      {/* Toàn bộ nội dung rộng ngang header (max-w-6xl) */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
        <Reveal className="text-center max-w-3xl mx-auto">
          <SerifHeading className="text-3xl sm:text-5xl">
            {GOOD_PRICE_250_DATA.title}
          </SerifHeading>
          <p className="mt-4 text-xs sm:text-sm md:text-[15px] text-slate-600 leading-relaxed">
            {GOOD_PRICE_250_DATA.intro}
          </p>
        </Reveal>

        {/* Tiêu đề phụ "Rẻ hơn, tiết kiệm hơn" + 3 thẻ xanh navy đậm #0f1f33 */}
        <div className="mt-14 sm:mt-16 text-center">
          <Reveal>
            <SerifHeading as="h2" className="text-2xl sm:text-4xl">
              {GOOD_PRICE_250_DATA.subHeadline}
            </SerifHeading>
            <p className="mt-2 text-xs sm:text-sm text-slate-500">{GOOD_PRICE_250_DATA.subNote}</p>
          </Reveal>

          <StaggerGrid className="mt-10 grid grid-cols-1 sm:grid-cols-3 gap-6 lg:gap-8">
            {GOOD_PRICE_250_DATA.cards.map((c) => (
              <StaggerItem key={c.id} className="flex flex-col items-center">
                <div className="relative z-10 h-56 sm:h-64 flex items-end justify-center">
                  <img
                    src={c.image}
                    alt={c.name}
                    className="h-56 sm:h-64 w-auto object-contain drop-shadow-xl hover:scale-105 transition duration-300"
                  />
                </div>
                <div className="relative z-0 -mt-28 sm:-mt-32 w-full bg-[#0f1f33] text-white rounded-2xl pt-32 sm:pt-36 pb-8 px-5 flex flex-col items-center gap-4 shadow-sm">
                  <div className="text-sm sm:text-base font-bold tracking-wide">{c.name}</div>
                  <PillButton
                    variant="outline-light"
                    onClick={() => scrollToDetail(c.id)}
                    className="px-6 py-2 text-[10px]"
                  >
                    SEE MORE
                  </PillButton>
                </div>
              </StaggerItem>
            ))}
          </StaggerGrid>
        </div>

        {/* Banner ảnh nhóm 6 chai to ngang header */}
        <Reveal className="mt-14 sm:mt-16 rounded-3xl overflow-hidden shadow-md border border-slate-100">
          <img
            src={GOOD_PRICE_250_DATA.groupBannerImage}
            alt="Bộ sản phẩm Good Price 250ml"
            className="w-full max-h-[480px] object-cover"
            decoding="async"
          />
        </Reveal>

        {/* Chi tiết từng sản phẩm bên dưới — card rộng ngang header, hình to rõ nét */}
        <div className="mt-14 sm:mt-20 space-y-10 sm:space-y-14">
          {GOOD_PRICE_250_DATA.cards.map((c, idx) => (
            <section id={c.id} key={c.id}>
              <Reveal className="grid grid-cols-1 md:grid-cols-12 gap-8 md:gap-12 items-center rounded-3xl bg-[#faf9f7] border border-slate-100 px-6 sm:px-10 py-8 sm:py-12">
                <div
                  className={`md:col-span-5 flex justify-center ${
                    idx % 2 === 1 ? 'md:order-2' : 'md:order-1'
                  }`}
                >
                  <img
                    src={c.image}
                    alt={c.name}
                    className="h-64 sm:h-80 md:h-[340px] w-auto object-contain drop-shadow-md hover:scale-105 transition duration-300"
                    decoding="async"
                  />
                </div>

                <div
                  className={`md:col-span-7 space-y-4 text-center md:text-left ${
                    idx % 2 === 1 ? 'md:order-1' : 'md:order-2'
                  }`}
                >
                  <span className="inline-block px-3 py-1 rounded-full bg-[#0f1f33]/10 text-[#0f1f33] text-[11px] font-bold tracking-[0.16em] uppercase">
                    250ML · Good Price
                  </span>
                  <SerifHeading as="h3" className="text-3xl sm:text-4xl">
                    {c.name}
                  </SerifHeading>
                  <p className="text-xs sm:text-sm md:text-[15px] text-slate-700 leading-relaxed">
                    {c.summary}
                  </p>

                  <div className="pt-3 border-t border-slate-200/70 space-y-3 text-xs sm:text-sm text-slate-600 leading-relaxed text-left inline-block md:block">
                    <div>
                      <div className="font-bold text-slate-900 mb-1.5">Thành phần chính:</div>
                      <ul className="list-disc pl-5 space-y-1">
                        {c.ingredients.map((ing) => (
                          <li key={ing}>{ing}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <strong className="text-slate-900">Hướng dẫn sử dụng: </strong>
                      {c.usage}
                    </div>
                  </div>
                </div>
              </Reveal>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
};
