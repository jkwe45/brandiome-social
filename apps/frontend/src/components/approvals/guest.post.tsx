'use client';

import { FC, useCallback, useRef, useState } from 'react';
import { Button } from '@gitroom/react/form/button';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { sanitizePostContent } from '@gitroom/helpers/utils/sanitize.post.content';
import { hasExtension } from '@gitroom/helpers/utils/has.extension';
import { VideoOrImage } from '@gitroom/react/helpers/video.or.image';
import { PlatformIcon } from '@gitroom/frontend/components/ui/platform.icon.component';
import { ApprovalBadge } from '@gitroom/frontend/components/approvals/approval.badge';
import {
  ApprovalDecision,
  ApprovalInfo,
  DecisionProblem,
  decisionProblem,
  formatVisitorDate,
  isUnpublished,
  MAX_COMMENT,
  MAX_NAME,
  validateDecision,
} from '@gitroom/frontend/components/approvals/approval.utils';

export interface GuestPostData {
  id: string;
  version: string;
  publishDate: string;
  overdue: boolean;
  state: string;
  decidable: boolean;
  integration: {
    name: string;
    picture?: string;
    providerIdentifier: string;
  };
  items: {
    id: string;
    content: string;
    image?: { path: string; alt?: string }[];
  }[];
  approval: ApprovalInfo;
}

const field =
  'w-full rounded-[12px] border border-newTableBorder bg-newBgColorInner px-[12px] text-[16px] outline-none focus:border-btnPrimary';

const Media: FC<{ image: GuestPostData['items'][number]['image'] }> = ({
  image,
}) => {
  if (!image?.length) {
    return null;
  }
  return (
    <div
      className={
        image.length > 1 ? 'grid grid-cols-2 gap-[8px]' : 'flex flex-col'
      }
    >
      {image.map((media, index) => (
        <div
          key={`${media.path}${index}`}
          className="rounded-[10px] max-h-[500px] overflow-hidden"
        >
          {/* the client has to watch a video, also inline on a phone */}
          {hasExtension(media.path, 'mp4') ? (
            <video
              src={`${media.path}#t=0.1`}
              controls
              playsInline
              preload="metadata"
              className="w-full max-h-[500px]"
            />
          ) : (
            <VideoOrImage isContain={true} src={media.path} autoplay={false} />
          )}
        </div>
      ))}
    </div>
  );
};

