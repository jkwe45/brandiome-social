'use client';

import { BRAND_HOME_URL, BRAND_NAME } from '@gitroom/helpers/utils/brand';
import { useT } from '@gitroom/react/translation/get.transation.service.client';

const RINGS = [180, 300, 420, 540];

// Neutral right side of the sign-in pages: the brand's rings and what it does
export const BrandPanel = () => {
  const t = useT();
  return (
  <div className="relative hidden lg:flex flex-1 flex-col items-center justify-center overflow-hidden rounded-[16px] bg-[#e6e6ff] text-[#0c1018] text-center px-[40px]">
    {RINGS.map((size) => (
      <div
        key={size}
        aria-hidden="true"
        className="absolute rounded-full border border-[#3a36f0]/20"
        style={{ width: size, height: size }}
      />
    ))}
    <div className="relative font-display text-[36px] font-[600]">{BRAND_NAME}</div>
    <p className="relative mt-[12px] max-w-[320px] text-[16px]">
      {t('ui_plan_and_publish_your_social_media_posts_from_on', 'Plan and publish your social media posts from one calendar.')}
    </p>
    <a
      href={BRAND_HOME_URL}
      className="relative mt-[24px] text-[14px] text-[#3a36f0] underline"
    >
      brandiome.com
    </a>
  </div>
);
};
