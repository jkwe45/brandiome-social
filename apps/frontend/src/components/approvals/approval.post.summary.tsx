'use client';

import { FC } from 'react';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { PlatformIcon } from '@gitroom/frontend/components/ui/platform.icon.component';
import { fromUtc } from '@gitroom/frontend/components/layout/set.timezone';
import { dayMonthFormat } from '@gitroom/frontend/components/layout/dayjs.locale';
import { ApprovalChannel } from '@gitroom/frontend/components/approvals/use.approvals';

export const approvalDate = (value: string) =>
  fromUtc(value).format(`${dayMonthFormat()}, HH:mm`);

// a post in the lists of the team: channel, time and the first lines
export const ApprovalPostSummary: FC<{
  integration: ApprovalChannel;
  publishDate: string;
  state: string;
  text: string;
}> = ({ integration, publishDate, state, text }) => {
  const t = useT();
  return (
    <span className="flex flex-1 min-w-0 gap-[10px]">
      <span className="relative shrink-0 w-[34px] h-[34px]">
        <img
          src={integration.picture || '/no-picture.jpg'}
          alt=""
          className="w-full h-full rounded-[8px]"
        />
        <PlatformIcon
          identifier={integration.providerIdentifier}
          size={16}
          className="absolute -end-[4px] -bottom-[4px]"
          iconClassName="w-[16px] h-[16px] rounded-[4px]"
          markClassName="bg-newBgColorInner"
        />
      </span>
      <span className="flex flex-col min-w-0">
        <span className="text-[12px] text-textItemBlur truncate">
          {integration.name} · {approvalDate(publishDate)}
          {state === 'DRAFT' && ` · ${t('draft', 'Draft')}`}
          {state === 'PUBLISHED' && ` · ${t('published', 'Published')}`}
        </span>
        <span className="text-[14px] break-words line-clamp-2">{text}</span>
      </span>
    </span>
  );
};
