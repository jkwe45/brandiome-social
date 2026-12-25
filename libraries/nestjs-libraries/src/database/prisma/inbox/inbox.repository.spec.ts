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
  const items = (org = orgs[0]) => repository.list(org, {}, 50);

  beforeAll(async () => {
    prisma = new PrismaClient({ datasourceUrl: url });
    const model = { model: prisma } as any;
    repository = new InboxRepository(model, model, model, model);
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
    await repository.markThreadRead(orgs[1], channels[0], 't1');
    expect((await items())[0].readAt).toBeNull();
  });

  it('never returns the channel tokens', async () => {
    const channelList = await repository.getChannels(orgs[0], ['youtube']);
    const [mine] = await items();
    expect(JSON.stringify([channelList, mine])).not.toContain('fixture-token');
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
    await repository.markThreadRead(orgs[0], channels[0], 't1');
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
    const before = (await repository.getUnreadCounts(orgs[0]))[channels[0]];
    await repository.saveComments(orgs[0], channels[0], [question, other, own]);

    expect((await stored('phone-1')).readAt).toEqual(own.publishedAt);
    expect((await stored('phone-2')).readAt).toBeNull();
    expect((await repository.getUnreadCounts(orgs[0]))[channels[0]]).toBe(
      before - 1
    );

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
    expect(await repository.getUnreadCounts(orgs[1])).toEqual({
      [channels[1]]: 2,
    });
    await prisma.inboxItem.deleteMany({
      where: { integrationId: channels[1], commentId: 'titled' },
    });
  });

  it('filters the list by channel, unread and unanswered', async () => {
    const filtered = async (filters: Parameters<InboxRepository['list']>[1]) =>
      (await repository.list(orgs[0], filters, 50)).map((i) => i.commentId);

    expect(await filtered({ integrationId: channels[1] })).toEqual([]);
    expect(await filtered({ integrationId: channels[0] })).toHaveLength(2);
    expect(await filtered({ unread: true })).toEqual([]);
    expect(await filtered({ unanswered: true })).toEqual([]);
  });

  it('pages by date without repeating', async () => {
    const [first] = await repository.list(orgs[0], {}, 1);
    const rest = await repository.list(orgs[0], { cursor: first.id }, 10);
    expect(rest.map((i) => i.id)).not.toContain(first.id);
    expect(rest).toHaveLength(1);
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

    const leads = await repository.list(orgs[0], { lead: true }, 50);
    expect(leads.map((i) => i.commentId).sort()).toEqual([
      'history',
      'new',
      'old',
    ]);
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
    await repository.markThreadRead(orgs[0], channels[0], 'old');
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
