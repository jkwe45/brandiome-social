import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { callbackParams, russianReturnUrl } from './callback.params';

const RU = 'https://app.example.ru';

beforeEach(() => {
  vi.stubEnv('FRONTEND_URL', 'https://app.example.com');
  vi.stubEnv('RU_FRONTEND_URL', RU);
});
afterEach(() => vi.unstubAllEnvs());

describe('callbackParams', () => {
  it.each([
    ['x', { oauth_token: 't', oauth_verifier: 'v' }, 't', 'v'],
    ['x', { denied: 't' }, 't', ''],
    ['mewe', { state: 's', loginRequestToken: 'l' }, 's', 'l'],
    ['tiktok-business', { state: 's', auth_code: 'a' }, 's', 'a'],
    ['vk', { state: 's', code: 'c', device_id: 'd' }, 's', 'c&&&&d'],
    ['threads', { state: 's' }, 's', ''],
  ])('reads the answer of %s', (provider, query, state, code) => {
    expect(callbackParams(provider, query)).toMatchObject({ state, code });
  });
});

describe('russianReturnUrl', () => {
  const ask = (site: string) => vi.fn(async () => site);
  const url = (
    query: Record<string, string | string[]>,
    lookup = ask(RU),
    host = 'app.example.com'
  ) => russianReturnUrl(host, 'x', query, lookup);

  it('moves the whole callback to the address it started on', async () => {
    const lookup = ask(RU);
    expect(await url({ oauth_token: 't 1', oauth_verifier: 'v' }, lookup)).toBe(
      `${RU}/integrations/social/x?oauth_token=t+1&oauth_verifier=v`
    );
    expect(lookup).toHaveBeenCalledWith('t 1');
  });

  it('keeps repeated parameters', async () => {
    expect(await url({ state: 's', scope: ['a', 'b'] })).toBe(
      `${RU}/integrations/social/x?state=s&scope=a&scope=b`
    );
  });

  it('stays when the connection started on the main address', async () => {
    expect(
      await url({ state: 's' }, ask('https://app.example.com'))
    ).toBeNull();
  });

  it('never goes to an address that is not configured', async () => {
    expect(await url({ state: 's' }, ask('https://evil.test'))).toBeNull();
  });

  it('stays when the backend cannot be asked', async () => {
    const failing = vi.fn(async () => {
      throw new Error('down');
    });
    expect(await url({ state: 's' }, failing)).toBeNull();
  });

  it.each([
    ['on the Russian address', 'app.example.ru', { state: 's' }],
    ['on another host', 'localhost:4200', { state: 's' }],
    ['without a state', 'app.example.com', {}],
  ])('does not ask %s', async (_name, host, query) => {
    const lookup = ask(RU);
    expect(await url(query as any, lookup, host)).toBeNull();
    expect(lookup).not.toHaveBeenCalled();
  });

  it('does not ask without a second address', async () => {
    vi.stubEnv('RU_FRONTEND_URL', '');
    const lookup = ask(RU);
    expect(await url({ state: 's' }, lookup)).toBeNull();
    expect(lookup).not.toHaveBeenCalled();
  });
});
