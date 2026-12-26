'use client';

import { FC } from 'react';
import Link from 'next/link';
import { useT } from '@gitroom/react/translation/get.transation.service.client';

const Notice: FC<{ title: string; text: string; calendar?: boolean }> = ({
  title,
  text,
  calendar,
}) => {
  const t = useT();
  return (
    <div className="bg-newBgColorInner flex flex-1 min-w-0 flex-col items-center justify-center gap-[12px] p-[20px] text-center">
      <h2 className="text-[20px] font-[600]">{title}</h2>
      <p className="max-w-[460px] text-[14px] text-textItemBlur">{text}</p>
      {calendar && (
        <Link
          href="/launches"
          className="text-btnPrimary underline text-[14px]"
        >
          {t('client_access_back_to_calendar', 'Open the calendar')}
        </Link>
      )}
    </div>
  );
};

// a direct visit to a page that is closed to a limited member
export const SectionClosed = () => {
  const t = useT();
  return (
    <Notice
      calendar={true}
      title={t('client_access_section_closed', 'This section is not available')}
      text={t(
        'client_access_section_closed_text',
        'Your access is limited to chosen clients. Ask an administrator if you need this section.'
      )}
    />
  );
};

export const NoChannelsForYou = () => {
  const t = useT();
  return (
    <Notice
      title={t('client_access_no_channels', 'No channels for you yet')}
      text={t(
        'client_access_no_channels_text',
        'You see only the channels of the clients chosen for you, and there are none. Ask an administrator to add a channel to your client or to change your access.'
      )}
    />
  );
};
