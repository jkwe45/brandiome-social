import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AddressInfo } from 'node:net';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { ChannelHealthService } from '@gitroom/nestjs-libraries/database/prisma/channel-health/channel.health.service';
import { FailureRetryService } from '@gitroom/nestjs-libraries/database/prisma/channel-health/failure.retry.service';
import { TelegramLinkService } from '@gitroom/nestjs-libraries/database/prisma/channel-health/telegram.link.service';
import { TelegramUpdatesService } from '@gitroom/nestjs-libraries/database/prisma/channel-health/telegram.updates.service';
import { webhookSecret } from '@gitroom/nestjs-libraries/services/telegram-alerts/telegram.alerts.config';
import { TelegramAlertsClient } from '@gitroom/nestjs-libraries/services/telegram-alerts/telegram.alerts.client';
import { TelegramAlertsWebhook } from '@gitroom/nestjs-libraries/services/telegram-alerts/telegram.alerts.webhook';
import { ChannelHealthController } from './channel-health.controller';
import { PublicTelegramAlertsController } from './public.telegram.alerts.controller';

describe('channel health routes', () => {
  let app: INestApplication;
  let url: string;
  const handle = vi.fn();
  const createLink = vi.fn(async () => ({ url: 'u' }));
  const realFetch = globalThis.fetch;
  const telegram = vi.fn();

  beforeAll(async () => {
    process.env.JWT_SECRET = 'test-secret';
    const module = await Test.createTestingModule({
      controllers: [ChannelHealthController, PublicTelegramAlertsController],
      providers: [
        { provide: ChannelHealthService, useValue: {} },
        { provide: FailureRetryService, useValue: {} },
        { provide: TelegramLinkService, useValue: { createLink } },
        { provide: TelegramUpdatesService, useValue: { handle } },
        {
          provide: TelegramAlertsWebhook,
          useValue: { register: vi.fn(async () => undefined) },
        },
      ],
    }).compile();
    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ transform: true }));
    await app.listen(0);
    url = `http://127.0.0.1:${
      (app.getHttpServer().address() as AddressInfo).port
    }`;
  });

  beforeEach(() => {
    process.env.TELEGRAM_ALERTS_TOKEN = 'alerts-token';
    process.env.NEXT_PUBLIC_BACKEND_URL = 'https://api.example.com/';
    handle.mockReset();
    telegram.mockReset();
    vi.stubGlobal('fetch', realFetch);
  });

  afterAll(async () => {
    vi.unstubAllGlobals();
    await app.close();
  });

  const post = (path: string, body: unknown, secret?: string) =>
    realFetch(`${url}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(secret ? { 'X-Telegram-Bot-Api-Secret-Token': secret } : {}),
      },
      body: JSON.stringify(body),
    });
  const webhook = (secret?: string) =>
    post('/public/telegram-alerts/webhook', { update_id: 1 }, secret);

  it.each([undefined, 'wrong'])('refuses the secret %s', async (secret) => {
    expect((await webhook(secret)).status).toBe(403);
    expect(handle).not.toHaveBeenCalled();
  });

  it('is closed when the feature is off', async () => {
    delete process.env.TELEGRAM_ALERTS_TOKEN;
    expect((await webhook(webhookSecret())).status).toBe(403);
  });

  it('answers 200 to Telegram, also when handling fails', async () => {
    expect((await webhook(webhookSecret())).status).toBe(200);
    expect(handle).toHaveBeenCalledWith({ update_id: 1 });
    handle.mockRejectedValue(new Error('database is away'));
    expect((await webhook(webhookSecret())).status).toBe(200);
  });

  it('passes the organization and the signed-in user on', async () => {
    const service = () =>
      new Proxy(
        {},
        { get: (_t, name) => vi.fn((...args) => [name, ...args]) }
      ) as any;
    const controller = new ChannelHealthController(
      service(),
      service(),
      service()
    );
    const org = { id: 'org' } as any;
    const user = { id: 'user' } as any;

    expect([
      controller.channels(org),
      controller.failures(org),
      controller.retry(org, user, 'f'),
      controller.telegram(user),
      controller.link(user, { language: 'ru' }),
      controller.unlink(user),
      controller.test(user),
    ]).toEqual([
      // no scope for an unlimited member
      ['channels', 'org', undefined],
      ['failures', 'org', undefined],
      ['retry', 'org', 'f', 'user'],
      ['status', 'user'],
      ['createLink', 'user', 'ru'],
      ['unlink', 'user'],
      ['test', 'user'],
    ]);
  });

  it('takes only ru or en for a link', async () => {
    expect(
      (await post('/channel-health/telegram/link', { language: 'de' })).status
    ).toBe(400);
    expect(createLink).not.toHaveBeenCalled();
  });

  it('sets the webhook with the secret, and tries again later', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', telegram);
    telegram.mockRejectedValueOnce(new Error('unreachable'));
    telegram.mockResolvedValue(new Response('{"ok":true}'));

    await new TelegramAlertsWebhook(new TelegramAlertsClient()).register();
    await vi.advanceTimersByTimeAsync(60_000);

    expect(telegram).toHaveBeenCalledTimes(2);
    expect(JSON.parse(telegram.mock.calls[0][1].body)).toEqual({
      url: 'https://api.example.com/public/telegram-alerts/webhook',
      secret_token: webhookSecret(),
      allowed_updates: ['message', 'callback_query'],
    });
    vi.useRealTimers();
  });

  it.each([
    ['no token', { TELEGRAM_ALERTS_TOKEN: '' }],
    ['no https address', { NEXT_PUBLIC_BACKEND_URL: 'http://localhost:3000' }],
  ])('sets no webhook with %s', async (_name, env) => {
    Object.assign(process.env, env);
    vi.stubGlobal('fetch', telegram);
    await new TelegramAlertsWebhook(new TelegramAlertsClient()).register();

    expect(telegram).not.toHaveBeenCalled();
  });
});
