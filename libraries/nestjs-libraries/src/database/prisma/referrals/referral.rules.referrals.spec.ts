import { afterEach, describe, expect, it } from 'vitest';
import {
  referralsMode,
  referralsVisible,
} from '@gitroom/helpers/utils/referral';
import {
  addMonths,
  makeCode,
  normalizeEmail,
  redemptionEnd,
  rewardAmount,
  selfReferral,
} from './referral.rules';

const DAY = 24 * 60 * 60 * 1000;

describe('referral rules', () => {
  afterEach(() => {
    delete process.env.REFERRALS_MODE;
  });

  it('is off unless switched on', () => {
    expect(referralsMode()).toBe('off');
    process.env.REFERRALS_MODE = 'yes';
    expect(referralsMode()).toBe('off');
    process.env.REFERRALS_MODE = 'admin';
    expect(referralsMode()).toBe('admin');
    process.env.REFERRALS_MODE = 'on';
    expect(referralsMode()).toBe('on');
  });

  it('shows the programme to owners and admins only', () => {
    const see = (role: string, isSuperAdmin = false, limited = false) =>
      referralsVisible({ isSuperAdmin }, role, limited);
    expect(see('ADMIN', true)).toBe(false);
    process.env.REFERRALS_MODE = 'on';
    expect([see('SUPERADMIN'), see('ADMIN'), see('USER')]).toEqual([
      true,
      true,
      false,
    ]);
    expect(see('ADMIN', false, true)).toBe(false);
    process.env.REFERRALS_MODE = 'admin';
    expect([see('ADMIN'), see('ADMIN', true)]).toEqual([false, true]);
  });

  it('makes codes of 8 unambiguous characters', () => {
    const codes = Array.from({ length: 500 }, makeCode);
    for (const code of codes) {
      expect(code).toMatch(/^[a-hjkmnp-z2-9]{8}$/);
    }
    expect(new Set(codes).size).toBe(500);
  });

  it('counts 20 % in minor units, rounded down', () => {
    expect(rewardAmount(129000)).toBe(25800);
    expect(rewardAmount(999)).toBe(199);
    expect(rewardAmount(4)).toBe(0);
    expect(rewardAmount(-100)).toBe(0);
  });

  it.each([
    ['J.Doe+promo@GMail.com', 'jdoe@gmail.com'],
    ['jdoe@googlemail.com', 'jdoe@gmail.com'],
    [' j.doe+x@example.com ', 'j.doe@example.com'],
  ])('reads %s as %s', (from, to) => {
    expect(normalizeEmail(from)).toBe(to);
  });

  it('finds a self-referral', () => {
    const partner = [{ id: 'p', email: 'j.doe@gmail.com' }];
    const other = [{ id: 'o', email: 'x@example.com' }];
    expect(selfReferral(partner, other)).toBeNull();
    expect(selfReferral(partner, [...other, partner[0]])).toBe('shared_user');
    expect(
      selfReferral(partner, [{ id: 'o', email: 'jdoe+2@gmail.com' }])
    ).toBe('same_email');
    expect(selfReferral(partner, other, 'p')).toBe('payer_is_partner');
    expect(selfReferral([{ id: 'a', email: '' }], [{ id: 'b', email: '' }]))
      .toBeNull;
  });

  it('adds calendar months', () => {
    expect(addMonths(new Date('2027-01-31T10:00:00Z'), 12).toISOString()).toBe(
      '2028-01-31T10:00:00.000Z'
    );
  });

  const now = new Date('2027-01-31T00:00:00Z');
  const state = (active: any = null, extra = {}) => ({
    organizationDeleted: false,
    hasSubscription: false,
    active,
    ...extra,
  });
  const end = (plan: any, months: number, s: any) =>
    redemptionEnd({ plan, months, currency: 'rub' }, s, now);

  it('gives whole months from now, or adds them to the same plan', () => {
    expect(end('PRO', 2, state())).toEqual({
      expiresAt: new Date('2027-03-31T00:00:00Z'),
    });
    const until = new Date('2027-05-31T00:00:00Z');
    expect(end('PRO', 2, state({ plan: 'PRO', expiresAt: until }))).toEqual({
      expiresAt: new Date('2027-07-31T00:00:00Z'),
    });
  });

  it.each([
    [
      state({ plan: 'ULTIMATE', expiresAt: new Date(+now + DAY) }),
      'higher_plan',
    ],
    [state({ plan: 'PRO', expiresAt: null }), 'no_end_date'],
    [state(null, { hasSubscription: true }), 'subscription'],
    [state(null, { organizationDeleted: true }), 'organization_deleted'],
    // 300 days of Start are worth less than 190 days of Pro
    [
      state({ plan: 'STANDARD', expiresAt: new Date(+now + 300 * DAY) }),
      'would_shorten',
    ],
  ])('refuses what a purchase would not take %o', (s, reason) => {
    expect(end('PRO', 1, s)).toEqual({ review: reason });
  });

  it('upgrades a lower plan keeping its value', () => {
    const made = end(
      'PRO',
      3,
      state({ plan: 'STANDARD', expiresAt: new Date(+now + 30 * DAY) })
    ) as { expiresAt: Date };
    const days = (+made.expiresAt - +now) / DAY;
    expect(days).toBeGreaterThan(89 + 16);
    expect(days).toBeLessThan(90 + 16.1);
  });
});
