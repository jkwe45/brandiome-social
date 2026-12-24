'use client';

import { FC, ReactNode, useCallback } from 'react';
import useSWR from 'swr';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { useToaster } from '@gitroom/react/toaster/toaster';

export const inputClass =
  'w-full min-w-0 bg-newBgColorInner h-[38px] border border-newTableBorder rounded-[8px] px-[10px] text-[14px] text-textColor';

export const panelClass =
  'flex flex-col gap-[12px] border border-newTableBorder rounded-[8px] p-[12px] min-w-0';

// form state: numbers as typed, an empty posts field means unlimited
export interface LimitsForm {
  channels: string;
  postsPerMonth: string;
  aiImages: string;
  xPosts: string;
  teamMembers: boolean;
  textAi: boolean;
}

export const emptyLimits: LimitsForm = {
  channels: '5',
  postsPerMonth: '',
  aiImages: '0',
  xPosts: '0',
  teamMembers: false,
  textAi: true,
};

export const toLimits = (form: LimitsForm) => ({
  channels: Number(form.channels || 0),
  postsPerMonth:
    form.postsPerMonth === '' ? null : Number(form.postsPerMonth),
  aiImages: Number(form.aiImages || 0),
  xPosts: Number(form.xPosts || 0),
  teamMembers: form.teamMembers,
});

export const Field: FC<{ label: string; children: ReactNode }> = ({
  label,
  children,
}) => (
  <label className="flex flex-col gap-[6px] min-w-0">
    <span className="text-[12px] opacity-70">{label}</span>
    {children}
  </label>
);

export const LimitsFields: FC<{
  value: LimitsForm;
  onChange: (value: LimitsForm) => void;
  withTextAi?: boolean;
}> = ({ value, onChange, withTextAi }) => {
  const t = useT();
  const numbers = [
    ['channels', t('usage_channels', 'Channels'), 1000],
    [
      'postsPerMonth',
      t('access_posts_empty_unlimited', 'Posts a month (empty = unlimited)'),
      1000000,
    ],
    ['aiImages', t('access_ai_images', 'AI images a month'), 10000],
    ['xPosts', t('access_x_posts', 'X posts a month'), 10000],
  ] as const;
  const flags = [
    ['teamMembers', t('access_team', 'Team members')],
    ...(withTextAi ? [['textAi', t('access_text_ai', 'Text AI')]] : []),
  ] as ['teamMembers' | 'textAi', string][];

  return (
    <>
      <div className="grid grid-cols-4 tablet:grid-cols-2 mobile:!grid-cols-1 gap-[8px]">
        {numbers.map(([key, label, max]) => (
          <Field key={key} label={label}>
            <input
              type="number"
              min={0}
              max={max}
              value={value[key]}
              onChange={(e) => onChange({ ...value, [key]: e.target.value })}
              className={inputClass}
            />
          </Field>
        ))}
      </div>
      <div className="flex flex-wrap gap-[16px]">
        {flags.map(([key, label]) => (
          <label
            key={key}
            className="flex items-center gap-[6px] text-[13px] cursor-pointer"
          >
            <input
              type="checkbox"
              checked={value[key]}
              onChange={(e) => onChange({ ...value, [key]: e.target.checked })}
            />
            {label}
          </label>
        ))}
      </div>
    </>
  );
};

export const useAdminData = <T,>(url: string | null) => {
  const fetch = useFetch();
  const load = useCallback(async (path: string) => {
    const response = await fetch(path);
    if (!response.ok) {
      throw new Error('Failed to load');
    }
    return (await response.json()) as T;
  }, []);
  return useSWR<T>(url, load, { revalidateOnFocus: false });
};

// a change on the server, with its validation message shown when refused
export const useAdminAction = () => {
  const fetch = useFetch();
  const toaster = useToaster();
  const t = useT();

  return useCallback(
    async (url: string, method: 'POST' | 'PUT' | 'DELETE', body?: unknown) => {
      const response = await fetch(url, {
        method,
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        toaster.show(
          Array.isArray(data.message)
            ? data.message.join(', ')
            : data.message || t('access_failed', 'Could not save'),
          'warning'
        );
        return null;
      }
      toaster.show(t('access_saved', 'Saved'), 'success');
      return data;
    },
    []
  );
};
