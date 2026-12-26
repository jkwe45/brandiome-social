'use client';

import { FC, useCallback, useRef, useState } from 'react';
import { Button } from '@gitroom/react/form/button';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { deleteDialog } from '@gitroom/react/helpers/delete.dialog';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { approvalDate } from '@gitroom/frontend/components/approvals/approval.post.summary';
import {
  actionFailed,
  Failure,
  outcomeNote,
  postPath,
  reasonText,
  retryProblem,
} from '@gitroom/frontend/components/channel-health/channel.health.utils';
import { ChannelIcon } from '@gitroom/frontend/components/channel-health/channel.icon';

const useRetry = (failureId: string, reload: () => Promise<unknown>) => {
  const t = useT();
  const fetch = useFetch();
  const toaster = useToaster();
  const busy = useRef(false);
  const [working, setWorking] = useState(false);
  const [done, setDone] = useState(false);
  const [problem, setProblem] = useState('');

  const retry = useCallback(async () => {
    if (busy.current) {
      return;
    }
    busy.current = true;
    try {
      const confirmed = await deleteDialog(
        t(
          'health_retry_confirm',
          'The post will be sent to the channel again, with the same text and media.'
        ),
        t('health_retry', 'Retry'),
        undefined,
        t('cancel', 'Cancel')
      );
      if (!confirmed) {
        return;
      }
      setWorking(true);
      setProblem('');
      const response = await fetch(
        `/channel-health/failures/${encodeURIComponent(failureId)}/retry`,
        { method: 'POST' }
      );
      if (response.ok) {
        setDone(true);
        toaster.show(
          t('health_retry_started', 'The post is queued again'),
          'success'
        );
      } else {
        const { text, detail } = retryProblem(
          response.status,
          await response.json().catch(() => null)
        );
        const message = [t(text.key, text.fallback), detail]
          .filter(Boolean)
          .join(' ');
        setProblem(message);
        toaster.show(message, 'warning');
      }
      await reload();
    } catch (err) {
      const message = t(actionFailed.key, actionFailed.fallback);
      setProblem(message);
      toaster.show(message, 'warning');
    } finally {
      busy.current = false;
      setWorking(false);
    }
  }, [failureId, reload, toaster, t]);

  return { retry, working, done, problem };
};

const FailureCard: FC<{ failure: Failure; reload: () => Promise<unknown> }> = ({
  failure,
  reload,
}) => {
  const t = useT();
  const { retry, working, done, problem } = useRetry(failure.id, reload);
  const reason = reasonText(failure.reason);
  const note = outcomeNote(failure.outcome);

  return (
    <li className="flex flex-col gap-[8px] p-[12px]">
      <div className="flex items-start gap-[12px]">
        <ChannelIcon
          picture={failure.integration.picture}
          providerIdentifier={failure.integration.providerIdentifier}
        />
        <div className="flex flex-col min-w-0">
          <div className="text-[12px] text-textItemBlur break-words">
            {failure.integration.name} ·{' '}
            {t('health_planned_for', 'planned for {{date}}', {
              date: approvalDate(failure.publishDate),
              interpolation: { escapeValue: false },
            })}
          </div>
          <div className="text-[14px] break-words line-clamp-2">
            {failure.content || t('no_content', 'no content')}
          </div>
        </div>
      </div>
      <div className="text-[14px] font-[500]">
        {t(reason.key, reason.fallback)}
      </div>
      {!!failure.detail && (
        <div className="text-[13px] text-textItemBlur break-words">
          {failure.detail}
        </div>
      )}
      {!!note && (
        <div className="text-[13px] rounded-[8px] px-[10px] py-[6px] bg-amber-100 text-amber-900">
          <span aria-hidden="true">⚠ </span>
          {t(note.key, note.fallback)}
        </div>
      )}
      <div role="status" className="text-[13px] text-red-700 empty:hidden">
        {problem}
      </div>
      <div className="flex items-center gap-[12px] mobile:flex-col mobile:items-stretch">
        {failure.canRetry && !done && (
          <Button
            className="whitespace-nowrap"
            loading={working}
            onClick={retry}
          >
            {t('health_retry', 'Retry')}
          </Button>
        )}
        <a
          href={postPath(failure.postId)}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[14px] text-btnPrimary underline whitespace-nowrap mobile:text-center mobile:py-[8px]"
        >
          {t('health_open_post', 'Open the post')}
        </a>
      </div>
    </li>
  );
};

export const FailureList: FC<{
  failures: Failure[];
  reload: () => Promise<unknown>;
}> = ({ failures, reload }) => {
  const t = useT();
  if (!failures.length) {
    return (
      <div className="text-[14px] text-textItemBlur py-[12px]">
        {t('health_no_failures', 'No failed posts in the last 30 days.')}
      </div>
    );
  }
  return (
    <ul className="flex flex-col divide-y divide-newTableBorder rounded-[12px] border border-newTableBorder">
      {failures.map((failure) => (
        <FailureCard key={failure.id} failure={failure} reload={reload} />
      ))}
    </ul>
  );
};
