import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AccessRecord,
  periodAt,
  resolveLimits,
} from './limits';
import {
  isBillingEnabled,
  isPaymentAvailable,
} from '@gitroom/nestjs-libraries/services/billing/billing.enabled';
import {
  OFFERED_PLANS,
  pricing,
} from '@gitroom/nestjs-libraries/database/prisma/subscriptions/pricing';

const now = new Date('2026-03-15T12:00:00Z');

const grant = (over: Partial<AccessRecord> = {}): AccessRecord => ({
  type: 'GRANT',
  plan: null,
  channels: 8,
  postsPerMonth: 100,
  aiImages: 5,
  xPosts: 3,
  teamMembers: false,
  textAi: false,
  expiresAt: null,
  revokedAt: null,
  ...over,
});

const resolve = (
  input: Partial<Parameters<typeof resolveLimits>[0]> = {}
) => resolveLimits({ access: [], now, ...input });

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('billing switch', () => {
  it('is off without a provider or BILLING_ENABLED', () => {
    vi.stubEnv('STRIPE_PUBLISHABLE_KEY', '');
    vi.stubEnv('BILLING_ENABLED', '');
    expect(isBillingEnabled()).toBe(false);
  });

  it('applies limits with BILLING_ENABLED and no provider', () => {
    vi.stubEnv('STRIPE_PUBLISHABLE_KEY', '');
    vi.stubEnv('BILLING_ENABLED', 'true');
    expect(isBillingEnabled()).toBe(true);
    expect(isPaymentAvailable()).toBe(false);
  });

  it('is on when a provider is configured', () => {
    vi.stubEnv('BILLING_ENABLED', '');
    vi.stubEnv('STRIPE_PUBLISHABLE_KEY', 'pk_test');
    expect(isBillingEnabled()).toBe(true);
  });
});

describe('plans', () => {
  it('offers the four plans at the agreed prices', () => {
    expect(
      OFFERED_PLANS.map((key) => [
        pricing[key].name,
        pricing[key].month_price,
        pricing[key].year_price,
        pricing[key].channel,
        pricing[key].x_posts_per_month,
      ])
    ).toEqual([
      ['Free', 0, 0, 1, 0],
      ['Start', 9, 90, 5, 10],
      ['Pro', 19, 190, 15, 30],
      ['Agency', 39, 390, 40, 60],
    ]);
  });

  it('includes no video, clipping or automations anywhere', () => {
    for (const plan of Object.values(pricing)) {
      expect(plan.generate_videos).toBe(0);
      expect(plan.clipping_minutes).toBe(0);
      expect(plan.automation_runs).toBe(0);
    }
  });
});

describe('effective limits', () => {
  it('is the free plan with nothing else', () => {
    expect(resolve()).toMatchObject({
      plan: 'FREE',
      channels: 1,
      postsPerMonth: 30,
      aiImages: 0,
      xPosts: 0,
      teamMembers: false,
      textAi: false,
      publicApi: false,
      webhooks: 0,
      autoPost: false,
    });
  });

  it('takes the free plan override', () => {
    expect(
      resolve({
        free: {
          channels: 2,
          postsPerMonth: null,
          aiImages: 1,
          xPosts: 2,
          teamMembers: true,
        },
      })
    ).toMatchObject({
      plan: 'FREE',
      channels: 2,
      postsPerMonth: null,
      aiImages: 1,
      xPosts: 2,
      teamMembers: true,
    });
  });

  it('takes the higher of the plan and the grant for each limit', () => {
    const limits = resolve({
      subscription: { subscriptionTier: 'STANDARD', totalChannels: 5 },
      access: [grant({ channels: 8, aiImages: 2, xPosts: 50 })],
    });

    expect(limits).toMatchObject({
      plan: 'STANDARD',
      channels: 8,
      postsPerMonth: null,
      aiImages: 10,
      xPosts: 50,
      publicApi: true,
    });
  });

  it('a grant never becomes a paid plan', () => {
    const limits = resolve({ access: [grant({ textAi: true })] });
    expect(limits.plan).toBe('FREE');
    expect(limits.textAi).toBe(true);
    expect(limits.publicApi).toBe(false);
  });

  it('ignores a revoked or expired grant', () => {
    for (const record of [
      grant({ revokedAt: new Date('2026-01-01') }),
      grant({ expiresAt: new Date('2026-03-15T11:59:59Z') }),
    ]) {
      expect(resolve({ access: [record] }).channels).toBe(1);
    }
    expect(
      resolve({
        access: [grant({ expiresAt: new Date('2026-04-01') })],
      }).channels
    ).toBe(8);
  });

  it('gives a hand-assigned plan its plan limits', () => {
    const limits = resolve({
      access: [
        grant({
          type: 'PLAN',
          plan: 'PRO',
          channels: 0,
          postsPerMonth: null,
          expiresAt: new Date('2027-01-01'),
        }),
      ],
    });
    expect(limits).toMatchObject({
      plan: 'PRO',
      channels: 15,
      teamMembers: true,
      publicApi: true,
    });
  });

  it('ignores a deleted subscription', () => {
    expect(
      resolve({
        subscription: {
          subscriptionTier: 'PRO',
          totalChannels: 15,
          deletedAt: new Date(),
        },
      }).plan
    ).toBe('FREE');
  });
});

describe('monthly window', () => {
  const anchor = new Date('2026-01-10T00:00:00Z');

  it('holds the given moment', () => {
    expect(periodAt(anchor, now)).toEqual({
      from: new Date('2026-03-10T00:00:00Z'),
      to: new Date('2026-04-10T00:00:00Z'),
    });
  });

  it('starts at the anchor for earlier moments', () => {
    expect(periodAt(anchor, new Date('2025-01-01')).from).toEqual(anchor);
  });
});
