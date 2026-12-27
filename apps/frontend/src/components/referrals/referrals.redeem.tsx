'use client';

import { FC, useState } from 'react';
import dayjs from 'dayjs';
import i18next from '@gitroom/react/translation/i18next';
import { Button } from '@gitroom/react/form/button';
import { Select } from '@gitroom/react/form/select';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { deleteDialog } from '@gitroom/react/helpers/delete.dialog';
import { pricing } from '@gitroom/nestjs-libraries/database/prisma/subscriptions/pricing';
import { formatMoney, ReferralDashboard } from './referrals.api';

// "Exchange for a subscription": whole months of a plan for the balance
export const ReferralRedeem: FC<{
  data: ReferralDashboard;
  onDone: () => unknown;
}> = ({ data, onDone }) => {
  const t = useT();
  const fetch = useFetch();
  const toast = useToaster();
  const spendable = data.balances.filter((balance) => balance.available > 0);
  const [chosen, setCurrency] = useState('');
  const [plan, setPlan] = useState('STANDARD');
  const [months, setMonths] = useState(1);
  const [saving, setSaving] = useState(false);

  const balance =
    spendable.find((item) => item.currency === chosen) || spendable[0];
  const currency = balance?.currency;
  const price = currency ? data.prices[currency][plan] * months : 0;
  const enough = !!balance && balance.available >= price;

  const refusals: Record<string, string> = {
    not_enough: t('referral_refused_not_enough', 'The balance is not enough.'),
    higher_plan: t(
      'referral_refused_higher_plan',
      'You already have a higher plan. Choose it or a higher one. The balance stays.'
    ),
    would_shorten: t(
      'referral_refused_would_shorten',
      'Your current plan would end earlier after this exchange. Choose more months or your current plan. The balance stays.'
    ),
    subscription: t(
      'referral_refused_subscription',
      'You have a paid subscription, so the balance cannot be exchanged now. It stays.'
    ),
    no_end_date: t(
      'referral_refused_no_end_date',
      'Your plan has no end date, there is nothing to extend. The balance stays.'
    ),
    disabled: t('referral_disabled', 'Your referral link is switched off.'),
  };

  const redeem = async () => {
    const name = pricing[plan as 'PRO'].name;
    if (
      !(await deleteDialog(
        t(
          'referral_redeem_confirm',
          '{{amount}} will be exchanged for the {{plan}} plan, months: {{months}}. This cannot be undone.',
          {
            amount: formatMoney(price, currency!, i18next.language),
            plan: name,
            months,
          }
        ),
        t('referral_redeem_approve', 'Exchange'),
        undefined,
        t('cancel', 'Cancel')
      ))
    ) {
      return;
    }
    setSaving(true);
    try {
      const response = await fetch('/referrals/redeem', {
        method: 'POST',
        body: JSON.stringify({ plan, months, currency }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        toast.show(
          refusals[result.reason] ||
            t(
              'referral_refused',
              'The balance cannot be exchanged now. It stays.'
            ),
          'warning'
        );
        return;
      }
      toast.show(
        t('referral_redeemed', 'Done. The plan is active until {{date}}.', {
          date: dayjs(result.expiresAt).format('D MMM YYYY'),
        })
      );
      await onDone();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-[12px] border border-newTableBorder rounded-[8px] p-[12px]">
      <div className="text-[16px] font-[600]">
        {t('referral_redeem', 'Exchange for a subscription')}
      </div>
      <div className="text-[13px] text-textItemBlur">
        {t(
          'referral_no_cash',
          'The balance can only be exchanged for a subscription. It is not paid out in money.'
        )}
      </div>
      {!spendable.length || data.disabled ? (
        <div className="text-[13px]">
          {t('referral_nothing_to_redeem', 'There is nothing to exchange yet.')}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-[8px]">
            <Select
              label={t('referral_plan', 'Plan')}
              name="referralPlan"
              disableForm={true}
              hideErrors={true}
              value={plan}
              onChange={(e) => setPlan(e.target.value)}
            >
              {Object.keys(data.prices[currency!]).map((key) => (
                <option key={key} value={key}>
                  {pricing[key as 'PRO'].name}
                </option>
              ))}
            </Select>
            <Select
              label={t('referral_months', 'Months')}
              name="referralMonths"
              disableForm={true}
              hideErrors={true}
              value={String(months)}
              onChange={(e) => setMonths(Number(e.target.value))}
            >
              {Array.from(
                { length: data.maxRedeemMonths },
                (_, i) => i + 1
              ).map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </Select>
            {spendable.length > 1 && (
              <Select
                label={t('referral_currency', 'Currency')}
                name="referralCurrency"
                disableForm={true}
                hideErrors={true}
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
              >
                {spendable.map((item) => (
                  <option key={item.currency} value={item.currency}>
                    {item.currency.toUpperCase()}
                  </option>
                ))}
              </Select>
            )}
          </div>
          <div className="text-[14px]">
            {t('referral_price', 'Price')}:{' '}
            <b>{formatMoney(price, currency!, i18next.language)}</b>
          </div>
          <div>
            <Button
              type="button"
              onClick={redeem}
              loading={saving}
              disabled={!enough}
            >
              {t('referral_redeem_approve', 'Exchange')}
            </Button>
          </div>
        </>
      )}
    </div>
  );
};
