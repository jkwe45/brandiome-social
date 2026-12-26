'use client';

import { BRAND_SOURCE_URL } from '@gitroom/helpers/utils/brand';
import { useT } from '@gitroom/react/translation/get.transation.service.client';

// The AGPL-3.0 offer of the source to everyone who uses the app over a network
export const SourceCodeNotice = () => {
  const t = useT();
  return (
  <div className="mt-[12px] text-[12px] opacity-70">
    <a
      href={BRAND_SOURCE_URL}
      target="_blank"
      rel="noreferrer"
      className="underline"
    >
      {t('ui_source_code', 'Source code')}
    </a>
    <div>
      {t(
        'ui_based_on_postiz_with_love',
        'Based on Postiz (AGPL-3.0), improved with love'
      )}
    </div>
  </div>
);
};
