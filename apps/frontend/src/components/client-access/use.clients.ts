'use client';

import { useCallback } from 'react';
import useSWR from 'swr';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { Client } from '@gitroom/frontend/components/client-access/access.utils';

export const useClients = () => {
  const fetch = useFetch();
  const load = useCallback(async () => {
    const response = await fetch('/integrations/customers');
    if (!response.ok) {
      throw new Error(String(response.status));
    }
    return (await response.json()) as Client[];
  }, []);
  return useSWR<Client[]>('client-access-clients', load);
};
