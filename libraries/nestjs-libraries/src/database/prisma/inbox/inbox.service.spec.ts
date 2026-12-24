import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  InboxService,
  INBOX_DRAFTS_PER_HOUR,
  INBOX_PAGE_SIZE,
  INBOX_PURGE_BATCH,
} from './inbox.service';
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
  integration: { id: 'c1', providerIdentifier: 'fake', name: 'Brand' },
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
    purge: vi.fn(),
    getChannels: vi.fn(),
    getUnreadCounts: vi.fn(),
    markThreadRead: vi.fn().mockResolvedValue({}),
    getSyncChannels: vi.fn(),
    getThread: vi.fn().mockResolvedValue([
      { authorName: 'alice', isOwn: false, text: 'x'.repeat(900) },
    ]),
    getSettings: vi.fn().mockResolvedValue({ brandVoice: 'Warm' }),
    saveSettings: vi.fn().mockResolvedValue({}),
    hasSynced: vi.fn().mockResolvedValue(true),
    getLeadOrganizations: vi.fn().mockResolvedValue(['org1', 'org2']),
    claimLeads: vi.fn(async (org: string) => [
      {
        id: `${org}-lead`,
        authorName: '<b>eve</b>',
        text: 'price? <img src=x onerror="a()">',
        postTitle: null,
        integration: { name: 'Brand & Co' },
      },
    ]),
  };
  const notifications = { sendEmailsToOrg: vi.fn().mockResolvedValue(undefined) };
  const openai = { draftInboxReply: vi.fn().mockResolvedValue(' Sure ') };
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
    temporal as any,
    openai as any,
    notifications as any
  );
  return {
    service,
    provider,
    repository,
    integrations,
    refresh,
    start,
    openai,
    notifications,
  };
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

  describe('drafts', () => {
    beforeEach(() => {
      vi.stubEnv('OPENAI_API_KEY', 'test-key');
      vi.spyOn(ioRedis, 'incr').mockResolvedValue(1);
      vi.spyOn(ioRedis, 'expire').mockResolvedValue(1);
    });
    afterEach(() => {
      vi.unstubAllEnvs();
      vi.restoreAllMocks();
    });

    it('suggests a reply and never sends it', async () => {
      t.provider.inboxReplyMaxLength = 500;

      expect(await t.service.draft('org1', 'i1')).toEqual({ draft: 'Sure' });

      const [input] = t.openai.draftInboxReply.mock.calls[0];
      expect(input).toMatchObject({ brandVoice: 'Warm', maxLength: 500 });
      expect(input.thread[0].text).toHaveLength(600);
      expect(t.provider.inboxReply).not.toHaveBeenCalled();
      expect(t.repository.claimReply).not.toHaveBeenCalled();
    });

    it('cuts a draft that is over the platform limit', async () => {
      t.openai.draftInboxReply.mockResolvedValue('Hello you all');

      expect(await t.service.draft('org1', 'i1')).toEqual({
        draft: 'Hello you',
      });
    });

    it('is off without an AI key', async () => {
      vi.stubEnv('OPENAI_API_KEY', '');

      await expect(t.service.draft('org1', 'i1')).rejects.toMatchObject({
        status: 400,
      });
      expect((await t.service.getSettings('org1')).aiDrafts).toBe(false);
    });

    it('is limited per organization', async () => {
      vi.spyOn(ioRedis, 'incr').mockResolvedValue(INBOX_DRAFTS_PER_HOUR + 1);

      await expect(t.service.draft('org1', 'i1')).rejects.toMatchObject({
        status: 429,
      });
      expect(t.openai.draftInboxReply).not.toHaveBeenCalled();
    });

    it('does not draft for a comment of another organization', async () => {
      await expect(t.service.draft('org2', 'i1')).rejects.toMatchObject({
        status: 404,
      });
      expect(t.openai.draftInboxReply).not.toHaveBeenCalled();
    });

    it('reports a failed or empty answer', async () => {
      t.openai.draftInboxReply
        .mockRejectedValueOnce(new Error('with comment text'))
        .mockResolvedValueOnce('');

      for (let i = 0; i < 2; i++) {
        await expect(t.service.draft('org1', 'i1')).rejects.toMatchObject({
          status: 503,
        });
      }
    });

    it('saves a trimmed brand voice, empty means none', async () => {
      await t.service.saveSettings('org1', { brandVoice: '  ' });

      expect(t.repository.saveSettings).toHaveBeenCalledWith('org1', {
        brandVoice: null,
      });
    });
  });

  describe('leads', () => {
    const read = (isOwn: boolean, text: string) => ({
      commentId: text,
      text,
      isOwn,
    });

    it.each([
      [true, false],
      [false, true],
    ])(
      'marks buying questions, synced before %s gives history %s',
      async (synced, history) => {
        t.repository.hasSynced.mockResolvedValue(synced);
        t.provider.inboxComments.mockResolvedValue([
          read(false, 'What is the price?'),
          read(true, 'Our price is low'),
          read(false, 'Nice'),
        ] as any);

        await t.service.syncChannel('org1', 'c1');

        const [, , saved, isHistory] = t.repository.saveComments.mock.calls[0];
        expect(saved.map((c: any) => c.lead)).toEqual([true, false, false]);
        expect(isHistory).toBe(history);
      }
    );

    it('sends one escaped email per organization', async () => {
      await t.service.notifyLeads();

      expect(t.notifications.sendEmailsToOrg).toHaveBeenCalledTimes(2);
      const [org, subject, html, type] =
        t.notifications.sendEmailsToOrg.mock.calls[0];
      expect([org, type]).toEqual(['org1', 'info']);
      expect(subject).toBe('A comment looks like a buying question');
      expect(html).toContain('&lt;b&gt;eve&lt;/b&gt;');
      expect(html).toContain('Brand &amp; Co');
      expect(html).not.toContain('<img');
      expect(html).toContain('/inbox"');
      const since = t.repository.getLeadOrganizations.mock.calls[0] as any;
      expect(Date.now() - since[0].getTime()).toBeLessThan(24 * 3600_000 + 5000);
    });

    it('sends nothing when turned off, and keeps going after a failure', async () => {
      t.repository.getSettings.mockImplementation(async (org: string) =>
        org === 'org1' ? ({ leadEmails: false } as any) : null
      );
      await t.service.notifyLeads();
      expect(t.notifications.sendEmailsToOrg).toHaveBeenCalledTimes(1);
      // marked all the same: turning it on sends no backlog
      expect(t.repository.claimLeads).toHaveBeenCalledTimes(2);

      t.repository.getSettings.mockResolvedValue(null as any);
      t.notifications.sendEmailsToOrg.mockRejectedValue(new Error('down'));
      await expect(t.service.notifyLeads()).resolves.toBeUndefined();
    });

    it('lists twenty matches and counts the rest', async () => {
      t.repository.getLeadOrganizations.mockResolvedValue(['org1']);
      t.repository.claimLeads.mockResolvedValue(
        Array.from({ length: 23 }, (_, i) => ({
          id: `${i}`,
          authorName: 'a',
          text: 'price',
          postTitle: 'Mugs',
          integration: { name: 'Brand' },
        })) as any
      );

      await t.service.notifyLeads('org1');

      const [, subject, html] = t.notifications.sendEmailsToOrg.mock.calls[0];
      expect(subject).toBe('23 comments look like buying questions');
      expect(html).toContain('And 3 more');
    });
  });

  it('purges in batches until a short one', async () => {
    t.repository.purge
      .mockResolvedValueOnce(INBOX_PURGE_BATCH)
      .mockResolvedValueOnce(3);

    await t.service.purge();

    expect(t.repository.purge).toHaveBeenCalledTimes(2);
    const [before] = t.repository.purge.mock.calls[0];
    expect((Date.now() - before.getTime()) / 86400_000).toBeCloseTo(29, 1);
  });

  it('lists the channels without their tokens, with what stops them', async () => {
    t.repository.getChannels.mockResolvedValue([
      {
        ...channel,
        providerIdentifier: 'fake',
        refreshNeeded: true,
        inboxSync: { errorCode: 'quota', error: 'Limit' },
      },
      { ...channel, id: 'c2', inboxSync: null },
    ] as any);
    t.repository.getUnreadCounts.mockResolvedValue({ c1: 3 });

    const [first, second] = await t.service.getChannels('org1');

    expect(first).toMatchObject({
      unread: 3,
      needsReconnect: true,
      errorCode: 'quota',
    });
    expect(second).toMatchObject({ unread: 0, errorCode: null });
    expect(JSON.stringify([first, second])).not.toContain('token');
  });

  it('returns a conversation and calls a stuck send unknown', async () => {
    t.repository.getThread.mockResolvedValue([
      {
        id: 'old',
        replyState: 'SENDING',
        replyStartedAt: new Date(Date.now() - 3600_000),
      },
      { id: 'now', replyState: 'SENDING', replyStartedAt: new Date() },
    ] as any);

    const conversation = await t.service.getConversation('org1', 'i1');

    expect(conversation.thread.map((c: any) => c.replyState)).toEqual([
      'UNKNOWN',
      'SENDING',
    ]);
    expect(conversation.item).toMatchObject({
      channel: { identifier: 'fake' },
    });
  });

  it('marks the thread of the caller as read', async () => {
    await t.service.markRead('org1', 'i1');

    expect(t.repository.markThreadRead).toHaveBeenCalledWith(
      'org1',
      'c1',
      'k1'
    );
    await expect(t.service.markRead('org2', 'i1')).rejects.toMatchObject({
      status: 404,
    });
  });

  it('frees the refresh limit when the workflow cannot start', async () => {
    vi.spyOn(ioRedis, 'set').mockResolvedValueOnce('OK');
    const del = vi.spyOn(ioRedis, 'del');
    t.start.mockRejectedValue(new Error('down'));

    await expect(t.service.refresh('org1')).rejects.toMatchObject({
      status: 503,
    });
    expect(del).toHaveBeenCalledWith('inbox:refresh:org1');
    vi.restoreAllMocks();
  });

  it('renews an expired token before reading', async () => {
    t.integrations.getIntegrationById.mockResolvedValue({
      ...channel,
      tokenExpiration: new Date(0),
    });

    await t.service.syncChannel('org1', 'c1');

    expect(t.provider.inboxComments.mock.calls[0][0].token).toBe('new');
  });

  it('records a channel that could not be renewed', async () => {
    t.provider.inboxComments.mockRejectedValue(new InboxError('auth', 'no'));
    t.refresh.refresh.mockResolvedValue(false);

    await t.service.syncChannel('org1', 'c1');

    expect(t.repository.markSync).toHaveBeenCalledWith(
      'org1',
      'c1',
      expect.objectContaining({ code: 'auth' })
    );
  });

  it('keeps the details of an unexpected failure to the log', async () => {
    t.provider.inboxComments.mockRejectedValue(new Error('token=secret'));
    t.repository.markSync.mockRejectedValue(new Error('db down'));

    await expect(t.service.syncChannel('org1', 'c1')).resolves.toBeUndefined();

    expect(t.repository.markSync).toHaveBeenCalledWith('org1', 'c1', {
      code: 'failed',
      message: 'Could not read the comments',
    });
  });

  it.each([
    ['a disconnected channel', { refreshNeeded: true }],
    ['a channel whose token cannot be renewed', { tokenExpiration: new Date(0) }],
  ])('sends nothing on %s', async (_name, state) => {
    t.integrations.getIntegrationById.mockResolvedValue({
      ...channel,
      ...state,
    } as any);
    t.refresh.refresh.mockResolvedValue(false);

    await expect(t.service.reply('org1', 'i1', body)).rejects.toMatchObject({
      status: 400,
    });
    expect(t.provider.inboxReply).not.toHaveBeenCalled();
  });

  it('renews the token after a rejected send, without sending again', async () => {
    t.provider.inboxReply.mockRejectedValue(new InboxError('auth', 'no'));

    await expect(t.service.reply('org1', 'i1', body)).rejects.toMatchObject({
      status: 422,
    });
    expect(t.provider.inboxReply).toHaveBeenCalledTimes(1);
    expect(t.refresh.refresh).toHaveBeenCalledTimes(1);
  });

  it.each([{ isOwn: true }, { canReply: false }])(
    'neither replies nor drafts for %j',
    async (state) => {
      vi.stubEnv('OPENAI_API_KEY', 'test-key');
      t.repository.getItem.mockResolvedValue({ ...item, ...state });

      await expect(t.service.reply('org1', 'i1', body)).rejects.toMatchObject({
        status: 400,
      });
      await expect(t.service.draft('org1', 'i1')).rejects.toMatchObject({
        status: 400,
      });
      vi.unstubAllEnvs();
    }
  );
});
