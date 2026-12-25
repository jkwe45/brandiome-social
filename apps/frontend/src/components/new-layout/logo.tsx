'use client';

import { BRAND_NAME } from '@gitroom/helpers/utils/brand';

export const Logo = () => {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="44"
      height="44"
      viewBox="0 0 96 96"
      role="img"
      aria-label={BRAND_NAME}
      className="min-w-[44px] min-h-[44px]"
    >
      <rect width="96" height="96" rx="24" fill="#3a36f0" />
      <g fill="none" stroke="#fff" strokeWidth="11" strokeLinecap="round">
        <path d="M30 22V56" />
        <circle cx="48" cy="56" r="18" />
      </g>
      <circle cx="70" cy="26" r="7.5" fill="#fff" />
    </svg>
  );
};
