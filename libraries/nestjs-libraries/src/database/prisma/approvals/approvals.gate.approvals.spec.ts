import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { Context, databaseUrl, HOUR, setup } from './test.approvals.db';

describe.skipIf(!databaseUrl)('publish gate (Postgres)', () => {
  let ctx: Context;

  beforeAll(() => {
    ctx = setup();
  });

  beforeEach(() => {
    process.env.FRONTEND_URL = 'https://app.example.test';
    ctx.notifications.inAppNotification.mockClear();
  });

  afterAll(async () => {
    await ctx?.prisma.$disconnect();
  });

  const hold = async (org: { id: string; channel: string }, id: string) =>
    ctx.gate.hold(org.id, id, (await ctx.snapshot(org, id)) as any);
  const stateOf = async (id: string) =>
    (await ctx.prisma.post.findUnique({ where: { id } }))!.state;

  it('passes a post nobody has to approve', async () => {
    const org = await ctx.createOrg();
    const thread = await ctx.addThread(org);

    expect(await hold(org, thread.id)).toBe(false);
    expect(await stateOf(thread.id)).toBe('QUEUE');
  });

  it('passes an approved post', async () => {
    const org = await ctx.createOrg();
    const thread = await ctx.addThread(org);
    const link = await ctx.share(org, [thread.id]);
    await ctx.decide(link.token, thread.id);
    ctx.notifications.inAppNotification.mockClear();

    expect(await hold(org, thread.id)).toBe(false);
    expect(await stateOf(thread.id)).toBe('QUEUE');
    expect(ctx.notifications.inAppNotification).not.toHaveBeenCalled();
  });

  it.each(['PENDING', 'CHANGES', 'OUTDATED'])(
    'holds a %s post as a draft and tells the team once',
    async (expected) => {
      const org = await ctx.createOrg();
      const thread = await ctx.addThread(org);
      const link = await ctx.share(org, [thread.id]);
      if (expected === 'CHANGES') {
        await ctx.decide(link.token, thread.id, 'CHANGES', 'no');
      }
      if (expected === 'OUTDATED') {
        await ctx.decide(link.token, thread.id);
        await ctx.prisma.post.update({
          where: { id: thread.ids[1] },
          data: { content: 'edited' },
        });
      }
      expect(await ctx.statusOf(org, thread.id)).toBe(expected);
      ctx.notifications.inAppNotification.mockClear();

      expect(await hold(org, thread.id)).toBe(true);
      expect(await stateOf(thread.id)).toBe('DRAFT');
      // a retried activity
      expect(await hold(org, thread.id)).toBe(true);
      expect(await hold(org, thread.id)).toBe(true);
      expect(ctx.notifications.inAppNotification).toHaveBeenCalledTimes(1);
      expect(ctx.notifications.inAppNotification.mock.calls[0]).toEqual([
        org.id,
        "We couldn't post to x for Bakery",
        expect.stringContaining('moved to drafts'),
        true,
        false,
        'fail',
      ]);
    }
  );

  it('holds when what is about to be sent is not what was approved', async () => {
    const org = await ctx.createOrg();
    const thread = await ctx.addThread(org);
    const link = await ctx.share(org, [thread.id]);
    await ctx.decide(link.token, thread.id);
    const loaded = (await ctx.snapshot(org, thread.id)) as any[];

    expect(
      await ctx.gate.hold(org.id, thread.id, [
        { ...loaded[0], content: 'older text' },
        loaded[1],
      ])
    ).toBe(true);
  });

  it('gates every occurrence of a repeating post', async () => {
    const org = await ctx.createOrg();
    const thread = await ctx.addThread(org, ['weekly'], {
      publishDate: new Date(Date.now() + HOUR),
    });
    await ctx.prisma.post.update({
      where: { id: thread.id },
      data: { intervalInDays: 7 },
    });
    const link = await ctx.share(org, [thread.id]);
    await ctx.decide(link.token, thread.id);
    await ctx.prisma.post.update({
      where: { id: thread.id },
      data: { state: 'PUBLISHED' },
    });
    expect(await hold(org, thread.id)).toBe(false);

    await ctx.prisma.post.update({
      where: { id: thread.id },
      data: { content: 'edited' },
    });
    expect(await hold(org, thread.id)).toBe(true);
    expect(await stateOf(thread.id)).toBe('DRAFT');
  });

  it('fails instead of passing when the check cannot be made', async () => {
    const org = await ctx.createOrg();
    const thread = await ctx.addThread(org);
    const loaded = (await ctx.snapshot(org, thread.id)) as any;
    const broken = vi
      .spyOn(ctx.repository, 'findByPost')
      .mockRejectedValueOnce(new Error('database is away'));

    await expect(ctx.gate.hold(org.id, thread.id, loaded)).rejects.toThrow(
      'database is away'
    );
    broken.mockRestore();
  });

  it('holds for a new date when approved after the time, and then passes', async () => {
    const org = await ctx.createOrg();
    const thread = await ctx.addThread(org, ['late'], {
      publishDate: new Date(Date.now() - HOUR),
    });
    const link = await ctx.share(org, [thread.id]);
    expect(await hold(org, thread.id)).toBe(true);
    ctx.notifications.inAppNotification.mockClear();

    await ctx.decide(link.token, thread.id);
    expect(ctx.notifications.inAppNotification.mock.calls[0][2]).toContain(
      'choose a new time'
    );
    await ctx.posts.changeDate(
      org.id,
      thread.id,
      new Date(Date.now() + 72 * HOUR).toISOString()
    );
    await ctx.posts.changePostStatus(org.id, thread.id, 'schedule');

    expect(await ctx.statusOf(org, thread.id)).toBe('APPROVED');
    expect(await hold(org, thread.id)).toBe(false);
  });
});
