import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { databaseUrl, grant, setup } from './test.billing.db';
import { periodAt } from './limits';

describe.skipIf(!databaseUrl)('monthly quotas (Postgres)', () => {
  let ctx: ReturnType<typeof setup>;

  beforeAll(() => {
    ctx = setup();
  });

  beforeEach(async () => {
    process.env.BILLING_ENABLED = 'true';
    ctx.notifications.sendEmail.mockClear();
    await ctx.prisma.freePlanSettings.deleteMany();
  });

  afterAll(async () => {
    await ctx?.prisma.$disconnect();
  });

  const save = (
    integrationId: string,
    parts: number,
    extra: Record<string, unknown> = {}
  ) => ({
    integrationId,
    metered: false,
    ids: [] as string[],
    parts,
    date: new Date(),
    ...extra,
  });

  it('stops the free plan at 30 posts in the month of the post', async () => {
    const org = await ctx.createOrg(1);
    const channel = `${org.id}-c0`;
    for (let i = 0; i < 29; i++) {
      await ctx.addPost(org.id, channel);
    }

    await ctx.limits.assertPostQuota(org.id, [save(channel, 1)]);
    await expect(
      ctx.limits.assertPostQuota(org.id, [save(channel, 2)])
    ).rejects.toMatchObject({ response: { section: 'posts_per_month' } });
    // a later month is still empty
    await ctx.limits.assertPostQuota(org.id, [
      save(channel, 30, { date: new Date(Date.now() + 70 * 86400000) }),
    ]);
  });

  it('does not count drafts, deleted posts, edits or other organizations', async () => {
    await ctx.access.saveFreePlan('admin', {
      channels: 1,
      postsPerMonth: 1,
      aiImages: 0,
      xPosts: 0,
      teamMembers: false,
    });
    const org = await ctx.createOrg(1);
    const other = await ctx.createOrg(1);
    await ctx.addPost(other.id, `${other.id}-c0`);
    await ctx.addPost(org.id, `${org.id}-c0`, { state: 'DRAFT' });
    const channel = `${org.id}-c0`;

    await ctx.limits.assertPostQuota(org.id, [save(channel, 1)]);
    const post = await ctx.addPost(org.id, channel);
    await ctx.limits.assertPostQuota(org.id, [
      save(channel, 1, { ids: [post.id] }),
    ]);
    await expect(
      ctx.limits.assertPostQuota(org.id, [save(channel, 1)])
    ).rejects.toThrow();

    await ctx.prisma.post.update({
      where: { id: post.id },
      data: { state: 'PUBLISHED' },
    });
    // editing what is already out sends nothing new
    await ctx.limits.assertPostQuota(org.id, [
      save(channel, 5, { ids: [post.id] }),
    ]);
  });

  it('counts every part of an X thread, scheduled and published', async () => {
    const org = await ctx.createOrg(1, 'x');
    const channel = `${org.id}-c0`;
    await ctx.access.setAccess('admin', org.id, grant({ xPosts: 3 }));
    const metered = (parts: number) => save(channel, parts, { metered: true });

    await ctx.limits.assertPostQuota(org.id, [metered(3)]);
    await expect(
      ctx.limits.assertPostQuota(org.id, [metered(4)])
    ).rejects.toMatchObject({ response: { section: 'x_posts' } });

    await ctx.addPost(org.id, channel);
    expect(await ctx.limits.reserveMeteredPost(org.id, `${org.id}-sent`)).toBe(true);
    await ctx.limits.assertPostQuota(org.id, [metered(1)]);
    await expect(
      ctx.limits.assertPostQuota(org.id, [metered(2)])
    ).rejects.toThrow();
    expect((await ctx.limits.usage(org.id)).usage).toEqual({
      channels: 1,
      posts: 1,
      aiImages: 0,
      xPosts: 2,
    });
  });

  it('never sends more X posts than allowed, also in parallel, and a retry is free', async () => {
    const org = await ctx.createOrg(1, 'x');
    await ctx.access.setAccess('admin', org.id, grant({ xPosts: 3 }));

    const results = await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        ctx.limits.reserveMeteredPost(org.id, `${org.id}-${i}`)
      )
    );
    const sent = results.map((ok, i) => (ok ? i : -1)).filter((i) => i >= 0);

    expect(sent).toHaveLength(3);
    expect(
      await ctx.limits.reserveMeteredPost(org.id, `${org.id}-${sent[0]}`)
    ).toBe(true);
    await ctx.limits.releaseMeteredPost(org.id, `${org.id}-${sent[0]}`);
    expect(await ctx.limits.reserveMeteredPost(org.id, `${org.id}-new`)).toBe(
      true
    );
  });

  it('checks the new month when a scheduled thread is moved', async () => {
    await ctx.access.saveFreePlan('admin', {
      channels: 1,
      postsPerMonth: 2,
      aiImages: 0,
      xPosts: 0,
      teamMembers: false,
    });
    const org = await ctx.createOrg(1);
    const channel = `${org.id}-c0`;
    const next = new Date(Date.now() + 40 * 86400000);
    const first = await ctx.addPost(org.id, channel);
    await ctx.addPost(org.id, channel, { parentPostId: first.id });
    await ctx.addPost(org.id, channel, { publishDate: next });

    await expect(
      ctx.limits.assertDateChange(org.id, first.id, next)
    ).rejects.toThrow();
    await ctx.limits.assertDateChange(org.id, first.id, new Date());
    await ctx.limits.assertDateChange(org.id, 'unknown', next);
  });

  it('counts AI images of the running month against the grant', async () => {
    const org = await ctx.createOrg();
    await ctx.prisma.credits.create({
      data: { organizationId: org.id, credits: 2, type: 'ai_images' },
    });
    const { usage, period } = await ctx.limits.usage(org.id);
    expect(usage.aiImages).toBe(2);
    const created = (await ctx.prisma.organization.findUnique({
      where: { id: org.id },
    }))!.createdAt;
    expect(period).toEqual(periodAt(created, new Date()));
  });

  it('keeps the disabling when the email cannot be sent', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const org = await ctx.createOrg(2);
    ctx.notifications.sendEmail.mockRejectedValueOnce(new Error('down'));

    expect(await ctx.limits.disableExcessChannels(org.id, 1)).toHaveLength(1);
    expect(await ctx.enabled(org.id)).toHaveLength(1);
    spy.mockRestore();
  });
});
