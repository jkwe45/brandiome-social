'use client';

import { FC, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { PlanCard } from '@gitroom/frontend/components/billing/main.billing.component';
import { PeriodSwitch } from '@gitroom/frontend/components/billing/period.switch';
import type { BillingOverview } from '@gitroom/frontend/components/billing/access.overview';
import {
  planPrice,
  SOLD_PLANS,
  SoldPlan,
  PayCurrency,
} from '@gitroom/nestjs-libraries/database/prisma/subscriptions/plan.prices';
import { CurrencySwitch } from './currency.switch';
import { defaultCurrency, termsUrl } from './prodamus.logic';
import { PaymentHistory, Sum } from './prodamus.history';
import { PaymentStatus, WidgetStatus } from './prodamus.status';
import { useCardButton } from './prodamus.use.card.button';

const isPriced = (tier: string): tier is SoldPlan | 'FREE' =>
  tier === 'FREE' || SOLD_PLANS.includes(tier as SoldPlan);

const priceLabel = (tier: string, yearly: boolean, currency: PayCurrency) =>
  isPriced(tier) ? (
    <Sum
      minor={planPrice(tier, yearly ? 'YEARLY' : 'MONTHLY', currency)}
      currency={currency}
    />
  ) : undefined;

// Plans where Stripe is not there. Buttons only for whom one-time payments are
// switched on, everyone else sees the prices and that nothing can be paid yet
export const PlansWithoutPayments: FC<{ overview: BillingOverview }> = ({
  overview,
}) => {
  const t = useT();
  const { i18n } = useTranslation();
  const language = i18n.resolvedLanguage === 'ru' ? 'ru' : 'en';
  const [yearly, setYearly] = useState(false);
  const [picked, setPicked] = useState<PayCurrency>();

  const buying = !!overview.prodamus?.available;
  // what this site takes, the server refuses anything else
  const currencies = overview.prodamus?.currencies || ['rub'];
  const currency = picked || defaultCurrency(currencies, language);
  const { cardButton, pending, opened } = useCardButton(overview, {
    yearly,
    currency,
    language,
  });

  return (
    <div className="flex flex-col gap-[16px]">
      {buying && <PaymentStatus />}
      {opened && <WidgetStatus {...opened} />}
      <div className="flex items-center gap-[16px] mobile:flex-col mobile:items-stretch">
        <div className="flex-1 text-[14px] text-textItemBlur">
          {!buying &&
            t('payments_not_available', 'Payments are not available yet')}
        </div>
        {buying && currencies.length > 1 && (
          <CurrencySwitch
            currencies={currencies}
            currency={currency}
            onChange={setPicked}
          />
        )}
        <PeriodSwitch yearly={yearly} onChange={setYearly} />
      </div>
      <div className="grid gap-[16px] grid-cols-4 tablet:grid-cols-2 mobile:!grid-cols-1">
        {overview.plans?.map((plan) => {
          const current = overview.limits?.plan === plan.tier;
          return (
            <PlanCard
              key={plan.tier}
              name={plan.tier}
              override={plan}
              price={yearly ? plan.year_price : plan.month_price}
              priceLabel={priceLabel(plan.tier, yearly, currency)}
              yearly={yearly}
              current={current}
              loading={pending === plan.tier}
              {...cardButton(plan.tier, current)}
            />
          );
        })}
      </div>
      {buying && (
        <div className="text-[13px] text-textItemBlur">
          {t(
            'billing_one_time',
            'A one-time payment, the plan does not renew by itself. By paying you accept the'
          )}{' '}
          <a
            href={termsUrl(language)}
            target="_blank"
            rel="noopener noreferrer"
            className="text-btnPrimary underline"
          >
            {t('billing_offer', 'offer')}
          </a>
          .
        </div>
      )}
      <PaymentHistory />
    </div>
  );
};
