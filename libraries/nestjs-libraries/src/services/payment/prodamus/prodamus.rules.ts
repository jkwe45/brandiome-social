// What a paid order gives, decided the same way when the order is made and when
// it is paid
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import {
  PayCurrency,
  PlanPeriod,
  planPrice,
  SOLD_PLANS,
  SoldPlan,
} from '@gitroom/nestjs-libraries/database/prisma/subscriptions/plan.prices';

dayjs.extend(utc);

// an end date this far ahead means there is none
const OPEN_ENDED_YEARS = 20;

export type ReviewReason =
  | 'organization_deleted'
  | 'subscription'
  | 'no_end_date'
  | 'higher_plan'
  | 'unsupported_plan';

export interface GrantState {
  organizationDeleted: boolean;
  // Stripe or another provider already charges for a plan
  hasSubscription: boolean;
  // the hand-assigned or bought plan that runs now
  active: { plan: string | null; expiresAt: Date | null } | null;
}

export type GrantDecision = { expiresAt: Date } | { review: ReviewReason };

interface Bought {
  plan: SoldPlan;
  period: PlanPeriod;
  currency: PayCurrency;
}

const addPeriod = (from: Date, period: PlanPeriod) =>
  dayjs
    .utc(from)
    .add(1, period === 'YEARLY' ? 'year' : 'month')
    .toDate();

export const decideGrant = (
  order: Bought,
  state: GrantState,
  now: Date
): GrantDecision => {
  if (state.organizationDeleted) {
    return { review: 'organization_deleted' };
  }
  if (state.hasSubscription) {
    return { review: 'subscription' };
  }

  const { active } = state;
  if (!active) {
    return { expiresAt: addPeriod(now, order.period) };
  }
  if (
    !active.expiresAt ||
    active.expiresAt.getUTCFullYear() - now.getUTCFullYear() > OPEN_ENDED_YEARS
  ) {
    return { review: 'no_end_date' };
  }

  const current = SOLD_PLANS.indexOf(active.plan as SoldPlan);
  if (current === -1) {
    return { review: 'unsupported_plan' };
  }
  const bought = SOLD_PLANS.indexOf(order.plan);
  if (current > bought) {
    return { review: 'higher_plan' };
  }
  if (current === bought) {
    return { expiresAt: addPeriod(active.expiresAt, order.period) };
  }

  // the unused time of the lower plan, at what it is worth in the new one
  const unused =
    (active.expiresAt.getTime() - now.getTime()) *
    (planPrice(SOLD_PLANS[current], 'MONTHLY', order.currency) /
      planPrice(order.plan, 'MONTHLY', order.currency));
  return {
    expiresAt: new Date(
      addPeriod(now, order.period).getTime() + Math.floor(unused)
    ),
  };
};
