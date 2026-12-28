import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { InboxRepository } from './inbox.repository';

const url = process.env.INBOX_TEST_DATABASE_URL;

describe.skipIf(!url)('InboxRepository (Postgres)', () => {
  let prisma: PrismaClient;
  let repository: InboxRepository;
  const run = `inbox-test-${Date.now()}`;
  const orgs = [`${run}-a`, `${run}-b`];
  const channels = [`${run}-ca`, `${run}-cb`];

  const comment = (commentId: string, extra: any = {}) => ({
    commentId,
    threadId: 't1',
    postId: 'p1',
    authorName: 'alice',
    text: 'hello',
    publishedAt: new Date('2026-01-01T10:00:00Z'),
    isOwn: false,
    canReply: true,
    ...extra,
  });
  // what others wrote, as the organization may see it
  const items = (org = orgs[0]) =>
    prisma.inboxItem.findMany({
      where: {
        organizationId: org,
        isOwn: false,
        integration: { deletedAt: null },
      },
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
    });
  const waiting = async (org = orgs[0]) =>
    (await repository.getWaitingCounts(org))[channels[orgs.indexOf(org)]] || 0;

  beforeAll(async () => {
    prisma = new PrismaClient({ datasourceUrl: url });
    const model = { model: prisma } as any;
    repository = new InboxRepository(model, model, model, model, model);
    for (const [i, id] of orgs.entries()) {
      await prisma.organization.create({ data: { id, name: id } });
      await prisma.integration.create({
        data: {
          id: channels[i],
          internalId: channels[i],
          organizationId: id,
          name: 'channel',
          providerIdentifier: 'youtube',
          type: 'social',
          token: 'fixture-token',
        },
      });
    }
    await repository.saveComments(orgs[0], channels[0], [comment('k1')]);
    await repository.saveComments(orgs[1], channels[1], [comment('k1')]);
  });

  afterAll(async () => {
    // the inbox rows go with their channel
    await prisma.integration.deleteMany({ where: { id: { in: channels } } });
    await prisma.organization.deleteMany({ where: { id: { in: orgs } } });
    await prisma.$disconnect();
  });

  it('never shows or changes another organization', async () => {
    const [mine] = await items();
    expect((await items()).map((i) => i.integrationId)).toEqual([channels[0]]);
    expect(await repository.getItem(orgs[1], mine.id)).toBeNull();
    expect(await repository.getThread(orgs[1], channels[0], 't1')).toHaveLength(
      0
    );
    expect(await repository.claimReply(orgs[1], mine.id, 'x1', true)).toBe(
      false
    );
    await repository.markPostRead(orgs[1], channels[0], 'p1');
    expect((await items())[0].readAt).toBeNull();
  });

  it('never returns the channel tokens', async () => {
    const channelList = await repository.getChannels(orgs[0], ['youtube']);
    const [mine] = await items();
    const headers = await repository.getPostHeaders(orgs[0], [
      { integrationId: channels[0], postId: 'p1' },
    ]);
    expect(headers[0].integration.name).toBe('channel');
    expect(JSON.stringify([channelList, mine, headers])).not.toContain(
      'fixture-token'
    );
  });

  it('lets one of concurrent sends through', async () => {
    const [mine] = await items();
    const results = await Promise.all(
      ['r1', 'r2', 'r3', 'r4'].map((id) =>
        repository.claimReply(orgs[0], mine.id, id, false)
      )
    );
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  it('needs an explicit choice after an unknown outcome', async () => {
    const [mine] = await items();
    await repository.setReplyState(orgs[0], mine.id, 'UNKNOWN');
    const claim = (id: string, again: boolean) =>
      repository.claimReply(orgs[0], mine.id, id, again);

    expect(await claim('u1', false)).toBe(false);
    expect(await claim('u1', true)).toBe(true);
    await repository.setReplyState(orgs[0], mine.id, 'FAILED');
    // the same request again is not a new send
    expect(await claim('u1', false)).toBe(false);
    expect(await claim('u2', false)).toBe(true);
    await repository.setReplyState(orgs[0], mine.id, 'SENT');
    expect(await claim('u3', false)).toBe(false);
  });

  it('keeps the team state on a new sync and marks answers', async () => {
    await repository.saveComments(orgs[0], channels[0], [comment('k2')]);
    await repository.markPostRead(orgs[0], channels[0], 'p1');
    await repository.saveComments(orgs[0], channels[0], [
      comment('k2', { text: 'edited' }),
      comment('o1', { isOwn: true, answers: ['k2'] }),
    ]);

    const k2 = (await items()).find((i) => i.commentId === 'k2')!;
    expect(k2.text).toBe('edited');
    expect(k2.readAt).not.toBeNull();
    expect(k2.answeredAt).not.toBeNull();
    expect((await items()).map((i) => i.commentId)).not.toContain('o1');
    expect(await repository.getThreadSizes(channels[0], ['t1'])).toEqual({
      t1: 3,
    });
  });

  it('treats a comment answered outside the app as read', async () => {
    const thread = { threadId: 'phone', postId: 'phone' };
    const question = comment('phone-1', thread);
    const other = comment('phone-2', thread);
    const own = comment('phone-own', {
      ...thread,
      isOwn: true,
      answers: ['phone-1'],
      publishedAt: new Date('2026-01-01T11:00:00Z'),
    });
    const stored = async (id: string) =>
      (await items()).find((i) => i.commentId === id)!;

    await repository.saveComments(orgs[0], channels[0], [question, other]);
    const before = (await repository.getWaitingCounts(orgs[0]))[channels[0]];
    await repository.saveComments(orgs[0], channels[0], [question, other, own]);

    expect((await stored('phone-1')).readAt).toEqual(own.publishedAt);
    expect((await stored('phone-2')).readAt).toBeNull();
    expect(await waiting()).toBe(before - 1);

    // answers found before this rule existed are put right by the next sync
    await prisma.inboxItem.updateMany({
      where: { commentId: 'phone-1', integrationId: channels[0] },
      data: { readAt: null },
    });
    await repository.saveComments(orgs[0], channels[0], [question, own]);
    expect((await stored('phone-1')).readAt).toEqual(own.publishedAt);

    await prisma.inboxItem.deleteMany({
      where: { integrationId: channels[0], threadId: 'phone' },
    });
  });

  it('tells a provider what is stored of its comments and posts', async () => {
    await repository.saveComments(orgs[1], channels[1], [
      comment('titled', { postId: 'p9', postTitle: 'Mugs', threadId: 't9' }),
    ]);

    expect(
      await repository.getKnown(channels[1], ['titled', 'unknown'])
    ).toEqual({ titled: { threadId: 't9' } });
    expect(await repository.getKnownPosts(channels[1], ['p9', 'p1'])).toEqual({
      p9: { title: 'Mugs' },
    });
    expect(await repository.getWaitingCounts(orgs[1])).toEqual({
      [channels[1]]: 2,
    });
    await prisma.inboxItem.deleteMany({
      where: { integrationId: channels[1], commentId: 'titled' },
    });
  });

  it('groups the comments of each post with what waits', async () => {
    const at = (hour: number) => new Date(Date.UTC(2026, 0, 2, hour));
    const post = { postId: 'g1', threadId: 'g1', postTitle: 'Mugs' };
    await repository.saveComments(orgs[0], channels[0], [
      comment('g-wait', { ...post, publishedAt: at(1), lead: true }),
      comment('g-done', { ...post, publishedAt: at(2) }),
      comment('g-answered', { ...post, publishedAt: at(3) }),
      comment('g-mute', { ...post, publishedAt: at(4), canReply: false }),
      comment('g-own', {
        ...post,
        publishedAt: at(5),
        isOwn: true,
        answers: ['g-answered'],
      }),
    ]);
    const done = (await items()).find((i) => i.commentId === 'g-done')!;
    await repository.setResolved(orgs[0], done.id, new Date());

    const groups = await repository.getPostGroups(orgs[0]);
    expect(groups.find((g) => g.postId === 'g1')).toEqual({
      integrationId: channels[0],
      postId: 'g1',
      total: 4,
      waiting: 1,
      answered: 1,
      resolved: 1,
      handled: 2,
      leads: 1,
      lastAt: at(4),
    });
    expect(
      (await repository.getPostGroups(orgs[1])).map((g) => g.postId)
    ).toEqual(['p1']);
    expect(
      await repository.getPostGroups(orgs[0], channels[0], 'g1')
    ).toHaveLength(1);
    expect(await repository.getPostGroups(orgs[0], channels[1])).toEqual([]);

    const rows = await repository.getPostComments(
      orgs[0],
      channels[0],
      'g1',
      2
    );
    // the waiting one stays visible past the cap
    expect(rows.map((r) => r.commentId).sort()).toEqual([
      'g-mute',
      'g-own',
      'g-wait',
    ]);
    expect(
      await repository.getPostComments(orgs[1], channels[0], 'g1', 10)
    ).toEqual([]);
    const [header] = await repository.getPostHeaders(orgs[0], [
      { integrationId: channels[0], postId: 'g1' },
    ]);
    expect(header.postTitle).toBe('Mugs');
    expect(
      await repository.getPostHeaders(orgs[1], [
        { integrationId: channels[0], postId: 'g1' },
      ])
    ).toEqual([]);

    await repository.markPostRead(orgs[1], channels[0], 'g1');
    expect((await items()).find((i) => i.commentId === 'g-wait')!.readAt).toBe(
      null
    );
    await repository.markPostRead(orgs[0], channels[0], 'g1');
    expect(
      (await items()).filter((i) => i.postId === 'g1' && !i.readAt)
    ).toEqual([]);
    await prisma.inboxItem.deleteMany({
      where: { integrationId: channels[0], postId: 'g1' },
    });
  });

  it('names the posts with waiting comments', async () => {
    await repository.saveComments(orgs[0], channels[0], [
      comment('w1', { postId: 'w-open', threadId: 'w1' }),
      comment('w2', { postId: 'w-own', threadId: 'w2', isOwn: true }),
    ]);

    expect(
      await repository.getWaitingPosts(channels[0], ['w-open', 'w-own', 'none'])
    ).toEqual(['w-open']);
    expect(await repository.getWaitingPosts(channels[1], ['w-open'])).toEqual(
      []
    );
    await prisma.inboxItem.deleteMany({
      where: { integrationId: channels[0], postId: { startsWith: 'w-' } },
    });
  });

  it('lists the threads of a channel, the latest active first', async () => {
    const at = (day: number) => new Date(Date.UTC(2026, 0, day));
    await repository.saveComments(orgs[0], channels[0], [
      comment('h1', { threadId: 'h-a', publishedAt: at(1) }),
      comment('h2', { threadId: 'h-b', publishedAt: at(2), isOwn: true }),
      comment('h3', { threadId: 'h-a', publishedAt: at(3), isOwn: true }),
    ]);

    const threads = await repository.getStoredThreads(channels[0]);
    expect(threads.filter((id) => id.startsWith('h-'))).toEqual(['h-a', 'h-b']);
    expect(
      await repository.getWaitingThreads(channels[0], ['h-a', 'h-b'])
    ).toEqual(['h-a']);
    expect(await repository.getStoredThreads(channels[1])).not.toContain('h-a');
    await prisma.inboxItem.deleteMany({
      where: { integrationId: channels[0], threadId: { startsWith: 'h-' } },
    });
  });

  it('closes, reopens and likes without a sync undoing it', async () => {
    const thread = { threadId: 'r', postId: 'r' };
    await repository.saveComments(orgs[0], channels[0], [
      comment('r1', thread),
    ]);
    const stored = async () =>
      (await items()).find((i) => i.commentId === 'r1')!;
    const { id } = await stored();
    const before = await waiting();
    const when = new Date();

    await repository.setResolved(orgs[1], id, when);
    await repository.setLiked(orgs[1], id, when);
    expect((await stored()).resolvedAt).toBeNull();
    expect((await stored()).likedAt).toBeNull();

    await repository.setResolved(orgs[0], id, when);
    await repository.setLiked(orgs[0], id, when);
    await repository.saveComments(orgs[0], channels[0], [
      comment('r1', { ...thread, commentUrl: 'https://example.com/r1' }),
      comment('r2', thread),
    ]);
    expect(await stored()).toMatchObject({
      resolvedAt: when,
      likedAt: when,
      readAt: when,
      // filled for a row stored before the link was read
      commentUrl: 'https://example.com/r1',
    });
    // the closed one does not wait, a new comment of the thread does
    expect(await waiting()).toBe(before);

    await repository.setResolved(orgs[0], id, null);
    await repository.setLiked(orgs[0], id, null);
    expect(await waiting()).toBe(before + 1);
    expect((await stored()).likedAt).toBeNull();
    await prisma.inboxItem.deleteMany({
      where: { integrationId: channels[0], threadId: 'r' },
    });
  });

  it('claims each new buying question once', async () => {
    const since = new Date(Date.now() - 24 * 3600_000);
    const now = new Date();
    const lead = { lead: true, publishedAt: now };
    await repository.saveComments(
      orgs[0],
      channels[0],
      [comment('history', lead)],
      true
    );
    await repository.saveComments(orgs[0], channels[0], [
      comment('new', lead),
      comment('old', { lead: true }),
      comment('mine', { ...lead, isOwn: true }),
      comment('plain', { publishedAt: now }),
    ]);

    expect(await repository.getLeadOrganizations(since, orgs[0])).toEqual([
      orgs[0],
    ]);
    expect(await repository.claimLeads(orgs[1], since, 10)).toHaveLength(0);
    const rounds = await Promise.all([
      repository.claimLeads(orgs[0], since, 10),
      repository.claimLeads(orgs[0], since, 10),
    ]);
    expect(rounds.flat()).toHaveLength(1);
    // a later read of the same comments brings nothing new
    await repository.saveComments(orgs[0], channels[0], [
      comment('new', lead),
      comment('history', lead),
    ]);
    expect(await repository.getLeadOrganizations(since, orgs[0])).toEqual([]);

    const leads = (await items()).filter((i) => i.lead);
    expect(leads.map((i) => i.commentId).sort()).toEqual([
      'history',
      'new',
      'old',
    ]);
  });

  it('sends no email about a closed comment', async () => {
    const lead = { lead: true, publishedAt: new Date(), threadId: 'q' };
    await repository.saveComments(orgs[0], channels[0], [
      comment('closed', lead),
      comment('mute', { ...lead, canReply: false }),
    ]);
    const closed = (await items()).find((i) => i.commentId === 'closed')!;
    await repository.setResolved(orgs[0], closed.id, new Date());

    expect(
      await repository.getLeadOrganizations(
        new Date(Date.now() - 3600_000),
        orgs[0]
      )
    ).toEqual([]);
    await prisma.inboxItem.deleteMany({
      where: { integrationId: channels[0], threadId: 'q' },
    });
  });

  it('knows whether a channel was read before', async () => {
    expect(await repository.hasSynced(channels[0])).toBe(false);
    await repository.markSync(orgs[0], channels[0], {
      code: 'quota',
      message: 'Limit',
    });
    expect(await repository.hasSynced(channels[0])).toBe(false);
    await repository.markSync(orgs[0], channels[0]);
    expect(await repository.hasSynced(channels[0])).toBe(true);
  });

  it('keeps the settings of an organization to itself', async () => {
    await repository.saveSettings(orgs[0], { brandVoice: 'Warm' });
    await repository.saveSettings(orgs[0], { leadEmails: false });

    expect(await repository.getSettings(orgs[0])).toEqual({
      brandVoice: 'Warm',
      leadEmails: false,
    });
    expect(await repository.getSettings(orgs[1])).toBeNull();
  });

  it('keeps translations by content, per organization and language', async () => {
    const rows = [{ hash: 'h1', text: 'Привет' }];
    await repository.saveTranslations(orgs[0], 'ru', rows);
    // a second request for the same text
    await repository.saveTranslations(orgs[0], 'ru', rows);
    const read = (org: string, language: string) =>
      repository.getTranslations(org, language, ['h1', 'h2']);

    expect(await read(orgs[0], 'ru')).toEqual(rows);
    expect(await read(orgs[0], 'en')).toEqual([]);
    expect(await read(orgs[1], 'ru')).toEqual([]);

    await repository.purgeTranslations(new Date(0));
    expect(await read(orgs[0], 'ru')).toEqual(rows);
    await repository.purgeTranslations(new Date(Date.now() + 1000));
    expect(await read(orgs[0], 'ru')).toEqual([]);
  });

  it('purges only what was not read from the platform for too long', async () => {
    const day = 24 * 3600_000;
    const ago = (days: number) => new Date(Date.now() - days * day);
    const where = { integrationId: channels[0] };
    await repository.saveComments(orgs[0], channels[0], [
      comment('stale', { threadId: 'old', lead: true }),
      comment('again', { threadId: 'old' }),
    ]);
    await prisma.inboxItem.updateMany({
      where: { ...where, commentId: { in: ['stale', 'again'] } },
      data: { syncedAt: ago(31) },
    });
    // reading the thread renews a row, opening it does not
    expect(await repository.getThreadSizes(channels[0], ['old'])).toEqual({});
    await repository.markPostRead(orgs[0], channels[0], 'p1');
    await repository.saveComments(orgs[0], channels[0], [
      comment('again', { threadId: 'old' }),
    ]);
    // a channel that is not synced any more is purged all the same
    await prisma.integration.update({
      where: { id: channels[0] },
      data: { disabled: true, refreshNeeded: true },
    });
    const before = await prisma.inboxItem.count({ where });

    expect(await repository.purge(ago(29), 100)).toBe(1);

    expect(await prisma.inboxItem.count({ where })).toBe(before - 1);
    // read again later: published long ago, so no email about it
    await repository.saveComments(orgs[0], channels[0], [
      comment('stale', { threadId: 'old', lead: true }),
    ]);
    expect(await repository.getLeadOrganizations(ago(1), orgs[0])).toEqual([]);
  });

  it('hides a deleted channel and does not sync it', async () => {
    await prisma.integration.update({
      where: { id: channels[0] },
      data: { deletedAt: new Date() },
    });
    expect(await items()).toHaveLength(0);
    const sync = await repository.getSyncChannels(['youtube'], 50, orgs[0]);
    expect(sync).toHaveLength(0);
  });

  it('purges the rows a deleted channel left, in batches', async () => {
    const where = { integrationId: channels[0] };
    const left = await prisma.inboxItem.count({ where });
    const epoch = new Date(0);

    expect(await repository.purge(epoch, 1)).toBe(1);
    expect(await repository.purge(epoch, 1000)).toBe(left - 1);
    expect(
      await prisma.inboxItem.count({ where: { integrationId: channels[1] } })
    ).toBe(1);
  });
});
