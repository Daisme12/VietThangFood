import React from 'react';
import { Link } from 'react-router-dom';
import { HOME_DATA } from '../data/siteData';
import {
  LearnMoreButton,
  Reveal,
  SCRIPT_FONT,
  SerifHeading,
  StaggerGrid,
  StaggerItem,
} from '../components/ShowcasePrimitives';

export const HomePage: React.FC = () => {
  return (
    <div>
      {/* Intro Header — trên điện thoại gọn gàng, trên laptop chiếm gần trọn màn hình đầu tiên */}
      <section className="md:min-h-[calc(100vh-120px)] flex flex-col items-center justify-center py-10 sm:py-14 md:py-24 text-center">
        <Reveal className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <SerifHeading className="text-3xl sm:text-5xl lg:text-[68px] font-normal leading-[1.18] tracking-normal text-slate-900">
            {HOME_DATA.headline}
          </SerifHeading>
          <div className="mt-5 sm:mt-8 md:mt-11 space-y-3.5 sm:space-y-4 md:space-y-5 text-[13px] sm:text-[15px] md:text-base text-slate-700 leading-relaxed">
            {HOME_DATA.introParagraphs.map((parts, pIdx) => (
              <p key={pIdx}>
                {parts.map((part, sIdx) =>
                  'bold' in part && part.bold ? (
                    <strong key={sIdx} className="font-semibold text-slate-900">
                      {part.text}
                    </strong>
                  ) : (
                    <React.Fragment key={sIdx}>{part.text}</React.Fragment>
                  ),
                )}
              </p>
            ))}
          </div>
        </Reveal>
      </section>

      {/* Editorial Showcase Sections — đồng bộ bố cục vietthangfoods.com & bấm ảnh cũng sang chi tiết */}
      {HOME_DATA.sections.map((sec) => {
        // 1. Convenience Store — chữ trắng & nút đè trên ảnh, bấm cả khối ảnh cũng chuyển trang
        if (sec.id === 'convenience' && 'image' in sec) {
          return (
            <section
              key={sec.id}
              className="bg-[#f5f3ef] py-10 sm:py-16 border-t border-slate-100/80"
            >
              <div className="max-w-5xl mx-auto px-4 sm:px-6">
                <Reveal>
                  <Link
                    to={sec.to}
                    className="group relative block overflow-hidden rounded-2xl sm:rounded-3xl shadow-sm"
                  >
                    <img
                      src={sec.image}
                      alt={sec.scriptTitle}
                      className="w-full h-auto block object-cover group-hover:scale-[1.02] transition duration-500"
                      decoding="async"
                    />
                    <div className="pointer-events-none absolute inset-x-0 top-[18%] sm:top-[19%] px-4 text-center">
                      <h2
                        className="text-3xl sm:text-5xl md:text-6xl font-bold text-white drop-shadow-xs tracking-wide"
                        style={{ fontFamily: SCRIPT_FONT }}
                      >
                        {sec.scriptTitle}
                      </h2>
                    </div>
                    <div className="absolute inset-x-0 bottom-3 sm:bottom-6 flex justify-center">
                      <span className="inline-flex items-center gap-2 rounded-full bg-slate-950/90 group-hover:bg-[#8c6b3b] text-white px-6 py-2 text-xs sm:text-sm font-medium tracking-[0.14em] uppercase transition">
                        LEARN MORE
                      </span>
                    </div>
                  </Link>
                </Reveal>
              </div>
            </section>
          );
        }

        // 2. Tinh Hoa Bắc Việt — bỏ nút LEARN MORE, logo góc trên trái sát 4 chai lớn, bấm ảnh chuyển trang
        if (sec.id === 'bottled' && 'secondImage' in sec && sec.secondImage) {
          return (
            <section key={sec.id} className="bg-white py-10 sm:py-16">
              <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
                <Reveal className="relative">
                  <Link
                    to={sec.to}
                    className="group relative block"
                    aria-label={sec.scriptTitle}
                  >
                    {/* Logo chữ viết tay TinhHoaBacViet 2026 nằm góc trên trái như ảnh mẫu */}
                    <img
                      src={sec.image}
                      alt={sec.scriptTitle}
                      className="w-56 sm:w-72 md:w-80 lg:w-[340px] h-auto object-contain mx-auto mb-6 md:mb-0 md:mx-0 md:absolute md:top-[10%] md:left-[2%] z-10 group-hover:scale-[1.03] transition duration-300"
                      decoding="async"
                    />
                    {/* 4 chai sản phẩm lớn chiếm gần trọn khung */}
                    <img
                      src={sec.secondImage}
                      alt={`${sec.scriptTitle} — Bộ sưu tập`}
                      className="w-full max-w-4xl max-h-[680px] object-contain mx-auto md:ml-auto md:mr-0 group-hover:scale-[1.015] transition duration-500"
                      decoding="async"
                    />
                  </Link>
                </Reveal>
              </div>
            </section>
          );
        }

        // 3. 2026 New Waves — ảnh graphic lớn căn giữa trên nền xám nhạt + nút LEARN MORE
        if (sec.id === 'newwaves' && 'image' in sec) {
          return (
            <section key={sec.id} className="bg-[#f4f4f4] py-14 sm:py-20">
              <div className="max-w-5xl mx-auto px-4 sm:px-6 text-center">
                <Reveal>
                  <Link to={sec.to} className="block group">
                    <img
                      src={sec.image}
                      alt={sec.scriptTitle}
                      className="w-full max-w-4xl max-h-[460px] object-contain mx-auto group-hover:scale-[1.02] transition duration-500"
                      decoding="async"
                    />
                  </Link>
                </Reveal>
                <Reveal delay={0.15} distance={20} className="mt-7">
                  <LearnMoreButton to={sec.to} />
                </Reveal>
              </div>
            </section>
          );
        }

        // 4. Fresh Juice Tea! — ly trà lớn bên trái, chữ viết tay màu vàng cam + mô tả nghiêng sát ngay bên phải
        if (sec.id === 'fresh-juice' && 'image' in sec) {
          return (
            <section key={sec.id} className="bg-white py-12 sm:py-16">
              <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 md:gap-6 items-center">
                  <Reveal className="md:col-span-7">
                    <Link to={sec.to} className="block group">
                      <img
                        src={sec.image}
                        alt={sec.scriptTitle}
                        className="w-full max-h-[580px] object-contain mx-auto group-hover:scale-[1.02] transition duration-500"
                        decoding="async"
                      />
                    </Link>
                  </Reveal>
                  <Reveal
                    delay={0.12}
                    className="md:col-span-5 text-center md:text-left space-y-3"
                  >
                    <Link to={sec.to} className="inline-block group">
                      <h2
                        className="text-4xl sm:text-5xl lg:text-6xl font-bold text-[#d49a56] group-hover:text-[#b87e3b] transition-colors"
                        style={{ fontFamily: SCRIPT_FONT }}
                      >
                        {sec.scriptTitle}
                      </h2>
                    </Link>
                    <p className="text-xs sm:text-sm italic text-[#b08d63] leading-relaxed">
                      {sec.subtitle}
                    </p>
                    <div className="pt-3">
                      <LearnMoreButton to={sec.to} />
                    </div>
                  </Reveal>
                </div>
              </div>
            </section>
          );
        }

        // 5. Panna Cotta — ảnh 2 hũ lớn trên nền xám nhạt, khoảng thở ngoài rộng, chữ sát ngay dưới hũ phải
        if (sec.id === 'panna-cotta' && 'image' in sec) {
          return (
            <section key={sec.id} className="bg-[#f4f4f4] py-16 sm:py-24">
              <div className="max-w-4xl mx-auto px-5 sm:px-8">
                <Reveal>
                  <Link to={sec.to} className="block group">
                    <img
                      src={sec.image}
                      alt={sec.scriptTitle}
                      className="w-full max-w-2xl max-h-[420px] object-contain mx-auto group-hover:scale-[1.02] transition duration-500"
                      decoding="async"
                    />
                  </Link>
                </Reveal>
                <Reveal delay={0.12} distance={20} className="mt-2 sm:-mt-3 max-w-2xl mx-auto px-2">
                  <div className="flex justify-center sm:justify-end">
                    <Link to={sec.to} className="group">
                      <h2
                        className="text-4xl sm:text-5xl lg:text-6xl font-bold text-[#135c75] group-hover:text-[#0d4357] transition-colors"
                        style={{ fontFamily: SCRIPT_FONT }}
                      >
                        {sec.scriptTitle}
                      </h2>
                    </Link>
                  </div>
                  <div className="mt-4 flex justify-center">
                    <LearnMoreButton to={sec.to} />
                  </div>
                </Reveal>
              </div>
            </section>
          );
        }

        // 6. The Coffee! — ảnh 2 chai lớn bên trái, chữ viết tay đen + nút LEARN MORE sát ngay bên phải
        if (sec.id === 'coffee' && 'image' in sec) {
          return (
            <section key={sec.id} className="bg-white py-16 sm:py-24">
              <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 md:gap-6 items-center">
                  <Reveal className="md:col-span-7">
                    <Link to={sec.to} className="block group">
                      <img
                        src={sec.image}
                        alt={sec.scriptTitle}
                        className="w-full max-h-[480px] object-contain mx-auto group-hover:scale-[1.02] transition duration-500"
                        decoding="async"
                      />
                    </Link>
                  </Reveal>
                  <Reveal delay={0.12} className="md:col-span-5 text-center space-y-5">
                    <Link to={sec.to} className="inline-block group">
                      <h2
                        className="text-4xl sm:text-5xl lg:text-6xl font-bold text-slate-950 group-hover:text-[#8c6b3b] transition-colors"
                        style={{ fontFamily: SCRIPT_FONT }}
                      >
                        {sec.scriptTitle}
                      </h2>
                    </Link>
                    <div>
                      <LearnMoreButton to={sec.to} />
                    </div>
                  </Reveal>
                </div>
              </div>
            </section>
          );
        }

        // 7. Classic Milk Tea 330ml — chữ vàng cam trên chai + nút LEARN MORE cân thoáng trên dưới
        if (sec.id === 'classic-330' && 'image' in sec) {
          return (
            <section key={sec.id} className="bg-[#f5f5f5] py-14 sm:py-20 overflow-hidden">
              <Reveal className="max-w-7xl mx-auto px-3 sm:px-6 text-center">
                <Link to={sec.to} className="inline-block group mb-6 sm:mb-8">
                  <h2
                    className="text-3xl sm:text-5xl lg:text-6xl font-bold text-[#c88a4b] group-hover:text-[#ad7134] tracking-wide transition-colors"
                    style={{ fontFamily: SCRIPT_FONT }}
                  >
                    {sec.scriptTitle}
                  </h2>
                </Link>
                <Link to={sec.to} className="block group">
                  <img
                    src={sec.image}
                    alt={sec.scriptTitle}
                    className="w-full h-auto block object-contain mx-auto group-hover:scale-[1.015] transition duration-500"
                    decoding="async"
                  />
                </Link>
                <div className="mt-7 sm:mt-10 flex justify-center">
                  <LearnMoreButton to={sec.to} />
                </div>
              </Reveal>
            </section>
          );
        }

        // 8. GoodPrice Size 250ml — chữ viết tay đen + 3 chai lớn thẳng hàng + nút LEARN MORE
        return (
          <section key={sec.id} className={`${sec.bg} py-14 sm:py-20`}>
            <div className="max-w-5xl mx-auto px-4 sm:px-6 text-center">
              <Reveal>
                <Link to={sec.to} className="inline-block group">
                  <h2
                    className="text-4xl sm:text-5xl lg:text-6xl font-bold text-slate-950 group-hover:text-[#8c6b3b] transition-colors"
                    style={{ fontFamily: SCRIPT_FONT }}
                  >
                    {sec.scriptTitle}
                  </h2>
                </Link>
              </Reveal>

              <div className="mt-10">
                {'images' in sec && Array.isArray(sec.images) && (
                  <StaggerGrid className="flex flex-col sm:flex-row items-center sm:items-end justify-center gap-8 sm:gap-12 md:gap-16 max-w-5xl mx-auto">
                    {sec.images.map((img, i) => (
                      <StaggerItem key={i} className="w-full sm:w-auto flex items-center justify-center">
                        <Link to={sec.to} className="block group">
                          <img
                            src={img}
                            alt={`${sec.scriptTitle} ${i + 1}`}
                            className="h-72 sm:h-80 md:h-[360px] w-auto object-contain mx-auto group-hover:scale-105 transition duration-300"
                            decoding="async"
                          />
                        </Link>
                      </StaggerItem>
                    ))}
                  </StaggerGrid>
                )}
              </div>

              <Reveal delay={0.15} distance={20} className="mt-10">
                <LearnMoreButton to={sec.to} />
              </Reveal>
            </div>
          </section>
        );
      })}

      {/* Bottom 3-Image Square Gallery Strip — 3 ảnh vuông tràn khung gọn như bản mẫu */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-6">
        <StaggerGrid className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-5">
          {HOME_DATA.galleryStrip.map((item, idx) => (
            <StaggerItem key={idx}>
              <Link
                to={item.to}
                aria-label={item.caption}
                className="group block aspect-square overflow-hidden bg-slate-100"
              >
                <img
                  src={item.image}
                  alt={item.caption}
                  className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                  decoding="async"
                />
              </Link>
            </StaggerItem>
          ))}
        </StaggerGrid>
      </section>
    </div>
  );
};
