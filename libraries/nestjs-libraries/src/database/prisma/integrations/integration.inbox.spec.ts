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
import { PrismaClient } from '@prisma/client';
import { IntegrationService } from './integration.service';
import { IntegrationRepository } from './integration.repository';
import { InboxRepository } from '@gitroom/nestjs-libraries/database/prisma/inbox/inbox.repository';
import { EncryptionService } from '@gitroom/nestjs-libraries/services/encryption.service';
import { RefreshIntegrationService } from '@gitroom/nestjs-libraries/integrations/refresh.integration.service';
import { YoutubeProvider } from '@gitroom/nestjs-libraries/integrations/social/youtube.provider';

const url = process.env.INBOX_TEST_DATABASE_URL;

describe.skipIf(!url)('Deleting channels (Postgres)', () => {
  let prisma: PrismaClient;
  let repository: IntegrationRepository;
  let inbox: InboxRepository;
  let service: IntegrationService;
  const fetchMock = vi.fn();
  const run = `delete-test-${Date.now()}`;
  const orgs = [`${run}-a`, `${run}-b`];
  const youtube = new YoutubeProvider();

  const connect = (
    org: string,
    internalId: string,
    login: string,
    provider = 'youtube'
  ) =>
    repository.createOrUpdateIntegration(
      undefined,
      false,
      org,
      'channel',
      undefined,
      'social',
      internalId,
      provider,
      'access-token',
      'refresh-token',
      3600,
      'name',
      false,
      undefined,
      undefined,
      undefined,
      login
    );

  const comment = (integrationId: string, organizationId: string) =>
    inbox.saveComments(organizationId, integrationId, [
      {
        commentId: 'k1',
        threadId: 'k1',
        postId: 'p1',
        authorName: 'a',
        text: 't',
        publishedAt: new Date(),
        isOwn: false,
        canReply: true,
      },
    ]);

  const channel = async (org: string, internalId: string, login: string) => {
    const created = await connect(org, internalId, login);
    await comment(created!.id, org);
    await inbox.markSync(org, created!.id);
    return created!.id;
  };

  const stored = (id: string) =>
    prisma.integration.findUniqueOrThrow({ where: { id } });
  const rows = async (integrationId: string) =>
    (await prisma.inboxItem.count({ where: { integrationId } })) +
    (await prisma.inboxSync.count({ where: { integrationId } }));

  beforeAll(async () => {
    prisma = new PrismaClient({ datasourceUrl: url });
    const model = { model: prisma } as any;
    const encryption = new EncryptionService();
    repository = new IntegrationRepository(
      model,
      model,
      model,
      model,
      model,
      model,
      encryption,
      {} as any
    );
    inbox = new InboxRepository(model, model, model, model, model);
    service = new IntegrationService(
      repository,
      {} as any,
      {
        getSocialIntegration: (id: string) =>
          id === 'youtube' ? youtube : {},
      } as any,
      {} as any,
      {} as any,
      {} as any,
      encryption,
      inbox
    );
    for (const id of orgs) {
      await prisma.organization.create({ data: { id, name: id } });
    }
  });

  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue(new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  afterAll(async () => {
    const where = { organizationId: { in: orgs } };
    await prisma.post.deleteMany({ where });
    await prisma.integration.deleteMany({ where });
    await prisma.organization.deleteMany({ where: { id: { in: orgs } } });
    await prisma.$disconnect();
  });

  it('clears tokens and comments, revokes, and reconnects', async () => {
    const id = await channel(orgs[0], `${run}-1`, `${run}-login1`);
    const other = await channel(orgs[1], `${run}-2`, `${run}-login2`);

    await service.deleteChannel(orgs[0], id);

    expect(await stored(id)).toMatchObject({ token: '', refreshToken: null });
    expect((await stored(id)).deletedAt).not.toBeNull();
    expect(await rows(id)).toBe(0);
    expect(await rows(other)).toBe(2);
    expect((await stored(other)).token).toBe('access-token');

    const [address, request] = fetchMock.mock.calls[0];
    expect(address).toBe('https://oauth2.googleapis.com/revoke');
    expect(request.method).toBe('POST');
    expect(request.body).toBe('token=refresh-token');

    const again = await connect(orgs[0], `${run}-1`, `${run}-login1`);
    expect(again!.id).toBe(id);
    expect(await stored(id)).toMatchObject({
      deletedAt: null,
      token: 'access-token',
      refreshToken: 'refresh-token',
    });
    await repository.checkForDeletedOnceAndUpdate(orgs[0], `${run}-1`);
    expect(await repository.checkPreviousConnections(orgs[1], `${run}-login1`))
      .toBe(true);
  });

  it.each([
    ['takes over', true, 'New name', { name: 'New name', profile: 'new' }],
    ['keeps, when the platform sent none,', true, '', { name: 'channel' }],
    ['keeps, for a page or a bot,', false, 'New', { name: 'channel' }],
  ])(
    '%s the account name on a token renewal',
    async (_, followsAccountName, name, expected) => {
      const internalId = `${run}-name-${name}-${followsAccountName}`;
      const { id } = (await connect(orgs[0], internalId, internalId, 'tiktok'))!;
      await repository.updateCustomName(orgs[0], id, 'mine');
      const provider = {
        identifier: 'tiktok',
        followsAccountName,
        refreshToken: async () => ({
          accessToken: 'renewed',
          refreshToken: 'renewed-refresh',
          expiresIn: 3600,
          name,
          username: name ? 'new' : '',
        }),
      };
      const refresh = new RefreshIntegrationService(
        { getSocialIntegration: () => provider } as any,
        service,
        {} as any
      );

      await refresh.refresh((await stored(id)) as any);

      expect(await stored(id)).toMatchObject({
        token: 'renewed',
        customName: 'mine',
        ...expected,
      });
    }
  );

  it('keeps the grant of a login another channel uses', async () => {
    const login = `${run}-shared`;
    const mine = await channel(orgs[0], `${run}-3`, login);
    const theirs = await channel(orgs[1], `${run}-4`, login);

    await service.deleteChannel(orgs[0], mine);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await rows(theirs)).toBe(2);

    await service.deleteChannel(orgs[1], theirs);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['an error answer', async () => new Response('{}', { status: 400 })],
    [
      'no answer',
      async () => {
        throw new Error('reset');
      },
    ],
  ])('deletes all the same after %s', async (name, answer) => {
    fetchMock.mockImplementation(answer);
    const id = await channel(orgs[0], `${run}-${name}`, `${run}-${name}`);

    await service.deleteChannel(orgs[0], id);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(await rows(id)).toBe(0);
    expect((await stored(id)).token).toBe('');
  });

  it('cannot delete a channel of another organization', async () => {
    const id = await channel(orgs[1], `${run}-5`, `${run}-login5`);

    await expect(service.deleteChannel(orgs[0], id)).rejects.toThrow();

    expect(await rows(id)).toBe(2);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('revokes and empties everything of a deleted account', async () => {
    const own = `${run}-account`;
    const shared = `${run}-account-shared`;
    const ids = [
      await channel(orgs[0], `${run}-6`, own),
      await channel(orgs[0], `${run}-7`, own),
      await channel(orgs[0], `${run}-8`, shared),
    ];
    const theirs = await channel(orgs[1], `${run}-9`, shared);
    await inbox.saveSettings(orgs[0], { brandVoice: 'Warm' });
    await prisma.integration.updateMany({
      where: { organizationId: orgs[0], id: { notIn: ids } },
      data: { token: '', refreshToken: null },
    });

    await service.deleteIntegrationsForAccount(orgs[0]);

    // once for the two channels of one login, not for the shared login
    expect(fetchMock).toHaveBeenCalledTimes(1);
    for (const id of ids) {
      expect(await rows(id)).toBe(0);
      expect((await stored(id)).token).not.toBe('access-token');
    }
    expect(await inbox.getSettings(orgs[0])).toBeNull();
    expect(await rows(theirs)).toBe(2);
  });
});
