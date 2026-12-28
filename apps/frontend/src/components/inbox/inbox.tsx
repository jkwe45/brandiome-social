'use client';

import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import clsx from 'clsx';
import { useSearchParams } from 'next/navigation';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { LoadingComponent } from '@gitroom/frontend/components/layout/loading';
import { useModals } from '@gitroom/frontend/components/layout/new-modal';
import { PostCard } from '@gitroom/frontend/components/inbox/inbox.post.card';
import { InboxPostView } from '@gitroom/frontend/components/inbox/inbox.post';
import { useInboxProblem } from '@gitroom/frontend/components/inbox/inbox.problem';
import { browserDrafts } from '@gitroom/frontend/components/inbox/inbox.drafts';
import { useUser } from '@gitroom/frontend/components/layout/user.context';
import { InboxSettingsForm } from '@gitroom/frontend/components/inbox/inbox.settings';
import { InboxToolbar } from '@gitroom/frontend/components/inbox/inbox.toolbar';
import {
  postKey,
  splitPostKey,
} from '@gitroom/frontend/components/inbox/inbox.utils';
import {
  InboxFilters,
  useInboxChannels,
  useInboxPosts,
} from '@gitroom/frontend/components/inbox/use.inbox';
import { useLimited } from '@gitroom/frontend/components/client-access/use.limited';

// the screen reads the database, so it only polls fast right after a refresh
const POLL = 60_000;
const POLL_AFTER_REFRESH = 3_000;
const AFTER_REFRESH = 30_000;
// the same width as the `mobile` screens of the styles
const PHONE = '(max-width: 1025px)';

// the chosen post lives in the address, so reload and back keep it
const showPost = (key: string | null, replace = false) => {
  const url = key ? `/inbox?post=${encodeURIComponent(key)}` : '/inbox';
  window.history[replace ? 'replaceState' : 'pushState'](null, '', url);
};

