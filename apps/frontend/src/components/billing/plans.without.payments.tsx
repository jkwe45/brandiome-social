'use client';

import { FC, useState } from 'react';
import clsx from 'clsx';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { PlanCard } from '@gitroom/frontend/components/billing/main.billing.component';
import { useTranslation } from 'react-i18next';
import { rublePrice } from '@gitroom/frontend/components/billing/ruble.prices';
import { PeriodSwitch } from '@gitroom/frontend/components/billing/period.switch';
import type { BillingOverview } from '@gitroom/frontend/components/billing/access.overview';

// Billing is on but nothing can take money yet: the plans and their prices are
// shown, and no button starts a checkout
export const PlansWithoutPayments: FC<{ overview: BillingOverview }> = ({
  overview,
}) => {
  const t = useT();
  const { i18n } = useTranslation();
  const russian = i18n.resolvedLanguage === 'ru';
  const [yearly, setYearly] = useState(false);

  return (
    <div className="flex flex-col gap-[16px]">
      <div className="flex items-center gap-[16px] mobile:flex-col mobile:items-stretch">
        <div className="flex-1 text-[14px] text-textItemBlur">
          {t('payments_not_available', 'Payments are not available yet')}
        </div>
        <PeriodSwitch yearly={yearly} onChange={setYearly} />
      </div>
      <div
        className={clsx('grid gap-[16px] grid-cols-4 tablet:grid-cols-2 mobile:!grid-cols-1')}
      >
        {overview.plans?.map((plan) => {
          const current = overview.limits?.plan === plan.tier;
          return (
            <PlanCard
              key={plan.tier}
              name={plan.tier}
              override={plan}
              price={yearly ? plan.year_price : plan.month_price}
              priceLabel={
                russian && rublePrice(plan.tier, yearly) !== undefined ? (
                  <>
                    {rublePrice(plan.tier, yearly)!.toLocaleString('ru-RU')}{' '}
                    {/* the brand fonts have no rouble sign */}
                    <span className="font-[system-ui]">₽</span>
                  </>
                ) : undefined
              }
              yearly={yearly}
              current={current}
              loading={false}
              disabled={true}
              action={{
                label: current
                  ? t('billing_current_plan', 'Current Plan')
                  : t('billing_coming_soon', 'Coming soon'),
                variant: current ? 'current' : 'simple',
              }}
            />
          );
        })}
      </div>
    </div>
  );
};
