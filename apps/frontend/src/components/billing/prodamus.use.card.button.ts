'use client';

import { useT } from '@gitroom/react/translation/get.transation.service.client';
import {
  PayCurrency,
  SOLD_PLANS,
  SoldPlan,
} from '@gitroom/nestjs-libraries/database/prisma/subscriptions/plan.prices';
import type { BillingOverview } from './access.overview';
import { buyState } from './prodamus.logic';
import { useReasonText } from './prodamus.texts';
import { useProdamusCheckout } from './prodamus.use.checkout';

interface Choice {
  yearly: boolean;
  currency: PayCurrency;
  language: string;
}

// the button of a plan card, with and without one-time payments
export const useCardButton = (
  overview: BillingOverview,
  { yearly, currency, language }: Choice
) => {
  const t = useT();
  const { buy, pending, opened } = useProdamusCheckout();
  const reasonText = useReasonText();
  const buying = !!overview.prodamus?.available;

  const idle = (current: boolean) => ({
    action: {
      label: current
        ? t('billing_current_plan', 'Current Plan')
        : buying
        ? t('billing_free_plan', 'Free plan')
        : t('billing_coming_soon', 'Coming soon'),
      variant: current ? ('current' as const) : ('simple' as const),
    },
    disabled: true,
  });

  const cardButton = (tier: string, current: boolean) => {
    if (!buying || !SOLD_PLANS.includes(tier as SoldPlan)) {
      return idle(current);
    }

    const state = buyState(tier, overview.assignedPlan);
    const allowed = state === 'buy' || state === 'extend';
    return {
      action: {
        label:
          state === 'extend'
            ? t('billing_extend', 'Extend')
            : t('billing_buy', 'Pay'),
        variant: allowed ? ('primary' as const) : ('simple' as const),
        onClick: () =>
          buy(tier, yearly ? 'YEARLY' : 'MONTHLY', currency, language),
      },
      disabled: !allowed || !!pending,
      note: allowed ? undefined : reasonText(state),
    };
  };

  return { cardButton, pending, opened };
};
