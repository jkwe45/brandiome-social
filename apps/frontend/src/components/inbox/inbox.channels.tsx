'use client';

import { FC } from 'react';
import clsx from 'clsx';
import dayjs from 'dayjs';
import ImageWithFallback from '@gitroom/react/helpers/image.with.fallback';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { PlatformIcon } from '@gitroom/frontend/components/ui/platform.icon.component';
import { InboxChannel } from '@gitroom/frontend/components/inbox/use.inbox';

export const useInboxProblem = () => {
  const t = useT();
  return (channel: InboxChannel) => {
    if (channel.needsReconnect || channel.errorCode === 'auth') {
      return t(
        'inbox_reconnect_channel',
        'This channel needs to be reconnected'
      );
    }
    if (channel.disabled) {
      return t('inbox_channel_disabled', 'This channel is disabled');
    }
    if (channel.errorCode === 'permission') {
      return t('inbox_error_permission', channel.error!);
    }
    if (channel.errorCode === 'quota') {
      return t('inbox_error_quota', channel.error!);
    }
    if (channel.errorCode) {
      return t(
        'inbox_error_failed',
        'Could not read the comments, we will try again'
      );
    }
    return '';
  };
};

const Row: FC<{
  active: boolean;
  select: () => void;
  unread: number;
  label: string;
  note?: string;
  problem?: string;
  channel?: InboxChannel;
}> = ({ active, select, unread, label, note, problem, channel }) => (
  <button
    type="button"
    onClick={select}
    aria-pressed={active}
    title={problem || label}
    className={clsx(
      'flex items-center gap-[10px] p-[8px] rounded-[12px] text-start mobile:shrink-0',
      active ? 'bg-boxFocused text-textItemFocused' : 'hover:bg-boxHover'
    )}
  >
    {channel && (
      <div className="relative shrink-0">
        <ImageWithFallback
          fallbackSrc="/no-picture.jpg"
          src={channel.picture || '/no-picture.jpg'}
          className="rounded-[8px]"
          width={32}
          height={32}
        />
        <PlatformIcon
          identifier={channel.identifier}
          size={16}
          inactive={channel.disabled}
          className="absolute -bottom-[4px] -end-[4px]"
          iconClassName="rounded-[6px]"
          markClassName="bg-newBgColorInner"
        />
        {!!problem && (
          <span className="absolute -top-[4px] -start-[4px] w-[14px] h-[14px] rounded-full bg-red-500 text-white text-[10px] flex items-center justify-center">
            !
          </span>
        )}
      </div>
    )}
    <span className="flex-1 min-w-0 flex flex-col mobile:max-w-[140px]">
      <span className="truncate text-[14px] font-[500]">{label}</span>
      {!!(problem || note) && (
        <span
          className={clsx(
            'truncate text-[11px] mobile:hidden',
            problem ? 'text-red-600' : 'text-textItemBlur'
          )}
        >
          {problem || note}
        </span>
      )}
    </span>
    {!!unread && (
      <span className="shrink-0 min-w-[20px] h-[20px] px-[6px] rounded-full bg-forth text-white text-[11px] flex items-center justify-center">
        {unread}
      </span>
    )}
  </button>
);

export const InboxChannels: FC<{
  channels: InboxChannel[];
  selected?: string;
  select: (id?: string) => void;
}> = ({ channels, selected, select }) => {
  const t = useT();
  const problemOf = useInboxProblem();

  return (
    <div className="flex flex-col gap-[4px] mobile:flex-row mobile:overflow-x-auto">
      <Row
        active={!selected}
        select={() => select(undefined)}
        unread={channels.reduce((all, c) => all + c.unread, 0)}
        label={t('inbox_all_channels', 'All channels')}
      />
      {channels.map((channel) => (
        <Row
          key={channel.id}
          channel={channel}
          active={selected === channel.id}
          select={() => select(channel.id)}
          unread={channel.unread}
          label={channel.name}
          problem={problemOf(channel)}
          note={
            channel.lastSuccessAt
              ? t('inbox_updated_at', 'Updated {{date}}', {
                  date: dayjs(channel.lastSuccessAt).format(
                    t('inbox_date_time_format', 'MMM D, HH:mm')
                  ),
                  interpolation: { escapeValue: false },
                })
              : t('inbox_not_updated_yet', 'Not updated yet')
          }
        />
      ))}
    </div>
  );
};
