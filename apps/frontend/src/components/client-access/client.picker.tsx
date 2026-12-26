'use client';

import { FC, useId, useState } from 'react';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { LoadingComponent } from '@gitroom/frontend/components/layout/loading';
import { HealthLoadError } from '@gitroom/frontend/components/channel-health/health.load.error';
import {
  Access,
  filterClients,
  seesNothing,
  toggleClient,
} from '@gitroom/frontend/components/client-access/access.utils';
import { useClients } from '@gitroom/frontend/components/client-access/use.clients';

const option =
  'flex items-center gap-[10px] min-h-[40px] cursor-pointer text-[14px]';
const control = 'w-[18px] h-[18px] shrink-0 accent-[#3a36f0]';

const ClientList: FC<{
  access: Access;
  onChange: (access: Access) => void;
}> = ({ access, onChange }) => {
  const t = useT();
  const { data, error, mutate } = useClients();
  const [query, setQuery] = useState('');

  if (!data) {
    return error ? (
      <HealthLoadError retry={mutate} />
    ) : (
      <LoadingComponent width={40} height={40} />
    );
  }

  if (!data.length) {
    return (
      <div className="text-[14px]">
        {t(
          'client_access_no_clients_yet',
          'There are no clients yet. To create one, open the calendar, press the menu next to a channel, choose «Move / add to group» and type the name of the client.'
        )}
      </div>
    );
  }

  const found = filterClients(data, query);
  const search = t('client_access_search_clients', 'Search clients');
  return (
    <div className="flex flex-col gap-[8px]">
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        // the invitation form would be sent
        onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
        aria-label={search}
        placeholder={search}
        className="w-full shrink-0 h-[42px] px-[14px] rounded-[8px] bg-newBgColorInner border border-newTableBorder text-[14px] outline-none focus:border-[#3a36f0]"
      />
      <fieldset className="max-h-[220px] overflow-y-auto rounded-[8px] border border-newTableBorder px-[12px]">
        <legend className="sr-only">
          {t('client_access_clients', 'Clients')}
        </legend>
        {found.map((client) => (
          <label key={client.id} className={option}>
            <input
              type="checkbox"
              className={control}
              checked={access.clientIds.includes(client.id)}
              onChange={() =>
                onChange({
                  ...access,
                  clientIds: toggleClient(access.clientIds, client.id),
                })
              }
            />
            <span className="min-w-0 break-words">{client.name}</span>
          </label>
        ))}
        {!found.length && (
          <div className="py-[10px] text-[14px] text-textItemBlur">
            {t('client_access_nothing_found', 'Nothing found')}
          </div>
        )}
      </fieldset>
    </div>
  );
};

// all clients or chosen ones, for the invitation and for a member
export const ClientPicker: FC<{
  access: Access;
  onChange: (access: Access) => void;
}> = ({ access, onChange }) => {
  const t = useT();
  const name = useId();
  const { data } = useClients();
  const modes = [
    { limited: false, label: t('client_access_all_clients', 'All clients') },
    {
      limited: true,
      label: t('client_access_chosen_clients', 'Chosen clients'),
    },
  ];

  return (
    <div className="flex flex-col gap-[8px]">
      <fieldset>
        <legend className="text-[14px] font-[600]">
          {t('client_access_what_can_see', 'What the member can access')}
        </legend>
        {modes.map((mode) => (
          <label key={String(mode.limited)} className={option}>
            <input
              type="radio"
              name={name}
              className={control}
              checked={access.limited === mode.limited}
              onChange={() => onChange({ ...access, limited: mode.limited })}
            />
            <span>{mode.label}</span>
          </label>
        ))}
      </fieldset>
      {access.limited && (
        <>
          <ClientList access={access} onChange={onChange} />
          <div className="text-[12px] text-textItemBlur">
            {t(
              'client_access_hint_no_client',
              'Channels without a client are hidden from a member with chosen clients.'
            )}
          </div>
        </>
      )}
      <div aria-live="polite" className="empty:hidden text-[14px]">
        {!!data && seesNothing(access, data) && (
          <div className="rounded-[8px] px-[12px] py-[8px] bg-amber-100 text-amber-800">
            {t(
              'client_access_nothing_chosen',
              'No client is chosen: the member will not see any channel.'
            )}
          </div>
        )}
        {access.limited && !!data?.length && !seesNothing(access, data) && (
          <div className="text-[12px] text-textItemBlur">
            {t('client_access_selected_count', 'Chosen: {{count}}', {
              count: access.clientIds.filter((id) =>
                data.some((client) => client.id === id)
              ).length,
            })}
          </div>
        )}
      </div>
    </div>
  );
};
