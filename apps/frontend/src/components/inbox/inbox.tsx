'use client';

import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import clsx from 'clsx';
import dayjs from 'dayjs';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { Button } from '@gitroom/react/form/button';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { LoadingComponent } from '@gitroom/frontend/components/layout/loading';
import {
  InboxChannels,
  useInboxProblem,
} from '@gitroom/frontend/components/inbox/inbox.channels';
import { InboxConversation } from '@gitroom/frontend/components/inbox/inbox.conversation';
import { InboxLeadLabel } from '@gitroom/frontend/components/inbox/inbox.lead.label';
import { InboxSettingsForm } from '@gitroom/frontend/components/inbox/inbox.settings';
import { useModals } from '@gitroom/frontend/components/layout/new-modal';
import {
  InboxChannel,
  useInboxChannels,
  useInboxList,
} from '@gitroom/frontend/components/inbox/use.inbox';

// the screen reads the database, so it only polls fast right after a refresh
const POLL = 60_000;
const POLL_AFTER_REFRESH = 3_000;
const AFTER_REFRESH = 30_000;

export const Inbox = () => {
  const fetch = useFetch();
  const toaster = useToaster();
  const t = useT();
  const problemOf = useInboxProblem();
  const modals = useModals();
  const [integrationId, setIntegrationId] = useState<string | undefined>();
  const [unread, setUnread] = useState(false);
  const [unanswered, setUnanswered] = useState(false);
  const [lead, setLead] = useState(false);
  const [selected, setSelected] = useState<string | undefined>();
  const [refreshing, setRefreshing] = useState(false);
  // phones hide the list behind a conversation, which loses its scroll position
  const listRef = useRef<HTMLDivElement>(null);
  const listScroll = useRef(0);
  const interval = refreshing ? POLL_AFTER_REFRESH : POLL;

  const {
    data: channels,
    error: channelsError,
    mutate: reloadChannels,
  } = useInboxChannels(interval);
  const {
    data: pages,
    error: listError,
    size,
    setSize,
    mutate: reloadList,
    isLoading,
  } = useInboxList({ integrationId, unread, unanswered, lead }, interval);

  useEffect(() => {
    if (!refreshing) {
      return;
    }
    const timeout = setTimeout(() => setRefreshing(false), AFTER_REFRESH);
    return () => clearTimeout(timeout);
  }, [refreshing]);

  const open = useCallback((id: string) => {
    listScroll.current = listRef.current?.scrollTop || 0;
    setSelected(id);
  }, []);

  useLayoutEffect(() => {
    if (!selected && listRef.current) {
      listRef.current.scrollTop = listScroll.current;
    }
  }, [selected]);

  const changed = useCallback(() => {
    reloadList();
    reloadChannels();
  }, [reloadList, reloadChannels]);

  const refresh = useCallback(async () => {
    const response = await fetch('/inbox/refresh', { method: 'POST' });
    if (!response.ok) {
      toaster.show(
        response.status === 429
          ? t(
              'inbox_refresh_too_soon',
              'The inbox was just refreshed, try again in a minute'
            )
          : t('inbox_refresh_failed', 'Could not start the refresh, try again'),
        'warning'
      );
      return;
    }
    setRefreshing(true);
  }, []);

  const openSettings = useCallback(() => {
    modals.openModal({
      title: t('inbox_settings', 'Inbox settings'),
      withCloseButton: true,
      children: (close: () => void) => <InboxSettingsForm close={close} />,
    });
  }, [t]);

  // only the problems that stop a reply: a read limit does not
  const blockedReason = useCallback(
    (channel: InboxChannel) =>
      channel.needsReconnect || channel.disabled || channel.errorCode === 'auth'
        ? problemOf(channel)
        : '',
    [problemOf]
  );

  if (channelsError) {
    return (
      <div className="bg-newBgColorInner flex-1 p-[20px] text-red-600">
        {t('inbox_could_not_load', 'Could not load, try again')}
      </div>
    );
  }
  if (!channels) {
    return (
      <div className="bg-newBgColorInner flex-1 flex justify-center">
        <LoadingComponent />
      </div>
    );
  }
  if (!channels.length) {
    return (
      <div className="bg-newBgColorInner flex-1 flex items-center justify-center p-[20px] text-center text-textItemBlur">
        {t(
          'inbox_no_channels',
          'Connect a YouTube, Instagram or Threads channel to see its comments here'
        )}
      </div>
    );
  }

  const items = pages?.flatMap((page) => page.items) || [];
  const hasMore = !!pages?.[pages.length - 1]?.nextCursor;
  const shown = channels.filter(
    (c) => !integrationId || c.id === integrationId
  );
  const problems = shown.filter((c) => !!problemOf(c));

  const toggle = (label: string, value: boolean, set: (v: boolean) => void) => (
    <button
      type="button"
      aria-pressed={value}
      onClick={() => set(!value)}
      className={clsx(
        'h-[32px] px-[12px] rounded-[8px] border border-newTableBorder text-[13px]',
        value ? 'bg-boxFocused text-textItemFocused' : 'text-textItemBlur'
      )}
    >
      {label}
    </button>
  );

  return (
    <>
      <div
        data-fill-screen
        className="bg-newBgColorInner w-[240px] compact:w-[200px] shrink-0 mobile:w-full min-h-0 overflow-y-auto p-[12px]"
      >
        <InboxChannels
          channels={channels}
          selected={integrationId}
          select={(id) => {
            setIntegrationId(id);
            setSelected(undefined);
            listScroll.current = 0;
            listRef.current?.scrollTo(0, 0);
          }}
        />
      </div>
      <div
        className={clsx(
          'bg-newBgColorInner w-[340px] compact:w-[300px] shrink-0 mobile:w-full mobile:flex-1 min-h-0 p-[12px] flex flex-col gap-[10px]',
          selected && 'mobile:hidden'
        )}
      >
        <div className="flex flex-wrap gap-[8px]">
          {toggle(t('inbox_unread', 'Unread'), unread, setUnread)}
          {toggle(
            t('inbox_unanswered', 'Unanswered'),
            unanswered,
            setUnanswered
          )}
          {toggle(t('inbox_leads', 'Leads'), lead, setLead)}
          <button
            type="button"
            onClick={openSettings}
            className="h-[32px] px-[12px] rounded-[8px] border border-newTableBorder text-[13px] text-textItemBlur"
          >
            {t('inbox_settings', 'Inbox settings')}
          </button>
          <Button
            onClick={refresh}
            loading={refreshing}
            className="!h-[32px] !px-[12px] rounded-[8px] text-[13px] ms-auto"
          >
            {t('inbox_refresh', 'Refresh')}
          </Button>
        </div>
        {problems.map((channel) => (
          <div
            key={channel.id}
            role="alert"
            className="text-[13px] text-red-600"
          >
            {channel.name}: {problemOf(channel)}
          </div>
        ))}
        <div
          ref={listRef}
          data-testid="inbox-list"
          className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-[10px]"
        >
          {listError ? (
            <div className="text-[14px] text-red-600">
              {t('inbox_could_not_load', 'Could not load, try again')}
            </div>
          ) : isLoading ? (
            <LoadingComponent width={40} height={40} />
          ) : !items.length ? (
            <div className="text-[14px] text-textItemBlur py-[20px] text-center">
              {t('inbox_empty', 'No comments here')}
            </div>
          ) : (
            <ul className="flex flex-col gap-[4px]">
              {items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => open(item.id)}
                    aria-current={selected === item.id}
                    className={clsx(
                      'w-full text-start flex flex-col gap-[2px] p-[10px] rounded-[8px] hover:bg-boxHover',
                      selected === item.id && 'bg-boxHover'
                    )}
                  >
                    <span className="flex items-center gap-[6px] text-[13px]">
                      {!item.readAt && (
                        <span
                          className="w-[8px] h-[8px] shrink-0 rounded-full bg-forth"
                          aria-label={t('inbox_unread', 'Unread')}
                        />
                      )}
                      <span
                        className={clsx(
                          'truncate flex-1',
                          !item.readAt && 'font-[700]'
                        )}
                      >
                        {item.authorName}
                      </span>
                      {item.lead && <InboxLeadLabel />}
                      <span className="text-[11px] text-textItemBlur">
                        {dayjs(item.publishedAt).format(
                          t('inbox_date_format', 'MMM D')
                        )}
                      </span>
                    </span>
                    <span className="text-[13px] line-clamp-2 break-words">
                      {item.text}
                    </span>
                    <span className="text-[11px] text-textItemBlur truncate">
                      {[item.channel?.name, item.postTitle]
                        .filter(Boolean)
                        .join(' · ')}
                      {!!item.answeredAt &&
                        ` · ${t('inbox_answered', 'Answered')}`}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {hasMore && (
            <button
              type="button"
              onClick={() => setSize(size + 1)}
              className="text-[13px] underline text-textItemBlur hover:text-newTextColor"
            >
              {t('inbox_load_more', 'Load more')}
            </button>
          )}
        </div>
      </div>
      <div
        className={clsx(
          'bg-newBgColorInner flex-1 min-w-0 min-h-0 p-[20px] mobile:p-[12px] flex flex-col gap-[12px]',
          !selected && 'mobile:hidden'
        )}
      >
        {selected ? (
          <>
            <button
              type="button"
              onClick={() => setSelected(undefined)}
              className="hidden mobile:block self-start text-[14px] underline"
            >
              {t('inbox_back', 'Back to the list')}
            </button>
            <InboxConversation
              key={selected}
              id={selected}
              channels={channels}
              refreshInterval={interval}
              blockedReason={blockedReason}
              changed={changed}
            />
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center text-textItemBlur text-[14px]">
            {t(
              'inbox_select_comment',
              'Choose a comment to see the conversation'
            )}
          </div>
        )}
      </div>
    </>
  );
};
