import { describe, expect, it } from 'vitest';
import { planPrice } from '@gitroom/nestjs-libraries/database/prisma/subscriptions/plan.prices';
import { decideGrant, GrantState } from './prodamus.rules';

const DAY = 24 * 60 * 60 * 1000;
const at = (iso: string) => new Date(iso);
const state = (extra: Partial<GrantState> = {}): GrantState => ({
  organizationDeleted: false,
  hasSubscription: false,
  active: null,
  ...extra,
});
const order = (
  plan: 'STANDARD' | 'PRO' | 'ULTIMATE' = 'PRO',
  period: 'MONTHLY' | 'YEARLY' = 'MONTHLY',
  currency: 'rub' | 'usd' = 'rub'
) => ({ plan, period, currency });
const until = (...args: Parameters<typeof decideGrant>) =>
  (decideGrant(...args) as { expiresAt: Date }).expiresAt?.toISOString();

describe('what a payment gives', () => {
  it('has one price table, in minor units', () => {
    expect([
      planPrice('STANDARD', 'MONTHLY', 'rub'),
      planPrice('PRO', 'YEARLY', 'rub'),
      planPrice('ULTIMATE', 'MONTHLY', 'usd'),
      planPrice('STANDARD', 'YEARLY', 'usd'),
    ]).toEqual([69000, 1290000, 3900, 9000]);
  });

  it('counts calendar months and years in UTC, month ends included', () => {
    const month = (now: string) => until(order(), state(), at(now));
    expect(month('2027-01-31T10:00:00Z')).toBe('2027-02-28T10:00:00.000Z');
    expect(month('2028-01-31T10:00:00Z')).toBe('2028-02-29T10:00:00.000Z');
    expect(
      until(order('PRO', 'YEARLY'), state(), at('2028-02-29T00:00:00Z'))
    ).toBe('2029-02-28T00:00:00.000Z');
    expect(
      until(order('PRO', 'YEARLY'), state(), at('2027-12-31T23:59:59Z'))
    ).toBe('2028-12-31T23:59:59.000Z');
  });

  const now = at('2027-03-01T00:00:00Z');

  it('extends the same plan from its end date', () => {
    const active = { plan: 'PRO', expiresAt: at('2027-03-20T00:00:00Z') };
    expect(until(order(), state({ active }), now)).toBe(
      '2027-04-20T00:00:00.000Z'
    );
  });

  it('keeps the unused time of a lower plan by its value', () => {
    const active = {
      plan: 'STANDARD',
      expiresAt: new Date(now.getTime() + 30 * DAY),
    };
    const expected = (ratio: number) =>
      new Date(
        at('2027-04-01T00:00:00Z').getTime() + Math.floor(30 * DAY * ratio)
      ).toISOString();
    expect(until(order(), state({ active }), now)).toBe(expected(690 / 1290));
    // dollars have their own ratio
    expect(until(order('PRO', 'MONTHLY', 'usd'), state({ active }), now)).toBe(
      expected(9 / 19)
    );
  });

  it.each([
    [
      'higher_plan',
      state({ active: { plan: 'ULTIMATE', expiresAt: at('2027-04-01Z') } }),
    ],
    ['no_end_date', state({ active: { plan: 'STANDARD', expiresAt: null } })],
    [
      'no_end_date',
      state({ active: { plan: 'PRO', expiresAt: at('2099-12-31Z') } }),
    ],
    [
      'unsupported_plan',
      state({ active: { plan: 'TEAM', expiresAt: at('2027-04-01Z') } }),
    ],
    ['subscription', state({ hasSubscription: true })],
    ['organization_deleted', state({ organizationDeleted: true })],
  ])('leaves %s to a person', (reason, current) => {
    expect(decideGrant(order(), current, now)).toEqual({ review: reason });
  });
});
