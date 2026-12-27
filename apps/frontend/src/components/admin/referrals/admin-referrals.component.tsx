'use client';

import { FC, useState } from 'react';
import dayjs from 'dayjs';
import i18next from '@gitroom/react/translation/i18next';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { deleteDialog } from '@gitroom/react/helpers/delete.dialog';
import {
  panelClass,
  useAdminAction,
  useAdminData,
} from '@gitroom/frontend/components/admin/access/access.fields';
import { formatMoney } from '@gitroom/frontend/components/referrals/referrals.api';

interface PartnerRow {
  id: string;
  code: string;
  name: string;
  ownerEmail: string;
  disabled: boolean;
  registrations: number;
  paying: number;
  sums: {
    currency: string;
    pending: number;
    available: number;
    rejected: number;
  }[];
}

interface EntryRow {
  id: string;
  kind: 'REWARD' | 'REFUND' | 'REDEMPTION';
  date: string;
  amount: number;
  currency: string;
  orderId: string | null;
  rejectReason: string | null;
  refunded: boolean;
}

const link = 'underline cursor-pointer text-red-600';

const PartnerEntries: FC<{ id: string; onChange: () => unknown }> = ({
  id,
  onChange,
}) => {
  const t = useT();
  const action = useAdminAction();
  const { data, mutate } = useAdminData<{ entries: EntryRow[] }>(
    `/admin/referrals/partners/${id}`
  );
  const kinds = {
    REWARD: t('referral_kind_reward', 'Reward'),
    REFUND: t('referral_kind_refund', 'Payment refunded'),
    REDEMPTION: t('referral_kind_redemption', 'Exchanged for a subscription'),
  };
  const reasons: Record<string, string> = {
    shared_user: t('referral_reason_shared_user', 'Rejected: shared member'),
    same_email: t('referral_reason_same_email', 'Rejected: the same email'),
    payer_is_partner: t('referral_reason_payer', 'Rejected: the partner paid'),
  };

  const refund = async (orderId: string) => {
    if (
      !(await deleteDialog(
        t(
          'referral_refund_confirm',
          'Mark the payment of order {{order}} as refunded? The reward is cancelled, this cannot be undone. The money itself is returned in the payment cabinet.',
          { order: orderId }
        ),
        t('referral_refund', 'Payment refunded'),
        undefined,
        t('cancel', 'Cancel')
      ))
    ) {
      return;
    }
    if (await action(`/admin/referrals/orders/${orderId}/refund`, 'POST', {})) {
      await mutate();
      await onChange();
    }
  };

  if (data && !data.entries.length) {
    return (
      <div className="text-[13px] opacity-70">
        {t('referral_no_entries', 'No entries yet')}
      </div>
    );
  }

  return (
    <>
      {data?.entries.map((entry) => (
        <div
          key={entry.id}
          className="flex flex-wrap items-center gap-[8px] text-[13px] ps-[12px]"
        >
          <span>{dayjs(entry.date).format('D MMM YYYY')}</span>
          <span>{kinds[entry.kind]}</span>
          <b>{formatMoney(entry.amount, entry.currency, i18next.language)}</b>
          {!!entry.orderId && (
            <span className="font-mono opacity-60 break-all">
              {entry.orderId}
            </span>
          )}
          {!!entry.rejectReason && (
            <span className="text-red-600">
              {reasons[entry.rejectReason] || entry.rejectReason}
            </span>
          )}
          {entry.kind === 'REWARD' && !entry.refunded && !!entry.orderId && (
            <button
              type="button"
              className={link}
              onClick={() => refund(entry.orderId!)}
            >
              {t('referral_refund', 'Payment refunded')}
            </button>
          )}
        </div>
      ))}
    </>
  );
};

export const AdminReferralsComponent: FC = () => {
  const t = useT();
  const action = useAdminAction();
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState('');
  const { data, mutate } = useAdminData<{
    total: number;
    pageSize: number;
    partners: PartnerRow[];
  }>(`/admin/referrals/partners?page=${page}`);

  const disable = async (partner: PartnerRow) => {
    if (
      !(await deleteDialog(
        t(
          'referral_disable_confirm',
          'Disable the partner {{email}}? The link stops working, nothing more is earned or exchanged. This cannot be undone.',
          { email: partner.ownerEmail }
        ),
        t('referral_disable', 'Disable partner'),
        undefined,
        t('cancel', 'Cancel')
      ))
    ) {
      return;
    }
    if (
      await action(
        `/admin/referrals/partners/${partner.id}/disable`,
        'POST',
        {}
      )
    ) {
      await mutate();
    }
  };

  return (
    <div className={panelClass}>
      <div className="text-[16px] font-[600]">
        {t('referral_partners', 'Partners')}
      </div>
      {data && !data.partners.length && (
        <div className="text-[13px] opacity-70">
          {t('referral_no_partners', 'No partners yet')}
        </div>
      )}
      {data?.partners.map((partner) => (
        <div
          key={partner.id}
          className="flex flex-col gap-[8px] border-t border-newTableBorder pt-[8px]"
        >
          <div className="flex flex-wrap items-center gap-[8px] text-[13px]">
            <b className="break-all">{partner.ownerEmail || partner.name}</b>
            <span className="font-mono">{partner.code}</span>
            <span className="opacity-70">
              {t('referral_registrations', 'Registrations')}:{' '}
              {partner.registrations}, {t('referral_paying', 'Paying')}:{' '}
              {partner.paying}
            </span>
            {partner.sums.map((sum) => (
              <span key={sum.currency}>
                {t('referral_available', 'Available')}:{' '}
                {formatMoney(sum.available, sum.currency, i18next.language)},{' '}
                {t('referral_pending', 'Waiting')}:{' '}
                {formatMoney(sum.pending, sum.currency, i18next.language)},{' '}
                {t('referral_rejected', 'Rejected')}:{' '}
                {formatMoney(sum.rejected, sum.currency, i18next.language)}
              </span>
            ))}
            <button
              type="button"
              className="underline cursor-pointer"
              onClick={() => setOpen(open === partner.id ? '' : partner.id)}
            >
              {t('referral_history', 'History')}
            </button>
            {partner.disabled ? (
              <span className="text-red-600">
                {t('referral_partner_disabled', 'Disabled')}
              </span>
            ) : (
              <button
                type="button"
                className={link}
                onClick={() => disable(partner)}
              >
                {t('referral_disable', 'Disable partner')}
              </button>
            )}
          </div>
          {open === partner.id && (
            <PartnerEntries id={partner.id} onChange={() => mutate()} />
          )}
        </div>
      ))}
      {!!data && data.total > data.pageSize && (
        <div className="flex gap-[12px] text-[13px]">
          <button
            type="button"
            className="underline cursor-pointer disabled:opacity-40"
            disabled={!page}
            onClick={() => setPage(page - 1)}
          >
            {t('previous', 'Previous')}
          </button>
          <button
            type="button"
            className="underline cursor-pointer disabled:opacity-40"
            disabled={(page + 1) * data.pageSize >= data.total}
            onClick={() => setPage(page + 1)}
          >
            {t('next', 'Next')}
          </button>
        </div>
      )}
    </div>
  );
};
