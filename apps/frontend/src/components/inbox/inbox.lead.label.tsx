'use client';

import { useT } from '@gitroom/react/translation/get.transation.service.client';

export const InboxLeadLabel = () => {
  const t = useT();
  return (
    <span className="shrink-0 px-[6px] rounded-[4px] border border-amber-600 text-amber-700 text-[10px] leading-[16px] font-[600]">
      {t('inbox_lead', 'Lead')}
    </span>
  );
};
