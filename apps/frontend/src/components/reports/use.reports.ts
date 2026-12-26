'use client';

import { useCallback } from 'react';
import useSWR from 'swr';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import type {
  ReportBrandingData,
  ReportOptions,
} from '@gitroom/frontend/components/reports/report.utils';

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

export const useReportOptions = () => {
  const load = useLoad();
  return useSWR<ReportOptions>('/reports/options', load);
};

export const useReportBranding = () => {
  const load = useLoad();
  return useSWR<ReportBrandingData>('/reports/branding', load);
};
