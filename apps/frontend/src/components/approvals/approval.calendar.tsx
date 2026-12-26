'use client';

import {
  createContext,
  FC,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { useVariables } from '@gitroom/react/helpers/variable.context';
import { useUser } from '@gitroom/frontend/components/layout/user.context';
import { useModals } from '@gitroom/frontend/components/layout/new-modal';
import { useCalendar } from '@gitroom/frontend/components/launches/calendar.context';
import { ApprovalBadge } from '@gitroom/frontend/components/approvals/approval.badge';
import { ApprovalLinkBox } from '@gitroom/frontend/components/approvals/approval.link.box';
import {
  ApprovalInfo,
  approvalIds,
  isUnpublished,
} from '@gitroom/frontend/components/approvals/approval.utils';
import { useApprovalBadgeData } from '@gitroom/frontend/components/approvals/use.approvals';

const ApprovalContext = createContext<{
  approvals: Record<string, ApprovalInfo>;
  reload: () => void;
}>({ approvals: {}, reload: () => undefined });
const NONE: Record<string, ApprovalInfo> = {};

export const useCalendarApprovals = () => useContext(ApprovalContext);

// true when billing is off, or the plan of the organization has approvals
export const useApprovalsAllowed = () => {
  const user = useUser();
  const { billingEnabled } = useVariables();
  return !billingEnabled || !user || !!user.tier?.approvals;
};

// one request for all the posts the calendar shows, whatever its view
export const ApprovalBadgesProvider: FC<{ children: ReactNode }> = ({
  children,
}) => {
  const { posts, listPosts, display } = useCalendar();
  const shown: any[] = display === 'list' ? listPosts : posts;
  const ids = approvalIds(shown);
  const key = ids.join(',');
  const { data, mutate } = useApprovalBadgeData(ids);
  // a moved or edited post can stop being approved
  const revision = shown
    .map((p) => `${p.id}:${p.state}:${p.publishDate}:${p.content}`)
    .join('|');
  const previous = useRef({ key, revision });

  useEffect(() => {
    const before = previous.current;
    previous.current = { key, revision };
    // other ids are loaded by their own key, the same ones are loaded again
    if (before.key === key && before.revision !== revision) {
      mutate();
    }
  }, [key, revision, mutate]);

  const reload = useCallback(() => {
    mutate();
  }, [mutate]);

  const value = useMemo(
    () => ({ approvals: data || NONE, reload }),
    [data, reload]
  );

  return (
    <ApprovalContext.Provider value={value}>
      {children}
    </ApprovalContext.Provider>
  );
};

export const CalendarApprovalBadge: FC<{
  postId: string;
  className?: string;
}> = ({ postId, className }) => {
  const { approvals } = useCalendarApprovals();
  const status = approvals[postId]?.status;
  if (!status) {
    return null;
  }
  return (
    <div className={className}>
      <ApprovalBadge status={status} />
    </div>
  );
};

const SendForApprovalModal: FC<{ url: string }> = ({ url }) => {
  const t = useT();
  return (
    <div className="flex flex-col gap-[12px]">
      <div className="text-[14px] text-textItemBlur">
        {t(
          'approval_link_ready_hint',
          'Send this link to the client. No account is needed to approve.'
        )}
      </div>
      <ApprovalLinkBox url={url} />
    </div>
  );
};

export const SendForApprovalAction: FC<{ postId: string; state: string }> = ({
  postId,
  state,
}) => {
  const t = useT();
  const fetch = useFetch();
  const toaster = useToaster();
  const modals = useModals();
  const allowed = useApprovalsAllowed();
  const { reload } = useCalendarApprovals();
  const [sending, setSending] = useState(false);
  const busy = useRef(false);

  const send = useCallback(async () => {
    if (busy.current) {
      return;
    }
    busy.current = true;
    setSending(true);
    try {
      const response = await fetch('/approvals/links', {
        method: 'POST',
        body: JSON.stringify({ postIds: [postId] }),
      });
      if (!response.ok) {
        throw new Error(String(response.status));
      }
      const { url } = await response.json();
      reload();
      modals.openModal({
        title: t('approval_link_ready', 'Approval link created'),
        withCloseButton: true,
        classNames: { modal: 'w-[100%] max-w-[600px]' },
        children: <SendForApprovalModal url={url} />,
      });
    } catch (err) {
      toaster.show(
        t('approval_create_failed', 'Could not create the link, try again'),
        'warning'
      );
    } finally {
      busy.current = false;
      setSending(false);
    }
  }, [postId, reload, modals, toaster, t]);

  if (!allowed || !isUnpublished(state)) {
    return null;
  }

  const label = t('approval_send', 'Send for approval');
  return (
    <button
      type="button"
      aria-label={label}
      disabled={sending}
      data-tooltip-id="tooltip"
      data-tooltip-content={label}
      onClick={send}
      className="disabled:opacity-50"
    >
      <svg
        aria-hidden
        width="15"
        height="15"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
        <path d="m9 11 3 3L22 4" />
      </svg>
    </button>
  );
};
