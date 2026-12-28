import { describe, expect, it } from 'vitest';
import { pricing } from '@gitroom/nestjs-libraries/database/prisma/subscriptions/pricing';
import landing from '../../../../../landing/content/ru.json';
import landingEn from '../../../../../landing/content/en.json';
import { planFeatures } from './plan.features';
import { isOpenEnded } from './open.ended';
import {
  planPrice,
  SOLD_PLANS,
} from '@gitroom/nestjs-libraries/database/prisma/subscriptions/plan.prices';

const everything = { ai: true, x: true, pictureEditor: true };
const keys = (tier: string, flags = everything) =>
  planFeatures(pricing[tier], flags).map((feature) => feature.key);

describe('planFeatures', () => {
  it('lists what a paid plan gives', () => {
    expect(keys('PRO')).toEqual(
      expect.arrayContaining([
        'plan_channels',
        'plan_posts_unlimited',
        'plan_x_posts',
        'plan_team',
        'plan_ai_images',
      ])
    );
  });

  it('has no AI lines on a server without an AI key', () => {
    const list = keys('PRO', { ...everything, ai: false });
    expect(list.filter((key) => key.startsWith('plan_ai'))).toEqual([]);
  });

  it('has no X line when X is hidden', () => {
    expect(keys('PRO', { ...everything, x: false })).not.toContain(
      'plan_x_posts'
    );
  });

  it('counts posts when the plan limits them', () => {
    expect(planFeatures(pricing.FREE, everything)).toContainEqual(
      expect.objectContaining({ key: 'plan_posts', count: 30 })
    );
  });
});

describe('planPrice', () => {
  it.each([
    ['rub', landing],
    ['eur', landingEn],
  ] as const)('matches the %s prices of the landing page', (currency, page) => {
    const digits = (value?: string) =>
      Number((value || '0').replace(/\D/g, ''));
    const tiers = ['FREE', ...SOLD_PLANS] as const;
    page.plans.forEach((plan: { m: string; y?: string }, index: number) => {
      const price = (period: 'MONTHLY' | 'YEARLY') =>
        planPrice(tiers[index], period, currency) / 100;
      expect(price('MONTHLY')).toBe(digits(plan.m));
      expect(price('YEARLY')).toBe(digits(plan.y));
    });
  });
});

describe('isOpenEnded', () => {
  it('treats a grant decades away as having no end', () => {
    const now = new Date('2026-01-01');
    expect(isOpenEnded('2099-12-31T00:00:00Z', now)).toBe(true);
    expect(isOpenEnded('2027-01-01T00:00:00Z', now)).toBe(false);
  });
});
