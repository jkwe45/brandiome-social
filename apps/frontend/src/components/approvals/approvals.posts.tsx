'use client';

import { FC, useCallback, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@gitroom/react/form/button';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { stripHtmlValidation } from '@gitroom/helpers/utils/strip.html.validation';
import { LoadingComponent } from '@gitroom/frontend/components/layout/loading';
import { ApprovalBadge } from '@gitroom/frontend/components/approvals/approval.badge';
import { ApprovalLinkBox } from '@gitroom/frontend/components/approvals/approval.link.box';
import { ApprovalPostSummary } from '@gitroom/frontend/components/approvals/approval.post.summary';
import { useApprovalsAllowed } from '@gitroom/frontend/components/approvals/approval.calendar';
import {
  MAX_LINK_POSTS,
  toggleSelected,
} from '@gitroom/frontend/components/approvals/approval.utils';
import {
  useApprovalCandidates,
  useApprovalCustomers,
} from '@gitroom/frontend/components/approvals/use.approvals';
import { useLimited } from '@gitroom/frontend/components/client-access/use.limited';

const control =
  'h-[40px] min-w-0 px-[12px] rounded-[12px] border border-newTableBorder bg-newBgColorInner text-[14px] outline-none focus:border-btnPrimary';

const CandidateList: FC<{
  customer: string;
  created: () => void;
}> = ({ customer, created }) => {
  const t = useT();
  const fetch = useFetch();
  const toaster = useToaster();
  const { data, error, mutate } = useApprovalCandidates(customer);
  const [selected, setSelected] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [creating, setCreating] = useState(false);
  const busy = useRef(false);

  const create = useCallback(async () => {
    if (busy.current || !selected.length) {
      return;
    }
    busy.current = true;
    setCreating(true);
    try {
      const response = await fetch('/approvals/links', {
        method: 'POST',
        body: JSON.stringify({
          postIds: selected,
          ...(name.trim() ? { name: name.trim() } : {}),
        }),
      });
      if (!response.ok) {
        throw new Error(String(response.status));
      }
      setUrl((await response.json()).url);
      setSelected([]);
      setName('');
      mutate();
      created();
    } catch (err) {
      toaster.show(
        t('approval_create_failed', 'Could not create the link, try again'),
        'warning'
      );
    } finally {
      busy.current = false;
      setCreating(false);
    }
  }, [selected, name, mutate, created, toaster, t]);

  if (error) {
    return (
      <div role="alert" className="flex flex-col items-start gap-[8px]">
        <div className="text-[14px] text-red-700">
          {t('approval_could_not_load', 'Could not load, try again')}
        </div>
        <Button secondary={true} onClick={() => mutate()}>
          {t('approval_retry', 'Try again')}
        </Button>
      </div>
    );
  }
  if (!data) {
    return <LoadingComponent width={40} height={40} />;
  }

  return (
    <>
      <div aria-live="polite">
        {!!url && (
          <div className="flex flex-col gap-[8px] rounded-[12px] border border-btnPrimary p-[12px]">
            <div className="text-[14px] font-[600]">
              {t('approval_link_ready', 'Approval link created')}
            </div>
            <ApprovalLinkBox url={url} />
          </div>
        )}
      </div>
      {!data.length ? (
        <div className="text-[14px] text-textItemBlur py-[24px] text-center">
          {t(
            'approval_no_posts',
            'No scheduled posts or drafts yet. Add a post in the calendar first.'
          )}
        </div>
      ) : (
        <>
          <ul className="flex flex-col divide-y divide-newTableBorder rounded-[12px] border border-newTableBorder">
            {data.map((post) => (
              <li key={post.id}>
                <label className="flex items-start gap-[12px] p-[12px] cursor-pointer hover:bg-boxHover">
                  <input
                    type="checkbox"
                    className="mt-[8px] w-[18px] h-[18px] shrink-0 accent-[#3a36f0]"
                    checked={selected.includes(post.id)}
                    disabled={
                      !selected.includes(post.id) &&
                      selected.length >= MAX_LINK_POSTS
                    }
                    onChange={() =>
                      setSelected((current) => toggleSelected(current, post.id))
                    }
                  />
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
                  <ApprovalBadge
                    status={post.approval?.status}
                    className="shrink-0"
                  />
                </label>
              </li>
            ))}
          </ul>
          <div className="sticky bottom-0 bg-newBgColorInner py-[12px] flex items-end gap-[12px] mobile:flex-col mobile:items-stretch border-t border-newTableBorder">
            <label className="flex-1 flex flex-col gap-[6px] text-[13px]">
              {t('approval_link_name', 'Link name (optional)')}
              <input
                className={control}
                value={name}
                maxLength={80}
                placeholder={t(
                  'approval_link_name_placeholder',
                  'For example: March posts'
                )}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <div
              className="text-[13px] text-textItemBlur mobile:text-center"
              aria-live="polite"
            >
              {t('approval_selected', '{{count}} posts selected', {
                count: selected.length,
              })}
            </div>
            <Button
              onClick={create}
              loading={creating}
              disabled={!selected.length}
            >
              {t('approval_create_link', 'Create approval link')}
            </Button>
          </div>
        </>
      )}
    </>
  );
};

export const ApprovalPosts: FC<{ created: () => void }> = ({ created }) => {
  const t = useT();
  const router = useRouter();
  const allowed = useApprovalsAllowed();
  const limited = useLimited();
  const { data: customers } = useApprovalCustomers();
  const [customer, setCustomer] = useState('');

  // the plan has no approvals, creating a link would only fail
  if (!allowed) {
    return (
      <div className="flex flex-1 flex-col gap-[15px] items-center justify-center text-center py-[40px]">
        <div className="text-[24px]">
          {t('approval_needs_a_plan', 'Approvals are part of the paid plans')}
        </div>
        {!limited && (
          <Button onClick={() => router.push('/billing')}>
            {t('upgrade', 'Upgrade')}
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-[12px]">
      {!!customers?.length && (
        <label className="flex flex-col gap-[6px] text-[13px] max-w-[320px] mobile:max-w-none">
          {t('approval_customer', 'Customer')}
          <select
            className={control}
            value={customer}
            onChange={(event) => setCustomer(event.target.value)}
          >
            <option value="">
              {t('approval_all_customers', 'All customers')}
            </option>
            {customers.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {/* another customer is another list: nothing stays ticked unseen */}
      <CandidateList key={customer} customer={customer} created={created} />
    </div>
  );
};
