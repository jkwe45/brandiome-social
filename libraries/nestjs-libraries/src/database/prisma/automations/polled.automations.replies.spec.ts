import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  anyAutomationsEnabled,
  automationsEnabled,
  polledAutomationsEnabled,
} from '@gitroom/helpers/utils/automations.enabled';
import { requestedScopes } from '@gitroom/nestjs-libraries/integrations/automation.decorator';
import {
  AUTOMATION_TEXTS,
  automationTextRu,
} from '@gitroom/helpers/utils/automation.texts';
import ru from '../../../../../react-shared-libraries/src/translation/locales/ru/translation.json';
import en from '../../../../../react-shared-libraries/src/translation/locales/en/translation.json';
import { resolveLimits } from '@gitroom/nestjs-libraries/database/prisma/access/limits';
import { pricing } from '@gitroom/nestjs-libraries/database/prisma/subscriptions/pricing';
import {
  canBeAnswered,
  isPolledPlatform,
  platformAutomationsEnabled,
  POLLED_NETWORKS,
} from './polled.automations';

afterEach(() => vi.unstubAllEnvs());

const now = new Date('2026-03-10T12:00:00Z');
const comment = (extra: Record<string, unknown> = {}) => ({
  isOwn: false,
  canReply: true,
  publishedAt: new Date('2026-03-10T11:00:00Z'),
  ...extra,
});

describe('switches', () => {
  it('keeps the two sources apart', () => {
    vi.stubEnv('AUTOMATIONS_VERIFY_TOKEN', '');
    vi.stubEnv('POLLED_AUTOMATIONS', 'true');
    expect(polledAutomationsEnabled()).toBe(true);
    expect(automationsEnabled()).toBe(false);
    expect(anyAutomationsEnabled()).toBe(true);
    expect(platformAutomationsEnabled('threads')).toBe(true);
    expect(platformAutomationsEnabled('instagram')).toBe(false);
    // no connect asks for the optional webhook permissions
    expect(requestedScopes({ scopes: ['a'], optionalScopes: ['b'] })).toEqual([
      'a',
    ]);
  });

  it('is off by default', () => {
    vi.stubEnv('AUTOMATIONS_VERIFY_TOKEN', '');
    vi.stubEnv('POLLED_AUTOMATIONS', '');
    expect(anyAutomationsEnabled()).toBe(false);
    expect(platformAutomationsEnabled('youtube')).toBe(false);
  });

  it('knows the two networks and their caps', () => {
    expect(isPolledPlatform('threads')).toBe(true);
    expect(isPolledPlatform('instagram')).toBe(false);
    expect(isPolledPlatform('toString')).toBe(false);
    expect(POLLED_NETWORKS.threads.dailyCap).toBe(100);
    expect(POLLED_NETWORKS.youtube.dailyCap).toBe(20);
  });
});

describe('canBeAnswered', () => {
  it('takes a fresh comment of somebody else', () => {
    expect(canBeAnswered(comment(), now)).toBe(true);
  });

  it.each([
    ['own', { isOwn: true }],
    ['not repliable', { canReply: false }],
    ['older than a day', { publishedAt: new Date('2026-03-09T11:59:00Z') }],
  ])('never takes a comment that is %s', (_, extra) => {
    expect(canBeAnswered(comment(extra), now)).toBe(false);
  });
});

describe('automation run limits', () => {
  const resolve = (input: any) =>
    resolveLimits({ access: [], now, ...input }).automationRuns;
  const record = (extra: Record<string, unknown>) => ({
    type: 'GRANT',
    plan: null,
    channels: 1,
    postsPerMonth: 1,
    aiImages: 0,
    xPosts: 0,
    teamMembers: false,
    textAi: false,
    expiresAt: null,
    revokedAt: null,
    ...extra,
  });

  it('gives each plan its runs', () => {
    expect(
      ['FREE', 'STANDARD', 'TEAM', 'PRO', 'ULTIMATE'].map(
        (tier) => pricing[tier].automation_runs
      )
    ).toEqual([0, 200, 500, 1000, 3000]);
  });

  it('reads a grant, a one-time plan and the highest of them', () => {
    expect(resolve({})).toBe(0);
    expect(resolve({ access: [record({})] })).toBe(1000);
    expect(
      resolve({ access: [record({ type: 'PLAN', plan: 'STANDARD' })] })
    ).toBe(200);
    expect(
      resolve({
        access: [record({}), record({ type: 'PLAN', plan: 'ULTIMATE' })],
      })
    ).toBe(3000);
    expect(
      resolve({
        access: [record({ expiresAt: new Date('2026-01-01') })],
      })
    ).toBe(0);
  });
});

describe('texts', () => {
  it('has the same Russian and English in the translation files', () => {
    for (const [english, { key, ru: russian }] of Object.entries(
      AUTOMATION_TEXTS
    )) {
      expect((en as any)[key], key).toBe(english);
      expect((ru as any)[key], key).toBe(russian);
    }
  });

  it('translates known reasons and leaves others', () => {
    expect(automationTextRu('The post was deleted')).toBe('Пост удалён');
    expect(automationTextRu('Meta says no')).toBe('Meta says no');
    expect(automationTextRu('toString')).toBe('toString');
  });
});
