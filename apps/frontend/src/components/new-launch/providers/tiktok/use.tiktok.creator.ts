'use client';

import { useCallback } from 'react';
import useSWR from 'swr';
import { useIntegration } from '@gitroom/frontend/components/launches/helpers/use.integration';
import { useCustomProviderFunction } from '@gitroom/frontend/components/launches/helpers/use.custom.provider.function';
import type { TikTokCreator } from '@gitroom/nestjs-libraries/integrations/social/tiktok.creator';

// only the Content Posting API tells what the creator allows. The standalone
// settings preview has no channel to ask
export const useNeedsTikTokCreator = () => {
  const { integration } = useIntegration();
  return integration?.identifier === 'tiktok' && integration.id !== 'preview';
};

export const useTikTokCreator = () => {
  const { integration } = useIntegration();
  const needed = useNeedsTikTokCreator();
  const { get } = useCustomProviderFunction();
  const load = useCallback(async (): Promise<TikTokCreator> => {
    const data = await get('creatorInfo');
    if (typeof data?.canPost !== 'boolean') {
      throw new Error('Could not load the TikTok account');
    }
    return data;
  }, [get]);

  // asked again every time the screen opens, never trusted from a past visit
  return useSWR(needed ? `tiktok-creator-${integration!.id}` : null, load, {
    revalidateOnMount: true,
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    shouldRetryOnError: false,
    dedupingInterval: 2000,
  });
};
