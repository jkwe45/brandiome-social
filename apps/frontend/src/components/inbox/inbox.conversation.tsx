'use client';

import { FC, useCallback, useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import dayjs from 'dayjs';
import ImageWithFallback from '@gitroom/react/helpers/image.with.fallback';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { Button } from '@gitroom/react/form/button';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { makeId } from '@gitroom/nestjs-libraries/services/make.is';
import { LoadingComponent } from '@gitroom/frontend/components/layout/loading';
import { useUser } from '@gitroom/frontend/components/layout/user.context';
import { InboxLeadLabel } from '@gitroom/frontend/components/inbox/inbox.lead.label';
import {
  InboxChannel,
  InboxComment,
  useInboxConversation,
  useInboxSettings,
} from '@gitroom/frontend/components/inbox/use.inbox';

// comments are untrusted: rendered as text nodes only, never as HTML
const Comment: FC<{
  comment: InboxComment;
  target: boolean;
  choose?: () => void;
}> = ({ comment, target, choose }) => {
  const t = useT();
  return (
    <li
      data-target={target || undefined}
      className={clsx(
        'flex gap-[10px] p-[10px] rounded-[8px] border',
        target ? 'border-newTextColor/40' : 'border-newTableBorder',
        comment.isOwn && 'ms-[32px] bg-boxHover'
      )}
    >
      <ImageWithFallback
        fallbackSrc="/no-picture.jpg"
        src={comment.authorPicture || '/no-picture.jpg'}
        className="w-[32px] h-[32px] rounded-full shrink-0"
        width={32}
        height={32}
      />
      <div className="flex-1 min-w-0 flex flex-col gap-[4px]">
        <div className="flex flex-wrap gap-x-[8px] text-[12px] text-textItemBlur">
          <span className="font-[600] text-newTextColor">
            {comment.authorName}
          </span>
          <span>
            {dayjs(comment.publishedAt).format(
              t('inbox_date_time_format', 'MMM D, HH:mm')
            )}
          </span>
          {comment.lead && <InboxLeadLabel />}
        </div>
        <div className="text-[14px] whitespace-pre-wrap break-words">
          {comment.text ||
            t('inbox_no_text', '(no text, open the post to see it)')}
        </div>
        {!!choose && !target && (
          <button
            type="button"
            onClick={choose}
            className="self-start text-[12px] text-textItemBlur hover:text-newTextColor underline"
          >
            {t('inbox_reply', 'Reply')}
          </button>
        )}
      </div>
    </li>
  );
};

const ReplyBox: FC<{
  target: InboxComment;
  maxLength?: number;
  blocked: string;
  sent: () => void;
}> = ({ target, maxLength, blocked, sent }) => {
  const fetch = useFetch();
  const toaster = useToaster();
  const t = useT();
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [drafting, setDrafting] = useState(false);
  // the suggestion in the box: only an empty or untouched box is replaced
  const lastDraft = useRef('');
  const user = useUser();
  const { data: settings } = useInboxSettings();
  const canDraft = !!settings?.aiDrafts && !!user?.tier?.ai;
  // state updates come too late for a second click, the ref does not
  const busy = useRef(false);
  // stays the same until the server answers, so a repeat is not sent twice
  const requestId = useRef(makeId(16));

  const unknown = target.replyState === 'UNKNOWN';
  const again = unknown || !!target.answeredAt;
  const inFlight = sending || target.replyState === 'SENDING';
  const tooLong = !!maxLength && message.trim().length > maxLength;

  // what the platform or the server said, in the user's language
  const failure = (status: number, body: any): string => {
    const known: Record<string, string> = {
      auth: t(
        'inbox_reconnect_channel',
        'This channel needs to be reconnected'
      ),
      permission: t('inbox_error_permission', String(body?.message)),
      quota: t('inbox_error_quota', String(body?.message)),
      rejected: t('inbox_reply_rejected', 'The platform refused the reply'),
      failed: t('inbox_reply_failed', 'The reply was not sent, try again'),
    };
    if (status === 409) {
      return t(
        'inbox_reply_conflict',
        'This comment is already answered or a reply is being sent, check the conversation'
      );
    }
    if (known[body?.code]) {
      return known[body.code];
    }
    // a gateway answer says nothing about the reply itself
    return status < 500 && typeof body?.message === 'string'
      ? body.message
      : t(
          'inbox_reply_unknown',
          'The reply may or may not have been sent, check the post before sending it again'
        );
  };

  const send = useCallback(async () => {
    if (busy.current || !message.trim()) {
      return;
    }
    busy.current = true;
    setSending(true);
    try {
      const response = await fetch(`/inbox/${target.id}/reply`, {
        method: 'POST',
        body: JSON.stringify({
          message: message.trim(),
          requestId: requestId.current,
          again,
        }),
      });
      requestId.current = makeId(16);
      if (response.ok) {
        setMessage('');
        toaster.show(t('inbox_reply_sent', 'Reply sent'), 'success');
      } else {
        const body = await response.json().catch((): null => null);
        toaster.show(failure(response.status, body), 'warning');
      }
    } catch (err) {
      toaster.show(
        t(
          'inbox_reply_unknown',
          'The reply may or may not have been sent, check the post before sending it again'
        ),
        'warning'
      );
    } finally {
      busy.current = false;
      setSending(false);
      sent();
    }
  }, [message, target.id, again, sent]);

  // fills the box, sending stays the user's own click
  const draft = useCallback(async () => {
    setDrafting(true);
    try {
      const response = await fetch(`/inbox/${target.id}/draft`, {
        method: 'POST',
      });
      if (!response.ok) {
        throw new Error(String(response.status));
      }
      const { draft: text } = await response.json();
      const replaced = lastDraft.current;
      lastDraft.current = text;
      // what was typed meanwhile stays
      setMessage((current) =>
        !current.trim() || current === replaced ? text : current
      );
    } catch (err: any) {
      toaster.show(
        err?.message === '429'
          ? t('inbox_draft_limit', 'Too many drafts, try again later')
          : t('inbox_draft_failed', 'Could not write a draft, try again'),
        'warning'
      );
    } finally {
      setDrafting(false);
    }
  }, [target.id]);

  if (blocked) {
    return <div className="shrink-0 text-[14px] text-red-600">{blocked}</div>;
  }

  return (
    <div className="shrink-0 flex flex-col gap-[8px]">
      <div className="text-[12px] text-textItemBlur">
        {t('inbox_replying_to', 'Replying to {{name}}', {
          name: target.authorName,
          interpolation: { escapeValue: false },
        })}
      </div>
      {unknown && (
        <div role="alert" className="text-[13px] text-amber-700">
          {t(
            'inbox_reply_unknown',
            'The reply may or may not have been sent, check the post before sending it again'
          )}
        </div>
      )}
      {!unknown && !!target.answeredAt && (
        <div className="text-[13px] text-textItemBlur">
          {t('inbox_already_answered', 'This comment is already answered')}
        </div>
      )}
      <textarea
        value={message}
        onChange={(event) => setMessage(event.target.value)}
        rows={3}
        maxLength={maxLength}
        disabled={inFlight}
        aria-label={t('inbox_your_reply', 'Your reply')}
        placeholder={t('inbox_your_reply', 'Your reply')}
        className="w-full rounded-[8px] border border-newTableBorder focus:border-btnPrimary bg-newBgColorInner px-[12px] py-[10px] text-[14px] outline-none resize-y min-h-[84px]"
      />
      <div className="flex items-center gap-[12px]">
        {canDraft && (
          <button
            type="button"
            onClick={draft}
            disabled={
              drafting ||
              inFlight ||
              (!!message.trim() && message !== lastDraft.current)
            }
            className="h-[32px] px-[12px] rounded-[8px] border border-newTableBorder text-[13px] hover:bg-boxHover disabled:opacity-50 disabled:cursor-default"
          >
            {drafting
              ? t('inbox_drafting', 'Writing…')
              : t('inbox_draft_reply', 'Draft reply')}
          </button>
        )}
        <div
          className={clsx(
            'flex-1 text-[12px]',
            tooLong ? 'text-red-600' : 'text-textItemBlur'
          )}
        >
          {!!maxLength && `${message.length} / ${maxLength}`}
        </div>
        <Button
          onClick={send}
          loading={inFlight}
          disabled={inFlight || tooLong || !message.trim()}
          className="rounded-[8px]"
        >
          {again
            ? t('inbox_send_again', 'Send another reply')
            : t('inbox_send_reply', 'Send reply')}
        </Button>
      </div>
    </div>
  );
};

export const InboxConversation: FC<{
  id: string;
  channels: InboxChannel[];
  refreshInterval: number;
  blockedReason: (channel: InboxChannel) => string;
  changed: () => void;
}> = ({ id, channels, refreshInterval, blockedReason, changed }) => {
  const fetch = useFetch();
  const t = useT();
  const { data, error, mutate } = useInboxConversation(id, refreshInterval);
  const [targetId, setTargetId] = useState(id);
  const unread = !!data?.thread.some((c) => !c.readAt && !c.isOwn);

  // a long thread opens at the chosen comment, not at its first one
  const threadRef = useRef<HTMLUListElement>(null);
  const loaded = !!data;
  useEffect(() => {
    const thread = threadRef.current;
    const chosen = thread?.querySelector<HTMLElement>('[data-target]');
    if (thread && chosen) {
      thread.scrollTop = chosen.offsetTop;
    }
  }, [loaded]);

  useEffect(() => {
    if (!unread) {
      return;
    }
    fetch(`/inbox/${id}/read`, { method: 'POST' }).then(() => {
      mutate();
      changed();
    });
  }, [id, unread]);

  const sent = useCallback(() => {
    mutate();
    changed();
  }, [mutate, changed]);

  if (error) {
    return (
      <div className="text-[14px] text-red-600">
        {t('inbox_could_not_load', 'Could not load, try again')}
      </div>
    );
  }
  if (!data) {
    return <LoadingComponent width={40} height={40} />;
  }

  const channel = channels.find((c) => c.id === data.item.integrationId);
  const target = data.thread.find((c) => c.id === targetId) || data.item;
  const postUrl = data.item.postUrl;

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-[12px]">
      <div className="shrink-0 flex flex-col gap-[4px]">
        <div className="text-[16px] font-[600] break-words">
          {data.item.postTitle || t('inbox_post', 'Post')}
        </div>
        {!!postUrl?.startsWith('https://') && (
          <a
            href={postUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="self-start text-[13px] underline text-textItemBlur hover:text-newTextColor"
          >
            {t('inbox_open_original', 'Open the original post')}
          </a>
        )}
      </div>
      <ul
        ref={threadRef}
        data-testid="inbox-thread"
        className="relative flex-1 min-h-0 overflow-y-auto flex flex-col gap-[8px]"
      >
        {data.thread.map((comment) => (
          <Comment
            key={comment.id}
            comment={comment}
            target={comment.id === target.id}
            choose={
              !comment.isOwn && comment.canReply
                ? () => setTargetId(comment.id)
                : undefined
            }
          />
        ))}
      </ul>
      {target.canReply && !target.isOwn && !!channel && (
        <ReplyBox
          key={target.id}
          target={target}
          maxLength={channel.replyMaxLength}
          blocked={blockedReason(channel)}
          sent={sent}
        />
      )}
    </div>
  );
};
