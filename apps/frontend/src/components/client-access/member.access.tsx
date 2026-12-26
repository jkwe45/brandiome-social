'use client';

import { FC } from 'react';
import clsx from 'clsx';
import { Button } from '@gitroom/react/form/button';
import { useModals } from '@gitroom/frontend/components/layout/new-modal';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import {
  AccessMember,
  accessSummary,
} from '@gitroom/frontend/components/client-access/access.utils';
import { AccessDialog } from '@gitroom/frontend/components/client-access/access.dialog';

export type TeamMember = AccessMember & {
  user: { id: string; email: string };
};

// the line under a team member: what they can access
export const MemberAccess: FC<{
  member: TeamMember;
  onSaved: () => Promise<unknown>;
}> = ({ member, onSaved }) => {
  const t = useT();
  const modals = useModals();
  const summary = accessSummary(member);
  const title = t('client_access_set_up', 'Set up access');

  const open = () =>
    modals.openModal({
      title,
      withCloseButton: true,
      children: (close) => (
        <AccessDialog member={member} close={close} onSaved={onSaved} />
      ),
    });

  return (
    <div className="flex items-center gap-[8px] mobile:flex-col mobile:items-start">
      <div
        className={clsx(
          'flex-1 min-w-0 break-words text-[13px]',
          summary.kind === 'none'
            ? 'rounded-[8px] px-[10px] py-[6px] bg-amber-100 text-amber-800'
            : 'text-textItemBlur'
        )}
      >
        {summary.kind === 'full' && t('client_access_full', 'Full access')}
        {summary.kind === 'all' &&
          t('client_access_all_clients', 'All clients')}
        {summary.kind === 'clients' &&
          t('client_access_client_names', 'Clients: {{names}}', {
            names: summary.names.join(', '),
            interpolation: { escapeValue: false },
          })}
        {summary.kind === 'none' &&
          t(
            'client_access_sees_nothing',
            'Limited to chosen clients, but none is chosen: sees nothing'
          )}
      </div>
      {summary.kind !== 'full' && (
        <Button
          secondary={true}
          className="shrink-0 whitespace-nowrap !h-[32px] !px-[12px] text-[13px]"
          onClick={open}
          aria-label={`${title}: ${member.user.email}`}
        >
          {title}
        </Button>
      )}
    </div>
  );
};
