import React, { useCallback, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { CloseOutlined, LeftOutlined, RightOutlined } from '@ant-design/icons';

export const SERIF_FONT = "'Cormorant Garamond', Georgia, 'Times New Roman', serif";
export const SCRIPT_FONT = "'Dancing Script', cursive";
export const LUXURY_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const Reveal: React.FC<{
  children: React.ReactNode;
  className?: string;
  delay?: number;
  duration?: number;
  direction?: 'up' | 'down' | 'left' | 'right' | 'none';
  distance?: number;
}> = ({
  children,
  className = '',
  delay = 0,
  duration = 0.78,
  direction = 'up',
  distance = 40,
}) => {
  const initialOffset =
    direction === 'up'
      ? { y: distance, x: 0 }
      : direction === 'down'
        ? { y: -distance, x: 0 }
        : direction === 'left'
          ? { x: distance, y: 0 }
          : direction === 'right'
            ? { x: -distance, y: 0 }
            : { x: 0, y: 0 };

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.97, ...initialOffset }}
      whileInView={{ opacity: 1, scale: 1, x: 0, y: 0 }}
      viewport={{ once: true, amount: 0.08, margin: '0px 0px -24px 0px' }}
      transition={{ duration, delay, ease: LUXURY_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
};

export const StaggerGrid: React.FC<{
  children: React.ReactNode;
  className?: string;
  staggerDelay?: number;
}> = ({ children, className = '', staggerDelay = 0.1 }) => (
  <motion.div
    initial="hidden"
    whileInView="visible"
    viewport={{ once: true, amount: 0.08, margin: '0px 0px -24px 0px' }}
    variants={{
      hidden: {},
      visible: {
        transition: { staggerChildren: staggerDelay },
      },
    }}
    className={className}
  >
    {children}
  </motion.div>
);

export const StaggerItem: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className = '' }) => (
  <motion.div
    variants={{
      hidden: { opacity: 0, y: 34, scale: 0.96 },
      visible: {
        opacity: 1,
        y: 0,
        scale: 1,
        transition: { duration: 0.7, ease: LUXURY_EASE },
      },
    }}
    className={className}
  >
    {children}
  </motion.div>
);

export const SerifHeading: React.FC<{
  children: React.ReactNode;
  className?: string;
  as?: 'h1' | 'h2' | 'h3';
}> = ({ children, className = '', as = 'h1' }) => {
  const Tag = as;
  return (
    <Tag
      className={`font-semibold tracking-tight text-slate-900 lining-nums ${className}`}
      style={{ fontFamily: SERIF_FONT }}
    >
      {children}
    </Tag>
  );
};

export const HeroBanner: React.FC<{
  image: string;
  video?: string;
  videoBlurOverlay?: boolean;
  mediaPositionClass?: string;
  alt: string;
  heightClass?: string;
  overlayText?: string;
}> = ({
  image,
  video,
  videoBlurOverlay = false,
  mediaPositionClass = 'object-center',
  alt,
  heightClass = 'h-56 sm:h-72 md:h-96',
  overlayText,
}) => (
  <section className={`relative w-full overflow-hidden bg-slate-900 ${heightClass}`}>
    {video ? (
      <>
        <video
          src={video}
          poster={image}
          autoPlay
          loop
          muted
          playsInline
          preload="metadata"
          aria-label={alt}
          className={`w-full h-full object-cover ${mediaPositionClass} scale-[1.03]`}
        />
        {videoBlurOverlay && (
          <div
            className="pointer-events-none absolute inset-0 backdrop-blur-[2.5px] bg-gradient-to-b from-black/25 via-black/15 to-black/30"
            aria-hidden="true"
          />
        )}
      </>
    ) : (
      <motion.img
        src={image}
        alt={alt}
        initial={{ opacity: 0, scale: 1.06 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.9, ease: LUXURY_EASE }}
        className={`w-full h-full object-cover ${mediaPositionClass}`}
      />
    )}
    {overlayText && (
      <>
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/20 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 max-w-5xl mx-auto px-5 sm:px-8 pb-6 sm:pb-10">
          <motion.p
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.75, delay: 0.2, ease: LUXURY_EASE }}
            className="text-white text-xl sm:text-3xl md:text-4xl font-semibold leading-snug max-w-2xl drop-shadow"
            style={{ fontFamily: SERIF_FONT }}
          >
            {overlayText}
          </motion.p>
        </div>
      </>
    )}
  </section>
);

export const PillButton: React.FC<{
  to?: string;
  href?: string;
  download?: string | boolean;
  onClick?: () => void;
  children: React.ReactNode;
  variant?: 'dark' | 'outline-light' | 'outline-dark';
  className?: string;
}> = ({ to, href, download, onClick, children, variant = 'dark', className = '' }) => {
  const base =
    'inline-flex items-center justify-center rounded-full px-7 py-2.5 text-[11px] font-semibold tracking-[0.2em] uppercase transition cursor-pointer';
  const style =
    variant === 'dark'
      ? 'bg-slate-950 text-white hover:bg-[#8c6b3b]'
      : variant === 'outline-light'
        ? 'border border-white/60 text-white hover:bg-white hover:text-slate-950'
        : 'border border-slate-900 text-slate-900 hover:bg-slate-900 hover:text-white';

  if (to) {
    return (
      <Link to={to} className={`${base} ${style} ${className}`}>
        {children}
      </Link>
    );
  }
  if (href) {
    return (
      <a
        href={href}
        download={download}
        target={href.startsWith('http') || href.endsWith('.pdf') ? '_blank' : undefined}
        rel={href.startsWith('http') || href.endsWith('.pdf') ? 'noreferrer' : undefined}
        className={`${base} ${style} ${className}`}
      >
        {children}
      </a>
    );
  }
  return (
    <button type="button" onClick={onClick} className={`${base} ${style} ${className}`}>
      {children}
    </button>
  );
};

