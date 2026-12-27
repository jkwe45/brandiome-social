import { afterEach, describe, expect, it, vi } from 'vitest';
import { AiStatusService } from './ai.status.service';

const service = new AiStatusService(
  { textUsage: async () => ({ limit: 200, left: 150 }) } as any,
  { get: async () => ({ aiImages: 10 }) } as any,
  { checkCredits: async () => ({ credits: -1 }) } as any
);
const org = { id: 'org' } as any;

describe('AiStatusService', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('says nothing is on without a key, in admin mode too for others', async () => {
    vi.stubEnv('AI_MODE', 'admin');
    vi.stubEnv('OPENROUTER_API_KEY', 'test-key');
    expect((await service.status(org, {})).enabled).toBe(false);
    expect((await service.status(org, { isSuperAdmin: true })).enabled).toBe(
      true
    );
    vi.stubEnv('OPENROUTER_API_KEY', '');
    expect((await service.status(org, { isSuperAdmin: true })).enabled).toBe(
      false
    );
  });

  it('gives what is left of the plan', async () => {
    vi.stubEnv('AI_MODE', 'on');
    vi.stubEnv('OPENROUTER_API_KEY', 'test-key');
    vi.stubEnv('BILLING_ENABLED', 'true');
    expect(await service.status(org, {})).toEqual({
      enabled: true,
      texts: { limit: 200, left: 150 },
      pictures: { limit: 10, left: 0 },
    });
  });
});
