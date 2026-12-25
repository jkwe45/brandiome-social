'use client';

import { useCallback, useEffect } from 'react';
import useSWR from 'swr';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import {
  ChannelResult,
  OverviewChannel,
} from '@gitroom/frontend/components/platform-analytics/overview.data';

export interface Overview {
  from: string;
  to: string;
  postsByDay: Record<string, number>;
  channels: OverviewChannel[];
}

export const quietSwr = {
  revalidateOnFocus: false,
  revalidateOnReconnect: false,
  revalidateIfStale: false,
  refreshWhenHidden: false,
  refreshWhenOffline: false,
};

export const useJson = <T>(url: string | null) => {
  const fetch = useFetch();
  const load = useCallback(
    async (path: string) => {
      const response = await fetch(path);
      if (!response.ok) {
        throw new Error(String(response.status));
      }
      return (await response.json()) as T;
    },
    [fetch]
  );
  return useSWR<T>(url, load, { ...quietSwr, shouldRetryOnError: false });
};

export const useOverview = (days: number) =>
  useJson<Overview>(`/analytics/overview?date=${days}`);

// One request per channel, so each one loads and fails on its own
export const useChannelResult = (
  id: string,
  days: number,
  onResult: (key: string, result: ChannelResult) => void
) => {
  const { data, error } = useJson<ChannelResult>(
    `/analytics/overview/${id}?date=${days}`
  );

  useEffect(() => {
    if (data || error) {
      onResult(`${id}:${days}`, data || { status: 'error' });
    }
  }, [data, error, id, days, onResult]);
};
