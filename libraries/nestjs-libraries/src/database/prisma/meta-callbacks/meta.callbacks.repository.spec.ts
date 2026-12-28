import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { createHash, createHmac } from 'crypto';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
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
  let repository: IntegrationRepository;
  let uploads: string;
  let breakTransaction = false;
  let count = 0;
  let run: string;
  let user: string;
  let orgs: string[];
  const env = { ...process.env };
  const md5 = (value: string) => createHash('md5').update(value).digest('hex');
  const file = (name: string) => join(uploads, `${run}-${name}.png`);
  const pictureUrl = (name: string) =>
    `https://social.example.test/uploads/${run}-${name}.png`;

  // organization, provider, account id, root account id
  const channels = () =>
    ({
      // page picked: the account id is the page, the root is the Meta user
      page: ['a', 'facebook', `${run}-page`, user],
      // page not picked yet: the account id is the user itself
      pending: ['b', 'instagram', user, user],
      threads: ['a', 'threads', `${run}-t`, user],
      otherUser: ['a', 'instagram', `${run}-ig`, `${user}9`],
      otherProvider: ['b', 'youtube', `${run}-yt`, user],
      prefix: ['b', 'facebook', `${run}-pre`, `${user}1`],
    } as const);
  type Name = keyof ReturnType<typeof channels>;
  const untouched = [
    'threads',
    'otherUser',
    'otherProvider',
    'prefix',
  ] as const;
  const id = (name: string) => `${run}-${name}`;

  const request = () => {
    const payload = Buffer.from(
      JSON.stringify({
        user_id: user,
        algorithm: 'HMAC-SHA256',
        issued_at: 1700000000,
      })
    ).toString('base64url');
    return `${createHmac('sha256', 'facebook-test-secret')
      .update(payload)
      .digest('base64url')}.${payload}`;
  };
  const remove = () => service.deleteData('facebook', request());

  const byName = <T>(list: T[], channelId: (item: T) => string) =>
    Object.fromEntries(
      list.map((item) => [channelId(item).slice(run.length + 1), item])
    ) as Record<Name, T>;

  const rows = async () =>
    byName(
      await prisma.integration.findMany({
        where: { organizationId: { in: orgs } },
      }),
      (row) => row.id
    ) as Record<Name, any>;

  const postRows = async () =>
    byName(
      await prisma.post.findMany({
        where: { organizationId: { in: orgs } },
        include: { errors: true },
      }),
      (post) => post.integrationId
    ) as Record<Name, any>;

  const owners = async (
    model: 'inboxItem' | 'automationRun' | 'exisingPlugData'
  ) =>
    (
      await (prisma[model] as any).findMany({
        where: { integrationId: { startsWith: run } },
      })
    )
      .map((item: any) => item.integrationId.slice(run.length + 1))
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
    uploads = mkdtempSync(join(tmpdir(), 'meta-test-'));
    process.env.FACEBOOK_APP_SECRET = 'facebook-test-secret';
    process.env.JWT_SECRET = 'jwt-test-secret';
    process.env.STORAGE_PROVIDER = 'local';
    process.env.UPLOAD_DIRECTORY = uploads;
    process.env.FRONTEND_URL = 'https://social.example.test';
    prisma = new PrismaClient({ datasourceUrl: url });
    const model = { model: prisma } as any;
    // a transaction that can be made to fail at its last statement
    const transaction = {
      model: {
        $transaction: (work: any) =>
          prisma.$transaction((tx) =>
            work(
              breakTransaction
                ? {
                    ...Object.fromEntries(
                      [
                        'errors',
                        'post',
                        'automationRun',
                        'exisingPlugData',
                      ].map((key) => [key, (tx as any)[key]])
                    ),
                    integration: {
                      findFirst: (args: any) => tx.integration.findFirst(args),
                      update: () => Promise.reject(new Error('db')),
                    },
                  }
                : tx
            )
          ),
      },
    } as any;
    repository = new IntegrationRepository(
      model,
      model,
      model,
      model,
      model,
      model,
      {} as any,
      transaction
    );
    const integrations = new IntegrationService(
      repository,
      {} as any,
      { getSocialIntegration: () => ({}) } as any,
      notifications as any,
      {} as any,
      {} as any,
      {} as any,
      new InboxRepository(model, model, model, model, model),
      {} as any
    );
    service = new MetaCallbacksService(integrations, posts as any);
  });

  beforeEach(async () => {
    vi.clearAllMocks();
    breakTransaction = false;
    run = `meta-test-${Date.now()}-${++count}`;
    user = `${Date.now()}${count}`;
    orgs = [`${run}-a`, `${run}-b`];

    for (const org of orgs) {
      await prisma.organization.create({ data: { id: org, name: org } });
    }
    for (const [name, [org, provider, internalId, root]] of Object.entries(
      channels()
    )) {
      const organizationId = `${run}-${org}`;
      writeFileSync(file(name), 'picture');
      await prisma.integration.create({
        data: {
          id: id(name),
          organizationId,
          internalId,
          rootInternalId: root,
          providerIdentifier: provider,
          name,
          customName: 'mine',
          profile: 'handle',
          picture: pictureUrl(name),
          additionalSettings: '[{"title":"a"}]',
          customInstanceDetails: 'details',
          scopes: '["pages_show_list"]',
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
      await prisma.post.create({
        data: {
          id: id(`post-${name}`),
          organizationId,
          integrationId: id(name),
          content: 'text',
          group: id(`group-${name}`),
          publishDate: new Date(),
          releaseId: 'platform-post',
          releaseURL: 'https://platform.example.test/post',
          error: '{"page":"payload"}',
          errors: {
            create: {
              organizationId,
              platform: provider,
              message: 'platform message',
              body: '{"page":"payload"}',
            },
          },
        },
      });
      await prisma.exisingPlugData.create({
        data: { integrationId: id(name), methodName: 'm', value: 'v' },
      });
      await prisma.automation.create({
        data: {
          id: id(`automation-${name}`),
          organizationId,
          name: 'a',
          platform: provider,
          data: '{}',
          runs: {
            create: {
              organizationId,
              integrationId: id(name),
              platform: provider,
              accountId: internalId,
              releaseId: 'platform-post',
              eventId: 'e1',
              senderId: 's1',
              senderName: 'bob',
              text: 'hi',
            },
          },
        },
      });
    }
  });

  afterEach(async () => {
    const where = { organizationId: { in: orgs } };
    await prisma.errors.deleteMany({ where });
    await prisma.automationRun.deleteMany({ where });
    await prisma.automation.deleteMany({ where });
    await prisma.exisingPlugData.deleteMany({
      where: { integrationId: { startsWith: run } },
    });
    await prisma.post.deleteMany({ where });
    await prisma.integration.deleteMany({ where });
    await prisma.organization.deleteMany({ where: { id: { in: orgs } } });
  });

  afterAll(async () => {
    process.env = env;
    rmSync(uploads, { recursive: true, force: true });
    await prisma.$disconnect();
  });

  it('disconnects the channels of the user in every organization, once', async () => {
    await service.deauthorize('facebook', request());
    await service.deauthorize('facebook', request());

    const after = await rows();
    expect(
      Object.entries(after)
        .filter(([, row]) => row.refreshNeeded)
        .map(([name]) => name)
        .sort()
    ).toEqual(['page', 'pending']);
    expect(notifications.inAppNotification).toHaveBeenCalledTimes(2);
    expect(after.page).toMatchObject({ name: 'page', rootInternalId: user });
  });

  it('erases the platform data of the matching channels', async () => {
    await remove();

    const after = await rows();
    const afterPosts = await postRows();
    for (const name of ['page', 'pending'] as const) {
      expect(after[name]).toMatchObject({
        name: 'Deleted channel',
        customName: null,
        picture: null,
        profile: null,
        rootInternalId: md5(user),
        additionalSettings: '[]',
        customInstanceDetails: null,
        scopes: null,
        token: '',
        refreshToken: null,
        tokenExpiration: null,
      });
      expect(after[name].internalId).toMatch(/^deleted_erased_[0-9a-f-]{36}$/);
      expect(after[name].deletedAt).not.toBeNull();
      expect(afterPosts[name]).toMatchObject({
        releaseId: null,
        releaseURL: null,
        error: null,
        content: 'text',
      });
      expect(afterPosts[name].deletedAt).not.toBeNull();
      expect(afterPosts[name].errors).toMatchObject([
        { message: '', body: '{}' },
      ]);
      expect(existsSync(file(name))).toBe(false);
    }
    const kept = ['otherProvider', 'otherUser', 'prefix', 'threads'];
    expect(await owners('inboxItem')).toEqual(kept);
    expect(await owners('automationRun')).toEqual(kept);
    expect(await owners('exisingPlugData')).toEqual(kept);
  });

  it('leaves other channels as they are', async () => {
    const before = [await rows(), await postRows()];
    await remove();
    const after = [await rows(), await postRows()];

    for (const name of untouched) {
      expect(after[0][name]).toEqual(before[0][name]);
      expect(after[1][name]).toEqual(before[1][name]);
      expect(existsSync(file(name))).toBe(true);
    }
  });

  it('keeps a picture another channel still shows', async () => {
    await prisma.integration.update({
      where: { id: id('threads') },
      data: { picture: pictureUrl('page') },
    });
    await remove();
    expect(existsSync(file('page'))).toBe(true);
  });

  it('does not stop on a picture that is already gone', async () => {
    rmSync(file('page'));
    await remove();
    expect((await rows()).page.name).toBe('Deleted channel');
  });

  it('keeps the ids when a step before the erasure fails', async () => {
    posts.deletePost.mockRejectedValueOnce(new Error('temporal'));
    await expect(remove()).rejects.toThrow('Internal Server Error');

    const failed = await rows();
    // one of the two is still found by the account id
    expect(
      [failed.page, failed.pending].filter((row) => row.rootInternalId === user)
    ).toHaveLength(1);

    await remove();
    const after = await rows();
    expect(after.page.name).toBe('Deleted channel');
    expect(after.pending.name).toBe('Deleted channel');
  });

  it('erases all or nothing', async () => {
    breakTransaction = true;
    await expect(remove()).rejects.toThrow('Internal Server Error');

    expect((await rows()).page).toMatchObject({
      internalId: `${run}-page`,
      rootInternalId: user,
      name: 'page',
    });
    expect((await postRows()).page.releaseId).toBe('platform-post');
    expect((await owners('automationRun')).length).toBe(6);

    breakTransaction = false;
    await remove();
    expect((await rows()).page.name).toBe('Deleted channel');
  });

  it('answers a retry with the same code and changes nothing', async () => {
    const first = await remove();
    const erased = await rows();
    expect(await remove()).toEqual(first);
    expect(await rows()).toEqual(erased);
    // a concurrent delivery that had matched before the erasure
    await repository.erasePlatformData(orgs[0], id('page'));
    expect(await rows()).toEqual(erased);
  });

  it('still counts the channel for the free plan check', async () => {
    await remove();
    const [mine, another] = [orgs[0], `${run}-new`];
    expect(await repository.checkPreviousConnections(another, user)).toBe(true);
    expect(await repository.checkPreviousConnections(mine, user)).toBe(false);
  });

  it('does not erase on a normal channel deletion', async () => {
    await repository.deleteChannel(orgs[0], id('page'));
    expect((await rows()).page).toMatchObject({
      name: 'page',
      internalId: `${run}-page`,
      rootInternalId: user,
      picture: pictureUrl('page'),
    });
  });

  it('erases only within the organization given', async () => {
    await repository.erasePlatformData(orgs[1], id('page'));
    expect((await rows()).page.name).toBe('page');
  });
});
