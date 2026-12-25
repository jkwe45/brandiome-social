'use client';

import { FC, useState } from 'react';
import dayjs from 'dayjs';
import { Button } from '@gitroom/react/form/button';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { pricing } from '@gitroom/nestjs-libraries/database/prisma/subscriptions/pricing';
import { deleteDialog } from '@gitroom/react/helpers/delete.dialog';
import {
  emptyLimits,
  Field,
  inputClass,
  LimitsFields,
  toLimits,
  useAdminAction,
  useAdminData,
} from './access.fields';

export interface AccessRow {
  id: string;
  type: 'GRANT' | 'PLAN';
  plan: string | null;
  channels: number;
  postsPerMonth: number | null;
  expiresAt: string | null;
  revokedAt: string | null;
  note: string | null;
  createdAt: string;
}

const day = (value: string) => dayjs(value).format('D MMM YYYY');
const endOfDay = (value: string) =>
  value ? dayjs(value).endOf('day').toISOString() : null;

export const describeAccess = (
  row: AccessRow,
  t: ReturnType<typeof useT>
) => {
  const what =
    row.type === 'PLAN'
      ? t('access_plan_assigned', 'Paid plan {{plan}}', {
          plan: pricing[row.plan!]?.name || row.plan,
        })
      : t('access_free_grant', 'Free grant: {{count}} channels', {
          count: row.channels,
        });
  return row.expiresAt
    ? `${what}, ${t('access_until', 'until {{date}}', {
        date: day(row.expiresAt),
      })}`
    : what;
};

export const OrganizationAccess: FC<{
  organizationId: string;
  onChange: () => void;
}> = ({ organizationId, onChange }) => {
  const t = useT();
  const action = useAdminAction();
  const url = `/admin/access/organizations/${organizationId}`;
  const { data, mutate } = useAdminData<{ history: AccessRow[] }>(url);
  const [type, setType] = useState<'GRANT' | 'PLAN'>('GRANT');
  const [plan, setPlan] = useState('STANDARD');
  const [limits, setLimits] = useState(emptyLimits);
  const [expires, setExpires] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const done = async () => {
    await mutate();
    onChange();
  };

  const save = async () => {
    setSaving(true);
    const saved = await action(url, 'POST', {
      type,
      ...(type === 'PLAN'
        ? { plan }
        : { ...toLimits(limits), textAi: limits.textAi }),
      expiresAt: endOfDay(expires),
      note,
    });
    setSaving(false);
    if (saved) {
      await done();
    }
  };

  const revoke = async (id: string) => {
    if (
      !(await deleteDialog(
        t(
          'access_revoke_question',
          'Revoke this access? Channels above the remaining limit are turned off.'
        ),
        t('access_revoke', 'Revoke'),
        t('are_you_sure', 'Are you sure?')
      ))
    ) {
      return;
    }
    if (await action(`${url}/${id}`, 'DELETE')) {
      await done();
    }
  };

  return (
    <div className="flex flex-col gap-[12px] pt-[8px] border-t border-newTableBorder min-w-0">
      <div className="grid grid-cols-3 mobile:grid-cols-1 gap-[8px]">
        <Field label={t('access_type', 'Type')}>
          <select
            value={type}
            onChange={(e) => setType(e.target.value as 'GRANT' | 'PLAN')}
            className={inputClass}
          >
            <option value="GRANT">
              {t('access_type_grant', 'Free access')}
            </option>
            <option value="PLAN">
              {t('access_type_plan', 'Paid plan (invoice or transfer)')}
            </option>
          </select>
        </Field>
        {type === 'PLAN' && (
          <Field label={t('plan', 'Plan')}>
            <select
              value={plan}
              onChange={(e) => setPlan(e.target.value)}
              className={inputClass}
            >
              {['STANDARD', 'PRO', 'ULTIMATE'].map((key) => (
                <option key={key} value={key}>
                  {pricing[key].name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field
          label={
            type === 'PLAN'
              ? t('access_end_date', 'End date')
              : t('access_end_date_optional', 'End date (optional)')
          }
        >
          <input
            type="date"
            value={expires}
            min={dayjs().format('YYYY-MM-DD')}
            onChange={(e) => setExpires(e.target.value)}
            className={inputClass}
          />
        </Field>
      </div>
      {type === 'GRANT' && (
        <LimitsFields value={limits} onChange={setLimits} withTextAi />
      )}
      <Field label={t('access_note', 'Note')}>
        <input
          type="text"
          maxLength={500}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className={inputClass}
        />
      </Field>
      <div>
        <Button
          onClick={save}
          loading={saving}
          disabled={type === 'PLAN' && !expires}
        >
          {t('save', 'Save')}
        </Button>
      </div>
      {!!data?.history.length && (
        <div className="flex flex-col gap-[6px]">
          <div className="text-[12px] opacity-70">
            {t('access_history', 'History')}
          </div>
          {data.history.map((row) => (
            <div
              key={row.id}
              className="flex flex-wrap items-center gap-[8px] text-[13px]"
            >
              <span className={row.revokedAt ? 'opacity-50 line-through' : ''}>
                {day(row.createdAt)}: {describeAccess(row, t)}
              </span>
              {!!row.note && <span className="opacity-60">{row.note}</span>}
              {!row.revokedAt && (
                <button
                  type="button"
                  className="text-red-600 underline cursor-pointer"
                  onClick={() => revoke(row.id)}
                >
                  {t('access_revoke', 'Revoke')}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
