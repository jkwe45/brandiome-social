'use client';

import { FC } from 'react';
import dayjs from 'dayjs';
import copy from 'copy-to-clipboard';
import i18next from '@gitroom/react/translation/i18next';
import { Button } from '@gitroom/react/form/button';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { formatMoney, useReferralDashboard } from './referrals.api';
import { ReferralRedeem } from './referrals.redeem';

const panel =
  'flex flex-col gap-[10px] border border-newTableBorder rounded-[8px] p-[12px] min-w-0';
const row =
  'flex flex-wrap items-center justify-between gap-[8px] text-[13px] border-t border-newTableBorder pt-[8px]';

export const ReferralsComponent: FC = () => {
  const t = useT();
  const toast = useToaster();
  const { data, error, mutate } = useReferralDashboard();

  if (error) {
    return (
      <div className="text-[14px]">
        {t('referral_load_failed', 'Could not load. Try again later.')}
      </div>
    );
  }
  if (!data) {
    return null;
  }

  const money = (amount: number, currency: string) =>
    formatMoney(amount, currency, i18next.language);
  const date = (value: string) => dayjs(value).format('D MMM YYYY');
  const kinds = {
    REWARD: t('referral_kind_reward', 'Reward'),
    REFUND: t('referral_kind_refund', 'Payment refunded'),
    REDEMPTION: t('referral_kind_redemption', 'Exchanged for a subscription'),
  };

  return (
    <div className="flex flex-col gap-[16px]">
      <div>
        <h3 className="text-[20px] font-[600]">
          {t('referral_title', 'Referral programme')}
        </h3>
        <div className="text-[13px] text-textItemBlur">
          {t(
            'referral_lead',
            'Get {{percent}}% of every payment of those you invite, for {{months}} months.',
            { percent: data.percent, months: data.months }
          )}
        </div>
      </div>

      <div className={panel}>
        <div className="text-[16px] font-[600]">
          {t('referral_your_link', 'Your link')}
        </div>
        {data.disabled ? (
          <div className="text-[13px] text-red-600">
            {t('referral_disabled', 'Your referral link is switched off.')}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-[8px]">
            <div className="break-all font-mono text-[14px]">{data.link}</div>
            <Button
              type="button"
              onClick={() => {
                copy(data.link);
                toast.show(t('referral_link_copied', 'The link is copied.'));
              }}
            >
              {t('copy', 'Copy')}
            </Button>
          </div>
        )}
        <ol className="list-decimal ps-[18px] flex flex-col gap-[4px] text-[13px]">
          <li>{t('referral_step_1', 'Send your link.')}</li>
          <li>
            {t(
              'referral_step_2',
              'A person signs up by it and pays for a plan.'
            )}
          </li>
          <li>
            {t(
              'referral_step_3',
              'In {{days}} days the reward can be exchanged for a subscription.',
              { days: data.holdDays }
            )}
          </li>
        </ol>
        <div className="text-[13px] text-textItemBlur">
          {t(
            'referral_no_cash',
            'The balance can only be exchanged for a subscription. It is not paid out in money.'
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 mobile:grid-cols-1 gap-[8px]">
        <div className={panel}>
          <div className="text-[13px] text-textItemBlur">
            {t('referral_registrations', 'Registrations')}
          </div>
          <div className="text-[20px] font-[600]">{data.registrations}</div>
        </div>
        <div className={panel}>
          <div className="text-[13px] text-textItemBlur">
            {t('referral_paying', 'Paying')}
          </div>
          <div className="text-[20px] font-[600]">{data.paying}</div>
        </div>
      </div>

      {data.balances.map((balance) => (
        <div key={balance.currency} className="grid grid-cols-2 gap-[8px]">
          <div className={panel}>
            <div className="text-[13px] text-textItemBlur">
              {t('referral_available', 'Available')}
            </div>
            <div className="text-[20px] font-[600]">
              {money(balance.available, balance.currency)}
            </div>
          </div>
          <div className={panel}>
            <div className="text-[13px] text-textItemBlur">
              {t('referral_pending', 'Waiting')}
            </div>
            <div className="text-[20px] font-[600]">
              {money(balance.pending, balance.currency)}
            </div>
          </div>
        </div>
      ))}

      <ReferralRedeem data={data} onDone={() => mutate()} />

      {!!data.history.length && (
        <div className={panel}>
          <div className="text-[16px] font-[600]">
            {t('referral_history', 'History')}
          </div>
          {data.history.map((entry, index) => (
            <div key={index} className={row}>
              <span>{date(entry.date)}</span>
              <span className="flex-1">
                {kinds[entry.kind]}
                {entry.kind === 'REWARD' &&
                  entry.pending &&
                  ` (${t('referral_pending', 'Waiting')})`}
              </span>
              <b>{money(entry.amount, entry.currency)}</b>
            </div>
          ))}
        </div>
      )}

      {!!data.invited.length && (
        <div className={panel}>
          <div className="text-[16px] font-[600]">
            {t('referral_invited', 'Invited')}
          </div>
          {data.invited.map((invited, index) => (
            <div key={index} className={row}>
              <span>{date(invited.date)}</span>
              <span>
                {invited.paid
                  ? t('referral_paid', 'Paid')
                  : t('referral_not_paid', 'Not paid')}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
