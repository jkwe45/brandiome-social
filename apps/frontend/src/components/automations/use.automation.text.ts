'use client';

import { useCallback } from 'react';
import { automationText } from '@gitroom/helpers/utils/automation.texts';
import { useT } from '@gitroom/react/translation/get.transation.service.client';

// a reason or an error the server sent in English, in the user's language.
// What a platform wrote itself stays as it is
export const useAutomationText = () => {
  const t = useT();
  return useCallback(
    (english: string) => {
      const known = automationText(english);
      return known ? t(known.key, english) : english;
    },
    [t]
  );
};
