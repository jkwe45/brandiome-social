'use client';

import { useCallback } from 'react';
import useSWR from 'swr';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import {
  Channel,
  Failure,
  TelegramStatus,
} from '@gitroom/frontend/components/channel-health/channel.health.utils';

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

export const useChannelHealth = () => {
  const load = useLoad();
  return useSWR<{ channels: Channel[] }>('/channel-health', load);
};

export const useChannelFailures = () => {
  const load = useLoad();
  return useSWR<{ failures: Failure[] }>('/channel-health/failures', load);
};

export const useTelegramStatus = (refreshInterval = 0) => {
  const load = useLoad();
  return useSWR<TelegramStatus>('/channel-health/telegram', load, {
    refreshInterval,
    // the user is in Telegram while we wait for the link
    refreshWhenHidden: true,
  });
};
