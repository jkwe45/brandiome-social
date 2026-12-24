'use client';

import { useCallback } from 'react';
import useSWR from 'swr';
import useSWRInfinite from 'swr/infinite';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';

export interface InboxChannel {
  id: string;
  name: string;
  picture?: string;
  identifier: string;
  disabled: boolean;
  needsReconnect: boolean;
  unread: number;
  replyMaxLength?: number;
  lastSyncAt?: string;
  lastSuccessAt?: string;
  errorCode?: string;
  error?: string;
}

export interface InboxComment {
  id: string;
  integrationId: string;
  postTitle?: string;
  postUrl?: string;
  authorName: string;
  authorPicture?: string;
  text: string;
  isOwn: boolean;
  canReply: boolean;
  publishedAt: string;
  readAt?: string;
  answeredAt?: string;
  lead?: boolean;
  replyState?: 'SENDING' | 'SENT' | 'FAILED' | 'UNKNOWN';
  channel?: {
    id: string;
    name: string;
    picture?: string;
    identifier: string;
  };
}

export interface InboxFilters {
  integrationId?: string;
  unread: boolean;
  unanswered: boolean;
  lead: boolean;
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

export const useInboxList = (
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
        ...(filters.unread ? { unread: 'true' } : {}),
        ...(filters.unanswered ? { unanswered: 'true' } : {}),
        ...(filters.lead ? { lead: 'true' } : {}),
        ...(index ? { cursor: previous!.nextCursor! } : {}),
      });
      return `/inbox?${query}`;
    },
    [filters.integrationId, filters.unread, filters.unanswered, filters.lead]
  );

  return useSWRInfinite<{
    items: InboxComment[];
    nextCursor: string | null;
  }>(getKey, load, { refreshInterval, revalidateAll: false });
};

export const useInboxConversation = (
  id: string | undefined,
  refreshInterval: number
) => {
  const load = useLoad();
  return useSWR<{ item: InboxComment; thread: InboxComment[] }>(
    id ? `/inbox/${id}` : null,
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
