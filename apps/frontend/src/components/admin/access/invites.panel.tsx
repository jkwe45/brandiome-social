'use client';

import { FC, useState } from 'react';
import dayjs from 'dayjs';
import copy from 'copy-to-clipboard';
import { Button } from '@gitroom/react/form/button';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import {
  emptyLimits,
  Field,
  inputClass,
  LimitsFields,
  panelClass,
  toLimits,
  useAdminAction,
  useAdminData,
} from './access.fields';

interface InviteRow {
  id: string;
  channels: number;
  note: string | null;
  expiresAt: string;
  redeemedAt: string | null;
  redeemedOrgId: string | null;
  revokedAt: string | null;
}

export const InvitesPanel: FC = () => {
  const t = useT();
  const action = useAdminAction();
  const { data, mutate } = useAdminData<InviteRow[]>('/admin/access/invites');
  const [limits, setLimits] = useState(emptyLimits);
  const [linkDays, setLinkDays] = useState('7');
  const [accessUntil, setAccessUntil] = useState('');
  const [note, setNote] = useState('');
  const [link, setLink] = useState('');
  const [saving, setSaving] = useState(false);

  const create = async () => {
    setSaving(true);
    const created = await action('/admin/access/invites', 'POST', {
      ...toLimits(limits),
      textAi: limits.textAi,
      linkDays: Number(linkDays),
      accessExpiresAt: accessUntil
        ? dayjs(accessUntil).endOf('day').toISOString()
        : null,
      note,
    });
    setSaving(false);
    if (created) {
      setLink(created.url);
      await mutate();
    }
  };

  const status = (row: InviteRow) => {
    if (row.redeemedAt) {
      return t('access_invite_used', 'Used');
    }
    if (row.revokedAt) {
      return t('access_invite_revoked', 'Revoked');
    }
    return dayjs(row.expiresAt).isBefore(dayjs())
      ? t('access_invite_expired', 'Expired')
      : t('access_invite_open', 'Open until {{date}}', {
          date: dayjs(row.expiresAt).format('D MMM YYYY'),
        });
  };

  return (
    <div className={panelClass}>
      <div className="text-[16px] font-[600]">
        {t('access_invites', 'Invite links')}
      </div>
      <LimitsFields value={limits} onChange={setLimits} withTextAi />
      <div className="grid grid-cols-3 mobile:grid-cols-1 gap-[8px]">
        <Field label={t('access_link_days', 'Link works for, days')}>
          <input
            type="number"
            min={1}
            max={90}
            value={linkDays}
            onChange={(e) => setLinkDays(e.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label={t('access_end_date_optional', 'End date (optional)')}>
          <input
            type="date"
            value={accessUntil}
            min={dayjs().format('YYYY-MM-DD')}
            onChange={(e) => setAccessUntil(e.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label={t('access_note', 'Note')}>
          <input
            type="text"
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className={inputClass}
          />
        </Field>
      </div>
      <div>
        <Button onClick={create} loading={saving}>
          {t('access_create_link', 'Create link')}
        </Button>
      </div>
      {!!link && (
        <div className="flex flex-col gap-[6px] rounded-[8px] border border-[#3a36f0]/40 bg-[#3a36f0]/10 p-[12px] text-[13px]">
          <div>
            {t(
              'access_link_once',
              'Copy the link now: it is shown only this once.'
            )}
          </div>
          <div className="break-all font-mono">{link}</div>
          <button
            type="button"
            className="underline self-start cursor-pointer"
            onClick={() => copy(link)}
          >
            {t('copy', 'Copy')}
          </button>
        </div>
      )}
      {data?.map((row) => (
        <div
          key={row.id}
          className="flex flex-wrap items-center gap-[8px] text-[13px] border-t border-newTableBorder pt-[8px]"
        >
          <span>
            {t('usage_channels', 'Channels')}: {row.channels}
          </span>
          <span className="opacity-70">{status(row)}</span>
          {!!row.note && <span className="opacity-60">{row.note}</span>}
          {!row.redeemedAt && !row.revokedAt && (
            <button
              type="button"
              className="text-red-600 underline cursor-pointer"
              onClick={async () => {
                if (
                  await action(`/admin/access/invites/${row.id}`, 'DELETE')
                ) {
                  await mutate();
                }
              }}
            >
              {t('access_revoke', 'Revoke')}
            </button>
          )}
        </div>
      ))}
    </div>
  );
};
