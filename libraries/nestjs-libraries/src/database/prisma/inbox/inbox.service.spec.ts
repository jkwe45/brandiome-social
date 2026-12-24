import { beforeEach, describe, expect, it, vi } from 'vitest';
import { InboxService, INBOX_PAGE_SIZE } from './inbox.service';
import { InboxError } from '@gitroom/nestjs-libraries/integrations/social/social.integrations.interface';
import { ioRedis } from '@gitroom/nestjs-libraries/redis/redis.service';

const channel = {
  id: 'c1',
  type: 'social',
  providerIdentifier: 'fake',
  name: 'Brand',
  token: 'old',
  refreshToken: 'r',
  tokenExpiration: new Date(Date.now() + 3600_000),
};

const item = {
  id: 'i1',
  organizationId: 'org1',
  integrationId: 'c1',
  commentId: 'k1',
  threadId: 'k1',
  postId: 'p1',
  isOwn: false,
  canReply: true,
  replyState: null as string | null,
};

const setup = () => {
  const provider = {
    inboxComments: vi.fn().mockResolvedValue([]),
    inboxReply: vi.fn().mockResolvedValue({ commentId: 'sent' }),
    inboxReplyMaxLength: 10,
  };
  const repository = {
    getItem: vi.fn(async (org: string) => (org === 'org1' ? item : null)),
    claimReply: vi.fn().mockResolvedValue(true),
    setReplyState: vi.fn().mockResolvedValue({}),
    saveComments: vi.fn().mockResolvedValue(undefined),
    markSync: vi.fn().mockResolvedValue({}),
    list: vi.fn(),
    getSyncChannels: vi.fn(),
  };
  const integrations = {
    getIntegrationById: vi.fn(async (_org: string, id: string) => ({
      ...channel,
      id,
    })),
  };
  const manager = {
    getAllowedSocialsIntegrations: () => ['fake', 'other'],
    getSocialIntegration: (id: string) => (id === 'fake' ? provider : {}),
  };
  const refresh = {
    refresh: vi.fn().mockResolvedValue({ accessToken: 'new' }),
  };
  const start = vi.fn().mockResolvedValue({});
  const temporal = {
    client: { getRawClient: () => ({ workflow: { start } }) },
  };

  const service = new InboxService(
    repository as any,
    integrations as any,
    manager as any,
    refresh as any,
    temporal as any
  );
  return { service, provider, repository, integrations, refresh, start };
};

const body = { message: 'Hi', requestId: 'request-1' };

describe('InboxService', () => {
  let t: ReturnType<typeof setup>;
  beforeEach(() => {
    t = setup();
  });

  it('keeps the other channels going when one fails', async () => {
    t.provider.inboxComments.mockImplementation(async (integration: any) => {
      if (integration.id === 'c1') {
        throw new InboxError('quota', 'Limit');
      }
      return [];
    });

    await t.service.syncChannel('org1', 'c1');
    await t.service.syncChannel('org1', 'c2');

    expect(t.repository.markSync).toHaveBeenNthCalledWith(1, 'org1', 'c1', {
      code: 'quota',
      message: 'Limit',
    });
    expect(t.repository.markSync).toHaveBeenNthCalledWith(2, 'org1', 'c2');
  });

  it('skips disabled and deleted channels', async () => {
    t.integrations.getIntegrationById
      .mockResolvedValueOnce({ ...channel, disabled: true } as any)
      .mockResolvedValueOnce({ ...channel, deletedAt: new Date() } as any);

    await t.service.syncChannel('org1', 'c1');
    await t.service.syncChannel('org1', 'c1');

    expect(t.provider.inboxComments).not.toHaveBeenCalled();
  });

  it('renews a rejected token once and reads again', async () => {
    t.provider.inboxComments
      .mockRejectedValueOnce(new InboxError('auth', 'no'))
      .mockResolvedValueOnce([]);

    await t.service.syncChannel('org1', 'c1');

    expect(t.refresh.refresh).toHaveBeenCalledTimes(1);
    expect(t.provider.inboxComments.mock.calls[1][0].token).toBe('new');
    expect(t.repository.markSync).toHaveBeenCalledWith('org1', 'c1');
  });

  it('asks only the providers with an inbox', async () => {
    await t.service.getSyncChannels();

    expect(t.repository.getSyncChannels).toHaveBeenCalledWith(
      ['fake'],
      expect.any(Number),
      undefined,
      undefined
    );
  });

  it('pages the list with a cursor', async () => {
    t.repository.list.mockResolvedValue(
      Array.from({ length: INBOX_PAGE_SIZE + 1 }, (_, i) => ({
        id: `i${i}`,
        organizationId: 'org1',
        replyRequestId: 'secret',
      }))
    );

    const page = await t.service.list('org1', { unread: 'true' });

    expect(page.items).toHaveLength(INBOX_PAGE_SIZE);
    expect(page.nextCursor).toBe(`i${INBOX_PAGE_SIZE - 1}`);
    expect(page.items[0]).not.toHaveProperty('replyRequestId');
    expect(page.items[0]).not.toHaveProperty('organizationId');
  });

  it('cannot reply to a comment of another organization', async () => {
    await expect(t.service.reply('org2', 'i1', body)).rejects.toMatchObject({
      status: 404,
    });
    expect(t.provider.inboxReply).not.toHaveBeenCalled();
  });

  it('sends once and stores the reply', async () => {
    await t.service.reply('org1', 'i1', body);

    expect(t.provider.inboxReply).toHaveBeenCalledTimes(1);
    expect(t.repository.setReplyState).toHaveBeenCalledWith(
      'org1',
      'i1',
      'SENT'
    );
    expect(t.repository.saveComments).toHaveBeenCalled();
  });

  it('sends nothing when the comment is already claimed', async () => {
    t.repository.claimReply.mockResolvedValue(false);

    await expect(t.service.reply('org1', 'i1', body)).rejects.toMatchObject({
      status: 409,
    });
    expect(t.provider.inboxReply).not.toHaveBeenCalled();
  });

  it('refuses a reply over the platform limit', async () => {
    await expect(
      t.service.reply('org1', 'i1', { ...body, message: 'x'.repeat(11) })
    ).rejects.toMatchObject({ status: 400 });
    expect(t.repository.claimReply).not.toHaveBeenCalled();
  });

  it.each([
    [new InboxError('uncertain', 'maybe'), 'UNKNOWN'],
    [new Error('anything else'), 'UNKNOWN'],
    [new InboxError('rejected', 'no'), 'FAILED'],
  ])('records %s without retrying', async (error, state) => {
    t.provider.inboxReply.mockRejectedValue(error);

    await expect(t.service.reply('org1', 'i1', body)).rejects.toMatchObject({
      status: 422,
    });
    expect(t.provider.inboxReply).toHaveBeenCalledTimes(1);
    expect(t.repository.setReplyState).toHaveBeenCalledWith(
      'org1',
      'i1',
      state
    );
  });

  it('does not report a sent reply as failed when saving fails', async () => {
    t.repository.saveComments.mockRejectedValue(new Error('db down'));

    await expect(t.service.reply('org1', 'i1', body)).resolves.toEqual({
      success: true,
    });
  });

  it('refreshes once a minute per organization', async () => {
    const set = vi
      .spyOn(ioRedis, 'set')
      .mockResolvedValueOnce('OK')
      .mockResolvedValueOnce(null as any);

    await t.service.refresh('org1');
    await expect(t.service.refresh('org1')).rejects.toMatchObject({
      status: 429,
    });

    expect(t.start).toHaveBeenCalledTimes(1);
    set.mockRestore();
  });
});
