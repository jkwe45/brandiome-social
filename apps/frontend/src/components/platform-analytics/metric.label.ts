'use client';

import { useCallback } from 'react';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { uiKey } from '@gitroom/react/translation/ui.key';

// Metric names arrive in English from the providers. They stay as they are in
// the data, which is matched by name, and are translated where they are shown
export const useMetricLabel = () => {
  const t = useT();
  return useCallback((label: string) => t(uiKey(label), label), [t]);
};
