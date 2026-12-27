'use client';

import { useCallback } from 'react';
import useSWR from 'swr';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useVariables } from '@gitroom/react/helpers/variable.context';

// null: nothing limits it
export interface AiQuota {
  limit: number | null;
  left: number | null;
}

// is AI on for this person and what is left this month. Nothing is asked on a
// server without AI
export const useAiStatus = () => {
  const { aiEnabled } = useVariables();
  const fetch = useFetch();
  const load = useCallback(async () => {
    const response = await fetch('/ai/status');
    if (!response.ok) {
      throw new Error(String(response.status));
    }
    return response.json();
  }, [fetch]);
  const { data, mutate } = useSWR<{
    enabled: boolean;
    texts: AiQuota;
    pictures: AiQuota;
  }>(aiEnabled ? 'ai-status' : null, load);

  return {
    enabled: !!aiEnabled && !!data?.enabled,
    texts: data?.texts,
    pictures: data?.pictures,
    mutate,
  };
};
