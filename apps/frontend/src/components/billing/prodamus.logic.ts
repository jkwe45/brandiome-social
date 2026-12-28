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

export const defaultCurrency = (
  currencies: PayCurrency[],
  language?: string
): PayCurrency =>
  language !== 'ru' && currencies.includes('eur') ? 'eur' : 'rub';

export const termsUrl = (language?: string) =>
  language === 'ru' ? RUSSIAN_TERMS_URL : BRAND_TERMS_URL;

const WIDGET_MIN_WIDTH = 768;
const HANDHELD = /Android|iPhone|iPad|iPod|Mobi/i;
// Safari names neither: it blocks the third-party cookies the window needs
const WIDGET_BROWSERS = /(Chrome|Firefox)\//;

// whether the payment can open over our page instead of on its own
export const fitsWidget = ({
  width,
  userAgent,
}: {
  width: number;
  userAgent: string;
}) =>
  width >= WIDGET_MIN_WIDTH &&
  !HANDHELD.test(userAgent) &&
  WIDGET_BROWSERS.test(userAgent);

// what the status block of an order says. `widget` is set for an order paid in
// the window, `late` once nobody waits for news any more
export const statusView = (
  status: 'PENDING' | 'PAID' | 'FAILED' | 'REVIEW' | undefined,
  widget: 'open' | 'closed' | undefined,
  late: boolean
) => {
  switch (status) {
    case 'PAID':
      return 'paid';
    case 'FAILED':
      return 'failed';
    case 'REVIEW':
      return 'review';
  }
  if (widget) {
    return widget === 'closed' && !late ? 'closed' : 'hidden';
  }
  return late ? 'waiting' : 'checking';
};

// whether news of an order may still come. In the window a refused card can be
// followed by another one that works
export const awaitsPayment = (
  status: string | undefined,
  widget: 'open' | 'closed' | undefined
) => status === 'PENDING' || (status === 'FAILED' && !!widget);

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
