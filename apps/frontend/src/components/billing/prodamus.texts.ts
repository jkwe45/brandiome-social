'use client';

import { useT } from '@gitroom/react/translation/get.transation.service.client';

// why a plan cannot be bought, for a card and for a refused order
export const useReasonText = () => {
  const t = useT();
  return (reason?: string): string => {
    switch (reason) {
      case 'higher_plan':
        return t('billing_higher_plan', 'You have a higher plan now');
      case 'no_end_date':
        return t('plan_active_without_end', 'Your plan has no end date');
      case 'unsupported_plan':
        return t(
          'billing_unsupported_plan',
          'Your plan cannot be changed here'
        );
      case 'subscription':
        return t('billing_has_subscription', 'You already have a subscription');
      default:
        return t(
          'billing_order_not_created',
          'Could not start the payment, try again'
        );
    }
  };
};
