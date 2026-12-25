'use client';

import { useCallback } from 'react';
import useSWR from 'swr';
import useSWRInfinite from 'swr/infinite';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { PostKey } from '@gitroom/frontend/components/inbox/inbox.utils';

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
