'use client';

import { FC, useState } from 'react';
import { useDebounce } from 'use-debounce';
import { useUser } from '@gitroom/frontend/components/layout/user.context';
import { LoadingComponent } from '@gitroom/frontend/components/layout/loading';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { pricing } from '@gitroom/nestjs-libraries/database/prisma/subscriptions/pricing';
import { inputClass, panelClass, useAdminData } from './access.fields';
import {
  AccessRow,
  describeAccess,
  OrganizationAccess,
} from './organization.access';
import { FreePlanPanel } from './free.plan.panel';
import { InvitesPanel } from './invites.panel';

interface Organizations {
  total: number;
  pageSize: number;
  organizations: {
    id: string;
    name: string;
    ownerEmail: string;
    plan: string;
    channels: number;
    channelLimit: number;
    postsThisMonth: number;
    access: AccessRow[];
  }[];
}

const OrganizationList: FC = () => {
  const t = useT();
  const [input, setInput] = useState('');
  const [search] = useDebounce(input, 400);
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState('');
  const { data, error, mutate } = useAdminData<Organizations>(
    `/admin/access/organizations?${new URLSearchParams({
      search,
      page: String(page),
    })}`
  );
  const pages = data ? Math.ceil(data.total / data.pageSize) : 0;

  return (
    <div className={panelClass}>
      <div className="text-[16px] font-[600]">
        {t('access_organizations', 'Organizations')}
      </div>
      <input
        type="search"
        value={input}
        maxLength={100}
        onChange={(e) => {
          setInput(e.target.value);
          setPage(0);
        }}
        placeholder={t('access_search', 'Search by name or email')}
        className={inputClass}
      />
      {error ? (
        <div className="text-red-600">
          {t('access_load_failed', 'Could not load the list')}
        </div>
      ) : !data ? (
        <LoadingComponent />
      ) : (
        data.organizations.map((org) => (
          <div
            key={org.id}
            className="flex flex-col gap-[6px] border-t border-newTableBorder pt-[10px] min-w-0"
          >
            <div className="flex flex-wrap items-center gap-x-[16px] gap-y-[4px] text-[13px]">
              <div className="flex-1 min-w-[180px] break-all">
                <div className="font-[600] text-[14px]">{org.name}</div>
                <div className="opacity-70">{org.ownerEmail}</div>
              </div>
              <div>{pricing[org.plan]?.name}</div>
              <div>
                {t('usage_channels', 'Channels')}: {org.channels} /{' '}
                {org.channelLimit}
              </div>
              <div>
                {t('usage_posts', 'Posts this month')}: {org.postsThisMonth}
              </div>
              <button
                type="button"
                className="underline cursor-pointer"
                onClick={() => setOpen(open === org.id ? '' : org.id)}
              >
                {open === org.id
                  ? t('close', 'Close')
                  : t('access_manage', 'Manage access')}
              </button>
            </div>
            {org.access.map((row) => (
              <div key={row.id} className="text-[13px] text-textItemBlur">
                {describeAccess(row, t)}
              </div>
            ))}
            {open === org.id && (
              <OrganizationAccess
                organizationId={org.id}
                onChange={() => mutate()}
              />
            )}
          </div>
        ))
      )}
      {pages > 1 && (
        <div className="flex items-center gap-[12px] text-[13px]">
          <button
            type="button"
            className="underline cursor-pointer disabled:opacity-40"
            disabled={page === 0}
            onClick={() => setPage(page - 1)}
          >
            {t('previous', 'Previous')}
          </button>
          <span>
            {page + 1} / {pages}
          </span>
          <button
            type="button"
            className="underline cursor-pointer disabled:opacity-40"
            disabled={page + 1 >= pages}
            onClick={() => setPage(page + 1)}
          >
            {t('next', 'Next')}
          </button>
        </div>
      )}
    </div>
  );
};

export const AdminAccessComponent: FC = () => {
  const user = useUser();
  const t = useT();
  const [version, setVersion] = useState(0);
  const refresh = () => setVersion((value) => value + 1);

  // the server checks every request, this only hides an empty page
  if (!user?.isSuperAdmin) {
    return (
      <div className="text-textColor p-[20px]">
        {t('access_denied', 'You do not have access to this page.')}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-[16px] text-textColor min-w-0">
      <div className="text-[20px] font-[600]">
        {t('view_access', 'Access & Limits')}
      </div>
      <OrganizationList key={version} />
      <InvitesPanel />
      <FreePlanPanel onChange={refresh} />
    </div>
  );
};
