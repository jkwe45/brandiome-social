'use client';

import { FC, useCallback, useState } from 'react';
import useSWR from 'swr';
import { useDebounce } from 'use-debounce';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useT } from '@gitroom/react/translation/get.transation.service.client';

// The superadmin finds a user and views the app as them
export const FindUserModal: FC = () => {
  const fetch = useFetch();
  const t = useT();
  const [input, setInput] = useState('');
  const [name] = useDebounce(input.trim(), 300);

  const load = useCallback(async () => {
    const response = await fetch(
      `/user/impersonate?name=${encodeURIComponent(name)}`
    );
    return response.json();
  }, [name]);
  const { data } = useSWR(name ? `/impersonate-${name}` : null, load, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    revalidateIfStale: false,
  });

  const viewAs = useCallback(
    (id: string) => async () => {
      await fetch('/user/impersonate', {
        method: 'POST',
        body: JSON.stringify({ id }),
      });
      window.location.href = '/launches';
    },
    []
  );

  return (
    <div className="flex flex-col gap-[12px] w-[560px] max-w-full">
      <input
        type="search"
        autoFocus
        autoComplete="off"
        value={input}
        onChange={(e) => setInput(e.target.value)}
        placeholder={t('admin_find_user', 'Name, email or user ID')}
        className="h-[44px] w-full rounded-[12px] border border-newTableBorder bg-newBgColorInner px-[14px] text-[14px] text-textColor"
      />
      {!!name && Array.isArray(data) && !data.length && (
        <div className="text-[13px] text-textItemBlur">
          {t('admin_no_users', 'Nobody found')}
        </div>
      )}
      <div className="flex flex-col max-h-[50vh] overflow-y-auto">
        {!!name &&
          Array.isArray(data) &&
          data.map((row: any) => (
            <button
              key={row.id}
              type="button"
              onClick={viewAs(row.id)}
              className="text-start rounded-[12px] px-[12px] py-[8px] hover:bg-boxFocused"
            >
              <div className="text-[14px] font-[600] break-all">
                {row.user?.name || row.user?.email}
              </div>
              <div className="text-[12px] text-textItemBlur break-all">
                {[
                  row.user?.email,
                  row.organization?.name,
                  row.role,
                  row.organization?.subscription?.subscriptionTier || 'FREE',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
            </button>
          ))}
      </div>
    </div>
  );
};
