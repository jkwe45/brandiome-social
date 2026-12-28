'use client';

import { FC, useCallback, useEffect, useRef, useState } from 'react';
import dayjs from 'dayjs';
import i18next from 'i18next';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { LoadingComponent } from '@gitroom/frontend/components/layout/loading';
import { PlatformIcon } from '@gitroom/frontend/components/ui/platform.icon.component';
import { dayMonthYearFormat } from '@gitroom/frontend/components/layout/dayjs.locale';
import { InboxClamp } from '@gitroom/frontend/components/inbox/inbox.parts';
import { ReplyBox } from '@gitroom/frontend/components/inbox/inbox.reply';
import {
  CommentActions,
  ThreadCard,
} from '@gitroom/frontend/components/inbox/inbox.thread';
import {
  keepOrder,
  nextWaiting,
  PostKey,
  Target,
} from '@gitroom/frontend/components/inbox/inbox.utils';
import {
  InboxComment,
  InboxThread,
  useInboxPost,
  useInboxSettings,
  useInboxTranslations,
} from '@gitroom/frontend/components/inbox/use.inbox';
import { useUser } from '@gitroom/frontend/components/layout/user.context';
import { Drafts } from '@gitroom/frontend/components/inbox/inbox.drafts';

export const InboxPostView: FC<{
  post: PostKey;
  drafts: Drafts;
  refreshInterval: number;
  // why a reply cannot be sent from this channel, if it cannot
  blocked: string;
  changed: () => void;
}> = ({ post, drafts, refreshInterval, blocked, changed }) => {
  const fetch = useFetch();
  const toaster = useToaster();
  const t = useT();
  const { data, error, mutate } = useInboxPost(post, refreshInterval);
  const user = useUser();
  const { data: settings } = useInboxSettings();
  const { translations, failed, retry } = useInboxTranslations(
    post,
    data,
    !!settings?.aiDrafts && !!user?.tier?.ai
  );
  // undefined: not chosen yet, null: no box is open
  const [box, setBox] = useState<Target | null | undefined>();
  const [focus, setFocus] = useState(false);
  const [busy, setBusy] = useState<string[]>([]);
  const order = useRef<string[]>([]);

  const byId = new Map(data?.threads.map((x) => [x.threadId, x]));
  order.current = keepOrder(order.current, [...byId.keys()]);
  if (data && !order.current.length) {
    order.current = [...byId.keys()];
  }
  const threads = order.current
    .map((id) => byId.get(id))
    .filter((x): x is InboxThread => !!x);

  useEffect(() => {
    if (data && box === undefined) {
      setBox(nextWaiting(data.threads, data.threads[0]?.threadId));
    }
  }, [data, box]);

  const unread = !!data?.threads.some((x) =>
    x.comments.some((c) => !c.isOwn && !c.readAt)
  );
  useEffect(() => {
    if (!unread) {
      return;
    }
    fetch('/inbox/posts/read', {
      method: 'POST',
      body: JSON.stringify(post),
    }).then(() => mutate());
  }, [unread]);

  const refreshed = useCallback(async () => {
    await mutate();
    changed();
  }, [mutate, changed]);

  const act = useCallback(
    async (id: string, action: string, failed: (body: any) => string) => {
      setBusy((ids) => [...ids, id]);
      try {
        const response = await fetch(`/inbox/${id}/${action}`, {
          method: 'POST',
        });
        if (!response.ok) {
          toaster.show(
            failed(await response.json().catch((): null => null)),
            'warning'
          );
          return false;
        }
        await refreshed();
        return true;
      } catch (err) {
        toaster.show(failed(null), 'warning');
        return false;
      } finally {
        setBusy((ids) => ids.filter((x) => x !== id));
      }
    },
    [refreshed]
  );

  if (error) {
    return (
      <div className="p-[20px] text-[14px] text-red-700">
        {t('inbox_could_not_load', 'Could not load, try again')}
      </div>
    );
  }
  if (!data) {
    return <LoadingComponent width={40} height={40} />;
  }

  // the box goes on to the next waiting thread, the page stays where it is
  const moveOn = (comment: InboxComment) => {
    setFocus(false);
    setBox(nextWaiting(threads, comment.threadId, comment.id));
  };

  const actions: CommentActions = {
    reply: (comment) => {
      setFocus(true);
      setBox({ threadId: comment.threadId, commentId: comment.id });
    },
    resolve: async (comment, resolved) => {
      const ok = await act(comment.id, resolved ? 'resolve' : 'unresolve', () =>
        t('inbox_action_failed', 'Could not save, try again')
      );
      if (ok && resolved && (!box || box.commentId === comment.id)) {
        moveOn(comment);
      }
    },
    like: (comment, liked) => {
      act(comment.id, liked ? 'like' : 'unlike', (body) =>
        body?.code === 'permission'
          ? t(
              'inbox_like_permission',
              'The channel needs the permission to like comments, reconnect it and allow it'
            )
          : body?.code === 'auth'
          ? t('inbox_reconnect_channel', 'This channel needs to be reconnected')
          : t('inbox_like_failed', 'Could not change the like, try again')
      );
    },
    busy: (id) => busy.includes(id),
  };

  const now = Date.now();
  const total = t('inbox_comments_count', '{{count}} comments', {
    count: data.total,
  });
  const waiting = data.waiting
    ? t('inbox_waiting_short', '{{count}} unanswered', { count: data.waiting })
    : t('inbox_all_done', 'Nothing left to answer');

  return (
    <div className="w-full max-w-[720px] mx-auto flex flex-col gap-[12px]">
      <div className="flex flex-col gap-[8px] p-[16px] rounded-[16px] border border-newTableBorder bg-newBgColorInner">
        <div className="flex flex-wrap items-center gap-[8px] text-[13px]">
          <PlatformIcon
            identifier={data.channel.identifier}
            size={20}
            iconClassName="rounded-[6px]"
          />
          <span className="font-[600]">{data.channel.name}</span>
          <span className="text-textItemBlur">
            {t('inbox_comments_since', 'Comments since {{date}}', {
              date: dayjs(data.firstAt).format(dayMonthYearFormat()),
              interpolation: { escapeValue: false },
            })}
          </span>
        </div>
        {data.postTitle ? (
          <InboxClamp
            text={data.postTitle}
            lines="line-clamp-3"
            more={t('inbox_show_all', 'Show all')}
            className="text-[15px]"
          />
        ) : (
          <div className="text-[14px] text-textItemBlur">
            {t('inbox_post_no_text', 'Post without text')}
          </div>
        )}
        {!!data.postTitle && !!translations?.post && (
          <div lang={i18next.resolvedLanguage}>
            <InboxClamp
              text={translations.post}
              lines="line-clamp-3"
              more={t('inbox_show_all', 'Show all')}
              className="text-[13px] text-textItemBlur"
            />
          </div>
        )}
        {failed && (
          <div className="text-[13px] text-textItemBlur">
            {t('inbox_translate_failed', 'Could not translate')}{' '}
            <button
              type="button"
              onClick={retry}
              className="text-textItemFocused hover:underline"
            >
              {t('inbox_translate_retry', 'Try again')}
            </button>
          </div>
        )}
        {!!data.postUrl?.startsWith('https://') && (
          <a
            href={data.postUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="self-start text-[13px] text-textItemFocused hover:underline"
          >
            {t('inbox_open_original', 'Open the original post')}
          </a>
        )}
      </div>
      <div
        className="text-[13px] text-textItemBlur"
        data-testid="inbox-summary"
      >
        {total} · {waiting}
      </div>
      <ul className="flex flex-col gap-[12px]">
        {threads.map((thread) => {
          const target =
            box?.threadId === thread.threadId
              ? thread.comments.find((c) => c.id === box.commentId)
              : undefined;
          return (
            <ThreadCard
              key={thread.threadId}
              thread={thread}
              channel={data.channel}
              now={now}
              targetId={target?.id}
              actions={actions}
              translations={translations?.items}
            >
              {!!target && target.canReply && !target.isOwn && (
                <ReplyBox
                  key={target.id}
                  target={target}
                  drafts={drafts}
                  maxLength={data.channel.replyMaxLength}
                  blocked={blocked}
                  focus={focus}
                  sent={async (ok) => {
                    await refreshed();
                    if (ok) {
                      moveOn(target);
                    }
                  }}
                />
              )}
            </ThreadCard>
          );
        })}
      </ul>
      {data.truncated && (
        <div className="text-[13px] text-textItemBlur text-center">
          {t(
            'inbox_truncated',
            'Only the newest comments are shown, see the rest on the post'
          )}
        </div>
      )}
    </div>
  );
};
