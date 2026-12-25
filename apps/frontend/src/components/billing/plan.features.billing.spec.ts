import { describe, expect, it } from 'vitest';
import { pricing } from '@gitroom/nestjs-libraries/database/prisma/subscriptions/pricing';
import landing from '../../../../../landing/content/ru.json';
import { planFeatures } from './plan.features';
import { isOpenEnded } from './open.ended';
import { rublePrice } from '@gitroom/nestjs-libraries/database/prisma/subscriptions/plan.prices';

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

describe('rublePrice', () => {
  it('matches the prices of the landing page', () => {
    const digits = (value?: string) => Number((value || '0').replace(/\D/g, ''));
    const tiers = ['FREE', 'STANDARD', 'PRO', 'ULTIMATE'];
    landing.plans.forEach((plan: { m: string; y?: string }, index: number) => {
      expect(rublePrice(tiers[index], false)).toBe(digits(plan.m));
      expect(rublePrice(tiers[index], true)).toBe(digits(plan.y));
    });
  });

  it('has no price for a plan that is not sold', () => {
    expect(rublePrice('TEAM', false)).toBeUndefined();
  });
});

describe('isOpenEnded', () => {
  it('treats a grant decades away as having no end', () => {
    const now = new Date('2026-01-01');
    expect(isOpenEnded('2099-12-31T00:00:00Z', now)).toBe(true);
    expect(isOpenEnded('2027-01-01T00:00:00Z', now)).toBe(false);
  });
});
