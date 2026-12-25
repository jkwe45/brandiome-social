import { SOLD_PLANS } from '@gitroom/nestjs-libraries/database/prisma/subscriptions/plan.prices';
import type {
  PayCurrency,
  SoldPlan,
} from '@gitroom/nestjs-libraries/database/prisma/subscriptions/plan.prices';
import { BRAND_TERMS_URL } from '@gitroom/helpers/utils/brand';
import { isOpenEnded } from './open.ended';

const RUSSIAN_TERMS_URL = 'https://social.brandiome.ru/terms/';

export type BuyState =
  | 'buy'
  | 'extend'
  | 'higher_plan'
  | 'no_end_date'
  | 'unsupported_plan';

export const defaultCurrency = (language?: string): PayCurrency =>
  language === 'ru' ? 'rub' : 'usd';

export const termsUrl = (language?: string) =>
  language === 'ru' ? RUSSIAN_TERMS_URL : BRAND_TERMS_URL;

// the number of a sum in minor units, the sign is written apart
export const formatSum = (minor: number, locale: string) =>
  (minor / 100).toLocaleString(locale, {
    minimumFractionDigits: minor % 100 ? 2 : 0,
  });

// what a plan card offers next to the plan that is assigned now. The server
// decides again when the order is made
export const buyState = (
  tier: string,
  assigned?: { plan: string; expiresAt: string | null } | null,
  now = new Date()
): BuyState => {
  if (!assigned) {
    return 'buy';
  }
  if (!assigned.expiresAt || isOpenEnded(assigned.expiresAt, now)) {
    return 'no_end_date';
  }
  const current = SOLD_PLANS.indexOf(assigned.plan as SoldPlan);
  if (current === -1) {
    return 'unsupported_plan';
  }
  const offered = SOLD_PLANS.indexOf(tier as SoldPlan);
  if (current > offered) {
    return 'higher_plan';
  }
  return current === offered ? 'extend' : 'buy';
};