export const GuestPost: FC<{
  token: string;
  post: GuestPostData;
  language: string;
  name: string;
  saveName: (name: string) => void;
  decided: (postId: string, approval: ApprovalInfo) => void;
  reload: () => Promise<unknown>;
  gone: () => void;
}> = (props) => {
  const { token, post, language, name, saveName, decided, reload, gone } =
    props;
  const t = useT();
  const fetch = useFetch();
  const [draftName, setDraftName] = useState('');
  const [comment, setComment] = useState('');
  // what the open form is for
  const [form, setForm] = useState<ApprovalDecision | null>(null);
  const [changing, setChanging] = useState(false);
  const [sending, setSending] = useState<ApprovalDecision | null>(null);
  const [invalid, setInvalid] = useState<'name' | 'comment' | null>(null);
  const [problem, setProblem] = useState<DecisionProblem | 'saved' | null>(
    null
  );
  const busy = useRef(false);
  const status = post.approval?.status || 'PENDING';
  const hasDecision = status === 'APPROVED' || status === 'CHANGES';
  const reviewer = name || draftName;

  const send = useCallback(
    async (decision: ApprovalDecision) => {
      if (busy.current) {
        return;
      }
      const missing = validateDecision(decision, reviewer, comment);
      if (missing) {
        setForm(decision);
        // the empty field is only an error once the form is on screen
        setInvalid(form === decision ? missing : null);
        return;
      }
      busy.current = true;
      setSending(decision);
      setInvalid(null);
      setProblem(null);
      try {
        const response = await fetch(
          `/public/approvals/${encodeURIComponent(
            token
          )}/posts/${encodeURIComponent(post.id)}/decision`,
          {
            method: 'POST',
            body: JSON.stringify({
              decision,
              displayName: reviewer.trim(),
              version: post.version,
              ...(decision === 'CHANGES' ? { comment: comment.trim() } : {}),
            }),
          }
        );
        if (!response.ok) {
          const reason = decisionProblem(response.status);
          if (reason === 'gone') {
            gone();
            return;
          }
          setProblem(reason);
          if (reason === 'changed' || reason === 'closed') {
            setForm(null);
            setChanging(false);
            await reload();
          }
          return;
        }
        const approval = await response.json();
        saveName(reviewer);
        setDraftName('');
        setComment('');
        setForm(null);
        setChanging(false);
        setProblem('saved');
        decided(post.id, approval);
      } catch (err) {
        setProblem('failed');
      } finally {
        busy.current = false;
        setSending(null);
      }
    },
    [reviewer, comment, form, token, post, saveName, decided, reload, gone]
  );

  const problems: Record<DecisionProblem | 'saved', string> = {
    saved: t('approval_guest_saved', 'Your decision is saved. Thank you!'),
    changed: t(
      'approval_guest_changed',
      'The post was changed while you were reading. Here is the new version, please check it again.'
    ),
    closed: t(
      'approval_guest_closed',
      'This post can no longer be changed or has already been published.'
    ),
    busy: t(
      'approval_guest_busy',
      'Too many requests. Wait a minute and try again.'
    ),
    failed: t(
      'approval_guest_failed',
      'Could not send. Check the connection and try again.'
    ),
    gone: t('approval_guest_gone', 'This link no longer works'),
  };

  return (
    <article className="bg-newBgColorInner border border-newTableBorder rounded-[12px] p-[16px] flex flex-col gap-[12px] min-w-0">
      <header className="flex items-center gap-[12px]">
        <div className="relative w-[42px] h-[42px] shrink-0">
          <img
            src={post.integration.picture || '/no-picture.jpg'}
            alt=""
            className="w-full h-full rounded-full"
          />
          <PlatformIcon
            identifier={post.integration.providerIdentifier}
            size={20}
            className="absolute -end-[5px] -bottom-[5px]"
            iconClassName="w-[20px] h-[20px] rounded-full bg-newBgColor"
            markClassName="bg-newBgColorInner"
          />
        </div>
        <div className="flex flex-col min-w-0">
          <h2 className="text-[15px] font-[600] break-words">
            {post.integration.name}
          </h2>
          <div className="text-[13px] text-textItemBlur">
            {formatVisitorDate(post.publishDate, language)}
          </div>
        </div>
      </header>
      {post.overdue && isUnpublished(post.state) && (
        <div className="rounded-[10px] border border-amber-700 p-[10px] text-[13px]">
          {t(
            'approval_guest_overdue',
            'The planned time has passed. The team will choose a new time.'
          )}
        </div>
      )}
      {post.items.map((item) => (
        <div key={item.id} className="flex flex-col gap-[10px] min-w-0">
          <div
            className="text-[14px] leading-[22px] whitespace-pre-wrap break-words preview"
            dangerouslySetInnerHTML={{
              __html: sanitizePostContent(item.content),
            }}
          />
          <Media image={item.image} />
        </div>
      ))}
      <div className="flex flex-col gap-[10px] border-t border-newTableBorder pt-[12px]">
        <div className="flex flex-col items-start gap-[6px]">
          <ApprovalBadge status={status} />
          {hasDecision && !!post.approval.decidedByName && (
            <div className="text-[13px] text-textItemBlur">
              {post.approval.decidedByName}
              {!!post.approval.decidedAt &&
                ` · ${formatVisitorDate(post.approval.decidedAt, language)}`}
            </div>
          )}
          {status === 'CHANGES' && !!post.approval.comment && (
            <div className="border-s-[3px] border-btnPrimary ps-[8px] text-[13px] whitespace-pre-wrap break-words">
              {post.approval.comment}
            </div>
          )}
          {status === 'OUTDATED' && post.decidable && (
            <div className="text-[13px]">
              {t(
                'approval_guest_outdated',
                'The post changed after the last decision. Please check it again.'
              )}
            </div>
          )}
        </div>
        <div aria-live="polite" className="empty:hidden text-[13px]">
          {/* said below when the buttons are gone */}
          {!!problem &&
            !(problem === 'closed' && !post.decidable) &&
            problems[problem]}
        </div>
        {!post.decidable ? (
          <div className="text-[13px] text-textItemBlur">
            {post.state === 'PUBLISHED'
              ? t('approval_guest_published', 'This post is already published.')
              : problems.closed}
          </div>
        ) : hasDecision && !changing ? (
          <button
            type="button"
            className="self-start h-[40px] text-[14px] text-textItemFocused underline"
            onClick={() => {
              setChanging(true);
              setProblem(null);
            }}
          >
            {t('approval_guest_change', 'Change decision')}
          </button>
        ) : (
          <form
            noValidate
            className="flex flex-col gap-[10px]"
            onSubmit={(event) => {
              event.preventDefault();
              if (form) {
                send(form);
              }
            }}
          >
            {!name && !!form && (
              <label className="flex flex-col gap-[6px] text-[13px]">
                {t('approval_guest_name', 'Your name')}
                <input
                  className={`${field} h-[44px]`}
                  value={draftName}
                  maxLength={MAX_NAME}
                  autoComplete="name"
                  autoFocus={true}
                  aria-invalid={invalid === 'name'}
                  onChange={(event) => setDraftName(event.target.value)}
                />
                {invalid === 'name' && (
                  <span role="alert" className="text-red-700">
                    {t('approval_guest_name_required', 'Enter your name')}
                  </span>
                )}
              </label>
            )}
            {form === 'CHANGES' && (
              <label className="flex flex-col gap-[6px] text-[13px]">
                {t('approval_guest_comment', 'What should be changed?')}
                <textarea
                  className={`${field} min-h-[110px] py-[10px]`}
                  value={comment}
                  maxLength={MAX_COMMENT}
                  autoFocus={!!name}
                  aria-invalid={invalid === 'comment'}
                  onChange={(event) => setComment(event.target.value)}
                />
                {invalid === 'comment' && (
                  <span role="alert" className="text-red-700">
                    {t(
                      'approval_guest_comment_required',
                      'Write what should be changed'
                    )}
                  </span>
                )}
              </label>
            )}
            <div className="flex gap-[10px] flex-wrap">
              {form === 'CHANGES' ? (
                <>
                  <Button
                    key="send"
                    type="submit"
                    className="flex-1 !h-[44px] !px-[8px] whitespace-nowrap"
                    loading={sending === 'CHANGES'}
                  >
                    {t('approval_guest_send_changes', 'Send comment')}
                  </Button>
                  <Button
                    key="cancel"
                    secondary={true}
                    className="!h-[44px]"
                    disabled={!!sending}
                    onClick={() => {
                      setForm(null);
                      setInvalid(null);
                    }}
                  >
                    {t('cancel', 'Cancel')}
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    key="approve"
                    className="flex-1 !h-[44px] !px-[8px] whitespace-nowrap"
                    loading={sending === 'APPROVED'}
                    disabled={!!sending}
                    onClick={() => send('APPROVED')}
                  >
                    {t('approval_guest_approve', 'Approve')}
                  </Button>
                  <Button
                    key="changes"
                    secondary={true}
                    className="flex-1 !h-[44px] !px-[8px] whitespace-nowrap"
                    disabled={!!sending}
                    onClick={() => {
                      setForm('CHANGES');
                      setInvalid(null);
                      setProblem(null);
                    }}
                  >
                    {t('approval_guest_request_changes', 'Request changes')}
                  </Button>
                </>
              )}
            </div>
          </form>
        )}
      </div>
    </article>
  );
};
