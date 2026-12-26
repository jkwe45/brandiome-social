import { describe, expect, it, vi } from 'vitest';
import {
  AnalyticsService,
  EXPORT_LOAD_LIMIT,
  POSTS_PAGE_SIZE,
} from './analytics.service';

const org = { id: 'org1' } as any;
const now = new Date('2026-03-31T12:00:00Z');

const channel = (extra: object = {}) => ({
  id: 'c1',
  type: 'social',
  organizationId: 'org1',
  providerIdentifier: 'fake',
  disabled: false,
  refreshNeeded: false,
  inBetweenSteps: false,
  deletedAt: null as Date | null,
  internalId: 'int1',
  token: 'tok',
  tokenExpiration: new Date(Date.now() + 3600_000),
  ...extra,
});

const setup = () => {
  const provider: any = {
    analytics: vi.fn(),
    analyticsDays: () => [7, 30],
    postAnalytics: vi.fn(),
    followers: vi.fn().mockResolvedValue(50),
  };
  const repository = {
    getChannels: vi.fn().mockResolvedValue([]),
    getPostDates: vi.fn().mockResolvedValue([]),
    getFollowers: vi.fn().mockResolvedValue([]),
    getPosts: vi.fn().mockResolvedValue({ total: 0, posts: [] }),
    getPostsByIds: vi.fn().mockResolvedValue([]),
    saveFollowers: vi.fn().mockResolvedValue({}),
    getSnapshotChannels: vi.fn().mockResolvedValue([]),
  };
  const integrations = {
    getIntegrationById: vi.fn().mockResolvedValue(channel()),
    checkAnalytics: vi.fn().mockResolvedValue([]),
  };
  const posts = { checkPostAnalytics: vi.fn().mockResolvedValue([]) };
  const manager = {
    getSocialIntegration: vi.fn(() => provider),
    getAllowedSocialsIntegrations: () => ['fake', 'mute'],
  };
  const refresh = { refresh: vi.fn() };
  const service = new AnalyticsService(
    repository as any,
    integrations as any,
    posts as any,
    manager as any,
    refresh as any
  );
  return {
    service,
    provider,
    repository,
    integrations,
    posts,
    manager,
    refresh,
  };
};

describe('overview', () => {
  it('counts posts of both periods per channel without calling a platform', async () => {
    const { service, repository, integrations, provider } = setup();
    repository.getChannels.mockResolvedValue([channel()]);
    repository.getPostDates.mockResolvedValue([
      { integrationId: 'c1', publishDate: new Date('2026-03-30T10:00:00Z') },
      { integrationId: 'c1', publishDate: new Date('2026-03-20T10:00:00Z') },
    ]);
    repository.getFollowers.mockResolvedValue([
      {
        integrationId: 'c1',
        date: new Date('2026-03-29T00:00:00Z'),
        followers: 5,
      },
    ]);

    const result = await service.overview('org1', 7, now);

    expect(result.channels[0]).toMatchObject({
      id: 'c1',
      needsReconnect: false,
      posts: 1,
      previousPosts: 1,
      followers: [{ date: '2026-03-29', followers: 5 }],
    });
    expect(result.postsByDay).toEqual({ '2026-03-30': 1 });
    expect(result.channels[0].postsByDay).toEqual({ '2026-03-30': 1 });
    expect(result.channels[0]).not.toHaveProperty('token');
    expect(integrations.checkAnalytics).not.toHaveBeenCalled();
    expect(provider.followers).not.toHaveBeenCalled();
  });
});

describe('channelMetrics', () => {
  it('rejects a channel of another organization', async () => {
    const { service, integrations } = setup();
    integrations.getIntegrationById.mockResolvedValue(null);
    await expect(service.channelMetrics(org, 'c1', 7)).rejects.toThrow();
    expect(integrations.getIntegrationById).toHaveBeenCalledWith('org1', 'c1');
  });

  it.each([
    [{ refreshNeeded: true }, 'reconnect'],
    [{ disabled: true }, 'disabled'],
  ])('does not call a channel that is %o', async (state, status) => {
    const { service, integrations } = setup();
    integrations.getIntegrationById.mockResolvedValue(channel(state));
    await expect(service.channelMetrics(org, 'c1', 7)).resolves.toEqual({
      status,
    });
    expect(integrations.checkAnalytics).not.toHaveBeenCalled();
  });

  it('says when the platform has no analytics or not for this range', async () => {
    const { service, provider } = setup();
    await expect(service.channelMetrics(org, 'c1', 90)).resolves.toEqual({
      status: 'range',
    });
    delete provider.analytics;
    await expect(service.channelMetrics(org, 'c1', 7)).resolves.toEqual({
      status: 'unsupported',
    });
  });

  it('keeps a failure inside its channel', async () => {
    const { service, integrations } = setup();
    integrations.checkAnalytics.mockRejectedValue(new Error('boom'));
    await expect(service.channelMetrics(org, 'c1', 7)).resolves.toEqual({
      status: 'error',
    });
  });

  it('returns totals and views by day', async () => {
    const { service, integrations } = setup();
    integrations.checkAnalytics.mockResolvedValue([
      {
        label: 'Views',
        total: '12',
        data: [{ date: '2026-03-30', total: '12' }],
      },
    ]);
    await expect(service.channelMetrics(org, 'c1', 7)).resolves.toEqual({
      status: 'ok',
      totals: { views: { value: 12 } },
      viewsByDay: { '2026-03-30': 12 },
    });
  });

  it('reports a channel that lost its access during the call', async () => {
    const { service, integrations } = setup();
    integrations.getIntegrationById
      .mockResolvedValueOnce(channel())
      .mockResolvedValue(channel({ refreshNeeded: true }));
    await expect(service.channelMetrics(org, 'c1', 7)).resolves.toEqual({
      status: 'reconnect',
    });
  });
});

