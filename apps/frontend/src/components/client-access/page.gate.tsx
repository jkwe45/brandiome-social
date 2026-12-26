'use client';

import { FC, ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { isPageDenied } from '@gitroom/frontend/components/client-access/access.utils';
import { useLimited } from '@gitroom/frontend/components/client-access/use.limited';
import { SectionClosed } from '@gitroom/frontend/components/client-access/access.notice';

// the closed page is not rendered at all, so it asks the server for nothing
export const PageGate: FC<{ children: ReactNode }> = ({ children }) => {
  const limited = useLimited();
  const pathname = usePathname();
  return limited && isPageDenied(pathname) ? (
    <SectionClosed />
  ) : (
    <>{children}</>
  );
};
