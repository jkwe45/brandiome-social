'use client';

import { useCallback } from 'react';
import Link from 'next/link';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { LoadingComponent } from '@gitroom/frontend/components/layout/loading';
import { channelHealthy } from '@gitroom/frontend/components/channel-health/channel.health.utils';
import {
  useChannelFailures,
  useChannelHealth,
} from '@gitroom/frontend/components/channel-health/use.channel.health';
import { ChannelList } from '@gitroom/frontend/components/channel-health/channel.list';
import { FailureList } from '@gitroom/frontend/components/channel-health/failure.list';
import { TelegramCard } from '@gitroom/frontend/components/channel-health/telegram.card';
import { HealthLoadError } from '@gitroom/frontend/components/channel-health/health.load.error';
import { useLimited } from '@gitroom/frontend/components/client-access/use.limited';

export const ChannelHealth = () => {
  const t = useT();
  const limited = useLimited();
  const health = useChannelHealth();
  const failed = useChannelFailures();
  const channels = health.data?.channels;
  const failures = failed.data?.failures;
  const reload = useCallback(
    () => Promise.all([health.mutate(), failed.mutate()]),
    [health.mutate, failed.mutate]
  );
  const allWell =
    !!channels?.length && channelHealthy(channels) && failures?.length === 0;

  return (
    <div className="bg-newBgColorInner flex-1 min-w-0 flex flex-col gap-[16px] p-[20px] mobile:p-[12px]">
      <TelegramCard />
      <div aria-live="polite" className="empty:hidden">
        {allWell && (
          <div className="rounded-[12px] px-[12px] py-[10px] text-[14px] bg-green-100 text-green-800">
            <span aria-hidden="true">✓ </span>
            {t('health_all_well', 'All is well, every channel is working.')}
          </div>
        )}
      </div>
      <section
        aria-labelledby="channels-title"
        className="flex flex-col gap-[8px]"
      >
        <h2 id="channels-title" className="text-[18px] font-[600]">
          {t('health_channels', 'Channels')}
        </h2>
        {!channels ? (
          health.error ? (
            <HealthLoadError retry={health.mutate} />
          ) : (
            <LoadingComponent width={40} height={40} />
          )
        ) : !channels.length ? (
          <div className="text-[14px] text-textItemBlur py-[12px]">
            {t('health_no_channels', 'No channels yet.')}{' '}
            {limited ? (
              t(
                'client_access_no_channels_text',
                'You see only the channels of the clients chosen for you, and there are none. Ask an administrator to add a channel to your client or to change your access.'
              )
            ) : (
              <Link href="/launches" className="text-btnPrimary underline">
                {t('health_add_channel', 'Add a channel in the calendar')}
              </Link>
            )}
          </div>
        ) : (
          <ChannelList channels={channels} hasFailures={!!failures?.length} />
        )}
      </section>
      <section
        id="failures"
        aria-labelledby="failures-title"
        className="flex flex-col gap-[8px]"
      >
        <h2 id="failures-title" className="text-[18px] font-[600]">
          {t('health_recent_failures', 'Recent failures')}
        </h2>
        {!failures ? (
          failed.error ? (
            <HealthLoadError retry={failed.mutate} />
          ) : (
            <LoadingComponent width={40} height={40} />
          )
        ) : (
          <FailureList failures={failures} reload={reload} />
        )}
      </section>
    </div>
  );
};
