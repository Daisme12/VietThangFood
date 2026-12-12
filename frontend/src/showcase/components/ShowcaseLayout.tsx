import React, { useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { motion, MotionConfig } from 'framer-motion';
import {
  ArrowLeftOutlined,
  CloseOutlined,
  DownOutlined,
  LoginOutlined,
  MenuOutlined,
  PhoneOutlined,
} from '@ant-design/icons';
import { useAuthStore } from '../../stores/useAuthStore';
import { CATALOG_NAV_ITEMS, SITE_INFO } from '../data/siteData';
import { LUXURY_EASE, SERIF_FONT } from './ShowcasePrimitives';

export const ShowcaseLayout: React.FC = () => {
  const { pathname } = useLocation();
  const user = useAuthStore((s) => s.user);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileCatalogOpen, setMobileCatalogOpen] = useState(true);
  const [headerVisible, setHeaderVisible] = useState(true);
  const [isOverHero, setIsOverHero] = useState(false);
  const lastScrollYRef = useRef(0);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  const hasTransparentHero =
    pathname === '/ve-chung-toi' ||
    pathname === '/phan-anh' ||
    pathname === '/danh-muc/panna-cotta' ||
    pathname === '/danh-muc/coffee' ||
    pathname === '/danh-muc/classic-330ml' ||
    pathname === '/danh-muc/good-price-250ml' ||
    pathname === '/danh-muc/special-tea' ||
    pathname === '/danh-muc/tra-gung';

  // Tự động cuộn lên đầu trang & đóng menu mỗi khi chuyển trang
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setCatalogOpen(false);
    setMobileMenuOpen(false);
    setHeaderVisible(true);
    setIsOverHero(hasTransparentHero);
    lastScrollYRef.current = 0;
  }, [pathname, hasTransparentHero]);

  // Kéo xuống ẩn header, kéo lên hiện header mượt mà
  useEffect(() => {
    const onScroll = () => {
      const currentY = Math.max(window.scrollY || 0, 0);
      const lastY = lastScrollYRef.current;

      setIsOverHero(hasTransparentHero && currentY < 320);

      if (currentY < 80 || mobileMenuOpen) {
        setHeaderVisible(true);
        lastScrollYRef.current = currentY;
        return;
      }

      if (Math.abs(currentY - lastY) < 8) return;

      if (currentY > lastY) {
        setHeaderVisible(false);
        setCatalogOpen(false);
      } else {
        setHeaderVisible(true);
      }
      lastScrollYRef.current = currentY;
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [mobileMenuOpen, hasTransparentHero]);

  // Đóng dropdown khi bấm ra ngoài
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setCatalogOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const isHomeActive = pathname === '/' || pathname === '/trang-chu';
  const isCatalogActive = pathname.startsWith('/danh-muc');

  const navLinkClass = (active: boolean) =>
    `relative py-1 text-[14px] lg:text-[15px] font-semibold tracking-[0.08em] uppercase transition-colors lining-nums ${
      active
        ? 'text-[#a88450] after:content-[""] after:absolute after:left-0 after:right-0 after:-bottom-0.5 after:h-[1.5px] after:bg-[#a88450]'
        : 'text-slate-800 hover:text-[#a88450]'
    }`;

  return (
    <MotionConfig reducedMotion="user">
    <div
      className="min-h-screen flex flex-col bg-white text-slate-800 antialiased"
      style={{ fontFamily: "'Be Vietnam Pro', system-ui, -apple-system, sans-serif" }}
    >
      {/* HEADER — trong suốt đè lên hero ở /ve-chung-toi & /phan-anh, trắng nguyên ở các trang còn lại */}
      <header
        className={`${
          hasTransparentHero ? 'fixed top-0 inset-x-0' : 'sticky top-0'
        } z-40 transition-all duration-300 ease-out will-change-transform ${
          isOverHero
            ? 'bg-transparent border-b border-transparent'
            : 'bg-white border-b border-slate-100'
        } ${headerVisible ? 'translate-y-0' : '-translate-y-full'}`}
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 sm:h-20 flex items-center justify-between gap-4">
          {/* Logo */}
          <Link to="/trang-chu" className="flex items-center gap-2 shrink-0 group focus:outline-none">
            <img
              src={SITE_INFO.logoUrl}
              alt={SITE_INFO.brandName}
              className="h-6 sm:h-7 w-auto object-contain"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = 'none';
              }}
            />
          </Link>

          {/* Desktop Navigation */}
          <nav
            className="hidden md:flex items-center gap-5 lg:gap-7"
            style={{ fontFamily: SERIF_FONT }}
          >
            <Link to="/trang-chu" className={navLinkClass(isHomeActive)}>
              TRANG CHỦ
            </Link>

            {/* Dropdown DANH MỤC */}
            <div
              ref={dropdownRef}
              className="relative"
              onMouseEnter={() => setCatalogOpen(true)}
              onMouseLeave={() => setCatalogOpen(false)}
            >
              <Link
                to="/danh-muc"
                onClick={() => setCatalogOpen(false)}
                className={`${navLinkClass(isCatalogActive)} inline-flex items-center gap-1`}
              >
                <span>DANH MỤC</span>
                <DownOutlined
                  className={`text-[9px] transition-transform duration-200 ${
                    catalogOpen ? 'rotate-180' : ''
                  }`}
                />
              </Link>

              {catalogOpen && (
                <div className="absolute left-0 top-full pt-2 w-80 z-50">
                  <div className="rounded-xl bg-white shadow-xl border border-slate-100 py-2 overflow-hidden">
                    {CATALOG_NAV_ITEMS.map((item) => {
                      const active = pathname === item.to;
                      return (
                        <Link
                          key={item.to}
                          to={item.to}
                          className={`flex items-center justify-between px-5 py-2.5 text-[14px] tracking-[0.06em] uppercase font-medium leading-snug lining-nums transition-colors ${
                            active
                              ? 'bg-[#faf6f0] text-[#8c6b3b] font-semibold'
                              : 'text-slate-800 hover:bg-slate-50 hover:text-[#8c6b3b]'
                          }`}
                        >
                          <span>{item.label}</span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <Link to="/ve-chung-toi" className={navLinkClass(pathname === '/ve-chung-toi')}>
              VỀ CHÚNG TÔI
            </Link>
            <Link to="/doi-tac" className={navLinkClass(pathname === '/doi-tac')}>
              TRỞ THÀNH ĐỐI TÁC
            </Link>
            <Link to="/phan-anh" className={navLinkClass(pathname === '/phan-anh')}>
              PHẢN ÁNH DỊCH VỤ
            </Link>
          </nav>

          {/* Right Auth / Admin Switcher + Mobile Hamburger */}
          <div className="flex items-center gap-2">
            {user ? (
              <Link
                to="/orders/list"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold tracking-wide transition shadow-xs"
              >
                <ArrowLeftOutlined className="text-[10px]" />
                <span className="hidden sm:inline">Về trang Admin</span>
                <span className="sm:hidden">Admin</span>
              </Link>
            ) : (
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-slate-200 hover:border-[#a88450] hover:text-[#8c6b3b] text-slate-600 text-[11px] font-medium transition"
                title="Đăng nhập hệ thống quản trị nội bộ"
              >
                <LoginOutlined className="text-[11px]" />
                <span className="hidden sm:inline">Đăng nhập</span>
              </Link>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
              aria-label="Mở menu"
            >
              <MenuOutlined />
            </button>
          </div>
        </div>
      </header>

      {/* MOBILE DRAWER */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div
            className="absolute inset-0 bg-slate-900/45 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="absolute right-0 top-0 bottom-0 w-[82vw] max-w-xs bg-white shadow-2xl flex flex-col">
            <div className="px-4 h-16 border-b border-slate-100 flex items-center justify-between">
              <img
                src={SITE_INFO.logoUrl}
                alt={SITE_INFO.brandName}
                className="h-6 w-auto object-contain"
              />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                aria-label="Đóng menu"
              >
                <CloseOutlined />
              </button>
            </div>

            <div
              className="flex-1 overflow-y-auto px-4 py-4 space-y-1 lining-nums"
              style={{ fontFamily: SERIF_FONT }}
            >
              <Link
                to="/trang-chu"
                className={`block px-3 py-2.5 rounded-lg text-[15px] font-semibold tracking-wider uppercase ${
                  isHomeActive ? 'bg-[#faf6f0] text-[#8c6b3b]' : 'text-slate-800 hover:bg-slate-50'
                }`}
              >
                Trang chủ
              </Link>

              <div>
                <button
                  type="button"
                  onClick={() => setMobileCatalogOpen((prev) => !prev)}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-[15px] font-semibold tracking-wider uppercase cursor-pointer ${
                    isCatalogActive ? 'bg-[#faf6f0] text-[#8c6b3b]' : 'text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <span>Danh mục sản phẩm</span>
                  <DownOutlined
                    className={`text-[10px] transition-transform ${
                      mobileCatalogOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {mobileCatalogOpen && (
                  <div className="mt-1 ml-3 pl-3 border-l border-slate-200 space-y-1">
                    <Link
                      to="/danh-muc"
                      className={`block px-2.5 py-2 rounded-lg text-[13px] tracking-[0.05em] uppercase font-medium ${
                        pathname === '/danh-muc'
                          ? 'text-[#8c6b3b] font-semibold bg-[#faf6f0]'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      Tổng quan sản phẩm
                    </Link>
                    {CATALOG_NAV_ITEMS.map((item) => (
                      <Link
                        key={item.to}
                        to={item.to}
                        className={`flex items-center justify-between px-2.5 py-2 rounded-lg text-[13px] tracking-[0.05em] uppercase font-medium ${
                          pathname === item.to
                            ? 'text-[#8c6b3b] font-semibold bg-[#faf6f0]'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span>{item.label}</span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>

              <Link
                to="/ve-chung-toi"
                className={`block px-3 py-2.5 rounded-lg text-[15px] font-semibold tracking-wider uppercase ${
                  pathname === '/ve-chung-toi'
                    ? 'bg-[#faf6f0] text-[#8c6b3b]'
                    : 'text-slate-800 hover:bg-slate-50'
                }`}
              >
                Về chúng tôi
              </Link>
              <Link
                to="/doi-tac"
                className={`block px-3 py-2.5 rounded-lg text-[15px] font-semibold tracking-wider uppercase ${
                  pathname === '/doi-tac'
                    ? 'bg-[#faf6f0] text-[#8c6b3b]'
                    : 'text-slate-800 hover:bg-slate-50'
                }`}
              >
                Trở thành đối tác
              </Link>
              <Link
                to="/phan-anh"
                className={`block px-3 py-2.5 rounded-lg text-[15px] font-semibold tracking-wider uppercase ${
                  pathname === '/phan-anh'
                    ? 'bg-[#faf6f0] text-[#8c6b3b]'
                    : 'text-slate-800 hover:bg-slate-50'
                }`}
              >
                Phản ánh dịch vụ
              </Link>
            </div>

            <div className="p-4 border-t border-slate-100 space-y-2.5 bg-slate-50/70">
              <a
                href={`tel:${SITE_INFO.hotlineRaw}`}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-[#a88450] text-white text-xs font-bold"
              >
                <PhoneOutlined />
                <span>Hotline: {SITE_INFO.hotline}</span>
              </a>
              {user ? (
                <Link
                  to="/orders/list"
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-slate-900 text-white text-xs font-bold"
                >
                  <ArrowLeftOutlined />
                  <span>Quay lại Admin ERP</span>
                </Link>
              ) : (
                <Link
                  to="/login"
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full border border-slate-300 bg-white text-slate-700 text-xs font-semibold"
                >
                  <LoginOutlined />
                  <span>Đăng nhập nội bộ</span>
                </Link>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MAIN PAGE CONTENT — hiệu ứng hiện dần mượt khi chuyển trang */}
      <main className="flex-1">
        <motion.div
          key={pathname}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: LUXURY_EASE }}
        >
          <Outlet />
        </motion.div>
      </main>

      {/* SHARED FOOTER */}
      <footer className="border-t border-slate-200 bg-white mt-12 sm:mt-16">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 sm:gap-6 items-start text-xs text-slate-600 leading-relaxed">
            <div className="md:col-span-5 space-y-1">
              <div className="font-semibold text-slate-900">{SITE_INFO.companyName}</div>
              <div>{SITE_INFO.address}</div>
              <div>
                MST:{' '}
                <span className="underline decoration-slate-300">{SITE_INFO.taxCode}</span>
              </div>
            </div>

            <div className="md:col-span-5 space-y-1">
              <div>
                Hotline:{' '}
                <a
                  href={`tel:${SITE_INFO.hotlineRaw}`}
                  className="underline decoration-slate-400 hover:text-[#8c6b3b]"
                >
                  {SITE_INFO.hotline}
                </a>
              </div>
              <div>
                Email:{' '}
                <a
                  href={`mailto:${SITE_INFO.email}`}
                  className="hover:text-[#8c6b3b]"
                >
                  {SITE_INFO.email}
                </a>
              </div>
              <div className="text-slate-500">{SITE_INFO.copyright}</div>
            </div>

            <div className="md:col-span-2 flex md:justify-end items-center gap-3 pt-1 md:pt-0">
              <a
                href={SITE_INFO.facebookUrl}
                target="_blank"
                rel="noreferrer"
                aria-label="Facebook VietThangFoods"
                className="h-9 w-9 rounded-full bg-slate-900 hover:bg-[#a88450] text-white inline-flex items-center justify-center transition"
              >
                <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                  <path d="M14 13.5h2.5l1-4H14v-2c0-1.03 0-2 2-2h1.5V2.14c-.326-.043-1.557-.14-2.857-.14C11.928 2 10 3.657 10 6.7v2.8H7v4h3V22h4v-8.5z" />
                </svg>
              </a>
            </div>
          </div>
        </div>
      </footer>
    </div>
    </MotionConfig>
  );
};
