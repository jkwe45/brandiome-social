import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Context, databaseUrl, HOUR, setup } from './test.approvals.db';

describe.skipIf(!databaseUrl)('approval links (Postgres)', () => {
  let ctx: Context;

  beforeAll(() => {
    ctx = setup();
  });

  beforeEach(() => {
    process.env.FRONTEND_URL = 'https://app.example.test';
    ctx.notifications.inAppNotification.mockClear();
    ctx.startWorkflow.mockClear();
  });

  afterAll(async () => {
    await ctx?.prisma.$disconnect();
  });

  const setupLink = async () => {
    const org = await ctx.createOrg();
    const thread = await ctx.addThread(org);
    const link = await ctx.share(org, [thread.id]);
    return { org, thread, link };
  };

  it('makes an unguessable link and restarts the waiting workflow', async () => {
    const { org, thread, link } = await setupLink();

    expect(link.url).toMatch(
      /^https:\/\/app\.example\.test\/approve\/[A-Za-z0-9_-]{43}$/
    );
    expect(ctx.startWorkflow).toHaveBeenCalledWith(
      'x',
      thread.id,
      org.id,
      'QUEUE'
    );
    const [listed] = await ctx.team.links(org.id);
    expect(listed).toMatchObject({
      id: link.id,
      name: 'Client',
      url: link.url,
    });
    expect(listed.posts).toEqual([
      expect.objectContaining({
        postId: thread.id,
        content: 'first',
        state: 'QUEUE',
        approval: expect.objectContaining({ status: 'PENDING' }),
      }),
    ]);
  });

  it.each(['another organization', 'a comment', 'a published post'])(
    'refuses %s',
    async (kind) => {
      const org = await ctx.createOrg();
      const other = await ctx.createOrg();
      const thread = await ctx.addThread(
        kind === 'another organization' ? other : org,
        ['a', 'b'],
        { state: kind === 'a published post' ? 'PUBLISHED' : 'QUEUE' }
      );
      const id = kind === 'a comment' ? thread.ids[1] : thread.id;

      await expect(ctx.share(org, [id])).rejects.toMatchObject({
        status: 400,
      });
      expect(
        await ctx.prisma.postApproval.count({ where: { postId: id } })
      ).toBe(0);
    }
  );

  it('lists candidates of the organization and of one customer', async () => {
    const org = await ctx.createOrg();
    const late = await ctx.addThread(org, ['later'], {
      publishDate: new Date(Date.now() + 72 * HOUR),
    });
    const draft = await ctx.addThread(org, ['old draft'], {
      state: 'DRAFT',
      publishDate: new Date(Date.now() - HOUR),
    });
    await ctx.addThread(org, ['sent'], { state: 'PUBLISHED' });
    await ctx.addThread(org, ['missed'], {
      publishDate: new Date(Date.now() - HOUR),
    });

    const list = await ctx.team.candidates(org.id);
    expect(list.map((p) => p.id)).toEqual([draft.id, late.id]);
    expect(list[0]).toMatchObject({
      content: 'old draft',
      approval: null,
      integration: { id: org.channel, name: 'Bakery', customerId: null },
    });
    expect(await ctx.team.candidates(org.id, 'nobody')).toEqual([]);
  });

  it('answers unknown and revoked links the same way', async () => {
    const { org, thread, link } = await setupLink();
    const unknown = await ctx.review
      .view('a'.repeat(43))
      .catch((err) => err.getResponse());
    await ctx.team.revokeLink(org.id, link.id);
    const revoked = await ctx.review
      .view(link.token)
      .catch((err) => err.getResponse());

    expect(unknown).toMatchObject({ statusCode: 404 });
    expect(revoked).toEqual(unknown);
    await expect(
      ctx.review.decide(link.token, thread.id, {
        decision: 'APPROVED',
        displayName: 'A',
        version: 'v',
      })
    ).rejects.toMatchObject({ status: 404 });
    // the requirement stays
    expect(await ctx.statusOf(org, thread.id)).toBe('PENDING');
  });

  it('only revokes and cancels within the organization', async () => {
    const { org, thread, link } = await setupLink();
    const other = await ctx.createOrg();

    await expect(ctx.team.revokeLink(other.id, link.id)).rejects.toMatchObject({
      status: 404,
    });
    await ctx.team.cancel(other.id, thread.id);
    expect(await ctx.statusOf(org, thread.id)).toBe('PENDING');
    expect(await ctx.team.badges(other.id, [thread.id])).toEqual({});

    await ctx.team.cancel(org.id, thread.id);
    expect(await ctx.statusOf(org, thread.id)).toBeUndefined();
    expect((await ctx.review.view(link.token)).posts).toEqual([]);
  });

  it('does not decide a post outside the link', async () => {
    const { org, link } = await setupLink();
    const other = await ctx.addThread(org);
    await ctx.share(org, [other.id]);

    await expect(
      ctx.review.decide(link.token, other.id, {
        decision: 'APPROVED',
        displayName: 'A',
        version: 'v',
      })
    ).rejects.toMatchObject({ status: 404 });
  });

  it('refuses a decision on a text the client no longer sees', async () => {
    const { org, thread, link } = await setupLink();
    const [{ version }] = (await ctx.review.view(link.token)).posts;
    await ctx.prisma.post.update({
      where: { id: thread.id },
      data: { content: 'edited meanwhile' },
    });

    await expect(
      ctx.review.decide(link.token, thread.id, {
        decision: 'APPROVED',
        displayName: 'A',
        version,
      })
    ).rejects.toMatchObject({ status: 409 });
    expect(await ctx.statusOf(org, thread.id)).toBe('PENDING');
  });

  it('does not decide a published post', async () => {
    const { thread, link } = await setupLink();
    const [{ version }] = (await ctx.review.view(link.token)).posts;
    await ctx.prisma.post.update({
      where: { id: thread.id },
      data: { state: 'PUBLISHED' },
    });

    await expect(
      ctx.review.decide(link.token, thread.id, {
        decision: 'APPROVED',
        displayName: 'A',
        version,
      })
    ).rejects.toMatchObject({ status: 400 });
  });

  it('saves a request for changes as a guest comment and tells the team once', async () => {
    const { org, thread, link } = await setupLink();
    await ctx.decide(link.token, thread.id, 'CHANGES', 'Fix the <price>');
    const again = await ctx.decide(
      link.token,
      thread.id,
      'CHANGES',
      'Fix the <price>'
    );

    expect(again).toMatchObject({
      status: 'CHANGES',
      decidedByName: 'Anna',
      comment: 'Fix the <price>',
    });
    const comments = await ctx.prisma.comments.findMany({
      where: { postId: thread.id },
    });
    expect(comments).toEqual([
      expect.objectContaining({
        content: 'Fix the <price>',
        displayName: 'Anna',
        userId: null,
        organizationId: org.id,
      }),
    ]);
    expect(ctx.notifications.inAppNotification).toHaveBeenCalledTimes(1);
    const [, , message] = ctx.notifications.inAppNotification.mock.calls[0];
    expect(message).not.toContain('<');

    await ctx.decide(link.token, thread.id);
    expect(ctx.notifications.inAppNotification).toHaveBeenCalledTimes(2);
    expect(await ctx.statusOf(org, thread.id)).toBe('APPROVED');
  });

  it('keeps one of two decisions made at the same moment', async () => {
    const { thread } = await setupLink();
    const record = (await ctx.repository.findByPost(
      (await ctx.prisma.post.findUnique({ where: { id: thread.id } }))!
        .organizationId,
      thread.id
    ))!;
    const data = {
      status: 'APPROVED' as const,
      contentHash: 'h',
      approvedPublishDate: null as Date | null,
      decidedByName: 'A',
      decidedAt: new Date(),
      comment: null as string | null,
    };

    const results = await Promise.all([
      ctx.repository.saveDecision(record, data),
      ctx.repository.saveDecision(record, { ...data, status: 'CHANGES' }),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  it('removes everything of a deleted organization', async () => {
    const { org } = await setupLink();
    await ctx.repository.deleteOrganizationData(org.id);

    const where = { organizationId: org.id };
    expect(await ctx.prisma.postApproval.count({ where })).toBe(0);
    expect(await ctx.prisma.approvalLink.count({ where })).toBe(0);
  });
});
