'use client';

import { FC } from 'react';
import clsx from 'clsx';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { PlatformIcon } from '@gitroom/frontend/components/ui/platform.icon.component';
import { CheckIcon } from '@gitroom/frontend/components/inbox/inbox.parts';
import { InboxPostCard } from '@gitroom/frontend/components/inbox/use.inbox';

export const PostCard: FC<{
  post: InboxPostCard;
  selected: boolean;
  open: () => void;
}> = ({ post, selected, open }) => {
  const t = useT();
  const done = !post.waiting;

  return (
    <button
      type="button"
      onClick={open}
      aria-current={selected}
      data-testid="inbox-post-card"
      className={clsx(
        'w-full text-start flex flex-col gap-[8px] p-[12px] rounded-[16px] border',
        selected
          ? 'border-btnPrimary bg-boxFocused'
          : 'border-newTableBorder bg-newBgColorInner hover:bg-boxHover'
      )}
    >
      <span className="flex items-center gap-[8px] w-full">
        <PlatformIcon
          identifier={post.channel.identifier}
          size={20}
          iconClassName="rounded-[6px] shrink-0"
        />
        <span className="flex-1 truncate text-[13px] font-[600]">
          {post.channel.name}
        </span>
        {done ? (
          <span
            className="shrink-0 text-textItemBlur"
            title={t('inbox_all_done', 'Nothing left to answer')}
            aria-label={t('inbox_all_done', 'Nothing left to answer')}
            role="img"
          >
            <CheckIcon />
          </span>
        ) : (
          <span
            className="shrink-0 min-w-[22px] h-[22px] px-[6px] rounded-full bg-forth text-white text-[12px] flex items-center justify-center"
            title={t('inbox_waiting_count', '{{count}} waiting for an answer', {
              count: post.waiting,
            })}
          >
            {post.waiting}
          </span>
        )}
      </span>
      <span
        className={clsx(
          'text-[13px] line-clamp-2 break-words [overflow-wrap:anywhere]',
          (done || !post.postTitle) && 'text-textItemBlur'
        )}
      >
        {post.postTitle || t('inbox_post_no_text', 'Post without text')}
      </span>
      <span
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={post.total}
        aria-valuenow={post.handled}
        aria-label={t('inbox_handled', 'Answered or done')}
        className="block w-full h-[4px] rounded-full bg-newTableBorder overflow-hidden"
      >
        <span
          className="block h-full bg-btnPrimary"
          style={{ width: `${(post.handled / (post.total || 1)) * 100}%` }}
        />
      </span>
    </button>
  );
};
