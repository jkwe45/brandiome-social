import { HttpException } from '@nestjs/common';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { Context, databaseUrl, fakeTelegram, setup } from './test.alerts.db';
import { hashCode } from './telegram.link.service';

process.env.JWT_SECRET = 'test-secret';
process.env.FRONTEND_URL = 'https://app.example.com';

describe.skipIf(!databaseUrl)('the alert bot', () => {
  let ctx: Context;
  let telegram: ReturnType<typeof fakeTelegram>;

  beforeAll(() => {
    ctx = setup();
  });

  beforeEach(() => {
    process.env.TELEGRAM_ALERTS_TOKEN = 'alerts-token';
    delete process.env.TELEGRAM_TOKEN;
    telegram = fakeTelegram();
    ctx.startWorkflow.mockReset().mockResolvedValue(undefined);
  });

  afterAll(async () => {
    vi.unstubAllGlobals();
    await ctx.prisma.$disconnect();
  });

  const chatNumber = () => Math.floor(Math.random() * 1e12);

  const say = (chat: number, text: string, type = 'private') =>
    ctx.updates.handle({
      message: {
        chat: { id: chat, type },
        from: { id: chat, username: 'anna', language_code: 'en' },
        text,
      },
    });

  const linkCode = async (userId: string) => {
    const { url } = await ctx.links.createLink(userId, 'ru');
    expect(url).toMatch(/^https:\/\/t\.me\/alerts_bot\?start=[\w-]{43}$/);
    return url.split('=')[1];
  };

  it('links with a code once, stored hashed', async () => {
    const org = await ctx.createOrg();
    await ctx.links.unlink(org.user);
    const code = await linkCode(org.user);
    expect(
      await ctx.prisma.telegramAlertCode.findMany({
        where: { userId: org.user },
      })
    ).toMatchObject([{ codeHash: hashCode(code) }]);

    const chat = chatNumber();
    await say(chat, `/start ${code}`);
    expect(await ctx.links.status(org.user)).toEqual({
      available: true,
      linked: true,
      username: 'anna',
    });

    const other = chatNumber();
    await say(other, `/start ${code}`);
    expect((await ctx.alerts.findLink(org.user))!.chatId).toBe(`${chat}`);
    expect(telegram.messages(`${other}`)[0].body.text).toContain(
      'no longer valid'
    );
  });

  it('refuses expired, unknown and replaced codes', async () => {
    const org = await ctx.createOrg();
    await ctx.links.unlink(org.user);
    const old = await linkCode(org.user);
    const newer = await linkCode(org.user);
    await say(chatNumber(), `/start ${old}`);
    await say(chatNumber(), '/start somebody-elses-guess');
    await ctx.prisma.telegramAlertCode.updateMany({
      where: { userId: org.user },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await say(chatNumber(), `/start ${newer}`);

    expect(await ctx.alerts.findLink(org.user)).toBeNull();
  });

  it('ignores groups', async () => {
    const org = await ctx.createOrg();
    await ctx.links.unlink(org.user);
    const code = await linkCode(org.user);
    telegram.sent.length = 0;
    await say(-5, `/start ${code}`, 'supergroup');

    expect(await ctx.alerts.findLink(org.user)).toBeNull();
    expect(telegram.sent).toEqual([]);
  });

  it('unlinks on /stop and ignores what it does not know', async () => {
    const org = await ctx.createOrg();
    const chat = Number(org.chatId);
    await say(chat, 'hello');
    await ctx.updates.handle({});
    await ctx.updates.handle(undefined);
    expect(await ctx.alerts.findLink(org.user)).toBeTruthy();

    await say(chat, '/stop');
    expect(await ctx.alerts.findLink(org.user)).toBeNull();
  });

  const tap = (chat: number, failureId: string, from = chat) =>
    ctx.updates.handle({
      callback_query: {
        id: 'q',
        from: { id: from },
        data: `retry:${failureId}`,
        message: {
          message_id: 7,
          chat: { id: chat, type: 'private' },
          text: 'A post failed <x>',
        },
      },
    });

  const calls = (method: string) =>
    telegram.sent.filter((s) => s.method === method);

  it('retries from the button and removes it, once', async () => {
    const org = await ctx.createOrg();
    const { postId, failure } = await ctx.failed(org);
    await tap(Number(org.chatId), failure.id);
    await tap(Number(org.chatId), failure.id);

    expect((await ctx.postOf(postId))!.state).toBe('QUEUE');
    expect(ctx.startWorkflow).toHaveBeenCalledTimes(1);
    const [edit, again] = calls('editMessageText');
    if (again) {
      expect(again.body.text).not.toContain('cannot be retried');
    }
    expect(edit.body.reply_markup).toBeUndefined();
    expect(edit.body.text).toBe('A post failed <x>\n\nQueued again.');
    expect(calls('answerCallbackQuery')).toHaveLength(2);
  });

  it('says the same to both taps of a double tap', async () => {
    const org = await ctx.createOrg();
    const { failure } = await ctx.failed(org);
    await Promise.all([
      tap(Number(org.chatId), failure.id),
      tap(Number(org.chatId), failure.id),
    ]);

    expect(ctx.startWorkflow).toHaveBeenCalledTimes(1);
    const texts = calls('answerCallbackQuery').map((s) => s.body.text);
    expect(texts).toEqual(['Queued again.', 'Queued again.']);
  });

  it('says so when the post cannot be retried', async () => {
    const org = await ctx.createOrg();
    const { failure } = await ctx.failed(org, {
      outcome: 'UNKNOWN',
      reason: 'unconfirmed',
    });
    await tap(Number(org.chatId), failure.id);

    expect(calls('editMessageText')[0].body.text).toContain(
      'cannot be retried'
    );
    expect(ctx.startWorkflow).not.toHaveBeenCalled();
  });

  it.each(['left', 'foreign', 'unlinked'])(
    'refuses a tap from a chat that is %s',
    async (kind) => {
      const org = await ctx.createOrg();
      const other = await ctx.createOrg();
      const { postId, failure } = await ctx.failed(org);
      if (kind === 'left') {
        await ctx.prisma.userOrganization.deleteMany({
          where: { userId: org.user },
        });
      }
      const chat =
        kind === 'left'
          ? Number(org.chatId)
          : kind === 'foreign'
          ? Number(other.chatId)
          : chatNumber();
      await tap(chat, failure.id);

      expect((await ctx.postOf(postId))!.state).toBe('ERROR');
      expect(ctx.startWorkflow).not.toHaveBeenCalled();
      expect(calls('editMessageText')).toHaveLength(0);
    }
  );

  it('ignores a tap by somebody else than the owner of the chat', async () => {
    const org = await ctx.createOrg();
    const { failure } = await ctx.failed(org);
    await tap(Number(org.chatId), failure.id, 1);

    expect(ctx.startWorkflow).not.toHaveBeenCalled();
  });

  it('sends a test message, a few times only', async () => {
    const org = await ctx.createOrg();
    for (let i = 0; i < 3; i++) {
      await expect(ctx.links.test(org.user)).resolves.toEqual({ ok: true });
    }
    await expect(ctx.links.test(org.user)).rejects.toMatchObject({
      status: 429,
    });
    expect(telegram.messages(org.chatId)).toHaveLength(3);
  });

  it('explains why a test cannot be sent', async () => {
    const org = await ctx.createOrg();
    telegram.state.status = 500;
    await expect(ctx.links.test(org.user)).rejects.toMatchObject({
      status: 503,
    });
    await ctx.links.unlink(org.user);
    await expect(ctx.links.test(org.user)).rejects.toMatchObject({
      status: 409,
    });
  });

  it('is off without a token, and with the publishing bot', async () => {
    const org = await ctx.createOrg();
    for (const token of [undefined, 'publisher']) {
      if (token) {
        process.env.TELEGRAM_ALERTS_TOKEN = token;
        process.env.TELEGRAM_TOKEN = token;
      } else {
        delete process.env.TELEGRAM_ALERTS_TOKEN;
      }
      expect(await ctx.links.status(org.user)).toEqual({
        available: false,
        linked: false,
        username: null,
      });
      await expect(ctx.links.createLink(org.user, 'en')).rejects.toBeInstanceOf(
        HttpException
      );
      await expect(ctx.links.test(org.user)).rejects.toMatchObject({
        status: 404,
      });
      await ctx.failed(org);
    }
    expect(telegram.fetch).not.toHaveBeenCalled();
  });
});
