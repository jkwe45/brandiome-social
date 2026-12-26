'use client';

import { FC, ReactNode, useEffect, useState } from 'react';
import Link from 'next/link';
import dayjs from 'dayjs';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { useVariables } from '@gitroom/react/helpers/variable.context';
import { appHome } from '@gitroom/helpers/subdomain/site';
import { Button } from '@gitroom/react/form/button';
import { LoadingComponent } from '@gitroom/frontend/components/layout/loading';
import { BRAND_NAME } from '@gitroom/helpers/utils/brand';

interface Invite {
  channels: number;
  postsPerMonth: number | null;
  aiImages: number;
  xPosts: number;
  teamMembers: boolean;
  accessExpiresAt: string | null;
}

const Card: FC<{ children: ReactNode }> = ({ children }) => (
  <div className="min-h-screen flex items-center justify-center p-[16px] text-newTextColor">
    <div className="w-full max-w-[420px] flex flex-col gap-[16px] rounded-[12px] border border-newTableBorder bg-newBgColorInner p-[24px] break-words">
      {children}
    </div>
  </div>
);

export const InviteComponent: FC<{ logged: boolean }> = ({ logged }) => {
  const { isGeneral } = useVariables();
  const fetch = useFetch();
  const t = useT();
  const [invite, setInvite] = useState<Invite | null>();
  const [error, setError] = useState('');
  const [accepting, setAccepting] = useState(false);

  useEffect(() => {
    // the token is after the #, it leaves the address bar once it is kept
    const token = window.location.hash.slice(1);
    const request = token
      ? fetch('/access-invite/open', {
          method: 'POST',
          body: JSON.stringify({ token }),
        })
      : fetch('/access-invite/pending');

    request
      .then(async (response) => {
        setInvite(response.ok ? (await response.json()).invite : null);
        window.history.replaceState(null, '', window.location.pathname);
      })
      .catch(() => setInvite(null));
  }, []);

  const accept = async () => {
    setAccepting(true);
    setError('');
    const response = await fetch('/user/access-invite/accept', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    if (response.ok) {
      window.location.href = '/billing';
      return;
    }
    setAccepting(false);
    setError(
      response.status === 403
        ? t(
            'invite_ask_admin',
            'Only an admin of your organization can accept this invitation.'
          )
        : t('invite_not_valid', 'This invitation is not valid any more.')
    );
  };

  if (invite === undefined) {
    return <LoadingComponent />;
  }

  if (!invite) {
    return (
      <Card>
        <div>
          {t('invite_not_valid', 'This invitation is not valid any more.')}
        </div>
        <Link className="underline" href={appHome(isGeneral)}>
          {t('invite_go_home', 'Go to the app')}
        </Link>
      </Card>
    );
  }

  const unlimited = t('billing_unlimited', 'Unlimited');
  const rows: [string, ReactNode][] = [
    [t('usage_channels', 'Channels'), invite.channels],
    [
      t('access_posts_per_month', 'Posts a month'),
      invite.postsPerMonth ?? unlimited,
    ],
    [t('access_x_posts', 'X posts a month'), invite.xPosts],
    [t('access_ai_images', 'AI images a month'), invite.aiImages],
    ...(invite.teamMembers
      ? ([
          [
            t('access_team', 'Team members'),
            t('access_included', 'Included'),
          ],
        ] as [string, ReactNode][])
      : []),
  ];

  return (
    <Card>
      <div className="text-[20px] font-[600]">
        {t('invite_title', 'You are invited to {{brand}}', {
          brand: BRAND_NAME,
        })}
      </div>
      <div className="flex flex-col gap-[6px] text-[14px]">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-[12px]">
            <span className="text-textItemBlur">{label}</span>
            <span className="font-[600]">{value}</span>
          </div>
        ))}
      </div>
      {!!invite.accessExpiresAt && (
        <div className="text-[13px] text-textItemBlur">
          {t('invite_access_until', 'Free access until {{date}}', {
            date: dayjs(invite.accessExpiresAt).format('D MMM YYYY'),
          })}
        </div>
      )}
      {logged ? (
        <Button onClick={accept} loading={accepting}>
          {t('invite_accept', 'Accept for my organization')}
        </Button>
      ) : (
        <div className="flex flex-col gap-[12px]">
          <Link
            href="/auth"
            className="h-[44px] rounded-[8px] bg-btnPrimary text-white flex items-center justify-center text-[15px] font-[600]"
          >
            {t('invite_register', 'Create an account')}
          </Link>
          <Link href="/auth/login" className="text-center underline">
            {t('invite_login', 'I already have an account')}
          </Link>
        </div>
      )}
      {!!error && <div className="text-red-600 text-[14px]">{error}</div>}
    </Card>
  );
};
