import { pricing } from './pricing';

export type SoldPlan = 'STANDARD' | 'PRO' | 'ULTIMATE';
export type PlanPeriod = 'MONTHLY' | 'YEARLY';
export type PayCurrency = 'rub' | 'usd';

export const SOLD_PLANS: SoldPlan[] = ['STANDARD', 'PRO', 'ULTIMATE'];
export const PLAN_PERIODS: PlanPeriod[] = ['MONTHLY', 'YEARLY'];
export const PAY_CURRENCIES: PayCurrency[] = ['rub', 'usd'];

// The same numbers as on the landing page (landing/content/ru.json). Dollars
// are the ones of pricing.ts
export const RUBLE_PRICES: Record<string, { month: number; year: number }> = {
  FREE: { month: 0, year: 0 },
  STANDARD: { month: 690, year: 6900 },
  PRO: { month: 1290, year: 12900 },
  ULTIMATE: { month: 2990, year: 29900 },
};

export const rublePrice = (tier: string, yearly: boolean): number | undefined =>
  RUBLE_PRICES[tier]?.[yearly ? 'year' : 'month'];

// in minor units (kopecks, cents): what is charged and what a payment must equal
export const planPrice = (
  plan: SoldPlan,
  period: PlanPeriod,
  currency: PayCurrency
) => {
  const yearly = period === 'YEARLY';
  const whole =
    currency === 'rub'
      ? rublePrice(plan, yearly)!
      : pricing[plan][yearly ? 'year_price' : 'month_price'];
  return whole * 100;
};
