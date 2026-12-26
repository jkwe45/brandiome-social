import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import {
  Context,
  databaseUrl,
  fakeTelegram,
  HOUR,
  setup,
} from './test.alerts.db';

process.env.JWT_SECRET = 'test-secret';
process.env.FRONTEND_URL = 'https://app.example.com';

const DAY = 24 * HOUR;
const soon = () => new Date(Date.now() + 3 * DAY);

describe.skipIf(!databaseUrl)('channel health and warnings', () => {
  let ctx: Context;
  let telegram: ReturnType<typeof fakeTelegram>;

  beforeAll(() => {
    ctx = setup();
  });

  beforeEach(() => {
    process.env.TELEGRAM_ALERTS_TOKEN = 'alerts-token';
    telegram = fakeTelegram();
  });

  afterAll(async () => {
    vi.unstubAllGlobals();
    await ctx.prisma.$disconnect();
  });

  const state = async (orgId: string, id: string) =>
    (await ctx.health.channels(orgId)).channels.find((c) => c.id === id)!;

  it('returns the contract of channels and failures', async () => {
    const org = await ctx.createOrg();
    const { postId } = await ctx.failed(org, { error: 'Too long' });

    const { failures } = await ctx.health.failures(org.id);
    expect(failures).toEqual([
      {
        id: expect.any(String),
        postId,
        content: 'Fresh bread & rolls',
        publishDate: expect.any(String),
        createdAt: expect.any(String),
        reason: 'rejected',
        detail: 'Too long',
        outcome: 'NOT_PUBLISHED',
        canRetry: true,
        integration: {
          id: org.channel,
          name: 'Bakery',
          picture: '',
          providerIdentifier: 'x',
        },
      },
    ]);
    const { channels } = await ctx.health.channels(org.id);
    expect(channels).toEqual([
      {
        id: org.channel,
        name: 'Bakery',
        picture: '',
        providerIdentifier: 'x',
        customer: null,
        state: 'FAILING',
        expiresAt: null,
        lastPublishedAt: null,
        lastFailure: failures[0],
      },
    ]);
  });

  it('is OK again after a later publication', async () => {
    const org = await ctx.createOrg();
    await ctx.failed(org);
    await ctx.addPost(org, {
      state: 'PUBLISHED',
      publishedAt: new Date(Date.now() + 1000),
    });

    expect((await state(org.id, org.channel)).state).toBe('OK');
  });

  it('tells the states apart', async () => {
    const org = await ctx.createOrg();
    const disabled = await ctx.addChannel(org.id, { disabled: true });
    const reconnect = await ctx.addChannel(org.id, { refreshNeeded: true });
    const expiring = await ctx.addChannel(org.id, {
      providerIdentifier: 'facebook',
      tokenExpiration: soon(),
    });
    const renews = await ctx.addChannel(org.id, { tokenExpiration: soon() });

    expect((await state(org.id, disabled)).state).toBe('DISABLED');
    expect((await state(org.id, reconnect)).state).toBe('RECONNECT');
    expect(await state(org.id, expiring)).toMatchObject({
      state: 'EXPIRING',
      expiresAt: expect.any(String),
    });
    expect(await state(org.id, renews)).toMatchObject({
      state: 'OK',
      expiresAt: null,
    });
  });

  it('lists only the last 30 days', async () => {
    const org = await ctx.createOrg();
    const { failure } = await ctx.failed(org);
    await ctx.prisma.postFailure.update({
      where: { id: failure.id },
      data: { createdAt: new Date(Date.now() - 31 * DAY) },
    });

    expect((await ctx.health.failures(org.id)).failures).toEqual([]);
  });

  it('warns once about a disconnected channel, again after the next one', async () => {
    const org = await ctx.createOrg();
    const channel = await ctx.addChannel(org.id, { refreshNeeded: true });
    await ctx.warnings.sweep();
    await ctx.warnings.sweep();
    expect(telegram.messages(org.chatId)).toHaveLength(1);
    expect(telegram.messages(org.chatId)[0].body.reply_markup).toBeUndefined();

    const flag = (refreshNeeded: boolean) =>
      ctx.prisma.integration.update({
        where: { id: channel },
        data: { refreshNeeded },
      });
    await flag(false);
    await ctx.warnings.sweep();
    await flag(true);
    await ctx.warnings.sweep();
    expect(telegram.messages(org.chatId)).toHaveLength(2);
  });

  it('warns once about access that cannot be renewed, never otherwise', async () => {
    const org = await ctx.createOrg();
    // renews itself, renews on demand, too far away
    await ctx.addChannel(org.id, {
      providerIdentifier: 'threads',
      tokenExpiration: soon(),
    });
    await ctx.addChannel(org.id, { tokenExpiration: soon() });
    await ctx.addChannel(org.id, {
      providerIdentifier: 'facebook',
      tokenExpiration: new Date(Date.now() + 30 * DAY),
    });
    await ctx.warnings.sweep();
    expect(telegram.messages(org.chatId)).toHaveLength(0);

    await ctx.addChannel(org.id, {
      providerIdentifier: 'facebook',
      tokenExpiration: soon(),
    });
    await ctx.warnings.sweep();
    await ctx.warnings.sweep();
    expect(telegram.messages(org.chatId)).toHaveLength(1);
  });

  it('warns once about a late post, also of a disabled channel', async () => {
    const org = await ctx.createOrg();
    const disabled = await ctx.addChannel(org.id, { disabled: true });
    const queued = (minutes: number, extra = {}) =>
      ctx.addPost(org, {
        state: 'QUEUE',
        publishDate: new Date(Date.now() - minutes * 60 * 1000),
        ...extra,
      });
    await queued(30);
    await queued(8 * 24 * 60);
    await queued(90, { state: 'DRAFT' });
    await ctx.warnings.sweep();
    expect(telegram.messages(org.chatId)).toHaveLength(0);

    await queued(90, { integrationId: disabled });
    await ctx.warnings.sweep();
    await ctx.warnings.sweep();
    expect(telegram.messages(org.chatId)).toHaveLength(1);
    expect(telegram.messages(org.chatId)[0].body.reply_markup).toBeUndefined();
  });

  it('gives a retried post its hour', async () => {
    const org = await ctx.createOrg();
    const { failure } = await ctx.failed(
      org,
      {},
      { publishDate: new Date(Date.now() - 5 * HOUR) }
    );
    ctx.startWorkflow.mockResolvedValue(undefined);
    await ctx.retries.retry(org.id, failure.id, org.user);
    telegram.sent.length = 0;
    await ctx.warnings.sweep();

    expect(telegram.messages(org.chatId)).toHaveLength(0);
  });

  it('keeps a warning for somebody who links later', async () => {
    const org = await ctx.createOrg();
    await ctx.alerts.deleteUserData(org.user);
    await ctx.addChannel(org.id, { refreshNeeded: true });
    await ctx.warnings.sweep();
    await ctx.addUser(org.id, org.chatId);
    await ctx.warnings.sweep();

    expect(telegram.messages(org.chatId)).toHaveLength(1);
  });

  it('does nothing without the bot', async () => {
    delete process.env.TELEGRAM_ALERTS_TOKEN;
    const org = await ctx.createOrg();
    await ctx.addChannel(org.id, { refreshNeeded: true });
    await ctx.warnings.sweep();

    expect(telegram.fetch).not.toHaveBeenCalled();
  });

  it('forgets the platform message of a deleted post', async () => {
    const org = await ctx.createOrg();
    const { postId, failure } = await ctx.failed(org, { error: 'account @a' });
    await ctx.prisma.post.update({
      where: { id: postId },
      data: { deletedAt: new Date() },
    });
    await ctx.warnings.sweep();

    expect(
      (await ctx.prisma.postFailure.findUnique({ where: { id: failure.id } }))!
        .detail
    ).toBeNull();
  });

  it('cleans up with the organization and the account', async () => {
    const org = await ctx.createOrg();
    await ctx.addChannel(org.id, { refreshNeeded: true });
    await ctx.failed(org);
    await ctx.warnings.sweep();

    await ctx.repository.deleteOrganizationData(org.id);
    await ctx.alerts.deleteOrganizationData(org.id);
    await ctx.alerts.deleteUserData(org.user);

    const where = { organizationId: org.id };
    expect(await ctx.prisma.postFailure.count({ where })).toBe(0);
    expect(await ctx.prisma.channelWarning.count({ where })).toBe(0);
    expect(await ctx.alerts.findLink(org.user)).toBeNull();
  });
});
