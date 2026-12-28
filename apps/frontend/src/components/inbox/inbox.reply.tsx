'use client';

import { FC, useCallback, useEffect, useRef, useState } from 'react';
import { aiErrorText } from '@gitroom/frontend/components/ai/ai.assistant.logic';
import clsx from 'clsx';
import i18next from 'i18next';
import EmojiPicker, { EmojiStyle, Theme } from 'emoji-picker-react';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { Button } from '@gitroom/react/form/button';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { makeId } from '@gitroom/nestjs-libraries/services/make.is';
import { useUser } from '@gitroom/frontend/components/layout/user.context';
import {
  InboxComment,
  useInboxSettings,
} from '@gitroom/frontend/components/inbox/use.inbox';
import { chooseReply } from '@gitroom/frontend/components/inbox/inbox.utils';
import {
  Draft,
  Drafts,
  ReplyOption,
} from '@gitroom/frontend/components/inbox/inbox.drafts';

export const ReplyBox: FC<{
  target: InboxComment;
  drafts: Drafts;
  maxLength?: number;
  blocked: string;
  focus: boolean;
  sent: (ok: boolean) => void;
}> = ({ target, drafts, maxLength, blocked, focus, sent }) => {
  const fetch = useFetch();
  const toaster = useToaster();
  const t = useT();
  const user = useUser();
  const { data: settings } = useInboxSettings();
  const canDraft = !!settings?.aiDrafts && !!user?.tier?.ai;
  const save = () => drafts.save(target.id);
  const stored = () => {
    const draft = drafts.current.get(target.id) || {
      message: '',
      picked: '',
      own: [],
      options: [],
      requestId: makeId(16),
      sending: false,
    };
    drafts.current.set(target.id, draft);
    return draft;
  };
  const [message, setText] = useState(() => stored().message);
  const [sending, setSending] = useState(() => stored().sending);
  const [drafting, setDrafting] = useState(() => !!stored().drafting);
  const [options, setOptions] = useState(() => stored().options);
  const [own, setOwn] = useState(() => stored().own);
  const [picker, setPicker] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);

  const setMessage = useCallback(
    (next: string | ((current: string) => string)) =>
      setText((current) => {
        const value = typeof next === 'function' ? next(current) : next;
        stored().message = value;
        save();
        return value;
      }),
    []
  );

  // only a box the user opened takes the focus: it would scroll the page
  useEffect(() => {
    if (focus) {
      input.current?.focus({ preventScroll: true });
    }
    // a box opened again while options are on their way
    stored().drafting?.then(() => {
      setOptions(stored().options);
      setDrafting(false);
    });
  }, []);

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

  const send = async () => {
    const draft = stored();
    // state updates come too late for a second click, the draft does not
    if (draft.sending || inFlight || tooLong || !message.trim()) {
      return;
    }
    draft.sending = true;
    setSending(true);
    let ok = false;
    try {
      const response = await fetch(`/inbox/${target.id}/reply`, {
        method: 'POST',
        body: JSON.stringify({
          message: message.trim(),
          requestId: draft.requestId,
          again,
        }),
      });
      draft.requestId = makeId(16);
      ok = response.ok;
      if (ok) {
        // the options and the kept texts go with the answered comment
        drafts.current.delete(target.id);
        save();
        setText('');
        setOptions([]);
        setOwn([]);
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
      draft.sending = false;
      setSending(false);
      sent(ok);
    }
  };

  const loadOptions = async (draft: Draft) => {
    try {
      const response = await fetch(`/inbox/${target.id}/draft`, {
        method: 'POST',
        body: JSON.stringify({
          interfaceLanguage: i18next.resolvedLanguage || 'en',
        }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body?.code || String(response.status));
      }
      const { drafts: next } = await response.json();
      // a reply sent meanwhile has closed this draft
      if (drafts.current.get(target.id) === draft) {
        draft.options = next;
        save();
        setOptions(next);
      }
    } catch (err: any) {
      toaster.show(
        err?.message?.startsWith('AI_')
          ? t(...aiErrorText(err.message))
          : err?.message === '429'
          ? t('inbox_draft_limit', 'Too many drafts, try again later')
          : t('inbox_draft_failed', 'Could not write a draft, try again'),
        'warning'
      );
    }
  };

  // only offers options, the box changes when one is chosen
  const suggest = () => {
    const draft = stored();
    // state updates come too late for a second click, the draft does not
    if (draft.drafting || inFlight) {
      return;
    }
    setDrafting(true);
    draft.drafting = loadOptions(draft).finally(() => {
      draft.drafting = undefined;
      setDrafting(false);
    });
  };

  // fills the box, sending stays the user's own click
  const choose = (next: string) => {
    const draft = stored();
    Object.assign(draft, chooseReply(draft, next));
    save();
    setText(draft.message);
    setOwn(draft.own);
    input.current?.focus({ preventScroll: true });
  };

  const closeOptions = () => {
    stored().options = [];
    save();
    setOptions([]);
  };

  const option = ({ text, translation }: ReplyOption, label?: string) => (
    <button
      key={`${label || ''}${text}`}
      type="button"
      onClick={() => choose(text)}
      disabled={inFlight}
      aria-pressed={text === message}
      className={clsx(
        'w-full text-start whitespace-pre-wrap break-words rounded-[12px] border px-[12px] py-[8px] text-[14px] hover:bg-boxHover disabled:opacity-50 disabled:cursor-default',
        text === message ? 'border-btnPrimary' : 'border-newTableBorder'
      )}
    >
      {!!label && (
        <span className="block text-[12px] text-textItemBlur">{label}</span>
      )}
      {text}
      {!!translation && (
        <span
          lang={i18next.resolvedLanguage}
          className="block mt-[4px] text-[13px] text-textItemBlur"
        >
          {translation}
        </span>
      )}
    </button>
  );

  // the user's own texts stay reachable after the suggestions are closed
  const showOptions = !!options.length || own.some((text) => text !== message);

  const insert = (emoji: string) => {
    const at = input.current?.selectionStart ?? message.length;
    setMessage(message.slice(0, at) + emoji + message.slice(at));
    setPicker(false);
    input.current?.focus({ preventScroll: true });
  };

  if (blocked) {
    return <div className="text-[13px] text-red-700">{blocked}</div>;
  }

  return (
    <div data-testid="inbox-reply-box" className="flex flex-col gap-[8px]">
      <div className="text-[12px] text-textItemBlur">
        {t('inbox_reply_for', 'Reply to {{name}}', {
          name: target.authorName,
          interpolation: { escapeValue: false },
        })}
      </div>
      {unknown && (
        <div role="alert" className="text-[13px] text-amber-800">
          {t(
            'inbox_reply_unknown',
            'The reply may or may not have been sent, check the post before sending it again'
          )}
        </div>
      )}
      {target.replyState === 'FAILED' && (
        <div role="alert" className="text-[13px] text-red-700">
          {t('inbox_reply_failed', 'The reply was not sent, try again')}
        </div>
      )}
      {!unknown && !!target.answeredAt && (
        <div className="text-[13px] text-textItemBlur">
          {t('inbox_already_answered', 'This comment is already answered')}
        </div>
      )}
      <textarea
        ref={input}
        value={message}
        onChange={(event) => setMessage(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            send();
          }
        }}
        rows={2}
        maxLength={maxLength}
        disabled={inFlight}
        aria-label={t('inbox_your_reply', 'Your reply')}
        placeholder={t('inbox_your_reply', 'Your reply')}
        className="w-full rounded-[12px] border border-newTableBorder focus:border-btnPrimary bg-newBgColorInner px-[12px] py-[10px] text-[14px] outline-none resize-y min-h-[68px]"
      />
      {showOptions && (
        <div
          role="group"
          aria-label={t('inbox_reply_options', 'Reply options')}
          className="flex flex-col gap-[6px]"
        >
          {!!options.length && (
            <div className="flex items-center justify-between text-[12px] text-textItemBlur">
              {t('inbox_reply_options', 'Reply options')}
              <button
                type="button"
                onClick={closeOptions}
                aria-label={t('close', 'Close')}
                title={t('close', 'Close')}
                className="w-[28px] h-[28px] rounded-full hover:bg-boxHover"
              >
                <span aria-hidden>✕</span>
              </button>
            </div>
          )}
          {options.map((suggestion) => option(suggestion))}
          {own.map((text) => option({ text }, t('inbox_my_text', 'My text')))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-[8px]">
        <div className="relative">
          <button
            type="button"
            onClick={() => setPicker(!picker)}
            disabled={inFlight}
            aria-expanded={picker}
            aria-label={t('insert_emoji', 'Insert Emoji')}
            title={t('insert_emoji', 'Insert Emoji')}
            className="w-[36px] h-[36px] rounded-full border border-newTableBorder hover:bg-boxHover"
          >
            <span aria-hidden>🙂</span>
          </button>
          {picker && (
            <>
              <div
                className="fixed inset-0 z-[499]"
                onClick={() => setPicker(false)}
              />
              {/* fixed: the scrolling column would cut a picker inside it */}
              <div className="fixed z-[500] bottom-[16px] inset-x-[8px] mx-auto max-w-[350px]">
                <EmojiPicker
                  height={360}
                  width="100%"
                  theme={Theme.LIGHT}
                  // the system's own emoji: no images from a CDN
                  emojiStyle={EmojiStyle.NATIVE}
                  onEmojiClick={(e) => insert(e.emoji)}
                />
              </div>
            </>
          )}
        </div>
        {canDraft && (
          <button
            type="button"
            onClick={suggest}
            disabled={drafting || inFlight}
            className="h-[36px] px-[14px] inline-flex items-center gap-[6px] rounded-full border border-newTableBorder text-[13px] hover:bg-boxHover disabled:opacity-50 disabled:cursor-default"
          >
            <svg
              aria-hidden
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="currentColor"
            >
              <path d="M10 3l1.9 5.1L17 10l-5.1 1.9L10 17l-1.9-5.1L3 10l5.1-1.9L10 3zm8 11l1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1 1-2.5z" />
            </svg>
            {drafting
              ? t('inbox_drafting', 'Writing…')
              : options.length
              ? t('inbox_generate_more', 'Other options')
              : t('inbox_generate_reply', 'Generate a reply')}
          </button>
        )}
        <div
          className={clsx(
            'flex-1 text-end text-[12px] font-mono',
            tooLong ? 'text-red-700' : 'text-textItemBlur'
          )}
        >
          {!!maxLength && `${message.length}/${maxLength}`}
        </div>
        <Button
          onClick={send}
          loading={inFlight}
          disabled={inFlight || tooLong || !message.trim()}
          className="!h-[36px] rounded-full"
        >
          {again
            ? t('inbox_send_again', 'Send another reply')
            : t('inbox_send_reply', 'Send reply')}
        </Button>
      </div>
    </div>
  );
};
