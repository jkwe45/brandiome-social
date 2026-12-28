'use client';

import { useCallback } from 'react';
import i18next from 'i18next';
import useSWR from 'swr';
import useSWRInfinite from 'swr/infinite';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import {
  loadTranslations,
  PostKey,
  Translations,
  translationSignature,
  waitingTotal,
} from '@gitroom/frontend/components/inbox/inbox.utils';

export interface InboxChannelRef {
  id: string;
  name: string;
  picture?: string;
  identifier: string;
  canLike: boolean;
  replyMaxLength?: number;
}

export interface InboxChannel extends InboxChannelRef {
  disabled: boolean;
  needsReconnect: boolean;
  waiting: number;
  lastSyncAt?: string;
  lastSuccessAt?: string;
  errorCode?: string;
  error?: string;
}

export interface InboxComment {
  id: string;
  threadId: string;
  authorName: string;
  authorPicture?: string;
  text: string;
  isOwn: boolean;
  canReply: boolean;
  waiting: boolean;
  publishedAt: string;
  readAt?: string;
  answeredAt?: string;
  resolvedAt?: string;
  likedAt?: string;
  commentUrl?: string;
  lead?: boolean;
  replyState?: 'SENDING' | 'SENT' | 'FAILED' | 'UNKNOWN';
}

export interface InboxPostCard extends PostKey {
  total: number;
  waiting: number;
  handled: number;
  lastAt: string;
  postTitle?: string;
  postUrl?: string;
  channel: InboxChannelRef;
}

export interface InboxThread {
  threadId: string;
  comments: InboxComment[];
}

export interface InboxPost extends InboxPostCard {
  firstAt: string;
  truncated: boolean;
  threads: InboxThread[];
}

export type InboxState = 'all' | 'waiting' | 'answered' | 'done' | 'leads';
export type InboxSort = 'waiting' | 'newest' | 'oldest';

export interface InboxFilters {
  integrationId?: string;
  state: InboxState;
  sort: InboxSort;
}

const useLoad = () => {
  const fetch = useFetch();
  return useCallback(async (path: string) => {
    const response = await fetch(path);
    if (!response.ok) {
      throw new Error(String(response.status));
    }
    return response.json();
  }, []);
};

export const useInboxChannels = (refreshInterval: number) => {
  const load = useLoad();
  return useSWR<InboxChannel[]>('/inbox/channels', load, { refreshInterval });
};

// The one number of the title and the menu. Nothing while it cannot be read
export const useInboxWaiting = () => {
  const { data, error } = useInboxChannels(60_000);
  return error ? 0 : waitingTotal(data);
};

export const useInboxPosts = (
  filters: InboxFilters,
  refreshInterval: number
) => {
  const load = useLoad();
  const getKey = useCallback(
    (
      index: number,
      previous: { nextCursor: string | null } | null
    ): string | null => {
      if (previous && !previous.nextCursor) {
        return null;
      }
      const query = new URLSearchParams({
        ...(filters.integrationId
          ? { integrationId: filters.integrationId }
          : {}),
        state: filters.state,
        sort: filters.sort,
        ...(index ? { cursor: previous!.nextCursor! } : {}),
      });
      return `/inbox/posts?${query}`;
    },
    [filters.integrationId, filters.state, filters.sort]
  );

  return useSWRInfinite<{
    items: InboxPostCard[];
    nextCursor: string | null;
  }>(getKey, load, { refreshInterval, revalidateAll: true });
};

export const useInboxPost = (post: PostKey | null, refreshInterval: number) => {
  const load = useLoad();
  return useSWR<InboxPost>(
    post
      ? `/inbox/posts/comments?${new URLSearchParams({
          integrationId: post.integrationId,
          postId: post.postId,
        })}`
      : null,
    load,
    { refreshInterval }
  );
};

export interface InboxSettings {
  brandVoice: string;
  leadEmails: boolean;
  aiDrafts: boolean;
}

export const useInboxSettings = () => {
  const load = useLoad();
  return useSWR<InboxSettings>('/inbox/settings', load);
};

// Translations of the open post into the interface language. Asks again only
// when a text is new or changed
export const useInboxTranslations = (
  post: PostKey,
  data: InboxPost | undefined,
  enabled: boolean
) => {
  const fetch = useFetch();
  const language = i18next.resolvedLanguage || 'en';
  const key =
    enabled && data
      ? [
          '/inbox/posts/translate',
          post.integrationId,
          post.postId,
          language,
          translationSignature(data),
        ]
      : null;

  const load = () =>
    loadTranslations(async () => {
      const response = await fetch('/inbox/posts/translate', {
        method: 'POST',
        body: JSON.stringify({
          integrationId: post.integrationId,
          postId: post.postId,
          interfaceLanguage: language,
        }),
      });
      if (!response.ok) {
        throw new Error(String(response.status));
      }
      return response.json();
    });

  const {
    data: translations,
    error,
    isValidating,
    mutate,
  } = useSWR<Translations>(key, load, {
    keepPreviousData: true,
    revalidateIfStale: false,
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    shouldRetryOnError: false,
  });

  return {
    translations: enabled ? translations : undefined,
    failed: enabled && !isValidating && !!(error || translations?.failed),
    retry: () => {
      mutate();
    },
  };
};
