'use client';

import { FC, useRef, useState } from 'react';
import { Button } from '@gitroom/react/form/button';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import {
  accessRequest,
  initialAccess,
} from '@gitroom/frontend/components/client-access/access.utils';
import { useClients } from '@gitroom/frontend/components/client-access/use.clients';
import { ClientPicker } from '@gitroom/frontend/components/client-access/client.picker';
import type { TeamMember } from '@gitroom/frontend/components/client-access/member.access';

export const AccessDialog: FC<{
  member: TeamMember;
  close: () => void;
  onSaved: () => Promise<unknown>;
}> = ({ member, close, onSaved }) => {
  const t = useT();
  const fetch = useFetch();
  const toaster = useToaster();
  const { data: clients, mutate: reloadClients } = useClients();
  const [access, setAccess] = useState(() => initialAccess(member));
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);

  const save = async () => {
    if (busy.current) {
      return;
    }
    busy.current = true;
    setSaving(true);
    setFailed(false);
    try {
      const response = await fetch(`/settings/team/${member.user.id}/clients`, {
        method: 'PUT',
        body: JSON.stringify(accessRequest(access, clients)),
      });
      if (!response.ok) {
        throw new Error(String(response.status));
      }
      toaster.show(t('client_access_saved', 'Access saved'));
      close();
      await onSaved();
    } catch (err) {
      setFailed(true);
      // the list may be what changed
      await reloadClients();
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  // limited without a list to choose from could only save "sees nothing" blindly
  const unknown = access.limited && !clients;

  return (
    <div className="flex flex-col gap-[16px] min-w-[360px] mobile:min-w-0">
      <div className="text-[14px] text-textItemBlur break-all">
        {member.user.email}
      </div>
      <ClientPicker access={access} onChange={setAccess} />
      <div aria-live="polite" className="empty:hidden text-[14px] text-red-700">
        {failed &&
          t(
            'client_access_could_not_save',
            'Could not save the access, try again'
          )}
      </div>
      <div className="flex gap-[8px] mobile:flex-col">
        <Button
          className="whitespace-nowrap"
          loading={saving}
          disabled={saving || unknown}
          onClick={save}
        >
          {t('save', 'Save')}
        </Button>
        <Button secondary={true} className="whitespace-nowrap" onClick={close}>
          {t('cancel', 'Cancel')}
        </Button>
      </div>
    </div>
  );
};
