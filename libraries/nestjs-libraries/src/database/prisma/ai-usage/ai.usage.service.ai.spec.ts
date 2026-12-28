import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { AiProviderError } from '@gitroom/nestjs-libraries/ai/openrouter.client';
import { actor, databaseUrl, setup } from './test.ai.db';

const answer = (costUsd?: number) => async () => ({
  value: 'done',
  costUsd,
  tokensIn: 10,
  tokensOut: 20,
});

describe.skipIf(!databaseUrl)('the AI gate', () => {
  const t = databaseUrl ? setup() : (undefined as any);
  const run = (call: any = answer(0.01), extra = {}, kind: any = 'text') =>
    t.service.run(
      { ...actor(extra), feature: 'composer', kind, model: 'm' },
      call
    );
  const rows = () =>
    t.prisma.aiUsage.findMany({ orderBy: { createdAt: 'asc' } });

  beforeEach(async () => {
    vi.stubEnv('OPENROUTER_API_KEY', 'test-key');
    vi.stubEnv('AI_MODE', 'on');
    vi.stubEnv('BILLING_ENABLED', 'true');
    vi.stubEnv('AI_DAILY_USD', '3');
    vi.stubEnv('AI_MONTHLY_USD', '30');
    vi.stubEnv('BILLING_ADMIN_EMAIL', 'admin@example.test');
    t.state.texts = 3;
    t.notifications.sendEmail.mockClear();
    await t.clear();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });
  afterAll(async () => {
    await t.prisma.$disconnect();
  });

  it.each([
    ['off', 'key', false],
    ['off', 'key', true],
    ['', 'key', true],
    ['on', '', true],
    ['admin', 'key', false],
  ])(
    'refuses with AI_MODE=%s key=%s superadmin=%s',
    async (mode, key, admin) => {
      vi.stubEnv('AI_MODE', mode);
      vi.stubEnv('OPENROUTER_API_KEY', key);
      const call = vi.fn(answer());
      await expect(run(call, { isSuperAdmin: admin })).rejects.toMatchObject({
        status: 403,
        response: { code: 'AI_OFF' },
      });
      expect(call).not.toHaveBeenCalled();
      expect(await rows()).toHaveLength(0);
    }
  );

  it('is not switched on by an OpenAI key', async () => {
    vi.stubEnv('OPENROUTER_API_KEY', '');
    vi.stubEnv('OPENAI_API_KEY', 'test-key');
    await expect(run()).rejects.toMatchObject({ status: 403 });
  });

  it('lets a superadmin in when the mode is admin', async () => {
    vi.stubEnv('AI_MODE', 'admin');
    expect(await run(answer(0.01), { isSuperAdmin: true })).toBe('done');
  });

  it('records the cost the provider reports', async () => {
    await run(answer(0.0123));
    expect(await rows()).toMatchObject([
      {
        organizationId: 'ai-org',
        userId: 'ai-user',
        feature: 'composer',
        kind: 'text',
        model: 'm',
        status: 'DONE',
        tokensIn: 10,
        tokensOut: 20,
        costMicros: 12300,
      },
    ]);
  });

  it.each([
    ['text', 50000],
    ['picture', 200000],
    ['translation', 5000],
  ])('settles a %s without a cost at the reservation', async (kind, micros) => {
    await run(answer(undefined), {}, kind);
    expect((await rows())[0].costMicros).toBe(micros);
  });

  it('releases the reservation when the provider refused', async () => {
    await expect(
      run(async () => {
        throw new AiProviderError(500, false);
      })
    ).rejects.toMatchObject({ status: 503 });
    expect(await rows()).toMatchObject([{ status: 'RELEASED', costMicros: 0 }]);
  });

  it('keeps the money counted when the provider may have charged', async () => {
    await expect(
      run(async () => {
        throw new Error('socket closed');
      })
    ).rejects.toMatchObject({ status: 503 });
    expect(await rows()).toMatchObject([
      { status: 'FAILED', costMicros: 50000 },
    ]);
  });

  it('charges an unusable answer and says so', async () => {
    await expect(
      run(async () => ({
        value: null,
        costUsd: 0.02,
        tokensIn: 1,
        tokensOut: 1,
      }))
    ).rejects.toMatchObject({ status: 503 });
    expect(await rows()).toMatchObject([
      { status: 'FAILED', costMicros: 20000 },
    ]);
  });

  it('limits texts per month, failed ones not counted', async () => {
    await expect(
      run(async () => {
        throw new AiProviderError(500, false);
      })
    ).rejects.toBeTruthy();
    await run();
    await run();
    await run();
    await expect(run()).rejects.toMatchObject({
      status: 403,
      response: { code: 'AI_LIMIT' },
    });
    // another organization has its own
    expect(await run(answer(), { organizationId: 'ai-org-2' })).toBe('done');
    // pictures are counted by credits, not here
    expect(await run(answer(), {}, 'picture')).toBe('done');
  });

  it('does not count translations towards the texts of the plan', async () => {
    t.state.texts = 1;
    await run(answer(), {}, 'translation');
    await run(answer(), {}, 'translation');
    expect(await run()).toBe('done');
    // and they go on when the texts are used up
    expect(await run(answer(), {}, 'translation')).toBe('done');
  });

  it('has no monthly limit per organization without billing', async () => {
    vi.stubEnv('BILLING_ENABLED', '');
    vi.stubEnv('STRIPE_SECRET_KEY', '');
    vi.stubEnv('PRODAMUS_URL', '');
    t.state.texts = 0;
    expect(await run()).toBe('done');
  });

  it('gives the last request to one of the concurrent ones', async () => {
    t.state.texts = 1;
    const results = await Promise.allSettled(
      [1, 2, 3, 4, 5].map((i) => run(answer(), { userId: `u${i}` }))
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await rows()).toHaveLength(1);
  });

  it('limits a person to 20 calls a minute', async () => {
    t.state.texts = 100;
    for (let i = 0; i < 20; i++) {
      await run();
    }
    await expect(run()).rejects.toMatchObject({
      status: 429,
      response: { code: 'AI_BUSY' },
    });
    expect(await run(answer(), { userId: 'someone-else' })).toBe('done');
  });

  it.each(['AI_DAILY_USD', 'AI_MONTHLY_USD'])(
    'stops at %s and writes the admin once',
    async (name) => {
      t.state.texts = 100;
      vi.stubEnv(name, '0.12');
      await run(answer(0.05), { organizationId: 'a' });
      await run(answer(0.02), { organizationId: 'b' });
      // 0.07 spent and 0.05 to reserve: exactly the limit still fits
      await run(answer(0.05), { organizationId: 'c' });
      for (let i = 0; i < 2; i++) {
        await expect(run()).rejects.toMatchObject({
          status: 503,
          response: { code: 'AI_UNAVAILABLE' },
        });
      }
      expect(t.notifications.sendEmail).toHaveBeenCalledTimes(1);
      expect(t.notifications.sendEmail.mock.calls[0][0]).toBe(
        'admin@example.test'
      );
    }
  );

  it('counts running reservations against the instance limit', async () => {
    t.state.texts = 100;
    vi.stubEnv('AI_DAILY_USD', '0.1');
    const results = await Promise.allSettled(
      [1, 2, 3, 4, 5].map((i) => run(answer(0.05), { userId: `u${i}` }))
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(2);
  });

  it('writes the admin once a day when the key has no credit', async () => {
    for (let i = 0; i < 2; i++) {
      await expect(
        run(async () => {
          throw new AiProviderError(402, false);
        })
      ).rejects.toMatchObject({ response: { code: 'AI_UNAVAILABLE' } });
    }
    expect(t.notifications.sendEmail).toHaveBeenCalledTimes(1);
  });

  it('refuses when the usage cannot be stored', async () => {
    vi.spyOn(t.repository, 'reserve').mockRejectedValueOnce(new Error('down'));
    const call = vi.fn(answer());
    await expect(run(call)).rejects.toMatchObject({ status: 503 });
    expect(call).not.toHaveBeenCalled();
  });

  it('refuses when the plan cannot be read', async () => {
    t.limits.getContext.mockRejectedValueOnce(new Error('down'));
    const call = vi.fn(answer());
    await expect(run(call)).rejects.toMatchObject({ status: 503 });
    expect(call).not.toHaveBeenCalled();
  });

  it('says what is left and what was spent', async () => {
    await run(answer(0.5));
    expect(await t.service.textUsage('ai-org')).toEqual({ limit: 3, left: 2 });
    expect(await t.service.summary()).toMatchObject({
      today: { costUsd: 0.5, calls: 1 },
      month: { costUsd: 0.5, calls: 1 },
      features: [{ feature: 'composer', costUsd: 0.5, calls: 1 }],
      organizations: [{ organizationId: 'ai-org', costUsd: 0.5, calls: 1 }],
      limits: { dailyUsd: 3, monthlyUsd: 30 },
    });
  });
});
