import React, { useEffect, useState } from 'react';
import { CloseOutlined } from '@ant-design/icons';
import { COFFEE_DATA } from '../data/siteData';
import { HeroBanner, PillButton, Reveal, SerifHeading, StaggerGrid, StaggerItem } from '../components/ShowcasePrimitives';

export const CoffeePage: React.FC = () => {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const activeItem = activeIdx !== null ? COFFEE_DATA.items[activeIdx] : null;

  useEffect(() => {
    if (activeIdx === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveIdx(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIdx]);

  return (
    <div>
      <HeroBanner
        image={COFFEE_DATA.heroImage}
        video={COFFEE_DATA.heroVideo}
        alt={COFFEE_DATA.title}
        heightClass="h-72 sm:h-[480px] md:h-[600px] lg:h-[680px]"
      />

      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
        <Reveal className="text-center max-w-2xl mx-auto">
          <SerifHeading className="text-3xl sm:text-5xl leading-tight">
            {COFFEE_DATA.title}
          </SerifHeading>
          <p className="mt-5 text-xs sm:text-sm text-slate-600 leading-relaxed">
            {COFFEE_DATA.description}
          </p>
        </Reveal>

        {/* 2 sản phẩm Coffee Macchiato & Coffee Capuchino */}
        <StaggerGrid className="mt-14 grid grid-cols-1 sm:grid-cols-2 gap-10 sm:gap-16 max-w-2xl mx-auto">
          {COFFEE_DATA.items.map((item, idx) => (
            <StaggerItem key={item.name} className="flex flex-col items-center text-center">
              <div className="h-56 sm:h-64 flex items-center justify-center">
                <img
                  src={item.image}
                  alt={item.name}
                  className="max-h-52 sm:max-h-60 w-auto object-contain drop-shadow-sm hover:scale-105 transition duration-300"
                />
              </div>
              <SerifHeading as="h2" className="mt-5 text-xl sm:text-2xl">
                {item.name}
              </SerifHeading>
              <p className="mt-1 text-xs text-slate-500">{item.tagline}</p>
              <div className="mt-5">
                <PillButton onClick={() => setActiveIdx(idx)}>SEE MORE</PillButton>
              </div>
            </StaggerItem>
          ))}
        </StaggerGrid>
      </div>

      {/* Modal chi tiết sản phẩm to nửa màn hình khi bấm SEE MORE */}
      {activeItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 sm:p-8"
          onClick={() => setActiveIdx(null)}
        >
          <div
            className="bg-white rounded-3xl max-w-4xl w-full max-h-[90vh] overflow-y-auto p-6 sm:p-10 md:p-12 shadow-2xl relative"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setActiveIdx(null)}
              className="absolute right-4 top-4 sm:right-6 sm:top-6 h-9 w-9 rounded-full hover:bg-slate-100 inline-flex items-center justify-center text-slate-500 cursor-pointer transition"
              aria-label="Đóng"
            >
              <CloseOutlined />
            </button>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-8 md:gap-10 items-center">
              <div className="md:col-span-7 space-y-3 text-left text-xs sm:text-sm text-slate-700 leading-relaxed order-2 md:order-1">
                <div>
                  <h3 className="text-base sm:text-lg font-bold text-slate-950 tracking-wide">
                    {activeItem.popupTitle}
                  </h3>
                  <p className="mt-0.5 text-slate-600">{activeItem.popupSubtitle}</p>
                </div>

                <div className="space-y-1 pt-1">
                  <div>
                    <strong className="text-slate-950">Dung tích:</strong> {activeItem.volume}
                  </div>
                  <div>
                    <strong className="text-slate-950">Loại sản phẩm:</strong> {activeItem.productType}
                  </div>
                </div>

                <div>
                  <div className="font-bold text-slate-950">Thành phần:</div>
                  <p className="mt-0.5">{activeItem.ingredients}</p>
                </div>

                <div>
                  <div className="font-bold text-slate-950">Hướng dẫn sử dụng:</div>
                  <ul className="mt-1 list-disc pl-5 space-y-1">
                    {activeItem.usageSteps.map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </ul>
                </div>

                <div>
                  <div className="font-bold text-slate-950">Bảo quản:</div>
                  <ul className="mt-1 list-disc pl-5 space-y-1">
                    {activeItem.storageSteps.map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="md:col-span-5 flex justify-center order-1 md:order-2">
                <img
                  src={activeItem.image}
                  alt={activeItem.name}
                  className="h-64 sm:h-80 md:h-[360px] w-auto object-contain drop-shadow-xl"
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
