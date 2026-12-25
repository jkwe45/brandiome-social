import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import { createHmac } from 'crypto';
import { MetaCallbacksController } from './meta.callbacks.controller';
import { MetaCallbacksService } from '@gitroom/nestjs-libraries/database/prisma/meta-callbacks/meta.callbacks.service';
import { IntegrationService } from '@gitroom/nestjs-libraries/database/prisma/integrations/integration.service';
import { PostsService } from '@gitroom/nestjs-libraries/database/prisma/posts/posts.service';

// 17 digits, above what a JSON number keeps exactly
const userId = '26012345678901237';

const sign = (payload: string, secret: string) => {
  const encoded = Buffer.from(payload).toString('base64url');
  return `${createHmac('sha256', secret)
    .update(encoded)
    .digest('base64url')}.${encoded}`;
};

const request = (secret: string, extra: Record<string, unknown> = {}) =>
  sign(
    JSON.stringify({
      user_id: userId,
      algorithm: 'HMAC-SHA256',
      issued_at: 1700000000,
      ...extra,
    }),
    secret
  );

describe('Meta callbacks API', () => {
  let app: INestApplication;
  let url: string;
  const env = { ...process.env };
  const integrations = {
    getChannelsOfAccount: vi.fn(),
    refreshNeeded: vi.fn(),
    informAboutRefreshError: vi.fn(),
    deleteChannel: vi.fn(),
    getPostsForChannel: vi.fn(),
    erasePlatformData: vi.fn(),
  };
  const posts = { deletePost: vi.fn() };
  const channel = (id: string, extra: Record<string, unknown> = {}) => ({
    id,
    organizationId: `org-${id}`,
    providerIdentifier: 'threads',
    deletedAt: null,
    ...extra,
  });

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [
        ThrottlerModule.forRoot({
          throttlers: [{ ttl: 3600000, limit: 90 }],
        }),
      ],
      controllers: [MetaCallbacksController],
      providers: [
        MetaCallbacksService,
        { provide: IntegrationService, useValue: integrations },
        { provide: PostsService, useValue: posts },
      ],
    }).compile();

    // the body parsers are the ones Nest registers for the backend
    app = module.createNestApplication({ logger: false });
    app.useGlobalPipes(new ValidationPipe({ transform: true }));
    await app.listen(0);
    url = (await app.getUrl()).replace('[::1]', 'localhost');
  });

  afterAll(async () => {
    await app.close();
    process.env = env;
  });

  beforeEach(() => {
    vi.resetAllMocks();
    process.env.THREADS_APP_SECRET = 'threads-test-secret';
    process.env.FACEBOOK_APP_SECRET = 'facebook-test-secret';
    process.env.JWT_SECRET = 'jwt-test-secret';
    process.env.NEXT_PUBLIC_BACKEND_URL = 'https://social.example.test/api/';
    integrations.getChannelsOfAccount.mockResolvedValue([]);
    integrations.getPostsForChannel.mockResolvedValue([]);
    integrations.informAboutRefreshError.mockResolvedValue(undefined);
  });

  const post = (app: string, kind: string, signed?: string) =>
    fetch(`${url}/meta-callbacks/${app}/${kind}`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(
        signed === undefined ? {} : { signed_request: signed }
      ).toString(),
    });

  const nothingTouched = () => {
    for (const fn of [...Object.values(integrations), posts.deletePost]) {
      expect(fn).not.toHaveBeenCalled();
    }
  };

  describe.each(['deauthorize', 'data-deletion'])('POST %s', (kind) => {
    it('accepts a signed request of each app, for its providers only', async () => {
      expect(
        (await post('threads', kind, request('threads-test-secret'))).status
      ).toBe(200);
      expect(integrations.getChannelsOfAccount).toHaveBeenLastCalledWith(
        ['threads'],
        userId
      );
      expect(
        (await post('facebook', kind, request('facebook-test-secret'))).status
      ).toBe(200);
      expect(integrations.getChannelsOfAccount).toHaveBeenLastCalledWith(
        ['facebook', 'instagram'],
        userId
      );
    });

    it('keeps every digit of a user id sent as a number', async () => {
      const signed = sign(
        `{"algorithm":"HMAC-SHA256","issued_at":1,"user_id":${userId}}`,
        'threads-test-secret'
      );
      expect((await post('threads', kind, signed)).status).toBe(200);
      expect(integrations.getChannelsOfAccount).toHaveBeenCalledWith(
        ['threads'],
        userId
      );
    });

    const valid = request('threads-test-secret');
    it.each([
      ['no body field', undefined],
      ['an empty one', ''],
      ['no dot', 'abc'],
      ['three parts', `${valid}.x`],
      ['a short signature', `aaaa.${valid.split('.')[1]}`],
      [
        'a tampered payload',
        `${valid.split('.')[0]}.${request('x', { user_id: '1' }).split('.')[1]}`,
      ],
      ['the secret of another app', request('facebook-test-secret')],
      [
        'another algorithm',
        request('threads-test-secret', { algorithm: 'none' }),
      ],
      ['no user', request('threads-test-secret', { user_id: undefined })],
      [
        'a user id that is not a number',
        request('threads-test-secret', { user_id: { not: '' } }),
      ],
      ['no issue time', request('threads-test-secret', { issued_at: 'x' })],
      ['not JSON', sign('nope', 'threads-test-secret')],
      ['JSON null', sign('null', 'threads-test-secret')],
    ])('refuses %s without detail', async (_name, signed) => {
      const response = await post('threads', kind, signed);
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        statusCode: 400,
        message: 'Bad Request',
      });
      nothingTouched();
    });

    it('refuses everything while the app secret is missing', async () => {
      delete process.env.THREADS_APP_SECRET;
      expect((await post('threads', kind, request(''))).status).toBe(400);
      nothingTouched();
    });

    it.each(['instagram', 'Threads', 'constructor', '__proto__'])(
      'has no app %s',
      async (name) => {
        const response = await post(
          name,
          kind,
          request('threads-test-secret')
        );
        expect(response.status).toBe(404);
        nothingTouched();
      }
    );
  });

  describe('deauthorize', () => {
    it('disconnects live channels and tells each owner once', async () => {
      integrations.getChannelsOfAccount.mockResolvedValue([
        channel('a'),
        channel('b'),
        channel('gone', { deletedAt: new Date() }),
      ]);
      // the second one was flagged before: a retry of Meta
      integrations.refreshNeeded
        .mockResolvedValueOnce(true)
        .mockResolvedValueOnce(false);

      await post('threads', 'deauthorize', request('threads-test-secret'));

      expect(integrations.refreshNeeded.mock.calls).toEqual([
        ['org-a', 'a'],
        ['org-b', 'b'],
      ]);
      expect(integrations.informAboutRefreshError.mock.calls).toEqual([
        ['org-a', channel('a')],
      ]);
      expect(integrations.deleteChannel).not.toHaveBeenCalled();
    });

    it('does not fail on a notification that could not be sent', async () => {
      integrations.getChannelsOfAccount.mockResolvedValue([channel('a')]);
      integrations.refreshNeeded.mockResolvedValue(true);
      integrations.informAboutRefreshError.mockRejectedValue(new Error('mail'));

      const response = await post(
        'threads',
        'deauthorize',
        request('threads-test-secret')
      );
      expect(response.status).toBe(200);
    });

    it('asks Meta to retry when a channel could not be disconnected', async () => {
      integrations.getChannelsOfAccount.mockResolvedValue([
        channel('a'),
        channel('b'),
      ]);
      integrations.refreshNeeded.mockRejectedValueOnce(new Error('db'));

      const response = await post(
        'threads',
        'deauthorize',
        request('threads-test-secret')
      );
      expect(response.status).toBe(500);
      expect(integrations.refreshNeeded).toHaveBeenCalledTimes(2);
    });
  });

  describe('data deletion', () => {
    const remove = () =>
      post('threads', 'data-deletion', request('threads-test-secret'));

    it('deletes every matching channel and its posts', async () => {
      integrations.getChannelsOfAccount.mockResolvedValue([
        channel('a'),
        channel('gone', { deletedAt: new Date() }),
      ]);
      integrations.getPostsForChannel.mockResolvedValueOnce([{ group: 'g1' }]);

      expect((await remove()).status).toBe(200);
      expect(integrations.deleteChannel.mock.calls).toEqual([
        ['org-a', 'a'],
        ['org-gone', 'gone'],
      ]);
      expect(posts.deletePost).toHaveBeenCalledWith('org-a', 'g1');
      // erased last, a retry can no longer find an erased channel
      expect(integrations.erasePlatformData.mock.calls).toEqual([
        ['org-a', 'a'],
        ['org-gone', 'gone'],
      ]);
      expect(
        integrations.erasePlatformData.mock.invocationCallOrder[0]
      ).toBeGreaterThan(posts.deletePost.mock.invocationCallOrder[0]);
    });

    it('answers with a status page address and a code without the user id', async () => {
      const first = await (await remove()).json();
      expect(first.confirmation_code).toMatch(/^[\w-]+\.[\w-]{43}$/);
      expect(first.url).toBe(
        `https://social.example.test/api/meta-callbacks/status/${first.confirmation_code}`
      );
      const [data] = first.confirmation_code.split('.');
      expect(Buffer.from(data, 'base64url').toString()).not.toContain(userId);
      // a retry of Meta gets the same answer
      expect(await (await remove()).json()).toEqual(first);
    });

    it('gives no code when a deletion failed', async () => {
      integrations.getChannelsOfAccount.mockResolvedValue([
        channel('a'),
        channel('b'),
      ]);
      integrations.deleteChannel.mockRejectedValueOnce(new Error('db'));

      const response = await remove();
      expect(response.status).toBe(500);
      expect(await response.text()).not.toContain('confirmation_code');
      expect(integrations.deleteChannel).toHaveBeenCalledTimes(2);
      expect(integrations.erasePlatformData.mock.calls).toEqual([
        ['org-b', 'b'],
      ]);
    });

    it('shows the status of a code it issued and of no other', async () => {
      const { confirmation_code: code } = await (await remove()).json();

      const response = await fetch(`${url}/meta-callbacks/status/${code}`);
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body.status).toBe('completed');
      expect(JSON.stringify(body)).not.toContain(userId);

      const [data, mac] = code.split('.');
      for (const bad of [
        `${data}.${mac.slice(0, -2)}xx`,
        `${Buffer.from('threads:1').toString('base64url')}.${mac}`,
        data,
        'nope',
      ]) {
        expect(
          (await fetch(`${url}/meta-callbacks/status/${bad}`)).status
        ).toBe(404);
      }
    });
  });
});
