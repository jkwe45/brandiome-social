'use client';

import { useCallback, useState } from 'react';
import clsx from 'clsx';
import { useSWRConfig } from 'swr';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { ApprovalPosts } from '@gitroom/frontend/components/approvals/approvals.posts';
import { ApprovalLinks } from '@gitroom/frontend/components/approvals/approvals.links';

type Tab = 'posts' | 'links';

export const Approvals = () => {
  const t = useT();
  const { mutate } = useSWRConfig();
  const [tab, setTab] = useState<Tab>('posts');
  const created = useCallback(() => {
    mutate('/approvals/links');
  }, [mutate]);
  const tabs: [Tab, string][] = [
    ['posts', t('approval_tab_posts', 'Posts')],
    ['links', t('approval_tab_links', 'Links')],
  ];

  return (
    <div className="bg-newBgColorInner flex-1 min-w-0 flex flex-col gap-[16px] p-[20px] mobile:p-[12px]">
      <div className="text-[13px] text-textItemBlur">
        {t(
          'approval_description',
          'Send posts to a client by link. A post that needs approval is not published without it.'
        )}
      </div>
      <div
        role="group"
        aria-label={t('approvals', 'Approvals')}
        className="self-start mobile:self-stretch flex p-[4px] border border-newTableBorder rounded-[8px] text-[14px] font-[500]"
      >
        {tabs.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={tab === id}
            onClick={() => setTab(id)}
            className={clsx(
              'py-[6px] px-[16px] min-w-[100px] rounded-[6px] mobile:flex-1',
              tab === id
                ? 'text-textItemFocused bg-boxFocused'
                : 'text-textItemBlur'
            )}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'posts' ? (
        <ApprovalPosts created={created} />
      ) : (
        <ApprovalLinks />
      )}
    </div>
  );
};
