import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createHmac } from 'crypto';
import { PrismaClient } from '@prisma/client';
import { InboxRepository } from '@gitroom/nestjs-libraries/database/prisma/inbox/inbox.repository';
import { IntegrationRepository } from '@gitroom/nestjs-libraries/database/prisma/integrations/integration.repository';
import { IntegrationService } from '@gitroom/nestjs-libraries/database/prisma/integrations/integration.service';
import { MetaCallbacksService } from './meta.callbacks.service';

const url = process.env.META_TEST_DATABASE_URL;

// The real integration service and repositories over a throwaway database
describe.skipIf(!url)('Meta callbacks (Postgres)', () => {
  let prisma: PrismaClient;
  let service: MetaCallbacksService;
  const run = `meta-test-${Date.now()}`;
  const user = String(Date.now());
  const other = `${user}9`;
  const orgs = [`${run}-a`, `${run}-b`];
  const env = { ...process.env };

  // organization, provider, account id, root account id
  const channels = {
    // page picked: the account id is the page, the root is the Meta user
    page: ['a', 'facebook', `${run}-page`, user],
    // page not picked yet: the account id is the user itself
    pending: ['b', 'instagram', user, user],
    threads: ['a', 'threads', `${run}-t`, user],
    otherUser: ['a', 'instagram', `${run}-ig`, other],
    otherProvider: ['b', 'youtube', `${run}-yt`, user],
    prefix: ['b', 'facebook', `${run}-pre`, `${user}1`],
  } as const;
  type Name = keyof typeof channels;
  const id = (name: string) => `${run}-${name}`;

  const signed = (secret: string) => {
    const payload = Buffer.from(
      JSON.stringify({
        user_id: user,
        algorithm: 'HMAC-SHA256',
        issued_at: 1700000000,
      })
    ).toString('base64url');
    return `${createHmac('sha256', secret)
      .update(payload)
      .digest('base64url')}.${payload}`;
  };
  const request = () => signed('facebook-test-secret');

  const rows = async () =>
    Object.fromEntries(
      (
        await prisma.integration.findMany({
          where: { organizationId: { in: orgs } },
        })
      ).map((row) => [row.id.slice(run.length + 1), row])
    ) as Record<Name, any>;

  const withComments = async () =>
    (
      await prisma.inboxItem.findMany({
        where: { organizationId: { in: orgs } },
      })
    )
      .map((item) => item.integrationId.slice(run.length + 1))
      .sort();

  const notifications = { inAppNotification: vi.fn() };
  const posts = {
    deletePost: vi.fn(async (org: string, group: string) => {
      await prisma.post.updateMany({
        where: { organizationId: org, group },
        data: { deletedAt: new Date() },
      });
    }),
  };

  beforeAll(async () => {
    process.env.FACEBOOK_APP_SECRET = 'facebook-test-secret';
    process.env.JWT_SECRET = 'jwt-test-secret';
    process.env.STORAGE_PROVIDER = 'local';
    prisma = new PrismaClient({ datasourceUrl: url });
    const model = { model: prisma } as any;
    const repository = new IntegrationRepository(
      model,
      model,
      model,
      model,
      model,
      model,
      {} as any
    );
    const integrations = new IntegrationService(
      repository,
      {} as any,
      { getSocialIntegration: () => ({}) } as any,
      notifications as any,
      {} as any,
      {} as any,
      {} as any,
      new InboxRepository(model, model, model, model),
      {} as any
    );
    service = new MetaCallbacksService(integrations, posts as any);

    for (const org of orgs) {
      await prisma.organization.create({ data: { id: org, name: org } });
    }
    for (const [name, [org, provider, internalId, root]] of Object.entries(
      channels
    )) {
      const organizationId = `${run}-${org}`;
      await prisma.integration.create({
        data: {
          id: id(name),
          organizationId,
          internalId,
          rootInternalId: root,
          providerIdentifier: provider,
          name,
          type: 'social',
          token: 'fixture-token',
          refreshToken: 'fixture-refresh',
        },
      });
      await prisma.inboxItem.create({
        data: {
          organizationId,
          integrationId: id(name),
          commentId: 'k1',
          threadId: 't1',
          postId: 'p1',
          authorName: 'alice',
          text: 'hello',
          publishedAt: new Date(),
        },
      });
    }
    await prisma.post.create({
      data: {
        organizationId: orgs[0],
        integrationId: id('page'),
        content: 'text',
        group: `${run}-g`,
        publishDate: new Date(),
      },
    });
  });

  afterAll(async () => {
    process.env = env;
    const where = { organizationId: { in: orgs } };
    await prisma.post.deleteMany({ where });
    await prisma.integration.deleteMany({ where });
    await prisma.organization.deleteMany({ where: { id: { in: orgs } } });
    await prisma.$disconnect();
  });

  it('disconnects the channels of the user in every organization, once', async () => {
    await service.deauthorize('facebook', request());
    await service.deauthorize('facebook', request());

    expect(
      Object.entries(await rows())
        .filter(([, row]) => row.refreshNeeded)
        .map(([name]) => name)
        .sort()
    ).toEqual(['page', 'pending']);
    expect(notifications.inAppNotification).toHaveBeenCalledTimes(2);
  });

  it('deletes them with their tokens, comments and posts, and nothing else', async () => {
    const first = await service.deleteData('facebook', request());
    expect(await service.deleteData('facebook', request())).toEqual(first);

    const after = await rows();
    for (const name of ['page', 'pending'] as const) {
      expect(after[name]).toMatchObject({ token: '', refreshToken: null });
      expect(after[name].deletedAt).not.toBeNull();
    }
    for (const name of [
      'threads',
      'otherUser',
      'otherProvider',
      'prefix',
    ] as const) {
      expect(after[name]).toMatchObject({
        token: 'fixture-token',
        deletedAt: null,
      });
    }
    expect(await withComments()).toEqual([
      'otherProvider',
      'otherUser',
      'prefix',
      'threads',
    ]);
    expect(
      await prisma.post.count({
        where: { organizationId: orgs[0], deletedAt: null },
      })
    ).toBe(0);
  });
});
