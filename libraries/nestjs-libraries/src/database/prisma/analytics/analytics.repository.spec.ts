import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { AnalyticsRepository } from './analytics.repository';

const url = process.env.ANALYTICS_TEST_DATABASE_URL;

describe.skipIf(!url)('AnalyticsRepository (Postgres)', () => {
  let prisma: PrismaClient;
  let repository: AnalyticsRepository;
  const run = `analytics-test-${Date.now()}`;
  const orgs = [`${run}-a`, `${run}-b`];
  const channels = [`${run}-ca`, `${run}-cb`];
  const day = (value: string) => new Date(`${value}T00:00:00Z`);
  const range = {
    from: day('2026-03-01'),
    to: day('2026-04-01'),
  };

  beforeAll(async () => {
    prisma = new PrismaClient({ datasourceUrl: url });
    const model = { model: prisma } as any;
    repository = new AnalyticsRepository(model, model, model);
    for (const [i, id] of orgs.entries()) {
      await prisma.organization.create({ data: { id, name: id } });
      await prisma.integration.create({
        data: {
          id: channels[i],
          internalId: channels[i],
          organizationId: id,
          name: 'channel',
          providerIdentifier: 'threads',
          type: 'social',
          token: 'secret',
        },
      });
      for (const [n, publishDate] of ['2026-03-02', '2026-03-05'].entries()) {
        await prisma.post.create({
          data: {
            id: `${id}-p${n}`,
            organizationId: id,
            integrationId: channels[i],
            content: 'hello',
            group: `${id}-g${n}`,
            state: 'PUBLISHED',
            publishDate: day(publishDate),
          },
        });
      }
    }
  });

  afterAll(async () => {
    await prisma.post.deleteMany({ where: { organizationId: { in: orgs } } });
    await prisma.integration.deleteMany({
      where: { organizationId: { in: orgs } },
    });
    await prisma.organization.deleteMany({ where: { id: { in: orgs } } });
    await prisma.$disconnect();
  });

  it('lists only the channels of the organization, without tokens', async () => {
    const list = await repository.getChannels(orgs[0]);
    expect(list.map((c) => c.id)).toEqual([channels[0]]);
    expect(list[0]).not.toHaveProperty('token');
  });

  it('pages the posts of the organization, sorted by date', async () => {
    const page = await repository.getPosts(orgs[0], {
      ...range,
      sort: 'date',
      dir: 'asc',
      skip: 1,
      take: 10,
    });
    expect(page.total).toBe(2);
    expect(page.posts.map((p) => p.id)).toEqual([`${orgs[0]}-p1`]);
  });

  it('never returns posts of another organization', async () => {
    const page = await repository.getPosts(orgs[0], {
      ...range,
      integrationId: channels[1],
      sort: 'date',
      dir: 'desc',
      skip: 0,
      take: 10,
    });
    expect(page.total).toBe(0);
    await expect(
      repository.getPostsByIds(orgs[0], [`${orgs[1]}-p0`])
    ).resolves.toEqual([]);
  });

  it('keeps one snapshot a day and scopes the history', async () => {
    await repository.saveFollowers(channels[0], day('2026-03-03'), 10);
    await repository.saveFollowers(channels[0], day('2026-03-03'), 12);
    await repository.saveFollowers(channels[1], day('2026-03-03'), 99);

    const history = await repository.getFollowers(orgs[0], range.from);
    expect(history).toEqual([
      {
        integrationId: channels[0],
        date: day('2026-03-03'),
        followers: 12,
      },
    ]);
  });

  it('offers a channel for a snapshot only until it has today', async () => {
    const ids = async (date: string) =>
      (await repository.getSnapshotChannels(['threads'], day(date), 1000))
        .map((c) => c.id)
        .filter((id) => id.startsWith(run));

    expect(await ids('2026-03-03')).toEqual([]);
    expect(await ids('2026-03-04')).toEqual(channels);
  });
});
