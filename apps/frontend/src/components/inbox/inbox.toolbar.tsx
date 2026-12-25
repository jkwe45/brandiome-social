'use client';

import { FC, useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import dayjs from 'dayjs';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { PlatformIcon } from '@gitroom/frontend/components/ui/platform.icon.component';
import { dayMonthFormat } from '@gitroom/frontend/components/layout/dayjs.locale';
import {
  GearIcon,
  InboxAvatar,
  RefreshIcon,
} from '@gitroom/frontend/components/inbox/inbox.parts';
import { useInboxProblem } from '@gitroom/frontend/components/inbox/inbox.problem';
import {
  InboxChannel,
  InboxFilters,
  InboxSort,
  InboxState,
} from '@gitroom/frontend/components/inbox/use.inbox';

const control =
  'h-[36px] rounded-full border border-newTableBorder bg-newBgColorInner text-[13px] hover:bg-boxHover';

const ChannelFilter: FC<{
  channels: InboxChannel[];
  selected?: string;
  select: (id?: string) => void;
}> = ({ channels, selected, select }) => {
  const t = useT();
  const problemOf = useInboxProblem();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const current = channels.find((c) => c.id === selected);
  const broken = channels.some((c) => !!problemOf(c));

  useEffect(() => {
    if (!open) {
      return;
    }
    const close = (event: Event) => {
      if (
        (event as KeyboardEvent).key === 'Escape' ||
        (event.type === 'pointerdown' &&
          !root.current?.contains(event.target as Node))
      ) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  const option = (channel?: InboxChannel) => {
    const problem = channel ? problemOf(channel) : '';
    const waiting = channel
      ? channel.waiting
      : channels.reduce((all, c) => all + c.waiting, 0);
    return (
      <button
        key={channel?.id || 'all'}
        type="button"
        role="menuitemradio"
        aria-checked={selected === channel?.id}
        title={problem || undefined}
        onClick={() => {
          select(channel?.id);
          setOpen(false);
        }}
        className={clsx(
          'flex items-center gap-[8px] w-full px-[10px] py-[8px] rounded-[12px] text-start text-[13px]',
          selected === channel?.id ? 'bg-boxFocused' : 'hover:bg-boxHover'
        )}
      >
        {!!channel && (
          <>
            <InboxAvatar
              name={channel.name}
              picture={channel.picture}
              size={24}
            />
            <PlatformIcon
              identifier={channel.identifier}
              size={16}
              inactive={channel.disabled}
              iconClassName="rounded-[4px] shrink-0"
            />
          </>
        )}
        <span className="flex-1 min-w-0 flex flex-col">
          <span className="truncate">
            {channel?.name || t('inbox_all_channels', 'All channels')}
          </span>
          {!!problem && (
            <span className="text-[11px] text-red-700">{problem}</span>
          )}
        </span>
        {!!waiting && (
          <span className="shrink-0 min-w-[20px] h-[20px] px-[6px] rounded-full bg-forth text-white text-[11px] flex items-center justify-center">
            {waiting}
          </span>
        )}
      </button>
    );
  };

  return (
    <div ref={root} className="relative min-w-0">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={clsx(
          control,
          'flex items-center gap-[8px] px-[14px] max-w-[220px]'
        )}
      >
        {!!current && (
          <InboxAvatar
            name={current.name}
            picture={current.picture}
            size={20}
          />
        )}
        <span className="truncate">
          {current?.name || t('inbox_all_channels', 'All channels')}
        </span>
        {broken && (
          <span className="shrink-0 w-[16px] h-[16px] rounded-full bg-red-600 text-white text-[11px] flex items-center justify-center">
            !
          </span>
        )}
        <svg
          aria-hidden
          className="shrink-0 text-textItemBlur"
          width="12"
          height="12"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m2.5 4.5 3.5 3.5 3.5-3.5" />
        </svg>
      </button>
      {open && (
        <div
          role="menu"
          className="absolute z-[50] top-[42px] end-0 mobile:end-auto mobile:start-0 w-[280px] max-h-[60vh] overflow-y-auto p-[6px] rounded-[16px] border border-newTableBorder bg-newBgColorInner shadow-lg"
        >
          {option()}
          {channels.map((channel) => option(channel))}
        </div>
      )}
    </div>
  );
};

export const InboxToolbar: FC<{
  channels: InboxChannel[];
  filters: InboxFilters;
  change: (filters: Partial<InboxFilters>) => void;
  refresh: () => void;
  refreshing: boolean;
  openSettings: () => void;
}> = ({ channels, filters, change, refresh, refreshing, openSettings }) => {
  const t = useT();
  const states: [InboxState, string][] = [
    ['all', t('inbox_state_all', 'All comments')],
    ['waiting', t('inbox_unanswered', 'Unanswered')],
    ['answered', t('inbox_answered', 'Answered')],
    ['done', t('inbox_done', 'Done')],
    ['leads', t('inbox_leads', 'Leads')],
  ];
  const sorts: [InboxSort, string][] = [
    ['waiting', t('inbox_sort_waiting', 'Unanswered first')],
    ['newest', t('inbox_sort_newest', 'Newest')],
    ['oldest', t('inbox_sort_oldest', 'Oldest')],
  ];
  const updated = channels
    .filter((c) => !filters.integrationId || c.id === filters.integrationId)
    .map((c) => c.lastSuccessAt || '')
    .sort()
    .pop();
  const refreshLabel = updated
    ? `${t('inbox_refresh', 'Refresh')} · ${t(
        'inbox_updated_at',
        'Updated {{date}}',
        {
          date: dayjs(updated).format(`${dayMonthFormat()}, HH:mm`),
          interpolation: { escapeValue: false },
        }
      )}`
    : `${t('inbox_refresh', 'Refresh')} · ${t(
        'inbox_not_updated_yet',
        'Not updated yet'
      )}`;

  const picker = <T extends string>(
    label: string,
    value: T,
    options: [T, string][],
    set: (value: T) => void
  ) => (
    <select
      aria-label={label}
      value={value}
      onChange={(event) => set(event.target.value as T)}
      className={clsx(control, 'ps-[14px]')}
    >
      {options.map(([id, name]) => (
        <option key={id} value={id}>
          {name}
        </option>
      ))}
    </select>
  );

  return (
    <div className="flex flex-wrap items-center justify-end mobile:justify-start gap-[8px]">
      <ChannelFilter
        channels={channels}
        selected={filters.integrationId}
        select={(integrationId) => change({ integrationId })}
      />
      {picker(t('inbox_state', 'State'), filters.state, states, (state) =>
        change({ state })
      )}
      {picker(t('inbox_sort', 'Order'), filters.sort, sorts, (sort) =>
        change({ sort })
      )}
      <button
        type="button"
        onClick={refresh}
        disabled={refreshing}
        title={refreshLabel}
        aria-label={refreshLabel}
        className={clsx(control, 'w-[36px] flex items-center justify-center')}
      >
        <span className={clsx(refreshing && 'animate-spin')}>
          <RefreshIcon />
        </span>
      </button>
      <button
        type="button"
        onClick={openSettings}
        title={t('inbox_settings', 'Inbox settings')}
        aria-label={t('inbox_settings', 'Inbox settings')}
        className={clsx(control, 'w-[36px] flex items-center justify-center')}
      >
        <GearIcon />
      </button>
    </div>
  );
};
