import React from 'react';
import { BRAND_NAME } from '@gitroom/helpers/utils/brand';

// The mark, the "brandiome" wordmark of brandiome.com and the product word
export const LogoTextComponent = () => {
  return (
    <div
      className="flex items-center gap-[8px]"
      role="img"
      aria-label={BRAND_NAME}
    >
      <svg
        width="130"
        height="20"
        viewBox="0 0 622 96"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <rect width="96" height="96" rx="24" fill="#3a36f0" />
        <g stroke="#fff" strokeWidth="11" strokeLinecap="round">
          <path d="M30 22V56" />
          <circle cx="48" cy="56" r="18" />
        </g>
        <circle cx="70" cy="26" r="7.5" fill="#fff" />
        <g transform="translate(124 -3)">
          <g stroke="currentColor" strokeWidth="11">
            <path d="M5.5 12V90" />
            <circle cx="25" cy="65" r="19.5" />
            <path d="M67.5 40V90M67.5 65a19.5 19.5 0 0 1 19.5-19.5" />
            <circle cx="118" cy="65" r="19.5" />
            <path d="M137.5 40V90" />
            <path d="M160.5 40V90M160.5 65a19.5 19.5 0 0 1 39 0V90" />
            <circle cx="242" cy="65" r="19.5" />
            <path d="M261.5 12V90" />
            <path d="M284.5 40V90" />
            <circle cx="327" cy="65" r="19.5" />
            <path d="M369.5 40V90M369.5 60.5a15 15 0 0 1 30 0V90M399.5 60.5a15 15 0 0 1 30 0V90" />
            <path d="M452.5 65H491.5A19.5 19.5 0 1 0 486.94 77.53" />
          </g>
          <circle cx="284.5" cy="22" r="7" fill="#3a36f0" />
        </g>
      </svg>
      <span className="font-display text-[18px] font-[500] leading-none text-[#3a36f0]">
        Social
      </span>
    </div>
  );
};
