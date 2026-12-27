import { randomInt } from 'crypto';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { REFERRAL } from '@gitroom/helpers/utils/referral';
import type {
  PayCurrency,
  SoldPlan,
} from '@gitroom/nestjs-libraries/database/prisma/subscriptions/plan.prices';
import {
  decideGrant,
  GrantState,
  ReviewReason,
} from '@gitroom/nestjs-libraries/services/payment/prodamus/prodamus.rules';

dayjs.extend(utc);

export type RejectReason = 'shared_user' | 'same_email' | 'payer_is_partner';

export const makeCode = () =>
  Array.from(
    { length: REFERRAL.codeLength },
    () => REFERRAL.alphabet[randomInt(REFERRAL.alphabet.length)]
  ).join('');

export const addMonths = (from: Date, months: number) =>
  dayjs.utc(from).add(months, 'month').toDate();

// minor units, rounded down
export const rewardAmount = (orderAmount: number) =>
  Math.max(Math.floor((orderAmount * REFERRAL.percent) / 100), 0);

// one mailbox, one value: no +tag, and Gmail ignores dots
export const normalizeEmail = (email: string) => {
  const [name, domain = ''] = email.trim().toLowerCase().split('@');
  const local = name.split('+')[0];
  return ['gmail.com', 'googlemail.com'].includes(domain)
    ? `${local.replace(/\./g, '')}@gmail.com`
    : `${local}@${domain}`;
};

export interface Member {
  id: string;
  email: string | null;
}

export const selfReferral = (
  partner: Member[],
  invited: Member[],
  payerId?: string
): RejectReason | null => {
  const ids = new Set(partner.map((member) => member.id));
  if (payerId && ids.has(payerId)) {
    return 'payer_is_partner';
  }
  if (invited.some((member) => ids.has(member.id))) {
    return 'shared_user';
  }
  const emails = new Set(
    partner.flatMap((m) => (m.email ? [normalizeEmail(m.email)] : []))
  );
  return invited.some((m) => m.email && emails.has(normalizeEmail(m.email)))
    ? 'same_email'
    : null;
};

// What months of a plan bought with the balance give: the rules of a purchase,
// and never an end date earlier than the one there is
export const redemptionEnd = (
  buy: { plan: SoldPlan; months: number; currency: PayCurrency },
  state: GrantState,
  now: Date
): { expiresAt: Date } | { review: ReviewReason | 'would_shorten' } => {
  const first = decideGrant(
    { plan: buy.plan, period: 'MONTHLY', currency: buy.currency },
    state,
    now
  );
  if ('review' in first) {
    return first;
  }

  // the first month is decided, the others follow it from the same start
  const { active } = state;
  const start = active?.plan === buy.plan ? active.expiresAt! : now;
  const expiresAt = new Date(
    first.expiresAt.getTime() +
      (addMonths(start, buy.months).getTime() - addMonths(start, 1).getTime())
  );
  return active?.expiresAt && expiresAt < active.expiresAt
    ? { review: 'would_shorten' }
    : { expiresAt };
};
