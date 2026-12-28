export type SoldPlan = 'STANDARD' | 'PRO' | 'ULTIMATE';
export type PlanPeriod = 'MONTHLY' | 'YEARLY';
export type PayCurrency = 'rub' | 'eur';

export const SOLD_PLANS: SoldPlan[] = ['STANDARD', 'PRO', 'ULTIMATE'];
export const PLAN_PERIODS: PlanPeriod[] = ['MONTHLY', 'YEARLY'];
export const PAY_CURRENCIES: PayCurrency[] = ['rub', 'eur'];

// The same numbers as on the landing page (landing/content/ru.json and
// en.json). The dollars of pricing.ts are Stripe's and are not sold here
type Prices = Record<string, { month: number; year: number }>;

export const RUBLE_PRICES: Prices = {
  FREE: { month: 0, year: 0 },
  STANDARD: { month: 690, year: 6900 },
  PRO: { month: 1290, year: 12900 },
  ULTIMATE: { month: 2990, year: 29900 },
};

const EURO_PRICES: Prices = {
  FREE: { month: 0, year: 0 },
  STANDARD: { month: 9, year: 90 },
  PRO: { month: 19, year: 190 },
  ULTIMATE: { month: 39, year: 390 },
};

// in minor units (kopecks, cents): what is charged and what a payment must equal
export const planPrice = (
  plan: SoldPlan | 'FREE',
  period: PlanPeriod,
  currency: PayCurrency
) =>
  (currency === 'rub' ? RUBLE_PRICES : EURO_PRICES)[plan][
    period === 'YEARLY' ? 'year' : 'month'
  ] * 100;
