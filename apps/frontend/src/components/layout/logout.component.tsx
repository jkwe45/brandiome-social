'use client';

import React, { FC, useCallback } from 'react';
import { deleteDialog } from '@gitroom/react/helpers/delete.dialog';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useVariables } from '@gitroom/react/helpers/variable.context';
import { setCookie } from '@gitroom/frontend/components/layout/layout.context';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { otherSiteAnswers } from '@gitroom/frontend/components/auth/other.site.login';
import { BRAND_NAME } from '@gitroom/helpers/utils/brand';
import {
  browserStorage,
  clearDrafts,
} from '@gitroom/frontend/components/inbox/inbox.drafts';
import { useUser } from '@gitroom/frontend/components/layout/user.context';
export const LogoutComponent: FC<{ isShort?: boolean }> = ({ isShort }) => {
  const fetch = useFetch();
  const { isSecured, otherSiteUrl } = useVariables();
  const t = useT();
  const user = useUser();

  const logout = useCallback(async () => {
    if (
      await deleteDialog(
        t(
          'are_you_sure_you_want_to_logout',
          'Are you sure you want to logout?'
        ),
        t('yes_logout', 'Yes logout')
      )
    ) {
      if (!isSecured) {
        setCookie('auth', '', -10);
      } else {
        await fetch('/user/logout', {
          method: 'POST',
        });
      }
      // unsent replies do not stay in the browser
      if (user?.id) {
        clearDrafts(browserStorage, user.id);
      }
      // the session of the second address ends too, then back to this site
      window.location.href =
        otherSiteUrl && (await otherSiteAnswers(otherSiteUrl))
          ? `${otherSiteUrl}/auth/logout?from=site`
          : '/';
    }
  }, [user?.id]);
  return (
    <>
      <div className="cursor-pointer" onClick={logout}>
        {isShort ? (
          'Logout'
        ) : (
          <span className="text-red-600">
            {t('logout_from', 'Logout from')}
            {` ${BRAND_NAME}`}
          </span>
        )}
      </div>
    </>
  );
};
