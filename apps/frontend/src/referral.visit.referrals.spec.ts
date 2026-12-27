import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { proxy } from './proxy';

vi.mock('@gitroom/helpers/utils/internal.fetch', () => ({
  internalFetch: vi.fn(),
}));

const MAIN = 'https://app.example.com';
const RU = 'https://app.example.ru';
const ask = vi.fn();

beforeEach(() => {
  vi.stubEnv('FRONTEND_URL', MAIN);
  vi.stubEnv('RU_FRONTEND_URL', RU);
  vi.stubEnv('BACKEND_INTERNAL_URL', 'http://backend.test');
  vi.stubEnv('REFERRALS_MODE', 'on');
  vi.stubEnv('NOT_SECURED', undefined);
  ask.mockReset();
  ask.mockImplementation(async (url: string) =>
    Response.json({ valid: url.endsWith('/abcdefgh') })
  );
  vi.stubGlobal('fetch', ask);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const visit = (url: string, cookie?: string) =>
  proxy(
    new NextRequest(url, {
      headers: { host: new URL(url).host, ...(cookie ? { cookie } : {}) },
    })
  );

describe("a partner's link", () => {
  it.each([MAIN, RU])(
    'on %s opens the site and remembers the code for 60 days',
    async (site) => {
      const response = await visit(`${site}/r/abcdefgh`);
      expect(response.headers.get('location')).toBe(`${site}/`);
      expect(response.headers.get('cache-control')).toBe('no-store');
      expect(response.cookies.get('referral')).toMatchObject({
        value: 'abcdefgh',
        httpOnly: true,
        secure: true,
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 24 * 60 * 60,
        // the proxy of the second address rewrites it to its own domain
        domain: '.example.com',
      });
      expect(ask.mock.calls[0][0]).toBe(
        'http://backend.test/public/referrals/abcdefgh'
      );
    }
  );

  it('keeps the first partner', async () => {
    const response = await visit(`${MAIN}/r/abcdefgh`, 'referral=hgfedcba');
    expect(response.headers.get('location')).toBe(`${MAIN}/`);
    expect(response.cookies.get('referral')).toBeUndefined();
  });

  it.each(['zzzzzzzz', 'short', 'ABCDEFGH', 'abcdefgh%2F'])(
    'just opens the site for %s',
    async (code) => {
      const response = await visit(`${MAIN}/r/${code}`);
      expect(response.headers.get('location')).toBe(`${MAIN}/`);
      expect(response.cookies.get('referral')).toBeUndefined();
    }
  );

  it('opens the site when the backend does not answer', async () => {
    ask.mockRejectedValue(new Error('down'));
    const response = await visit(`${MAIN}/r/abcdefgh`);
    expect(response.headers.get('location')).toBe(`${MAIN}/`);
    expect(response.cookies.get('referral')).toBeUndefined();
  });

  it('is no route with the programme off', async () => {
    vi.stubEnv('REFERRALS_MODE', 'off');
    const response = await visit(`${MAIN}/r/abcdefgh`);
    expect(response.headers.get('location')).not.toBe(`${MAIN}/`);
    expect(response.cookies.get('referral')).toBeUndefined();
    expect(ask).not.toHaveBeenCalled();
  });
});
