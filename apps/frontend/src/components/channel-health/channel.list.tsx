'use client';

import { FC, useRef, useState } from 'react';
import Link from 'next/link';
import clsx from 'clsx';
import { Button } from '@gitroom/react/form/button';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { fromUtc } from '@gitroom/frontend/components/layout/set.timezone';
import { dayMonthYearFormat } from '@gitroom/frontend/components/layout/dayjs.locale';
import { approvalDate } from '@gitroom/frontend/components/approvals/approval.post.summary';
import { useReconnect } from '@gitroom/frontend/components/launches/reconnect.suggested';
import { useIntegrationList } from '@gitroom/frontend/components/launches/helpers/use.integration.list';
import {
  actionFailed,
  Channel,
  channelAction,
  reasonText,
  reconnectsInCalendar,
  sortChannels,
  stateInfo,
} from '@gitroom/frontend/components/channel-health/channel.health.utils';
import { ChannelIcon } from '@gitroom/frontend/components/channel-health/channel.icon';
import { useLimited } from '@gitroom/frontend/components/client-access/use.limited';

const linkButton =
  'ui-btn whitespace-nowrap rounded-[12px] px-[24px] h-[40px] flex items-center justify-center bg-btnSimple text-[14px] mobile:w-full';

const CalendarLink: FC<{ label: string }> = ({ label }) => (
  <Link href="/launches" className={linkButton}>
    {label}
  </Link>
);

// the reconnect of the calendar's channel list, which needs its channel data
const Reconnect: FC<{ channel: Channel }> = ({ channel }) => {
  const t = useT();
  const toaster = useToaster();
  const reconnect = useReconnect();
  const { data, isLoading } = useIntegrationList();
  const [working, setWorking] = useState(false);
  const busy = useRef(false);
  const integration = data?.find(
    (item: { id: string }) => item.id === channel.id
  );

  if (!isLoading && reconnectsInCalendar(integration)) {
    return (
      <CalendarLink
        label={t('health_reconnect_in_calendar', 'Reconnect in calendar')}
      />
    );
  }

  const click = async () => {
    if (busy.current || !integration) {
      return;
    }
    busy.current = true;
    setWorking(true);
    try {
      await reconnect(integration)();
    } catch (err) {
      toaster.show(t(actionFailed.key, actionFailed.fallback), 'warning');
    } finally {
      busy.current = false;
      setWorking(false);
    }
  };

  return (
    <Button
      className="whitespace-nowrap mobile:w-full"
      disabled={!integration}
      loading={working}
      onClick={click}
      aria-label={t('health_reconnect_channel', 'Reconnect {{name}}', {
        name: channel.name,
        interpolation: { escapeValue: false },
      })}
    >
      {t('reconnect', 'Reconnect')}
    </Button>
  );
};

const Action: FC<{ channel: Channel; hasFailures: boolean }> = ({
  channel,
  hasFailures,
}) => {
  const t = useT();
  const limited = useLimited();
  const action = channelAction(channel.state);
  if (action === 'reconnect') {
    return <Reconnect channel={channel} />;
  }
  // only turns a channel on, which a limited member cannot
  if (action === 'calendar' && !limited) {
    return <CalendarLink label={t('health_open_calendar', 'Open calendar')} />;
  }
  if (action === 'failures' && hasFailures) {
    return (
      <a href="#failures" className={linkButton}>
        {t('health_see_failures', 'See failures')}
      </a>
    );
  }
  return null;
};

const ChannelRow: FC<{ channel: Channel; hasFailures: boolean }> = ({
  channel,
  hasFailures,
}) => {
  const t = useT();
  const limited = useLimited();
  const state = stateInfo(channel.state);
  const { expiresAt, lastFailure, lastPublishedAt } = channel;
  const expiry = expiresAt
    ? {
        date: fromUtc(expiresAt).format(dayMonthYearFormat()),
        interpolation: { escapeValue: false },
      }
    : null;

  return (
    <li className="flex items-center gap-[12px] p-[12px] mobile:flex-col mobile:items-stretch">
      <div className="flex flex-1 min-w-0 items-start gap-[12px]">
        <ChannelIcon
          picture={channel.picture}
          providerIdentifier={channel.providerIdentifier}
        />
        <div className="flex flex-col gap-[4px] min-w-0">
          <div className="flex items-center gap-[8px] flex-wrap">
            <h3 className="text-[14px] font-[600] break-words min-w-0">
              {channel.name}
            </h3>
            <span
              className={clsx(
                'rounded-[6px] px-[6px] text-[12px] leading-[20px] font-[500]',
                state.className
              )}
            >
              <span aria-hidden="true">{state.symbol} </span>
              {t(state.label.key, state.label.fallback)}
            </span>
          </div>
          <div className="text-[12px] text-textItemBlur break-words">
            {!!channel.customer && `${channel.customer.name} · `}
            {lastPublishedAt
              ? t('health_last_published', 'Last published: {{date}}', {
                  date: approvalDate(lastPublishedAt),
                  interpolation: { escapeValue: false },
                })
              : t('health_never_published', 'Nothing published yet')}
          </div>
          {!!expiry && (
            <div className="text-[12px] text-textItemBlur">
              {Date.parse(expiresAt!) > Date.now()
                ? t('health_access_ends', 'Access ends {{date}}', expiry)
                : t('health_access_ended', 'Access ended {{date}}', expiry)}
            </div>
          )}
          {!!lastFailure && (
            <div className="text-[12px] text-textItemBlur break-words">
              {t('health_last_failure', 'Last failure: {{date}}', {
                date: approvalDate(lastFailure.createdAt),
                interpolation: { escapeValue: false },
              })}
              {'. '}
              {t(
                reasonText(lastFailure.reason).key,
                reasonText(lastFailure.reason).fallback
              )}
            </div>
          )}
          <div className="text-[13px]">
            {limited && channel.state === 'DISABLED'
              ? t(
                  'client_access_ask_to_turn_on',
                  'Ask an administrator to turn the channel on.'
                )
              : t(state.advice.key, state.advice.fallback)}
          </div>
        </div>
      </div>
      <div className="shrink-0 empty:hidden">
        <Action channel={channel} hasFailures={hasFailures} />
      </div>
    </li>
  );
};

export const ChannelList: FC<{
  channels: Channel[];
  hasFailures: boolean;
}> = ({ channels, hasFailures }) => (
  <ul className="flex flex-col divide-y divide-newTableBorder rounded-[12px] border border-newTableBorder">
    {sortChannels(channels).map((channel) => (
      <ChannelRow
        key={channel.id}
        channel={channel}
        hasFailures={hasFailures}
      />
    ))}
  </ul>
);
