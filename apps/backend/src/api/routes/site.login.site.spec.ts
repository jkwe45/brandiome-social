import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, string>();
vi.mock('@gitroom/nestjs-libraries/redis/redis.service', () => ({
  ioRedis: {
    get: vi.fn(async (key: string) => store.get(key) ?? null),
    set: vi.fn(async (key: string, value: string) => store.set(key, value)),
    del: vi.fn(async (key: string) => store.delete(key)),
    getdel: vi.fn(async (key: string) => {
      const value = store.get(key) ?? null;
      store.delete(key);
      return value;
    }),
  },
}));

import { SiteLoginController } from './site.login.controller';
import { AuthController } from './auth.controller';
import { ioRedis } from '@gitroom/nestjs-libraries/redis/redis.service';
import { AuthService } from '@gitroom/backend/services/auth/auth.service';
import { AuthService as Tokens } from '@gitroom/helpers/auth/auth.service';

const MAIN = 'https://app.example.com';
const RU = 'https://app.example.ru';

let user: any;
let letters: boolean;
let provider: any;
let byProvider: any;

beforeEach(() => {
  store.clear();
  user = { id: 'u1', email: 'me@example.com', activated: true, password: 'h' };
  letters = true;
  byProvider = null;
  provider = {
    getToken: async () => 'provider-token',
    getUser: async () => ({
      id: 'g1',
      email: 'Me@example.com',
      emailVerified: true,
    }),
  };
  vi.stubEnv('FRONTEND_URL', MAIN);
  vi.stubEnv('RU_FRONTEND_URL', RU);
  vi.stubEnv('NEXT_PUBLIC_BACKEND_URL', `${MAIN}/api`);
  vi.stubEnv('IS_GENERAL', 'true');
  vi.stubEnv('NOT_SECURED', undefined);
  vi.stubEnv('JWT_SECRET', 'test-secret');
  vi.stubEnv('DISABLE_REGISTRATION', 'true');
});
afterEach(() => vi.unstubAllEnvs());

const service = () =>
  new AuthService(
    {
      getUserById: async (id: string) => (user?.id === id ? { ...user } : null),
      getUserByEmail: async (email: string) =>
        user?.email === email ? { ...user } : null,
      getUserByProvider: async () => byProvider,
    } as any,
    { getCount: async () => 1 } as any,
    { hasProvider: () => letters } as any,
    { getProvider: () => provider } as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any
  );

// a browser: one cookie jar per host, follows what the steps answer
const browser = () => {
  const jars: Record<string, Record<string, string>> = {};
  const controller = new SiteLoginController(service());
  const jar = (host: string) => (jars[host] ||= {});
  const open = async (address: string) => {
    const url = new URL(address);
    const query = Object.fromEntries(url.searchParams);
    let location = '';
    const res: any = {
      header: vi.fn(),
      cookie: (name: string, value: string, { expires }: any) => {
        if (expires.getTime() <= Date.now()) delete jar(url.host)[name];
        else jar(url.host)[name] = value;
      },
      redirect: (_code: number, to: string) => (location = to),
    };
    const req: any = { headers: { host: url.host }, cookies: jar(url.host) };
    const step = url.pathname.split('/').pop();
    if (step === 'start') controller.start(req, query.to, res);
    if (step === 'issue') await controller.issue(req, query.state, res);
    if (step === 'finish')
      await controller.finish(req, query.state, query.code, res);
    return location;
  };
  const follow = async (address: string) => {
    let at = address;
    while (at.includes('/auth/site/')) at = await open(at);
    return at;
  };
  return { jar, open, follow };
};

const session = (claims = {}) => Tokens.signJWT({ id: 'u1', ...claims });
const start = (origin: string, to = '/launches') =>
  `${origin}/api/auth/site/start?to=${encodeURIComponent(to)}`;

