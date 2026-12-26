'use client';

import { FC, ReactNode, useEffect, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { useVariables } from '@gitroom/react/helpers/variable.context';
import { LoadingComponent } from '@gitroom/frontend/components/layout/loading';

const ANSWER_MS = 1500;
const LOGIN_PAGES = ['/auth', '/auth/login'];
// a sign-in or an invitation already on its way through this address
const BUSY = ['code', 'state', 'provider', 'org'];

// A browser may be unable to open the second address (blocked, stale DNS).
// Nobody is sent there before it answers
export const otherSiteAnswers = async (url: string) => {
  try {
    await fetch(`${url}/robots.txt`, {
      mode: 'no-cors',
      credentials: 'omit',
      cache: 'no-store',
      signal: AbortSignal.timeout(ANSWER_MS),
    });
    return true;
  } catch {
    return false;
  }
};

// Someone signed in on the second address of the app is signed in here too,
// see SiteLoginController. Everybody else gets the form
export const OtherSiteLogin: FC<{ checked: boolean; children: ReactNode }> = ({
  checked,
  children,
}) => {
  const { otherSiteUrl, backendUrl } = useVariables();
  const path = usePathname();
  const query = useSearchParams();
  const [asking, setAsking] = useState(
    !!otherSiteUrl &&
      !checked &&
      LOGIN_PAGES.includes(path) &&
      !BUSY.some((name) => query.has(name))
  );

  useEffect(() => {
    if (!asking) {
      return;
    }
    let left = false;
    otherSiteAnswers(otherSiteUrl!).then((answers) => {
      if (left) {
        return;
      }
      if (!answers) {
        setAsking(false);
        return;
      }
      const to = path + (query.size ? `?${query}` : '');
      window.location.replace(
        `${backendUrl}/auth/site/start?to=${encodeURIComponent(to)}`
      );
    });
    return () => {
      left = true;
    };
  }, []);

  return asking ? <LoadingComponent /> : <>{children}</>;
};
