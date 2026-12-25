'use client';

import { FC, ReactNode, useState } from 'react';
import { I18nextProvider } from 'react-i18next';
import i18next from '@gitroom/react/translation/i18next';

// The server renders with the language of the request cookie, the one the
// browser reads, so both produce the same text. The server singleton has no
// language of its own: it gets a copy that shares the loaded resources
export const RequestLanguage: FC<{
  language: string;
  children: ReactNode;
}> = ({ language, children }) => {
  const [instance] = useState(() =>
    typeof window === 'undefined'
      ? i18next.cloneInstance({ lng: language, initAsync: false })
      : i18next
  );
  return <I18nextProvider i18n={instance}>{children}</I18nextProvider>;
};