describe('posts', () => {
  const row = {
    id: 'p1',
    integrationId: 'c1',
    content: `<p>${'я'.repeat(300)}</p>`,
    image: '[{"path":"/a.png"}]',
    publishDate: now,
    releaseURL: 'https://example.com/p1',
  };

  it('pages from the database without calling a platform', async () => {
    const { service, repository, posts } = setup();
    repository.getPosts.mockResolvedValue({ total: 21, posts: [row] });

    const result = await service.posts(
      'org1',
      { days: 30, page: 2, sort: 'date', dir: 'desc' },
      now
    );

    expect(repository.getPosts).toHaveBeenCalledWith(
      'org1',
      expect.objectContaining({
        skip: 2 * POSTS_PAGE_SIZE,
        take: POSTS_PAGE_SIZE,
      }),
      undefined
    );
    expect(result.pages).toBe(3);
    expect(result.posts[0].content).toHaveLength(200);
    expect(result.posts[0].image).toBe('/a.png');
    expect(posts.checkPostAnalytics).not.toHaveBeenCalled();
  });

  it('loads metrics only for posts the organization owns on a working channel', async () => {
    const { service, repository, posts } = setup();
    repository.getPostsByIds.mockResolvedValue([
      { id: 'p1', integration: channel() },
      { id: 'p2', integration: channel({ id: 'c2', refreshNeeded: true }) },
    ]);
    posts.checkPostAnalytics.mockResolvedValue([
      { label: 'Views', total: '9', data: [] },
    ]);

    await expect(
      service.postMetrics('org1', ['p1', 'p2', 'foreign'], 7)
    ).resolves.toEqual({ p1: { views: 9 } });
    expect(posts.checkPostAnalytics).toHaveBeenCalledTimes(1);
  });

  it('exports every post but loads metrics for a bounded number', async () => {
    const { service, repository, posts } = setup();
    const many = Array.from({ length: EXPORT_LOAD_LIMIT + 5 }, (_, i) => ({
      ...row,
      id: `p${i}`,
    }));
    repository.getPosts.mockResolvedValue({ total: many.length, posts: many });
    repository.getPostsByIds.mockImplementation(async (_, ids: string[]) =>
      ids.map((id) => ({ id, integration: channel() }))
    );

    const result = await service.exportPosts('org1', 30, undefined, now);

    expect(result.posts).toHaveLength(many.length);
    expect(result.metricsLimit).toBe(EXPORT_LOAD_LIMIT);
    expect(posts.checkPostAnalytics).toHaveBeenCalledTimes(EXPORT_LOAD_LIMIT);
  });
});

describe('follower snapshots', () => {
  it('asks only the providers that report followers', async () => {
    const { service, repository, manager, provider } = setup();
    manager.getSocialIntegration.mockImplementation(((id: string) =>
      id === 'fake' ? provider : {}) as any);
    await service.snapshotPage(now);
    expect(repository.getSnapshotChannels).toHaveBeenCalledWith(
      ['fake'],
      new Date('2026-03-31T00:00:00Z'),
      expect.any(Number),
      undefined
    );
  });

  it('stores today with one request and goes on after a failure', async () => {
    const { service, repository, provider, integrations } = setup();
    repository.getSnapshotChannels.mockResolvedValue([
      { id: 'c1', organizationId: 'org1' },
      { id: 'c2', organizationId: 'org1' },
    ]);
    integrations.getIntegrationById.mockImplementation(
      async (_: string, id: string) => channel({ id })
    );
    provider.followers
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValueOnce(50);

    await service.snapshotPage(now);

    expect(provider.followers).toHaveBeenCalledTimes(2);
    expect(repository.saveFollowers).toHaveBeenCalledTimes(1);
    expect(repository.saveFollowers).toHaveBeenCalledWith(
      'c2',
      new Date('2026-03-31T00:00:00Z'),
      50
    );
  });

  it('stores nothing for a hidden count', async () => {
    const { service, repository, provider } = setup();
    repository.getSnapshotChannels.mockResolvedValue([
      { id: 'c1', organizationId: 'org1' },
    ]);
    provider.followers.mockResolvedValue(undefined);
    await service.snapshotPage(now);
    expect(repository.saveFollowers).not.toHaveBeenCalled();
  });

  it('refreshes an expired token first and skips when that fails', async () => {
    const { service, repository, integrations, refresh, provider } = setup();
    repository.getSnapshotChannels.mockResolvedValue([
      { id: 'c1', organizationId: 'org1' },
    ]);
    integrations.getIntegrationById.mockResolvedValue(
      channel({ tokenExpiration: new Date(0) })
    );
    refresh.refresh.mockResolvedValue(false);
    await service.snapshotPage(now);
    expect(provider.followers).not.toHaveBeenCalled();
  });
});
