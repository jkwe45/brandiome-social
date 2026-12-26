import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { proxy } from './proxy';

vi.mock('@gitroom/helpers/utils/internal.fetch', () => ({
  internalFetch: vi.fn(async () => ({ json: async () => ({ id: 'org-2' }) })),
}));

const MAIN = 'https://app.example.com';
const RU = 'https://app.example.ru';

beforeEach(() => {
  vi.stubEnv('FRONTEND_URL', MAIN);
  vi.stubEnv('RU_FRONTEND_URL', RU);
  vi.stubEnv('IS_GENERAL', 'true');
  vi.stubEnv('NOT_SECURED', undefined);
  vi.stubEnv('DISABLE_REGISTRATION', undefined);
});
afterEach(() => vi.unstubAllEnvs());

const visit = (
  url: string,
  { cookie, language }: { cookie?: string; language?: string } = {}
) => {
  const headers: Record<string, string> = { host: new URL(url).host };
  if (cookie) headers.cookie = cookie;
  if (language) headers['accept-language'] = language;
  return proxy(new NextRequest(url, { headers }));
};

const location = async (response: ReturnType<typeof visit>) =>
  (await response).headers.get('location');

describe('language on the Russian address', () => {
  it('is Russian for a visitor without a language cookie', async () => {
    const response = await visit(`${RU}/auth/login`, { language: 'en-US' });
    expect(response.cookies.get('i18next')?.value).toBe('ru');
    expect(response.headers.get('i18next')).toBe('ru');
    // the server renders the page with it
    expect(
      response.headers.get('x-middleware-request-x-i18next-current-language')
    ).toBe('ru');
    expect(response.headers.get('x-middleware-request-cookie')).toContain(
      'i18next=ru'
    );
  });

  it('keeps the language the person chose', async () => {
    const response = await visit(`${RU}/auth/login`, { cookie: 'i18next=en' });
    expect(response.headers.get('i18next')).toBe('en');
    expect(response.cookies.get('i18next')).toBeUndefined();
  });

  it('leaves the main address alone', async () => {
    const response = await visit(`${MAIN}/auth/login`, { language: 'en-US' });
    expect(response.cookies.get('i18next')).toBeUndefined();
    expect(response.headers.get('i18next')).toBe('en');
  });

  it('keeps the approval page in the language of the browser', async () => {
    const response = await visit(`${RU}/approve/token`, { language: 'de' });
    expect(response.cookies.get('i18next')?.value).toBe('de');
  });
});

describe('a sign-in started on the Russian address', () => {
  const query = '?code=c1&state=login-ru.abc&scope=googleapis';

  it.each(['/integrations/social/youtube', '/settings', '/auth'])(
    'goes back there from %s of the main one',
    async (path) => {
      expect(await location(visit(`${MAIN}${path}${query}`))).toBe(
        `${RU}${path}${query}`
      );
    }
  );

  it('does not loop on the Russian address', async () => {
    const target = await location(visit(`${RU}/auth${query}`));
    expect(target).toBeNull();
  });

  it('never leaves the two addresses', async () => {
    const target = await location(
      visit(`${MAIN}//evil.test/auth?state=login-ru.abc`)
    );
    expect(new URL(target!).origin).toBe(RU);
  });

  it('leaves other sign-ins and other hosts where they are', async () => {
    for (const url of [
      `${MAIN}/auth?state=login-abc`,
      'http://localhost:4200/auth?state=login-ru.abc',
    ]) {
      expect(await location(visit(url))).toBeNull();
    }
  });
});

describe('redirects into the app', () => {
  const signedIn = { cookie: 'auth=jwt' };

  it('sends a signed-in visitor of /auth straight to the app', async () => {
    expect(await location(visit(`${MAIN}/auth/login`, signedIn))).toBe(
      `${MAIN}/launches`
    );
    vi.stubEnv('IS_GENERAL', '');
    expect(await location(visit(`${MAIN}/auth?code=x`, signedIn))).toBe(
      `${MAIN}/analytics`
    );
  });

  it('keeps an invitation on the way into the app', async () => {
    expect(await location(visit(`${RU}/auth?org=t`, signedIn))).toBe(
      `${RU}/launches?org=t`
    );
  });

  it('goes to the app after joining an organization', async () => {
    const response = await visit(`${MAIN}/?org=t`, signedIn);
    expect(response.headers.get('location')).toBe(`${MAIN}/launches`);
    expect(response.cookies.get('showorg')?.value).toBe('org-2');
  });

  it('keeps the invitation of a signed-out visitor and opens sign-up', async () => {
    const response = await visit(`${MAIN}/auth?org=t`);
    expect(response.headers.get('location')).toBe(`${MAIN}/auth`);
    expect(response.cookies.get('org')?.value).toBe('t');
  });

  it('still redirects "/" in the app itself', async () => {
    expect(await location(visit(`${MAIN}/`, signedIn))).toBe(
      `${MAIN}/launches`
    );
  });
});

describe('signing out', () => {
  const signedIn = { cookie: 'auth=jwt; showorg=o; impersonate=i' };

  it('ends the session here and does not take the other one back', async () => {
    const response = await visit(`${MAIN}/auth/logout`, signedIn);
    expect(response.headers.get('location')).toBe(`${MAIN}/auth/login`);
    expect(response.cookies.get('auth')?.value).toBe('');
    expect(response.cookies.get('site_checked')?.value).toBe('1');
  });

  it('returns to the address that started it', async () => {
    const response = await visit(`${RU}/auth/logout?from=site`, signedIn);
    expect(response.headers.get('location')).toBe(`${MAIN}/`);
    for (const name of ['auth', 'showorg', 'impersonate']) {
      expect(response.cookies.get(name)?.value).toBe('');
    }
  });
});

describe('with registration closed', () => {
  beforeEach(() => vi.stubEnv('DISABLE_REGISTRATION', 'true'));

  it('opens the sign-in form for a page of the app', async () => {
    expect(await location(visit(`${RU}/settings?tab=team`))).toBe(
      `${RU}/auth/login?tab=team`
    );
  });

  it('leaves provider sign-ins and invitations on their way', async () => {
    expect(
      await location(
        visit(`${RU}/integrations/social/youtube?code=c&state=login-x&scope=google`)
      )
    ).toContain(`${RU}/auth?code=c`);
    expect(
      await location(visit(`${RU}/launches`, { cookie: 'accessinvite=t' }))
    ).toBe(`${RU}/auth`);
  });
});
