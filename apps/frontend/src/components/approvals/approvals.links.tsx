'use client';

import { FC, useCallback, useRef, useState } from 'react';
import clsx from 'clsx';
import { Button } from '@gitroom/react/form/button';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { deleteDialog } from '@gitroom/react/helpers/delete.dialog';
import { stripHtmlValidation } from '@gitroom/helpers/utils/strip.html.validation';
import { LoadingComponent } from '@gitroom/frontend/components/layout/loading';
import { ApprovalBadge } from '@gitroom/frontend/components/approvals/approval.badge';
import { ApprovalLinkBox } from '@gitroom/frontend/components/approvals/approval.link.box';
import {
  approvalDate,
  ApprovalPostSummary,
} from '@gitroom/frontend/components/approvals/approval.post.summary';
import { isUnpublished } from '@gitroom/frontend/components/approvals/approval.utils';
import {
  ApprovalLink,
  useApprovalLinks,
} from '@gitroom/frontend/components/approvals/use.approvals';

const textButton =
  'text-[13px] text-red-700 hover:underline disabled:opacity-50';

const LinkCard: FC<{ link: ApprovalLink; reload: () => void }> = ({
  link,
  reload,
}) => {
  const t = useT();
  const fetch = useFetch();
  const toaster = useToaster();
  const [working, setWorking] = useState(false);
  const busy = useRef(false);

  const act = useCallback(
    async (question: string, confirm: string, path: string, method: string) => {
      if (busy.current) {
        return;
      }
      busy.current = true;
      try {
        if (
          !(await deleteDialog(
            question,
            confirm,
            undefined,
            t('cancel', 'Cancel'),
            true
          ))
        ) {
          return;
        }
        setWorking(true);
        const response = await fetch(path, { method });
        if (!response.ok) {
          throw new Error(String(response.status));
        }
        reload();
      } catch (err) {
        toaster.show(
          t('approval_action_failed', 'Something went wrong, try again'),
          'warning'
        );
      } finally {
        busy.current = false;
        setWorking(false);
      }
    },
    [reload, toaster, t]
  );

  const revoke = () =>
    act(
      t(
        'approval_revoke_confirm',
        'The link will stop working. The posts will still need approval, and the decisions stay.'
      ),
      t('approval_revoke', 'Revoke link'),
      `/approvals/links/${link.id}/revoke`,
      'POST'
    );

  const cancel = (postId: string) =>
    act(
      t(
        'approval_cancel_confirm',
        'This post will no longer need approval and will be published on schedule.'
      ),
      t('approval_cancel', 'Cancel approval'),
      `/approvals/posts/${postId}`,
      'DELETE'
    );

  return (
    <li className="flex flex-col gap-[12px] rounded-[12px] border border-newTableBorder p-[12px]">
      <div className="flex items-center gap-[8px] flex-wrap">
        <h3 className="text-[16px] font-[600] break-words min-w-0">
          {link.name || t('approval_link_unnamed', 'Untitled link')}
        </h3>
        <span className="text-[12px] text-textItemBlur">
          {approvalDate(link.createdAt)}
        </span>
        {!!link.revokedAt && (
          <span className="text-[11px] rounded-[6px] px-[6px] leading-[18px] bg-btnSimple">
            {t('approval_revoked', 'Revoked')}
          </span>
        )}
        {!link.revokedAt && (
          <button
            type="button"
            className={clsx(textButton, 'ms-auto')}
            disabled={working}
            onClick={revoke}
          >
            {t('approval_revoke', 'Revoke link')}
          </button>
        )}
      </div>
      {!link.revokedAt && <ApprovalLinkBox url={link.url} />}
      <ul className="flex flex-col divide-y divide-newTableBorder">
        {link.posts.map((post) => (
          <li key={post.postId} className="flex flex-col gap-[6px] py-[10px]">
            <div className="flex items-start gap-[12px] mobile:flex-col mobile:gap-[6px]">
              <ApprovalPostSummary
                integration={post.integration}
                publishDate={post.publishDate}
                state={post.state}
                text={
                  stripHtmlValidation(
                    'none',
                    post.content,
                    false,
                    true,
                    false
                  ) || t('no_content', 'no content')
                }
              />
              {post.approval ? (
                <ApprovalBadge
                  status={post.approval.status}
                  className="shrink-0"
                />
              ) : (
                <span className="shrink-0 text-[12px] text-textItemBlur">
                  {t('approval_not_required', 'Approval cancelled')}
                </span>
              )}
            </div>
            {!!post.approval?.decidedByName && !!post.approval.decidedAt && (
              <div className="text-[12px] text-textItemBlur">
                {post.approval.decidedByName} ·{' '}
                {approvalDate(post.approval.decidedAt)}
              </div>
            )}
            {!!post.approval?.comment && (
              <div className="border-s-[3px] border-btnPrimary ps-[8px] text-[13px] whitespace-pre-wrap break-words">
                {post.approval.comment}
              </div>
            )}
            {!!post.approval && isUnpublished(post.state) && (
              <button
                type="button"
                className={clsx(textButton, 'self-start')}
                disabled={working}
                onClick={() => cancel(post.postId)}
              >
                {t('approval_cancel', 'Cancel approval')}
              </button>
            )}
          </li>
        ))}
      </ul>
    </li>
  );
};

export const ApprovalLinks: FC = () => {
  const t = useT();
  const { data, error, mutate } = useApprovalLinks();
  const reload = useCallback(() => {
    mutate();
  }, [mutate]);

  if (error && !data) {
    return (
      <div role="alert" className="flex flex-col items-start gap-[8px]">
        <div className="text-[14px] text-red-700">
          {t('approval_could_not_load', 'Could not load, try again')}
        </div>
        <Button secondary={true} onClick={reload}>
          {t('approval_retry', 'Try again')}
        </Button>
      </div>
    );
  }
  if (!data) {
    return <LoadingComponent width={40} height={40} />;
  }
  if (!data.length) {
    return (
      <div className="text-[14px] text-textItemBlur py-[24px] text-center">
        {t(
          'approval_no_links',
          'No links yet. Choose posts on the «Posts» tab to create one.'
        )}
      </div>
    );
  }
  return (
    <ul className="flex flex-col gap-[12px]">
      {data.map((link) => (
        <LinkCard key={link.id} link={link} reload={reload} />
      ))}
    </ul>
  );
};