export const Inbox = () => {
  const fetch = useFetch();
  const toaster = useToaster();
  const t = useT();
  const limited = useLimited();
  const problemOf = useInboxProblem();
  const modals = useModals();
  const selected = useSearchParams().get('post');
  const [filters, setFilters] = useState<InboxFilters>({
    state: 'all',
    sort: 'waiting',
  });
  const [refreshing, setRefreshing] = useState(false);
  const user = useUser();
  // read once: the boxes only show after the channels have loaded, so what the
  // browser stored cannot differ from a server render
  const [drafts] = useState(() => browserDrafts(user?.id, user?.orgId));
  // phones hide the list behind a post, which loses its scroll position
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
  } = useInboxPosts(filters, interval);

  // a post can come with a new comment while the first one was on the page
  const posts = [
    ...new Map(
      (pages?.flatMap((page) => page.items) || []).map((p) => [postKey(p), p])
    ).values(),
  ];
  const first = posts[0] && postKey(posts[0]);

  // beside the list there is room: the first post opens by itself
  useEffect(() => {
    if (!selected && first && !window.matchMedia(PHONE).matches) {
      showPost(first, true);
    }
  }, [selected, first]);

  // a quick reload must not lose what was typed last
  useEffect(() => {
    window.addEventListener('pagehide', drafts.flush);
    return () => {
      window.removeEventListener('pagehide', drafts.flush);
      drafts.flush();
    };
  }, [drafts]);

  useEffect(() => {
    if (!refreshing) {
      return;
    }
    const timeout = setTimeout(() => setRefreshing(false), AFTER_REFRESH);
    return () => clearTimeout(timeout);
  }, [refreshing]);

  useLayoutEffect(() => {
    if (!selected && listRef.current) {
      listRef.current.scrollTop = listScroll.current;
    }
  }, [selected]);

  const open = (key: string) => {
    listScroll.current = listRef.current?.scrollTop || 0;
    showPost(key);
  };

  const change = (next: Partial<InboxFilters>) => {
    setFilters((current) => ({ ...current, ...next }));
    listScroll.current = 0;
    listRef.current?.scrollTo(0, 0);
    showPost(null, true);
  };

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

  if (channelsError) {
    return (
      <div className="bg-newBgColorInner flex-1 p-[20px] text-red-700">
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
        {limited
          ? t(
              'client_access_no_inbox_channels',
              'Your chosen clients have no YouTube, Instagram or Threads channels'
            )
          : t(
              'inbox_no_channels',
              'Connect a YouTube, Instagram or Threads channel to see its comments here'
            )}
      </div>
    );
  }

  const current = splitPostKey(selected);
  const hasMore = !!pages?.[pages.length - 1]?.nextCursor;
  const shown = channels.filter(
    (c) => !filters.integrationId || c.id === filters.integrationId
  );
  const problems = shown.filter((c) => !!problemOf(c));
  const channel = channels.find((c) => c.id === current?.integrationId);
  // only the problems that stop a reply: a read limit does not
  const blocked =
    channel &&
    (channel.needsReconnect || channel.disabled || channel.errorCode === 'auth')
      ? problemOf(channel)
      : '';
  const allAnswered =
    filters.state === 'all' && !!posts.length && shown.every((c) => !c.waiting);

  const emptyList =
    filters.state === 'all'
      ? t('inbox_no_comments_yet', 'No comments yet')
      : filters.state === 'waiting'
      ? t('inbox_all_done', 'Nothing left to answer')
      : t('inbox_empty', 'No comments here');

  return (
    <div
      data-fill-screen
      className="bg-newBgColorInner flex-1 min-w-0 min-h-0 flex flex-col"
    >
      <div
        className={clsx(
          'shrink-0 flex flex-col gap-[8px] p-[12px] border-b border-newTableBorder',
          current && 'mobile:hidden'
        )}
      >
        <InboxToolbar
          channels={channels}
          filters={filters}
          change={change}
          refresh={refresh}
          refreshing={refreshing}
          openSettings={openSettings}
        />
        {problems.map((c) => (
          <div key={c.id} role="alert" className="text-[13px] text-red-700">
            {c.name}: {problemOf(c)}
          </div>
        ))}
      </div>
      <div className="flex-1 min-h-0 flex">
        <div
          ref={listRef}
          data-testid="inbox-list"
          className={clsx(
            'w-[300px] shrink-0 mobile:w-full min-h-0 overflow-y-auto p-[12px] flex flex-col gap-[8px] border-e border-newTableBorder mobile:border-e-0',
            current && 'mobile:hidden'
          )}
        >
          {allAnswered && (
            <div className="text-[13px] text-textItemBlur text-center py-[4px]">
              {t('inbox_all_done', 'Nothing left to answer')}
            </div>
          )}
          {listError ? (
            <div className="text-[14px] text-red-700">
              {t('inbox_could_not_load', 'Could not load, try again')}
            </div>
          ) : isLoading ? (
            <LoadingComponent width={40} height={40} />
          ) : !posts.length ? (
            <div className="text-[14px] text-textItemBlur py-[20px] text-center">
              {emptyList}
            </div>
          ) : (
            <ul className="flex flex-col gap-[8px]">
              {posts.map((post) => (
                <li key={postKey(post)}>
                  <PostCard
                    post={post}
                    selected={selected === postKey(post)}
                    open={() => open(postKey(post))}
                  />
                </li>
              ))}
            </ul>
          )}
          {hasMore && (
            <button
              type="button"
              onClick={() => setSize(size + 1)}
              className="shrink-0 h-[36px] rounded-full border border-newTableBorder text-[13px] hover:bg-boxHover"
            >
              {t('inbox_load_more', 'Load more')}
            </button>
          )}
        </div>
        <div
          key={selected || 'none'}
          data-testid="inbox-post"
          className={clsx(
            'flex-1 min-w-0 min-h-0 overflow-y-auto p-[20px] mobile:p-[12px] bg-newBgColor flex flex-col gap-[12px]',
            !current && 'mobile:hidden'
          )}
        >
          {current ? (
            <>
              <button
                type="button"
                onClick={() => showPost(null)}
                className="hidden mobile:block self-start text-[14px] text-textItemFocused"
              >
                ← {t('inbox_back', 'Back to the list')}
              </button>
              <InboxPostView
                post={current}
                drafts={drafts}
                refreshInterval={interval}
                blocked={blocked}
                changed={changed}
              />
            </>
          ) : (
            !isLoading &&
            !!posts.length && (
              <div className="flex-1 flex items-center justify-center text-textItemBlur text-[14px]">
                {t('inbox_select_post', 'Choose a post to see its comments')}
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
};
