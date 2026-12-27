// The whole way from an inbox sync to a sent reply, over the real
// repositories and services and a throwaway database. The platform, temporal
// and the mails are fakes
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { PrismaClient } from '@prisma/client';
import { InboxError } from '@gitroom/nestjs-libraries/integrations/social/social.integrations.interface';
import { setup, databaseUrl } from './test.replies.db';

describe.skipIf(!databaseUrl)('keyword auto-replies (Postgres)', () => {
  const prisma = new PrismaClient({ datasourceUrl: databaseUrl });
  let t: Awaited<ReturnType<typeof setup>>;

  beforeEach(async () => {
    vi.stubEnv('POLLED_AUTOMATIONS', 'true');
    vi.stubEnv('AUTOMATIONS_VERIFY_TOKEN', '');
    vi.stubEnv('BILLING_ENABLED', 'true');
    t = await setup(prisma);
  });
  afterEach(() => vi.unstubAllEnvs());
  afterAll(() => prisma.$disconnect());

  const run = async (comments: any[]) => {
    await t.sync(comments);
    await t.work();
  };

  it('answers a new comment with the keyword, once, and stores it', async () => {
    await t.automation();
    await run([t.comment('k1')]);
    expect(t.provider.inboxReply).toHaveBeenCalledTimes(1);
    expect(t.provider.inboxReply.mock.calls[0][1]).toEqual({
      commentId: t.id('k1'),
      threadId: t.id('k1'),
      postId: 'p1',
    });
    const items = await t.items();
    expect(
      items.find((i) => i.commentId === t.id('k1'))?.answeredAt
    ).toBeTruthy();
    expect(items.filter((i) => i.isOwn)).toHaveLength(1);
    expect((await t.runs())[0].status).toBe('SENT');

    // the next sync reads our reply: not stored twice, not answered
    await run([
      t.comment('k1'),
      t.comment(t.sentId(), {
        id: t.sentId(),
        isOwn: true,
        parentId: t.id('k1'),
        threadId: t.id('k1'),
      }),
    ]);
    expect(t.provider.inboxReply).toHaveBeenCalledTimes(1);
    expect((await t.items()).filter((i) => i.isOwn)).toHaveLength(1);
  });

  it('runs the automation picked for a post', async () => {
    const automation = await t.automation({ channels: [] });
    await t.post('p1', automation.id);
    await run([t.comment('k1'), t.comment('k2', { postId: 'other' })]);
    expect(t.provider.inboxReply).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['without the keyword', { text: 'nice' }],
    ['of the channel itself', { isOwn: true }],
    ['that cannot be replied to', { canReply: false }],
    ['older than a day', { publishedAt: new Date(Date.now() - 25 * 3600_000) }],
  ])('never answers a comment %s', async (_, extra) => {
    await t.automation();
    await run([t.comment('k1', extra)]);
    expect(t.provider.inboxReply).not.toHaveBeenCalled();
    expect(await t.runs()).toHaveLength(0);
  });

  it('never answers a comment older than the activation, also after an edit', async () => {
    const automation = await t.automation({ activated: false });
    const old = t.comment('k1', { publishedAt: new Date(Date.now() - 60_000) });
    await t.services.automations.changeActivation(t.orgId, automation.id, true);
    await t.services.automations.createOrUpdateAutomation(
      t.orgId,
      t.body({ trigger: { match: 'any', keywords: [] } }),
      automation.id
    );
    await run([old]);
    expect(t.provider.inboxReply).not.toHaveBeenCalled();
  });

  it('never answers on the first sync of a channel', async () => {
    await t.automation();
    await t.forgetSync();
    await run([t.comment('k1')]);
    expect(t.provider.inboxReply).not.toHaveBeenCalled();
  });

  it('never answers a comment the team answered in the same read', async () => {
    await t.automation();
    await run([
      t.comment('k1'),
      t.comment('mine', {
        isOwn: true,
        parentId: t.id('k1'),
        threadId: t.id('k1'),
        answers: [t.id('k1')],
      }),
    ]);
    expect(t.provider.inboxReply).not.toHaveBeenCalled();
  });

  it('never answers a comment that was answered before its turn', async () => {
    await t.automation();
    await t.sync([t.comment('k1')]);
    await prisma.inboxItem.updateMany({
      where: { organizationId: t.orgId },
      data: { answeredAt: new Date() },
    });
    await t.work();
    expect(t.provider.inboxReply).not.toHaveBeenCalled();
    expect((await t.runs())[0].status).toBe('SKIPPED');
  });

  it('never answers a reply to its own auto-reply', async () => {
    await t.automation();
    await run([t.comment('k1')]);
    await run([
      t.comment('k2', {
        authorName: 'other-bot',
        threadId: t.id('k1'),
        parentId: t.sentId(),
      }),
    ]);
    // a flat thread names the top comment as the parent
    await run([
      t.comment('k3', {
        authorName: 'third',
        threadId: t.id('k1'),
        parentId: t.id('k1'),
      }),
    ]);
    expect(t.provider.inboxReply).toHaveBeenCalledTimes(1);
  });

  it('queues one run when two syncs overlap', async () => {
    await t.automation();
    await Promise.all([t.sync([t.comment('k1')]), t.sync([t.comment('k1')])]);
    await t.work();
    expect(await t.runs()).toHaveLength(1);
    expect(t.provider.inboxReply).toHaveBeenCalledTimes(1);
  });

  it('answers a person once a day', async () => {
    await t.automation();
    await run([t.comment('k1'), t.comment('k2', { postId: 'p2' })]);
    expect(t.provider.inboxReply).toHaveBeenCalledTimes(1);
  });

  it('stops at the daily cap of the channel without notices', async () => {
    await t.automation();
    await t.pastSends(20);
    await run([t.comment('k1')]);
    expect(t.provider.inboxReply).not.toHaveBeenCalled();
    const skipped = (await t.runs()).find((r) => r.eventId === t.id('k1'));
    expect(skipped).toMatchObject({
      status: 'SKIPPED',
      reason: 'The daily limit of automatic replies of this channel is reached',
    });
    expect(t.notifications.inAppNotification).not.toHaveBeenCalled();
  });

  it('queues nothing on a plan without runs', async () => {
    await t.automation();
    await prisma.accessGrant.deleteMany({ where: { organizationId: t.orgId } });
    await run([t.comment('k1')]);
    expect(await t.runs()).toHaveLength(0);
  });

  it('works from a one-time plan', async () => {
    await prisma.accessGrant.updateMany({
      where: { organizationId: t.orgId },
      data: { type: 'PLAN', plan: 'STANDARD' },
    });
    await t.automation();
    await run([t.comment('k1')]);
    expect(t.provider.inboxReply).toHaveBeenCalledTimes(1);
  });

  it('does nothing while the switch is off', async () => {
    await t.automation();
    vi.stubEnv('POLLED_AUTOMATIONS', '');
    await run([t.comment('k1')]);
    expect(t.provider.inboxReply).not.toHaveBeenCalled();
    expect(await t.runs()).toHaveLength(0);
  });

  it('skips a queued run when the switch is turned off', async () => {
    await t.automation();
    await t.sync([t.comment('k1')]);
    vi.stubEnv('POLLED_AUTOMATIONS', '');
    await t.work();
    expect(t.provider.inboxReply).not.toHaveBeenCalled();
  });

  it('records a failed send and tells the team in Russian', async () => {
    await t.automation({ language: 'ru' });
    t.provider.inboxReply.mockRejectedValue(
      new InboxError('quota', 'Threads limit reached, try again later')
    );
    await run([t.comment('k1')]);
    expect((await t.runs())[0]).toMatchObject({
      status: 'FAILED',
      reason: 'Threads limit reached, try again later',
    });
    expect(t.notifications.inAppNotification.mock.calls[0][2]).toContain(
      'Достигнут лимит Threads'
    );
  });

  it('does not break the sync when queuing fails', async () => {
    await t.automation();
    t.signal.mockRejectedValue(new Error('down'));
    await t.sync([t.comment('k1')]);
    const sync = await prisma.inboxSync.findFirst({
      where: { organizationId: t.orgId },
    });
    expect(sync?.errorCode).toBeNull();
    expect(await t.runs()).toHaveLength(0);
  });

  it('offers only the public reply', async () => {
    const types = t.services.automations.getAutomationTypes();
    expect(types.map((p) => p.identifier)).toEqual(['youtube']);
    expect(types[0].actions.map((a) => a.type)).toEqual(['reply']);
    await expect(
      t.services.automations.createOrUpdateAutomation(
        t.orgId,
        t.body({ dm: ['hi'] })
      )
    ).rejects.toThrow('does not support private messages');
  });

  it('erases names and texts of old runs', async () => {
    await t.automation();
    await run([t.comment('k1')]);
    await prisma.automationRun.updateMany({
      where: { organizationId: t.orgId },
      data: { createdAt: new Date(Date.now() - 30 * 24 * 3600_000) },
    });
    await t.services.automations.cleanupRuns();
    expect((await t.runs())[0]).toMatchObject({ text: '', senderName: null });
  });

  it('does not count erased old runs against the daily cap', async () => {
    await t.automation();
    await t.pastSends(20);
    await prisma.automationRun.updateMany({
      where: { organizationId: t.orgId },
      data: { createdAt: new Date(Date.now() - 30 * 24 * 3600_000) },
    });
    await t.services.automations.cleanupRuns();
    await run([t.comment('k1')]);
    expect(t.provider.inboxReply).toHaveBeenCalledTimes(1);
  });
});
