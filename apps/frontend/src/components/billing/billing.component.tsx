'use client';

import { useCallback } from 'react';
import useSWR from 'swr';
import { LoadingComponent } from '@gitroom/frontend/components/layout/loading';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useVariables } from '@gitroom/react/helpers/variable.context';
import { MainBillingComponent } from './main.billing.component';
import { AccessOverview, useBillingOverview } from './access.overview';
import { PlansWithoutPayments } from './plans.without.payments';

export const BillingComponent = () => {
  const fetch = useFetch();
  const { paymentsAvailable } = useVariables();
  const load = useCallback(async (path: string) => {
    return await (await fetch(path)).json();
  }, []);
  const { isLoading: isLoadingTier, data: tiers } = useSWR(
    '/user/subscription/tiers',
    load
  );
  const { isLoading: isLoadingSubscription, data: subscription } = useSWR(
    '/user/subscription',
    load
  );
  const { isLoading: isLoadingOverview, data: overview } = useBillingOverview();

  if (isLoadingSubscription || isLoadingTier || isLoadingOverview) {
    return <LoadingComponent />;
  }

  if (!overview?.billing) {
    return <MainBillingComponent sub={subscription?.subscription} />;
  }

  return (
    <div className="flex flex-col gap-[24px] min-w-0">
      <AccessOverview overview={overview} />
      {paymentsAvailable ? (
        <MainBillingComponent
          sub={subscription?.subscription}
          freePlan={overview.plans?.find((plan) => plan.tier === 'FREE')}
        />
      ) : (
        <PlansWithoutPayments overview={overview} />
      )}
    </div>
  );
};
