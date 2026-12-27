'use client';

import { useCallback } from 'react';
import useSWR from 'swr';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useVariables } from '@gitroom/react/helpers/variable.context';
import { useLimited } from '@gitroom/frontend/components/client-access/use.limited';

export interface AutomationActionInterface {
  type: 'reply' | 'dm';
  title: string;
  description: string;
  scopes: string[];
  maxLength: number;
  linksClickable: boolean;
  methodName: string;
}

export interface AutomationTypeInterface {
  name: string;
  identifier: string;
  // comments are read every so often, no webhook
  polled?: boolean;
  actions: AutomationActionInterface[];
}

export interface AutomationInterface {
  id: string;
  name: string;
  platform: string;
  activated: boolean;
  trigger: {
    match: 'any' | 'contains' | 'word' | 'exact';
    keywords: string[];
    exclude: string[];
  };
  reply: string[];
  dm: string[];
  channels: string[];
  stats: { sent: number; failed: number; skipped: number };
}

export interface AutomationRunsInterface {
  stats: { queued: number; sent: number; failed: number; skipped: number };
  runs: {
    id: string;
    senderName?: string;
    text: string;
    status: 'QUEUED' | 'SENT' | 'SKIPPED' | 'FAILED';
    reason?: string;
    createdAt: string;
  }[];
}

// loaded once on mount: with fallbackData and without revalidateIfStale, SWR
// would never fetch at all
const swrOptions = {
  revalidateOnFocus: false,
  revalidateOnReconnect: false,
  revalidateIfStale: false,
  revalidateOnMount: true,
  refreshWhenHidden: false,
  refreshWhenOffline: false,
};

// the platforms that can run automations and their actions
export const useAutomationTypes = () => {
  const fetch = useFetch();
  const { automations } = useVariables();
  const limited = useLimited();
  const load = useCallback(async () => {
    return (await fetch('/automations/types')).json();
  }, []);
  // nothing to load when automations are off on this instance or closed to the
  // member
  return useSWR<AutomationTypeInterface[]>(
    automations && !limited ? 'automation-types' : null,
    load,
    {
      ...swrOptions,
      fallbackData: [],
    }
  );
};

export const useAutomations = () => {
  const fetch = useFetch();
  const load = useCallback(async () => {
    return (await fetch('/automations')).json();
  }, []);
  return useSWR<AutomationInterface[]>('automations', load, {
    ...swrOptions,
    fallbackData: [],
  });
};

// the people the automation of a published post reached
export const useAutomationRuns = (postId?: string) => {
  const fetch = useFetch();
  const load = useCallback(async () => {
    return (await fetch(`/automations/post/${postId}`)).json();
  }, [postId]);
  return useSWR<AutomationRunsInterface>(
    postId ? `automation-runs-${postId}` : null,
    load,
    swrOptions
  );
};
