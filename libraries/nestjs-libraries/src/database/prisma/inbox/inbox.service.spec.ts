import { HttpException } from '@nestjs/common';
import { createHash } from 'crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  InboxService,
  INBOX_DRAFTS_PER_HOUR,
  INBOX_LIKE_SPACING,
  INBOX_PAGE_SIZE,
  INBOX_PURGE_BATCH,
  INBOX_TRANSLATE_BATCH,
  INBOX_TRANSLATIONS_PER_HOUR,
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
    inboxLike: vi.fn().mockResolvedValue(undefined) as any,
    inboxLikeRequires: undefined as
      | { scope: string; setting: string }
      | undefined,
  };
  const repository = {
    getItem: vi.fn(async (org: string) => (org === 'org1' ? item : null)),
    claimReply: vi.fn().mockResolvedValue(true),
    setReplyState: vi.fn().mockResolvedValue({}),
    saveComments: vi.fn().mockResolvedValue(undefined),
    markSync: vi.fn().mockResolvedValue({}),
    purge: vi.fn(),
    purgeTranslations: vi.fn().mockResolvedValue({}),
    getTranslations: vi.fn().mockResolvedValue([]),
    saveTranslations: vi.fn().mockResolvedValue({}),
    getChannels: vi.fn(),
    getWaitingCounts: vi.fn(),
    getPostGroups: vi.fn().mockResolvedValue([]),
    getPostHeaders: vi.fn().mockResolvedValue([]),
    getPostComments: vi.fn().mockResolvedValue([]),
    markPostRead: vi.fn().mockResolvedValue({}),
    setResolved: vi.fn().mockResolvedValue({}),
    setLiked: vi.fn().mockResolvedValue({}),
    getSyncChannels: vi.fn(),
    getThread: vi
      .fn()
      .mockResolvedValue([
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
  const notifications = {
    sendEmailsToOrg: vi.fn().mockResolvedValue(undefined),
  };
  const ai = {
    translate: vi.fn(async (_actor: any, texts: any[], _language: string) =>
      texts.map(({ id, text }) => ({ id, text: `ru:${text}` }))
    ),
    inboxDraft: vi.fn().mockResolvedValue([
      { text: ' Sure ', translation: '' },
      { text: 'Thanks!', translation: '' },
    ]),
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
    temporal as any,
    ai as any,
    notifications as any,
    {
      newComments: vi.fn().mockResolvedValue([]),
      answer: vi.fn().mockResolvedValue(undefined),
    } as any
  );
  return {
    service,
    provider,
    repository,
    integrations,
    refresh,
    start,
    ai,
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
    const replies = (...pairs: string[][]) =>
      pairs.map(([text, translation]) => ({ text, translation }));

    beforeEach(() => {
      vi.stubEnv('OPENROUTER_API_KEY', 'test-key');
      vi.stubEnv('AI_MODE', 'on');
      vi.spyOn(ioRedis, 'incr').mockResolvedValue(1);
      vi.spyOn(ioRedis, 'expire').mockResolvedValue(1);
    });
    afterEach(() => {
      vi.unstubAllEnvs();
      vi.restoreAllMocks();
    });

    it('suggests replies to choose from and never sends one', async () => {
      t.provider.inboxReplyMaxLength = 500;

      expect(await t.service.draft('org1', 'i1')).toEqual({
        drafts: [{ text: 'Sure' }, { text: 'Thanks!' }],
      });

      const [, input] = t.ai.inboxDraft.mock.calls[0];
      expect(input).toMatchObject({ brandVoice: 'Warm', maxLength: 500 });
      expect(input.thread[0].text).toHaveLength(600);
      expect(t.provider.inboxReply).not.toHaveBeenCalled();
      expect(t.repository.claimReply).not.toHaveBeenCalled();
    });

    it('cuts a draft that is over the platform limit', async () => {
      t.ai.inboxDraft.mockResolvedValue(
        replies(['Hello you all', 'Всем привет'], ['Hi', ''])
      );

      expect(await t.service.draft('org1', 'i1')).toEqual({
        drafts: [
          { text: 'Hello you', translation: 'Всем привет' },
          { text: 'Hi' },
        ],
      });
    });

    it('returns a translation to read, unless empty or the same', async () => {
      t.ai.inboxDraft.mockResolvedValue(
        replies(['Sure', ' Конечно '], ['Ok', ' Ok '], ['Yes', '  '])
      );

      expect(
        await t.service.draft('org1', 'i1', undefined, 'ru')
      ).toStrictEqual({
        drafts: [
          { text: 'Sure', translation: 'Конечно' },
          { text: 'Ok' },
          { text: 'Yes' },
        ],
      });
      expect(t.ai.inboxDraft).toHaveBeenCalledTimes(1);
      expect(t.ai.inboxDraft.mock.calls[0][1]).toMatchObject({
        interfaceLanguage: 'ru',
      });
    });

    it('offers at most three different replies', async () => {
      t.ai.inboxDraft.mockResolvedValue(
        replies(
          ['A', 'а'],
          [' A ', 'другое'],
          ['', 'пусто'],
          ['B', ''],
          ['C', ''],
          ['D', '']
        )
      );

      expect(await t.service.draft('org1', 'i1')).toEqual({
        drafts: [{ text: 'A', translation: 'а' }, { text: 'B' }, { text: 'C' }],
      });
    });

    it('is off without an AI key, an OpenAI one does not count', async () => {
      vi.stubEnv('OPENROUTER_API_KEY', '');
      vi.stubEnv('OPENAI_API_KEY', 'test-key');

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
      expect(t.ai.inboxDraft).not.toHaveBeenCalled();
    });

    it('does not draft for a comment of another organization', async () => {
      await expect(t.service.draft('org2', 'i1')).rejects.toMatchObject({
        status: 404,
      });
      expect(t.ai.inboxDraft).not.toHaveBeenCalled();
    });

    it('reports a failed or empty answer', async () => {
      t.ai.inboxDraft
        .mockRejectedValueOnce(new Error('with comment text'))
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce(replies([' ', 'перевод']));

      for (let i = 0; i < 3; i++) {
        await expect(t.service.draft('org1', 'i1')).rejects.toMatchObject({
          status: 503,
        });
      }
    });

    it('says why the AI refused', async () => {
      t.ai.inboxDraft.mockRejectedValueOnce(
        new HttpException({ code: 'AI_LIMIT' }, 403)
      );

      await expect(t.service.draft('org1', 'i1')).rejects.toMatchObject({
        status: 403,
      });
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
      expect(Date.now() - since[0].getTime()).toBeLessThan(
        24 * 3600_000 + 5000
      );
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

  describe('translations', () => {
    const user = { id: 'u1' };
    const hashOf = (text: string) =>
      createHash('sha256').update(text).digest('hex');
    const row = (id: string, text: string, extra: object = {}) => ({
      id,
      threadId: id,
      text,
      isOwn: false,
      canReply: true,
      publishedAt: new Date('2026-01-01T10:00:00Z'),
      ...extra,
    });
    const post = (rows: object[], title: string | null = 'New mugs') => {
      t.repository.getPostGroups.mockResolvedValue([
        { integrationId: 'c1', postId: 'p1', total: rows.length },
      ]);
      t.repository.getPostHeaders.mockResolvedValue([
        { postTitle: title, postUrl: null, integration: item.integration },
      ]);
      t.repository.getPostComments.mockResolvedValue(rows);
    };
    const translate = () =>
      t.service.translatePost('org1', 'c1', 'p1', user, 'ru');
    const sent = () => t.ai.translate.mock.calls[0][1].map((x: any) => x.text);
    let incr: any;

    beforeEach(() => {
      vi.stubEnv('OPENROUTER_API_KEY', 'test-key');
      vi.stubEnv('AI_MODE', 'on');
      incr = vi.spyOn(ioRedis, 'incr').mockResolvedValue(1);
      vi.spyOn(ioRedis, 'expire').mockResolvedValue(1);
    });
    afterEach(() => {
      vi.unstubAllEnvs();
      vi.restoreAllMocks();
    });

    it('translates the post and every comment in one call', async () => {
      post([
        row('a', ' Great '),
        row('b', 'Thanks', { isOwn: true }),
        row('c', 'Красиво'),
        row('d', '🔥'),
      ]);

      expect(await translate()).toEqual({
        items: { a: 'ru:Great', b: 'ru:Thanks', c: '', d: '' },
        post: 'ru:New mugs',
        more: false,
      });
      expect(t.ai.translate).toHaveBeenCalledTimes(1);
      expect(t.ai.translate.mock.calls[0][0]).toMatchObject({
        organizationId: 'org1',
        userId: 'u1',
      });
      expect(t.ai.translate.mock.calls[0][2]).toBe('ru');
      expect(sent()).toEqual(['New mugs', 'Great', 'Thanks']);
      const [organizationId, language, saved] =
        t.repository.saveTranslations.mock.calls[0];
      expect([organizationId, language]).toEqual(['org1', 'ru']);
      expect(saved).toContainEqual({ hash: hashOf('Great'), text: 'ru:Great' });
      expect(saved).toHaveLength(3);
    });

    it('costs nothing for what is stored', async () => {
      post([row('a', 'Great'), row('b', 'Nice')], null);
      t.repository.getTranslations.mockResolvedValue([
        { hash: hashOf('Great'), text: 'Отлично' },
        { hash: hashOf('Nice'), text: '' },
      ]);

      expect(await translate()).toEqual({
        items: { a: 'Отлично', b: '' },
        more: false,
      });
      expect(t.ai.translate).not.toHaveBeenCalled();
      expect(incr).not.toHaveBeenCalled();
    });

    it('sends the same text once, cut to 1000 characters', async () => {
      const long = 'x'.repeat(1500);
      post([row('a', long), row('b', long)], null);

      const { items } = await translate();

      expect(sent()).toEqual(['x'.repeat(1000)]);
      expect(items.a).toBe(`ru:${'x'.repeat(1000)}…`);
      expect(items.b).toBe(items.a);
    });

    it('stores an answer that repeats the text as nothing to show', async () => {
      post([row('a', 'OK')], null);
      t.ai.translate.mockResolvedValue([{ id: 1, text: ' OK ' }]);

      expect((await translate()).items).toEqual({ a: '' });
    });

    it('takes 40 new texts a call and says that more remain', async () => {
      post(
        Array.from({ length: INBOX_TRANSLATE_BATCH + 1 }, (_, i) =>
          row(`k${i}`, `text ${i}`)
        ),
        null
      );

      const result = await translate();

      expect(sent()).toHaveLength(40);
      expect(Object.keys(result.items)).toHaveLength(40);
      expect(result.more).toBe(true);
    });

    it('ignores unknown ids and does not store missing ones', async () => {
      post([row('a', 'Great'), row('b', 'Nice')], null);
      t.ai.translate.mockResolvedValue([
        { id: 1, text: 'Отлично' },
        { id: 9, text: 'чужое' },
      ]);

      expect(await translate()).toEqual({
        items: { a: 'Отлично' },
        more: false,
        failed: true,
      });
      expect(t.repository.saveTranslations.mock.calls[0][2]).toEqual([
        { hash: hashOf('Great'), text: 'Отлично' },
      ]);
    });

    it.each([
      new HttpException({ code: 'AI_UNAVAILABLE' }, 503),
      new HttpException({ code: 'AI_BUSY' }, 429),
      new Error('with comment text'),
    ])('returns what is stored when the call fails: %s', async (error) => {
      post([row('a', 'Great'), row('b', 'Nice')], null);
      t.repository.getTranslations.mockResolvedValue([
        { hash: hashOf('Great'), text: 'Отлично' },
      ]);
      t.ai.translate.mockRejectedValue(error);

      expect(await translate()).toEqual({
        items: { a: 'Отлично' },
        more: false,
        failed: true,
      });
      expect(t.repository.saveTranslations).not.toHaveBeenCalled();
    });

    it('keeps the refusal of AI that is off', async () => {
      post([row('a', 'Great')], null);
      t.ai.translate.mockRejectedValue(
        new HttpException({ code: 'AI_OFF' }, 403)
      );

      await expect(translate()).rejects.toMatchObject({ status: 403 });

      vi.stubEnv('AI_MODE', 'off');
      await expect(translate()).rejects.toMatchObject({ status: 400 });
    });

    it('stops at the hourly limit of the organization', async () => {
      post([row('a', 'Great')], null);
      incr.mockResolvedValue(INBOX_TRANSLATIONS_PER_HOUR + 1);

      expect(await translate()).toEqual({
        items: {},
        more: false,
        failed: true,
      });
      expect(t.ai.translate).not.toHaveBeenCalled();
      expect(incr.mock.calls[0][0]).toContain('inbox:translate:org1:');
    });

    it('answers 404 for a post of another organization', async () => {
      await expect(translate()).rejects.toMatchObject({ status: 404 });
      expect(t.ai.translate).not.toHaveBeenCalled();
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
    expect(t.repository.purgeTranslations).toHaveBeenCalledWith(before);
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
    t.repository.getWaitingCounts.mockResolvedValue({ c1: 3 });

    const [first, second] = await t.service.getChannels('org1');

    expect(first).toMatchObject({
      waiting: 3,
      canLike: true,
      needsReconnect: true,
      errorCode: 'quota',
    });
    expect(second).toMatchObject({ waiting: 0, errorCode: null });
    expect(JSON.stringify([first, second])).not.toContain('token');
  });

  const group = (postId: string, extra: any = {}) => ({
    integrationId: 'c1',
    postId,
    total: 2,
    waiting: 0,
    answered: 0,
    resolved: 0,
    handled: 0,
    leads: 0,
    lastAt: new Date('2026-01-01T00:00:00Z'),
    ...extra,
  });
  const day = (n: number) => new Date(Date.UTC(2026, 0, n));
  const groups = [
    group('old-waiting', { waiting: 1, lastAt: day(1) }),
    group('new-answered', { answered: 1, handled: 1, lastAt: day(5) }),
    group('mid-done', { resolved: 1, handled: 1, lastAt: day(3) }),
    group('new-waiting', { waiting: 2, leads: 1, lastAt: day(4) }),
  ];
  const headersFor = async (_org: string, keys: any[]) =>
    keys.map((key) => ({
      ...key,
      postTitle: `Title ${key.postId}`,
      postUrl: null,
      integration: { id: 'c1', name: 'Brand', providerIdentifier: 'fake' },
    }));
  const listed = async (query: any) => {
    t.repository.getPostHeaders.mockImplementation(headersFor);
    return (await t.service.listPosts('org1', query)).items.map(
      (p) => p.postId
    );
  };

  it.each([
    [{}, ['new-waiting', 'old-waiting', 'new-answered', 'mid-done']],
    [
      { sort: 'newest' },
      ['new-answered', 'new-waiting', 'mid-done', 'old-waiting'],
    ],
    [
      { sort: 'oldest' },
      ['old-waiting', 'mid-done', 'new-waiting', 'new-answered'],
    ],
    [{ state: 'waiting' }, ['new-waiting', 'old-waiting']],
    [{ state: 'answered' }, ['new-answered']],
    [{ state: 'done' }, ['mid-done']],
    [{ state: 'leads' }, ['new-waiting']],
  ])('lists the posts for %j', async (query, expected) => {
    t.repository.getPostGroups.mockResolvedValue(groups);

    expect(await listed(query)).toEqual(expected);
    expect(t.repository.getPostGroups).toHaveBeenCalledWith(
      'org1',
      undefined,
      undefined,
      undefined
    );
  });

  it('pages the posts by their place, not by their number', async () => {
    const many = Array.from({ length: INBOX_PAGE_SIZE + 2 }, (_, i) =>
      group(`p${String(i).padStart(2, '0')}`, {
        lastAt: new Date(Date.UTC(2026, 0, 1, 0, 60 - i)),
      })
    );
    t.repository.getPostGroups.mockResolvedValue(many);
    t.repository.getPostHeaders.mockImplementation(headersFor);

    const first = await t.service.listPosts('org1', {});
    expect(first.items).toHaveLength(INBOX_PAGE_SIZE);
    expect(first.items[0]).toMatchObject({
      postId: 'p00',
      postTitle: 'Title p00',
      channel: { id: 'c1', identifier: 'fake', canLike: true },
    });

    // a new comment arrives on top between the two requests
    t.repository.getPostGroups.mockResolvedValue([
      group('fresh', { lastAt: day(9) }),
      ...many,
    ]);
    const next = await t.service.listPosts('org1', {
      cursor: first.nextCursor!,
    });
    expect(next.items.map((p) => p.postId)).toEqual(['p30', 'p31']);
    expect(next.nextCursor).toBeNull();
  });

  it('returns a post with the threads that wait first', async () => {
    const row = (id: string, extra: any) => ({
      ...item,
      id,
      commentId: id,
      threadId: id,
      readAt: null,
      answeredAt: null,
      resolvedAt: null,
      publishedAt: day(1),
      ...extra,
    });
    t.repository.getPostGroups.mockResolvedValue([
      group('p1', { total: 2, waiting: 1 }),
    ]);
    t.repository.getPostComments.mockResolvedValue([
      row('done', { resolvedAt: day(2), publishedAt: day(6) }),
      row('open', {
        publishedAt: day(2),
        replyState: 'SENDING',
        replyStartedAt: new Date(0),
        replyRequestId: 'secret',
      }),
      row('reply', { threadId: 'done', isOwn: true, publishedAt: day(7) }),
    ]);
    t.repository.getPostHeaders.mockResolvedValue([
      {
        integrationId: 'c1',
        postId: 'p1',
        postTitle: 'Mugs',
        postUrl: 'https://example.com',
        integration: { id: 'c1', name: 'Brand', providerIdentifier: 'fake' },
      },
    ]);

    const post = await t.service.getPost('org1', 'c1', 'p1');

    expect(post).toMatchObject({
      postTitle: 'Mugs',
      total: 2,
      waiting: 1,
      truncated: false,
      channel: { canLike: true, replyMaxLength: 10 },
    });
    expect(post.threads.map((thread) => thread.threadId)).toEqual([
      'open',
      'done',
    ]);
    expect(post.threads[0].comments[0]).toMatchObject({
      replyState: 'UNKNOWN',
      waiting: true,
    });
    expect(post.threads[1].comments.map((c: any) => c.waiting)).toEqual([
      false,
      false,
    ]);
    expect(JSON.stringify(post)).not.toContain('secret');
  });

  it('answers 404 for a post without comments of the caller', async () => {
    await expect(t.service.getPost('org2', 'c1', 'p1')).rejects.toMatchObject({
      status: 404,
    });
    expect(t.repository.getPostComments).not.toHaveBeenCalled();
  });

  it('marks a post of the caller as read', async () => {
    await t.service.markPostRead('org1', 'c1', 'p1');
    expect(t.repository.markPostRead).toHaveBeenCalledWith('org1', 'c1', 'p1');
  });

  it('closes and reopens a comment of the caller only', async () => {
    await t.service.resolve('org1', 'i1', true);
    await t.service.resolve('org1', 'i1', false);
    expect(t.repository.setResolved.mock.calls).toEqual([
      ['org1', 'i1', expect.any(Date)],
      ['org1', 'i1', null],
    ]);
    await expect(t.service.resolve('org2', 'i1', true)).rejects.toMatchObject({
      status: 404,
    });
    t.repository.getItem.mockResolvedValue({ ...item, isOwn: true });
    await expect(t.service.resolve('org1', 'i1', true)).rejects.toMatchObject({
      status: 400,
    });
    expect(t.repository.setResolved).toHaveBeenCalledTimes(2);
  });

  describe('likes', () => {
    beforeEach(() => {
      vi.spyOn(ioRedis, 'set').mockResolvedValue('OK' as any);
    });
    afterEach(() => vi.restoreAllMocks());

    it('marks a like only after the platform confirmed it', async () => {
      let confirm = () => {};
      t.provider.inboxLike.mockImplementation(
        () => new Promise<void>((resolve) => (confirm = resolve))
      );
      const liking = t.service.like('org1', 'i1', true);
      await vi.waitFor(() => expect(t.provider.inboxLike).toHaveBeenCalled());
      expect(t.repository.setLiked).not.toHaveBeenCalled();
      confirm();
      await liking;

      expect(t.provider.inboxLike).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'c1' }),
        { commentId: 'k1', threadId: 'k1', postId: 'p1' },
        true
      );
      expect(t.repository.setLiked).toHaveBeenCalledWith(
        'org1',
        'i1',
        expect.any(Date)
      );
    });

    it('removes a like', async () => {
      await t.service.like('org1', 'i1', false);
      expect(t.repository.setLiked).toHaveBeenCalledWith('org1', 'i1', null);
    });

    it('keeps the state when the platform refuses', async () => {
      t.provider.inboxLike.mockRejectedValue(
        new InboxError('permission', 'No permission')
      );
      await expect(t.service.like('org1', 'i1', true)).rejects.toMatchObject({
        status: 422,
        response: { code: 'permission', message: 'No permission' },
      });
      expect(t.repository.setLiked).not.toHaveBeenCalled();
    });

    it('refuses where the provider cannot like', async () => {
      t.provider.inboxLike = undefined;
      await expect(t.service.like('org1', 'i1', true)).rejects.toMatchObject({
        status: 400,
      });
      expect(t.repository.setLiked).not.toHaveBeenCalled();
    });

    // a provider whose likes need a permission the app may not have yet
    describe('behind a permission', () => {
      const stored = (scopes: string | null) => {
        t.provider.inboxLikeRequires = { scope: 'like', setting: 'TEST_LIKES' };
        t.integrations.getIntegrationById.mockResolvedValue({
          ...channel,
          scopes,
        } as any);
      };
      const refused = async () => {
        await expect(t.service.like('org1', 'i1', true)).rejects.toMatchObject({
          status: 400,
        });
        expect(t.provider.inboxLike).not.toHaveBeenCalled();
      };
      afterEach(() => vi.unstubAllEnvs());

      it('likes when the token has it', async () => {
        stored('["like"]');
        await t.service.like('org1', 'i1', true);
        expect(t.provider.inboxLike).toHaveBeenCalled();
      });

      it('refuses when the token lacks it, whatever the setting', async () => {
        vi.stubEnv('TEST_LIKES', 'true');
        stored('["other"]');
        await refused();
      });

      it('follows the setting, off by default, when the scopes are unknown', async () => {
        stored(null);
        await refused();
        vi.stubEnv('TEST_LIKES', 'true');
        await t.service.like('org1', 'i1', true);
        expect(t.provider.inboxLike).toHaveBeenCalled();
      });

      it('tells the channel list the same', async () => {
        t.provider.inboxLikeRequires = { scope: 'like', setting: 'TEST_LIKES' };
        t.repository.getChannels.mockResolvedValue([
          { ...channel, scopes: '["like"]' },
          { ...channel, id: 'c2', scopes: null },
        ] as any);
        t.repository.getWaitingCounts.mockResolvedValue({});

        const list = await t.service.getChannels('org1');

        expect(list.map((c) => c.canLike)).toEqual([true, false]);
        expect(JSON.stringify(list)).not.toContain('scopes');
      });
    });

    it('does not like for another organization or an own reply', async () => {
      await expect(t.service.like('org2', 'i1', true)).rejects.toMatchObject({
        status: 404,
      });
      t.repository.getItem.mockResolvedValue({ ...item, isOwn: true });
      await expect(t.service.like('org1', 'i1', true)).rejects.toMatchObject({
        status: 400,
      });
      expect(t.provider.inboxLike).not.toHaveBeenCalled();
    });

    it('spaces the likes of one account', async () => {
      vi.mocked(ioRedis.set).mockResolvedValue(null as any);
      await expect(t.service.like('org1', 'i1', true)).rejects.toMatchObject({
        status: 429,
      });
      expect(t.provider.inboxLike).not.toHaveBeenCalled();
      // one slot per account, far under 50 requests in 5 seconds
      expect(vi.mocked(ioRedis.set)).toHaveBeenCalledWith(
        expect.stringContaining('inbox:like:fake:'),
        '1',
        'PX',
        INBOX_LIKE_SPACING,
        'NX'
      );
      expect(5000 / INBOX_LIKE_SPACING).toBeLessThan(50);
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
    [
      'a channel whose token cannot be renewed',
      { tokenExpiration: new Date(0) },
    ],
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
      vi.stubEnv('OPENROUTER_API_KEY', 'test-key');
      vi.stubEnv('AI_MODE', 'on');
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
