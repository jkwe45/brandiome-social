// Every list of the dashboard over a workspace with two clients: a limited
// member gets one of them, counters included, and pages are cut after that
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AnalyticsRepository } from '../analytics/analytics.repository';
import { ApprovalsRepository } from '../approvals/approvals.repository';
import { ChannelHealthRepository } from '../channel-health/channel.health.repository';
import { ChannelHealthService } from '../channel-health/channel.health.service';
import { InboxRepository } from '../inbox/inbox.repository';
import { IntegrationRepository } from '../integrations/integration.repository';
import { MediaRepository } from '../media/media.repository';
import { NotificationService } from '../notifications/notification.service';
import { PostsRepository } from '../posts/posts.repository';
import { Context, databaseUrl, Org, setup } from './test.access.db';

const HOUR = 60 * 60 * 1000;
const ids = (rows: { id: string }[]) => rows.map((row) => row.id).sort();

describe.skipIf(!databaseUrl)('lists of a limited member', () => {
  let context: Context;
  let org: Org;
  let posts: PostsRepository;
  let channels: IntegrationRepository;
  let analytics: AnalyticsRepository;
  let approvals: ApprovalsRepository;
  let inbox: InboxRepository;
  let health: ChannelHealthService;
  let media: MediaRepository;
  let published: { a: string[]; b: string[] };
  const links: Record<string, string> = {};

  const range = () => ({
    startDate: new Date(Date.now() - 72 * HOUR).toISOString(),
    endDate: new Date(Date.now() + 72 * HOUR).toISOString(),
    customer: '',
  });

  beforeAll(async () => {
    context = setup();
    const { model, prisma } = context;
    const none = {
      decryptFields: async (value: unknown): Promise<unknown> => value,
    } as any;
    posts = new PostsRepository(model, model, model, model, model, model, none);
    channels = new IntegrationRepository(
      model,
      model,
      model,
      model,
      model,
      model,
      none,
      model
    );
    analytics = new AnalyticsRepository(model, model, model);
    approvals = new ApprovalsRepository(model, model, model, model, model);
    inbox = new InboxRepository(model, model, model, model, model);
    health = new ChannelHealthService(
      new ChannelHealthRepository(model, model, model),
      { getSocialIntegration: vi.fn() } as any
    );
    media = new MediaRepository(model);
    org = await context.createOrg();

    const past = (channel: string, hours: number) =>
      context.addPost(org.id, channel, {
        state: 'PUBLISHED',
        publishDate: new Date(Date.now() - hours * HOUR),
      });
    published = {
      a: [await past(org.a, 1), await past(org.a, 3)],
      b: [await past(org.b, 2), await past(org.b, 4)],
    };

    for (const [channel, date] of [
      [org.a, 'a'],
      [org.b, 'b'],
      [org.loose, 'loose'],
    ]) {
      await prisma.followerSnapshot.create({
        data: { integrationId: channel, date: new Date(), followers: 10 },
      });
      await prisma.inboxItem.create({
        data: {
          organizationId: org.id,
          integrationId: channel,
          postId: `social-${date}`,
          threadId: `thread-${date}`,
          commentId: context.next(),
          authorName: 'Reader',
          text: 'How much?',
          publishedAt: new Date(),
          canReply: true,
          syncedAt: new Date(),
        },
      });
      await prisma.postFailure.create({
        data: {
          organizationId: org.id,
          postId: org.posts[date as 'a'],
          integrationId: channel,
          runKey: context.next(),
          outcome: 'NOT_PUBLISHED',
          reason: 'rejected',
        },
      });
    }

    for (const [name, postIds] of [
      ['a', [org.posts.a]],
      ['b', [org.posts.b]],
      ['mixed', [org.posts.a, org.posts.b]],
    ] as const) {
      const link = await approvals.createLink(
        {
          token: context.next(),
          organizationId: org.id,
          name,
          createdById: null,
        },
        [...postIds]
      );
      links[name] = link.id;
    }

    await context.addMedia(org.id, org.member);
    await context.addMedia(org.id, org.owner);
    await context.addMedia(org.id, null);
  });
  afterAll(() => context.prisma.$disconnect());

  const channelIds = () => [org.a, org.b, org.loose].sort();

  it('channels, clients and posting times', async () => {
    const list = async (scope?: Org['scope']) =>
      ids(await channels.getIntegrationsList(org.id, scope));
    expect(await list()).toEqual(channelIds());
    expect(await list(org.scope)).toEqual([org.a]);
    expect(await list({ userId: org.member, customerIds: [] })).toEqual([]);

    expect(ids(await channels.customers(org.id))).toEqual(
      [org.clientA, org.clientB].sort()
    );
    expect(ids(await channels.customers(org.id, org.scope))).toEqual([
      org.clientA,
    ]);

    expect(
      await channels.getPostingTimes(org.id, undefined, org.scope)
    ).toHaveLength(1);
    expect(
      await channels.getPostingTimes(org.id, org.b, org.scope)
    ).toHaveLength(0);
  });

  it('calendar, list, search and old posts', async () => {
    const mine = [org.posts.a, ...published.a].sort();

    expect(
      ids(await posts.getPosts(org.id, range(), false, org.scope))
    ).toEqual(mine);
    expect(
      (await posts.getPosts(org.id, range(), false, undefined)).length
    ).toBe(7);
    // asking for the other client does not widen the scope
    expect(
      await posts.getPosts(
        org.id,
        { ...range(), customer: org.clientB },
        false,
        org.scope
      )
    ).toEqual([]);

    const found = await posts.searchPosts(
      org.id,
      { keywords: 'news' } as any,
      org.scope
    );
    expect(JSON.stringify(found)).toContain(org.posts.a);
    expect(JSON.stringify(found)).not.toContain(org.posts.b);
    expect(JSON.stringify(found)).not.toContain(published.b[0]);

    const old = await posts.getOldPosts(
      org.id,
      new Date(0).toISOString(),
      org.scope
    );
    expect(JSON.stringify(old)).not.toContain(published.b[0]);
  });

  it('counts and pages the post list inside the scope', async () => {
    const page = (number: number, scope?: Org['scope']) =>
      posts.getPostsList(
        org.id,
        { page: number, limit: 1, state: 'scheduled' } as any,
        scope
      );
    const mine = await page(0, org.scope);
    const all = await page(0);

    expect((mine as any).total).toBe(1);
    expect((all as any).total).toBe(3);
    expect(JSON.stringify(mine)).toContain(org.posts.a);
    expect(((await page(1, org.scope)) as any).posts).toEqual([]);
  });

  it('inbox posts, comments, counters and channels', async () => {
    const groups = await inbox.getPostGroups(
      org.id,
      undefined,
      undefined,
      org.scope
    );
    expect(groups.map((g) => g.integrationId)).toEqual([org.a]);
    expect(
      await inbox.getPostGroups(org.id, org.b, undefined, org.scope)
    ).toEqual([]);
    expect(await inbox.getWaitingCounts(org.id, org.scope)).toEqual({
      [org.a]: 1,
    });
    expect(Object.keys(await inbox.getWaitingCounts(org.id))).toHaveLength(3);
    expect(ids(await inbox.getChannels(org.id, ['x'], org.scope))).toEqual([
      org.a,
    ]);
  });

  it('analytics channels, dates, posts with totals and followers', async () => {
    const from = new Date(Date.now() - 72 * HOUR);
    const now = new Date();

    expect(ids(await analytics.getChannels(org.id, org.scope))).toEqual([
      org.a,
    ]);
    expect(
      (await analytics.getPostDates(org.id, from, now, org.scope)).length
    ).toBe(2);
    const page = (skip: number, integrationId?: string) =>
      analytics.getPosts(
        org.id,
        {
          from,
          to: now,
          sort: 'date',
          dir: 'desc',
          skip,
          take: 1,
          integrationId,
        },
        org.scope
      );
    expect((await page(0)).total).toBe(2);
    expect(ids((await page(0)).posts)).toEqual([published.a[0]]);
    expect(ids((await page(1)).posts)).toEqual([published.a[1]]);
    expect(await page(0, org.b)).toEqual({ total: 0, posts: [] });
    expect(
      (await analytics.getFollowers(org.id, from, org.scope)).map(
        (f) => f.integrationId
      )
    ).toEqual([org.a]);
  });

  it('approval candidates and links', async () => {
    const candidates = await approvals.findCandidates(
      org.id,
      undefined,
      new Date(),
      org.scope
    );
    expect(ids(candidates)).toEqual([org.posts.a]);

    // a link with a post of another client is not theirs at all
    const visible = await context.access.visibleLinkIds(org.id, org.scope);
    expect(visible).toEqual([links.a]);
    expect(ids(await approvals.findLinks(org.id, visible))).toEqual([links.a]);
    expect(await approvals.findLinks(org.id, [])).toEqual([]);
    expect(await approvals.findLinks(org.id)).toHaveLength(3);
  });

  it('channel health and failures', async () => {
    const overview = await health.channels(org.id, org.scope);
    expect(ids(overview.channels)).toEqual([org.a]);

    const { failures } = await health.failures(org.id, org.scope);
    expect(failures.map((f) => f.integration.id)).toEqual([org.a]);
    expect((await health.failures(org.id)).failures).toHaveLength(3);
    expect(
      (await health.failures(org.id, { userId: 'x', customerIds: [] })).failures
    ).toEqual([]);
  });

  it('media: only own files, pages counted on them', async () => {
    const mine = await media.getMedia(org.id, 1, undefined, org.member);
    expect(mine.results).toHaveLength(1);
    expect(mine.pages).toBe(1);
    expect((await media.getMedia(org.id, 1)).results).toHaveLength(3);
  });

  it('notifications name no channel, a limited member gets none', async () => {
    const repository = {
      getMainPageCount: vi.fn(async () => ({ total: 5 })),
      getNotifications: vi.fn(async () => ({ notifications: [1] })),
    };
    const service = new NotificationService(
      repository as any,
      {} as any,
      {} as any,
      {} as any
    );

    expect(await service.getMainPageCount(org.id, org.member, true)).toEqual({
      total: 0,
    });
    expect(
      (await service.getNotifications(org.id, org.member, true)).notifications
    ).toEqual([]);
    expect(repository.getNotifications).not.toHaveBeenCalled();
    expect(await service.getMainPageCount(org.id, org.free)).toEqual({
      total: 5,
    });
  });
});
