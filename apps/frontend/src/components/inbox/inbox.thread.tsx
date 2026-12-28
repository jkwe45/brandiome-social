'use client';

import { FC, ReactNode } from 'react';
import clsx from 'clsx';
import dayjs from 'dayjs';
import { useTranslation } from 'react-i18next';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { dayMonthYearFormat } from '@gitroom/frontend/components/layout/dayjs.locale';
import { InboxLeadLabel } from '@gitroom/frontend/components/inbox/inbox.lead.label';
import {
  CheckIcon,
  HeartIcon,
  InboxAvatar,
  InboxClamp,
  OutIcon,
} from '@gitroom/frontend/components/inbox/inbox.parts';
import { relativeTime } from '@gitroom/frontend/components/inbox/inbox.utils';
import {
  InboxChannelRef,
  InboxComment,
  InboxThread,
} from '@gitroom/frontend/components/inbox/use.inbox';

const NETWORKS: Record<string, string> = {
  threads: 'Threads',
  youtube: 'YouTube',
  instagram: 'Instagram',
  'instagram-standalone': 'Instagram',
};

const action =
  'h-[32px] px-[12px] rounded-full border text-[13px] inline-flex items-center gap-[6px] disabled:opacity-50';
const quiet = 'border-newTableBorder hover:bg-boxHover';

export interface CommentActions {
  reply: (comment: InboxComment) => void;
  resolve: (comment: InboxComment, resolved: boolean) => void;
  like: (comment: InboxComment, liked: boolean) => void;
  busy: (id: string) => boolean;
}

const LikeButton: FC<{
  comment: InboxComment;
  channel: InboxChannelRef;
  actions: CommentActions;
}> = ({ comment, channel, actions }) => {
  const t = useT();
  if (channel.canLike) {
    const liked = !!comment.likedAt;
    const label = liked
      ? t('inbox_unlike', 'Remove the like')
      : t('inbox_like', 'Like');
    return (
      <button
        type="button"
        onClick={() => actions.like(comment, !liked)}
        disabled={actions.busy(comment.id)}
        aria-pressed={liked}
        aria-label={label}
        title={label}
        className={clsx(
          action,
          '!px-[10px]',
          liked ? 'border-btnPrimary bg-boxFocused text-textItemFocused' : quiet
        )}
      >
        <HeartIcon filled={liked} />
      </button>
    );
  }
  if (!comment.commentUrl?.startsWith('https://')) {
    return null;
  }
  // no like through the API: the comment itself is opened there
  const label = t('inbox_like_in', 'Like it in {{network}}', {
    network: NETWORKS[channel.identifier] || channel.identifier,
  });
  return (
    <a
      href={comment.commentUrl}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      title={label}
      className={clsx(action, quiet, '!px-[10px] !gap-[2px]')}
    >
      <HeartIcon />
      <OutIcon />
    </a>
  );
};

