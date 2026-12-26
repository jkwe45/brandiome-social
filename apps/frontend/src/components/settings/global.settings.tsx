'use client';

import React from 'react';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import dynamic from 'next/dynamic';
import AuthenticationComponent from '@gitroom/frontend/components/settings/authentication.component';
import EmailNotificationsComponent from '@gitroom/frontend/components/settings/email-notifications.component';
import { TelegramCard } from '@gitroom/frontend/components/channel-health/telegram.card';
import ShortlinkPreferenceComponent from '@gitroom/frontend/components/settings/shortlink-preference.component';
import AutoLinkPreviewComponent from '@gitroom/frontend/components/settings/auto-link-preview.component';
import DeleteAccountComponent from '@gitroom/frontend/components/settings/delete-account.component';
import { useLimited } from '@gitroom/frontend/components/client-access/use.limited';

const MetricComponent = dynamic(
  () => import('@gitroom/frontend/components/settings/metric.component'),
  {
    ssr: false,
  }
);

export const GlobalSettings = () => {
  const t = useT();
  // organization settings are not changed by a limited member
  const limited = useLimited();
  return (
    <div className="flex flex-col">
      <h3 className="text-[20px]">{t('global_settings', 'Global Settings')}</h3>
      <AuthenticationComponent />
      <MetricComponent />
      {/* no organization mail reaches a limited member */}
      {!limited && <EmailNotificationsComponent />}
      <TelegramCard className="my-[16px]" />
      {!limited && (
        <>
          <ShortlinkPreferenceComponent />
          <AutoLinkPreviewComponent />
        </>
      )}
      <DeleteAccountComponent />
    </div>
  );
};