export const LearnMoreButton: React.FC<{
  to: string;
  label?: string;
  className?: string;
}> = ({ to, label = 'LEARN MORE', className = '' }) => {
  return (
    <Link
      to={to}
      className={`group relative inline-flex items-center justify-center rounded-full border-[1.7px] border-slate-950 bg-transparent pl-6 pr-12 py-2.5 text-slate-950 transition-all duration-200 hover:bg-slate-950/5 hover:scale-[1.03] active:scale-[0.98] ${className}`}
    >
      <span
        className="text-[17px] sm:text-[19px] font-medium uppercase tracking-[0.03em] leading-none"
        style={{
          fontFamily: "'Be Vietnam Pro', system-ui, sans-serif",
          transform: 'scaleX(0.86)',
          transformOrigin: 'center',
          display: 'inline-block',
        }}
      >
        {label}
      </span>

      {/* 3 tia click bên trong góc phải + mũi tên chuột nhô khỏi viền dưới phải giống hệt ảnh mẫu */}
      <svg
        viewBox="0 0 42 42"
        className="pointer-events-none absolute -right-2 -bottom-3.5 w-12 h-12 overflow-visible transition-transform duration-200 group-hover:-translate-x-0.5 group-hover:-translate-y-0.5"
        aria-hidden="true"
      >
        {/* 3 tia sáng phát ra quanh mũi tên */}
        <line x1="15" y1="6" x2="18.5" y2="13.5" stroke="#0a0a0a" strokeWidth="2.4" strokeLinecap="butt" />
        <line x1="25" y1="5.5" x2="23.5" y2="13.5" stroke="#0a0a0a" strokeWidth="2.4" strokeLinecap="butt" />
        <line x1="8" y1="15.5" x2="15.5" y2="17.5" stroke="#0a0a0a" strokeWidth="2.4" strokeLinecap="butt" />
        {/* Viền trắng mỏng giúp mũi tên cắt gọn qua đường viền pill */}
        <path
          d="M19.5 16.5 L34.5 23 L27.5 26.2 L32.2 33.2 L28.2 35.8 L23.5 28.8 L19.2 34 Z"
          fill="#0a0a0a"
          stroke="#ffffff"
          strokeWidth="2.2"
          strokeLinejoin="miter"
          paintOrder="stroke"
        />
      </svg>
    </Link>
  );
};

export const ImageLightbox: React.FC<{
  images: readonly string[];
  activeIndex: number | null;
  onChangeIndex: (index: number) => void;
  onClose: () => void;
  altPrefix?: string;
}> = ({ images, activeIndex, onChangeIndex, onClose, altPrefix = 'Ảnh phóng to' }) => {
  const total = images.length;

  const goPrev = useCallback(() => {
    if (activeIndex === null || total === 0) return;
    onChangeIndex((activeIndex - 1 + total) % total);
  }, [activeIndex, total, onChangeIndex]);

  const goNext = useCallback(() => {
    if (activeIndex === null || total === 0) return;
    onChangeIndex((activeIndex + 1) % total);
  }, [activeIndex, total, onChangeIndex]);

  useEffect(() => {
    if (activeIndex === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft') goPrev();
      else if (e.key === 'ArrowRight') goNext();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIndex, onClose, goPrev, goNext]);

  if (activeIndex === null || total === 0) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/90 backdrop-blur-xs flex items-center justify-center p-4 sm:p-8"
      onClick={onClose}
    >
      <button
        type="button"
        onClick={onClose}
        className="absolute top-4 right-4 sm:top-6 sm:right-6 h-10 w-10 rounded-full bg-white/15 hover:bg-white/25 text-white inline-flex items-center justify-center transition cursor-pointer"
        aria-label="Đóng"
      >
        <CloseOutlined />
      </button>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          goPrev();
        }}
        className="absolute left-3 sm:left-6 top-1/2 -translate-y-1/2 h-11 w-11 rounded-full bg-white/15 hover:bg-white/30 text-white inline-flex items-center justify-center transition cursor-pointer"
        aria-label="Ảnh trước"
      >
        <LeftOutlined />
      </button>

      <div
        className="relative max-w-5xl max-h-[88vh] flex flex-col items-center"
        onClick={(e) => e.stopPropagation()}
      >
        <img
          src={images[activeIndex]}
          alt={`${altPrefix} ${activeIndex + 1}`}
          className="max-h-[82vh] w-auto max-w-full object-contain rounded-xl shadow-2xl"
        />
        <div className="mt-3 text-xs font-medium tracking-widest text-white/80">
          {activeIndex + 1} / {total}
        </div>
      </div>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          goNext();
        }}
        className="absolute right-3 sm:right-6 top-1/2 -translate-y-1/2 h-11 w-11 rounded-full bg-white/15 hover:bg-white/30 text-white inline-flex items-center justify-center transition cursor-pointer"
        aria-label="Ảnh tiếp theo"
      >
        <RightOutlined />
      </button>
    </div>
  );
};
