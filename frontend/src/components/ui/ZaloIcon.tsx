import React from "react";

interface ZaloIconProps {
  size?: number;
  className?: string;
}

export const ZaloIcon: React.FC<ZaloIconProps> = ({ size = 20, className = "" }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 48 48"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={`shrink-0 ${className}`}
    aria-hidden="true"
  >
    <rect width="48" height="48" rx="12" fill="#0068FF" />
    <path
      d="M24 9C15.16 9 8 15.46 8 23.43C8 27.95 10.31 31.98 13.94 34.62L12.5 39.5L18.14 36.87C19.97 37.5 21.94 37.86 24 37.86C32.84 37.86 40 31.4 40 23.43C40 15.46 32.84 9 24 9Z"
      fill="#FFFFFF"
    />
    <text
      x="24"
      y="27.2"
      textAnchor="middle"
      fill="#0068FF"
      fontFamily="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
      fontWeight="800"
      fontSize="11.5"
      letterSpacing="-0.3"
    >
      Zalo
    </text>
  </svg>
);
