import React from 'react';
import { Link } from 'react-router-dom';
import { CATALOG_NAV_ITEMS, CATALOG_OVERVIEW_DATA } from '../data/siteData';
import {
  Reveal,
  SerifHeading,
  StaggerGrid,
  StaggerItem,
} from '../components/ShowcasePrimitives';

export const CatalogOverviewPage: React.FC = () => {
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
      <Reveal className="text-center max-w-3xl mx-auto">
        <SerifHeading className="text-3xl sm:text-5xl">
          {CATALOG_OVERVIEW_DATA.title}
        </SerifHeading>
        <div className="mt-6 space-y-3 text-xs sm:text-sm text-slate-600 leading-relaxed">
          {CATALOG_OVERVIEW_DATA.paragraphs.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </div>
      </Reveal>

      {/* Lưới 6 sản phẩm tiêu biểu (2 cột mobile, 3 cột desktop) */}
      <StaggerGrid className="mt-14 grid grid-cols-2 md:grid-cols-3 gap-6 sm:gap-10">
        {CATALOG_OVERVIEW_DATA.featuredProducts.map((prod) => (
          <StaggerItem key={prod.name}>
            <Link
              to={prod.to}
              className="group flex flex-col items-center text-center p-4 sm:p-6 rounded-2xl border border-transparent hover:border-slate-100 hover:bg-[#faf9f7] transition"
            >
              <div className="h-44 sm:h-56 w-full flex items-center justify-center">
                <img
                  src={prod.image}
                  alt={prod.name}
                  className="max-h-40 sm:max-h-52 w-auto object-contain group-hover:scale-105 transition duration-300"
                  decoding="async"
                />
              </div>
              <h3 className="mt-4 text-sm sm:text-base font-semibold text-slate-900 group-hover:text-[#8c6b3b]">
                {prod.name}
              </h3>
              <p className="mt-1 text-[11px] sm:text-xs text-slate-500">{prod.subtitle}</p>
            </Link>
          </StaggerItem>
        ))}
      </StaggerGrid>

      {/* Thanh truy cập nhanh toàn bộ dòng sản phẩm */}
      <div className="mt-16 pt-10 border-t border-slate-100">
        <p className="text-center text-[11px] font-semibold tracking-[0.2em] uppercase text-slate-400 mb-5">
          Khám phá tất cả dòng sản phẩm &amp; giải pháp
        </p>
        <div className="flex flex-wrap justify-center gap-2.5">
          {CATALOG_NAV_ITEMS.filter((i) => i.to !== '/danh-muc').map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="px-4 py-2 rounded-full border border-slate-200 hover:border-[#a88450] hover:bg-[#faf6f0] text-xs font-medium text-slate-700 hover:text-[#8c6b3b] transition"
            >
              {item.label}
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
};
