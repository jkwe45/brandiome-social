import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, string>();
vi.mock('@gitroom/nestjs-libraries/redis/redis.service', () => ({
  ioRedis: {
    get: vi.fn(async (key: string) => store.get(key) ?? null),
    set: vi.fn(async (key: string, value: string) => store.set(key, value)),
    del: vi.fn(async (key: string) => store.delete(key)),
  },
}));

import { AuthController } from './auth.controller';
import { IntegrationsController } from './integrations.controller';
import { NoAuthIntegrationsController } from './no.auth.integrations.controller';
import { AuthMiddleware } from '@gitroom/backend/services/auth/auth.middleware';

const MAIN = 'https://app.example.com';
const RU = 'https://app.example.ru';

beforeEach(() => {
  store.clear();
  vi.stubEnv('FRONTEND_URL', MAIN);
  vi.stubEnv('RU_FRONTEND_URL', RU);
  vi.stubEnv('NOT_SECURED', undefined);
  vi.stubEnv('JWT_SECRET', 'test-secret');
});
afterEach(() => vi.unstubAllEnvs());

const response = () => {
  const res: any = {
    cookie: vi.fn(),
    header: vi.fn(),
    json: vi.fn(),
  };
  res.status = vi.fn(() => res);
  return res;
};

describe('writes from the Russian address', () => {
  const write = async (host: string, origin: string) => {
    const res = response();
    const next = vi.fn();
    await new AuthMiddleware({} as any, {} as any)
      .use(
        {
          method: 'POST',
          originalUrl: '/posts',
          cookies: { auth: 'not-a-token' },
          headers: { host, origin },
        } as any,
        res,
        next
      )
      // past the origin check the made-up session is refused
      .catch(() => {});
    return res.status.mock.calls.some(([code]: number[]) => code === 403);
  };

  it('passes from its own page to its own host', async () => {
    expect(await write('app.example.ru', RU)).toBe(false);
  });

  it.each([
    ['the Russian page calling the main host', 'app.example.com', RU],
    ['another site calling the Russian host', 'app.example.ru', MAIN + '.evil'],
  ])('is refused for %s', async (_name, host, origin) => {
    expect(await write(host, origin)).toBe(true);
  });

  it('is refused without a configured second address', async () => {
    vi.stubEnv('RU_FRONTEND_URL', '');
    expect(await write('app.example.ru', RU)).toBe(true);
  });
});

describe('connecting a channel', () => {
  const connect = async (host: string) => {
    const controller = new IntegrationsController(
      {
        getAllowedSocialsIntegrations: () => ['threads'],
        getMigrationTarget: (): string => undefined,
        getSocialIntegration: () => ({
          identifier: 'threads',
          generateAuthUrl: async () => ({
            codeVerifier: 'v',
            state: 'st1',
            url: 'https://platform.test',
          }),
        }),
      } as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any
    );
    await controller.getIntegrationUrl(
      'threads',
      '',
      '',
      '',
      '',
      { id: 'org' } as any,
      { headers: { host }, cookies: {} } as any,
      response(),
      { id: 'user' } as any
    );
  };

  const siteOf = (state: any) =>
    NoAuthIntegrationsController.prototype.siteOfConnection.call({}, state);

  it('remembers that it started on the Russian address', async () => {
    await connect('app.example.ru');
    expect(await siteOf('st1')).toEqual({ site: RU });
  });

  it('answers the main address otherwise', async () => {
    await connect('app.example.com');
    expect(store.has('site:st1')).toBe(false);
    expect(await siteOf('st1')).toEqual({ site: MAIN });
  });

  it.each([undefined, '', 'unknown', ['st1']])(
    'answers the main address for the state %s',
    async (state) => {
      await connect('app.example.ru');
      expect(await siteOf(state)).toEqual({ site: MAIN });
    }
  );
});

describe('sign-in with a provider', () => {
  const start = async (host: string, cookie?: string) => {
    const controller = new AuthController(
      { oauthLink: (_: string, query: any) => query.state } as any,
      {} as any,
      {} as any,
      {} as any
    );
    return controller.oauthLink(
      { headers: { host }, cookies: { oauth_state: cookie } } as any,
      'GOOGLE',
      {},
      response()
    );
  };

  it('marks the state on the Russian address', async () => {
    expect(await start('app.example.ru')).toMatch(/^login-ru\.\w{16}$/);
    expect(await start('app.example.com')).toMatch(/^login-\w{16}$/);
  });

  it('keeps the state this browser already has', async () => {
    expect(await start('app.example.ru', 'login-ru.kept')).toBe(
      'login-ru.kept'
    );
  });
});
