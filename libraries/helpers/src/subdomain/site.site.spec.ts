import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  appHome,
  isMainHost,
  isRussianHost,
  isRussianLoginState,
  loginState,
  siteAddresses,
  siteOrigin,
} from './site';

const MAIN = 'https://app.example.com';
const RU = 'https://app.example.ru';

beforeEach(() => {
  vi.stubEnv('FRONTEND_URL', MAIN);
  vi.stubEnv('RU_FRONTEND_URL', RU);
  vi.stubEnv('NEXT_PUBLIC_BACKEND_URL', `${MAIN}/api`);
  vi.stubEnv('MCP_URL', undefined);
});
afterEach(() => vi.unstubAllEnvs());

describe('siteOrigin', () => {
  it('gives the Russian origin for exactly its host', () => {
    expect(siteOrigin('app.example.ru')).toBe(RU);
    expect(siteOrigin('APP.example.RU')).toBe(RU);
  });

  it.each([
    'app.example.com',
    'evil.test',
    'app.example.ru.evil.test',
    'sub.app.example.ru',
    'app.example.ru:8080',
    '',
    undefined,
    null,
  ])('gives the main address for %s', (host) => {
    expect(siteOrigin(host)).toBe(MAIN);
  });

  it.each(['', 'not a url', MAIN])(
    'has no second address when RU_FRONTEND_URL is "%s"',
    (value) => {
      vi.stubEnv('RU_FRONTEND_URL', value);
      expect(isRussianHost('app.example.ru')).toBe(false);
      expect(isRussianHost('app.example.com')).toBe(false);
      expect(siteOrigin('app.example.ru')).toBe(MAIN);
    }
  );
});

describe('siteAddresses', () => {
  it('keeps the configured values on the main host', () => {
    expect(siteAddresses('app.example.com')).toEqual({
      backendUrl: `${MAIN}/api`,
      otherSiteUrl: RU,
      frontEndUrl: MAIN,
      mcpUrl: undefined,
    });
  });

  it('is same origin on the Russian host, MCP stays on the main one', () => {
    expect(siteAddresses('app.example.ru')).toEqual({
      backendUrl: `${RU}/api`,
      otherSiteUrl: MAIN,
      frontEndUrl: RU,
      mcpUrl: `${MAIN}/api`,
    });
    vi.stubEnv('MCP_URL', 'https://mcp.example.com');
    expect(siteAddresses('app.example.ru').mcpUrl).toBe(
      'https://mcp.example.com'
    );
  });
});

describe('the main host', () => {
  it('is only the host of FRONTEND_URL', () => {
    expect(isMainHost('app.example.com')).toBe(true);
    expect(isMainHost('app.example.ru')).toBe(false);
    expect(isMainHost('localhost:4200')).toBe(false);
  });
});

describe('sign-in state', () => {
  it('marks a sign-in started on the Russian host', () => {
    expect(loginState('app.example.ru', 'abc')).toBe('login-ru.abc');
    expect(isRussianLoginState('login-ru.abc')).toBe(true);
  });

  it('leaves the others as they were', () => {
    expect(loginState('app.example.com', 'ruabc')).toBe('login-ruabc');
    expect(isRussianLoginState('login-ruabc')).toBe(false);
    expect(isRussianLoginState(null)).toBe(false);
  });
});

describe('appHome', () => {
  it('is the first page of the app', () => {
    expect(appHome(true)).toBe('/launches');
    expect(appHome(false)).toBe('/analytics');
  });
});