const Comment: FC<{
  comment: InboxComment;
  channel: InboxChannelRef;
  now: number;
  target: boolean;
  actions: CommentActions;
  translation?: string;
}> = ({ comment, channel, now, target, actions, translation }) => {
  const t = useT();
  const { i18n } = useTranslation();
  const language = i18n.resolvedLanguage || 'en';
  const muted = !comment.isOwn && !comment.waiting;
  const published = new Date(comment.publishedAt);

  return (
    <div
      data-testid="inbox-comment"
      data-waiting={comment.waiting || undefined}
      className="flex gap-[10px]"
    >
      <InboxAvatar
        name={comment.authorName}
        picture={comment.isOwn ? channel.picture : comment.authorPicture}
        size={comment.isOwn ? 28 : 36}
      />
      <div className="flex-1 min-w-0 flex flex-col gap-[6px]">
        <div className="flex flex-wrap items-center gap-x-[8px] text-[12px] text-textItemBlur">
          <span
            className={clsx(
              'font-[600] text-[13px] [overflow-wrap:anywhere]',
              !muted && 'text-newTextColor'
            )}
          >
            {comment.authorName}
          </span>
          <time
            dateTime={comment.publishedAt}
            title={dayjs(published).format(`${dayMonthYearFormat()}, HH:mm`)}
          >
            {relativeTime(published, now, language)}
          </time>
          {comment.lead && <InboxLeadLabel />}
          {!!comment.answeredAt && (
            <span className="text-green-700">
              {t('inbox_answered', 'Answered')}
            </span>
          )}
          {!!comment.resolvedAt && !comment.answeredAt && (
            <span className="inline-flex items-center gap-[2px]">
              <CheckIcon />
              {t('inbox_done', 'Done')}
            </span>
          )}
        </div>
        {comment.replyState === 'UNKNOWN' && (
          <div className="text-[12px] text-amber-800">
            {t('inbox_reply_state_unknown', 'Not known if the reply was sent')}
          </div>
        )}
        {comment.replyState === 'FAILED' && (
          <div className="text-[12px] text-red-700">
            {t('inbox_reply_state_failed', 'The reply was not sent')}
          </div>
        )}
        {comment.replyState === 'SENDING' && (
          <div className="text-[12px] text-textItemBlur">
            {t('inbox_reply_state_sending', 'The reply is being sent')}
          </div>
        )}
        <InboxClamp
          text={
            comment.text ||
            t('inbox_no_text', '(no text, open the post to see it)')
          }
          lines="line-clamp-4"
          more={t('inbox_more', 'more')}
          className={clsx('text-[14px]', muted && 'text-textItemBlur')}
        />
        {!!translation && (
          <div lang={language}>
            <InboxClamp
              text={translation}
              lines="line-clamp-4"
              more={t('inbox_more', 'more')}
              className="text-[13px] text-textItemBlur"
            />
          </div>
        )}
        {!comment.isOwn && (
          <div className="flex flex-wrap items-center gap-[6px]">
            {comment.canReply && !target && (
              <button
                type="button"
                onClick={() => actions.reply(comment)}
                className={clsx(action, quiet)}
              >
                {t('inbox_reply', 'Reply')}
              </button>
            )}
            {comment.waiting && (
              <button
                type="button"
                onClick={() => actions.resolve(comment, true)}
                disabled={actions.busy(comment.id)}
                title={t('inbox_done_hint', 'Mark as done without a reply')}
                className={clsx(action, quiet)}
              >
                <CheckIcon />
                {t('inbox_done', 'Done')}
              </button>
            )}
            {!!comment.resolvedAt && !comment.answeredAt && (
              <button
                type="button"
                onClick={() => actions.resolve(comment, false)}
                disabled={actions.busy(comment.id)}
                className={clsx(action, quiet)}
              >
                {t('inbox_reopen', 'Undo')}
              </button>
            )}
            <LikeButton comment={comment} channel={channel} actions={actions} />
          </div>
        )}
      </div>
    </div>
  );
};

export const ThreadCard: FC<{
  thread: InboxThread;
  channel: InboxChannelRef;
  now: number;
  targetId?: string;
  actions: CommentActions;
  translations?: Record<string, string>;
  children?: ReactNode;
}> = ({
  thread,
  channel,
  now,
  targetId,
  actions,
  translations,
  children,
}) => {
  const waits = thread.comments.some((c) => c.waiting);
  const [top, ...replies] = thread.comments;
  const one = (comment: InboxComment) => (
    <Comment
      key={comment.id}
      comment={comment}
      channel={channel}
      now={now}
      target={comment.id === targetId}
      actions={actions}
      translation={translations?.[comment.id]}
    />
  );

  return (
    <li
      data-testid="inbox-thread"
      data-open={!!targetId || undefined}
      className={clsx(
        'flex flex-col gap-[12px] p-[14px] rounded-[16px] border',
        targetId
          ? 'border-btnPrimary bg-newBgColorInner'
          : waits
          ? 'border-newTableBorder bg-newBgColorInner'
          : 'border-newTableBorder bg-newBgColor'
      )}
    >
      {one(top)}
      {!!replies.length && (
        <div className="ms-[18px] ps-[18px] border-s-2 border-newTableBorder flex flex-col gap-[12px]">
          {replies.map(one)}
        </div>
      )}
      {children}
    </li>
  );
};
