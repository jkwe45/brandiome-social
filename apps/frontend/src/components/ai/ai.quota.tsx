'use client';

import { FC } from 'react';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { AiQuota } from './use.ai.status';

export const AiQuotaLine: FC<{ quota?: AiQuota }> = ({ quota }) => {
  const t = useT();
  if (!quota || quota.limit === null) {
    return null;
  }

  return (
    <div className="text-[12px] text-textItemBlur">
      {t('ai_left_this_month', 'Left this month: {{left}} of {{limit}}', {
        left: quota.left,
        limit: quota.limit,
      })}
      {quota.left === 0 && (
        <>
          {' · '}
          <a href="/billing" target="_blank" className="underline">
            {t('ai_see_plans', 'See plans')}
          </a>
        </>
      )}
    </div>
  );
};
