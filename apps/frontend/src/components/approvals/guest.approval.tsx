'use client';

import { FC, useCallback, useEffect, useState } from 'react';
import useSWR from 'swr';
import { useTranslation } from 'react-i18next';
import { Button } from '@gitroom/react/form/button';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { LoadingComponent } from '@gitroom/frontend/components/layout/loading';
import {
  GuestPost,
  GuestPostData,
} from '@gitroom/frontend/components/approvals/guest.post';
import {
  ApprovalInfo,
  readName,
  writeName,
} from '@gitroom/frontend/components/approvals/approval.utils';

interface GuestData {
  name: string | null;
  posts: GuestPostData[];
}

const useGuestApproval = (token: string) => {
  const fetch = useFetch();
  const load = useCallback(async (path: string) => {
    const response = await fetch(path);
    if (!response.ok) {
      throw new Error(String(response.status));
    }
    return response.json();
  }, []);
  return useSWR<GuestData>(
    `/public/approvals/${encodeURIComponent(token)}`,
    load,
    // the text must not change under the reader's eyes: a newer version is
    // loaded when a decision is refused, and said so
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      shouldRetryOnError: false,
    }
  );
};

export const GuestApproval: FC<{ token: string }> = ({ token }) => {
  const t = useT();
  const { i18n } = useTranslation();
  const { data, error, mutate, isValidating } = useGuestApproval(token);
  const [name, setName] = useState('');
  const [revoked, setRevoked] = useState(false);

  useEffect(() => {
    setName(readName());
  }, []);

  const saveName = useCallback((value: string) => {
    writeName(value);
    setName(value.trim());
  }, []);
  const decided = useCallback(
    (postId: string, approval: ApprovalInfo) => {
      mutate(
        (current) =>
          current && {
            ...current,
            posts: current.posts.map((post) =>
              post.id === postId ? { ...post, approval } : post
            ),
          },
        { revalidate: false }
      );
    },
    [mutate]
  );
  const gone = useCallback(() => setRevoked(true), []);

  if (revoked || error?.message === '404') {
    return (
      <div role="alert" className="py-[60px] text-center text-[18px]">
        {t('approval_guest_gone', 'This link no longer works')}
      </div>
    );
  }
  if (!data) {
    return error ? (
      <div
        role="alert"
        className="py-[60px] flex flex-col items-center gap-[12px] text-center"
      >
        <div>
          {t(
            'approval_guest_load_failed',
            'Could not load the posts. Check the connection and try again.'
          )}
        </div>
        <Button loading={isValidating} onClick={() => mutate()}>
          {t('approval_retry', 'Try again')}
        </Button>
      </div>
    ) : (
      <LoadingComponent width={40} height={40} />
    );
  }

  return (
    <div className="flex flex-col gap-[12px]">
      <div className="flex flex-col gap-[4px]">
        <h1 className="text-[20px] font-[600] break-words">
          {data.name || t('approval_guest_title', 'Posts for your approval')}
        </h1>
        {!!name && (
          <div className="text-[13px] text-textItemBlur break-words">
            {t('approval_guest_signed_as', 'Your name: {{name}}', {
              name,
              interpolation: { escapeValue: false },
            })}{' '}
            <button
              type="button"
              className="underline text-textItemFocused"
              onClick={() => setName('')}
            >
              {t('approval_guest_rename', 'Change')}
            </button>
          </div>
        )}
      </div>
      {!data.posts.length && (
        <div className="py-[40px] text-center text-textItemBlur">
          {t('approval_guest_empty', 'There are no posts to check')}
        </div>
      )}
      {data.posts.map((post) => (
        <GuestPost
          key={post.id}
          token={token}
          post={post}
          language={i18n.resolvedLanguage || i18n.language || 'en'}
          name={name}
          saveName={saveName}
          decided={decided}
          reload={() => mutate()}
          gone={gone}
        />
      ))}
    </div>
  );
};