describe('one sign-in for both addresses', () => {
  it.each([
    ['the main one', MAIN, RU],
    ['the Russian one', RU, MAIN],
  ])('takes the session from %s', async (_name, from, to) => {
    const { jar, follow } = browser();
    jar(new URL(from).host).auth = session();
    jar(new URL(to).host).showorg = 'of-someone-else';
    expect(await follow(start(to, '/billing?a=1'))).toBe(`${to}/billing?a=1`);

    const mine = jar(new URL(to).host);
    expect(Tokens.verifyJWT(mine.auth)).toMatchObject({ id: 'u1' });
    expect(Tokens.verifyJWT(mine.auth)).not.toHaveProperty('password');
    expect(mine.showorg).toBeUndefined();
    expect(mine.site_login).toBeUndefined();
    expect(store.size).toBe(0);
  });

  it('comes back without a session when there is none', async () => {
    const { jar, follow } = browser();
    expect(await follow(start(RU, '/auth/login'))).toBe(`${RU}/auth/login`);
    expect(jar('app.example.ru').auth).toBeUndefined();
    expect(jar('app.example.ru').site_checked).toBe('1');
  });

  it.each([
    ['a forged token', () => 'not-a-token'],
    ['a reset link', () => session({ type: 'forgot' })],
    ['an account not activated', () => ((user.activated = false), session())],
    ['a deleted account', () => ((user = null), session())],
    [
      'a password changed later',
      () => (
        (user.sessionsValidAfter = new Date(Date.now() + 5000)), session()
      ),
    ],
  ])('refuses %s', async (_name, token) => {
    const { jar, follow } = browser();
    jar('app.example.com').auth = token();
    await follow(start(RU));
    expect(jar('app.example.ru').auth).toBeUndefined();
  });

  it('signs nobody in with a code from another browser', async () => {
    const attacker = browser();
    attacker.jar('app.example.com').auth = session();
    const issue = await attacker.open(start(RU));
    const finish = await attacker.open(issue);
    expect(finish).toContain('code=');

    const victim = browser();
    await victim.open(start(RU));
    expect(await victim.follow(finish)).toBe(`${RU}/launches`);
    expect(victim.jar('app.example.ru').auth).toBeUndefined();
  });

  it('uses a code once and only on its address', async () => {
    const { jar, open } = browser();
    jar('app.example.com').auth = session();
    const finish = await open(await open(start(RU)));
    const state = jar('app.example.ru').site_login;

    jar('app.example.com').site_login = state;
    delete jar('app.example.com').auth;
    await open(finish.replace(RU, MAIN));
    expect(jar('app.example.com').auth).toBeUndefined();

    await open(finish);
    expect(jar('app.example.ru').auth).toBeUndefined();
  });

  it.each([
    'https://evil.test/',
    '//evil.test/x',
    '/\\evil.test',
    'javascript:alert(1)',
    '/api/auth/site/start',
    '',
  ])('never leaves for %s', async (to) => {
    const at = await browser().follow(start(RU, to));
    expect(new URL(at).origin).toBe(RU);
    expect(at).not.toContain('/api/');
  });

  it.each(['set', 'getdel'] as const)(
    'shows the form when the storage fails on %s',
    async (command) => {
      vi.mocked(ioRedis[command] as any).mockRejectedValueOnce(new Error('x'));
      const { jar, follow } = browser();
      jar('app.example.com').auth = session();
      expect(await follow(start(RU))).toBe(`${RU}/launches`);
      expect(jar('app.example.ru').auth).toBeUndefined();
    }
  );

  it('does nothing with one address', async () => {
    vi.stubEnv('RU_FRONTEND_URL', '');
    expect(await browser().follow(start(MAIN))).toBe(`${MAIN}/launches`);
  });
});

describe('Google sign-in of an account with a password', () => {
  const signIn = () =>
    service().checkExists('GOOGLE', 'code', undefined, 's', 's') as any;

  it('opens the account with the same confirmed address', async () => {
    const { jwt } = await signIn();
    expect(Tokens.verifyJWT(jwt)).toMatchObject({ id: 'u1' });
  });

  it('prefers the account made with Google', async () => {
    byProvider = { id: 'g-user', activated: true };
    expect(Tokens.verifyJWT((await signIn()).jwt)).toMatchObject({
      id: 'g-user',
    });
  });

  it.each([
    [
      'Google did not confirm the address',
      () =>
        (provider.getUser = async () => ({
          id: 'g1',
          email: 'me@example.com',
        })),
    ],
    ['the account is not activated', () => (user.activated = false)],
    ['accounts are not confirmed by letters', () => (letters = false)],
    ['the address differs', () => (user.email = 'other@example.com')],
  ])('does not when %s', async (_name, change) => {
    change();
    const result = await signIn();
    expect(result.jwt).toBeUndefined();
    expect(result.token).toBeTruthy();
  });

  it('says so when registration is closed', async () => {
    user.email = 'other@example.com';
    const controller = new AuthController(
      service(),
      {} as any,
      {} as any,
      {} as any
    );
    const json = vi.fn();
    const exists = () =>
      controller.oauthExists(
        {
          headers: { 'content-type': 'application/json' },
          cookies: { oauth_state: 's' },
        } as any,
        'code',
        undefined as any,
        's',
        'GOOGLE',
        { json } as any
      );
    await exists();
    expect(json).toHaveBeenLastCalledWith({ unknownAccount: true });
    vi.stubEnv('DISABLE_REGISTRATION', '');
    await exists();
    expect(json).toHaveBeenLastCalledWith({ token: expect.any(String) });
  });
});
