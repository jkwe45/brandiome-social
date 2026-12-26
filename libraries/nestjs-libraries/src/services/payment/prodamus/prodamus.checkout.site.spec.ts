import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildCheckout } from './prodamus.checkout';

const MAIN = 'https://app.example.com';

beforeEach(() => {
  vi.stubEnv('FRONTEND_URL', MAIN);
  vi.stubEnv('NEXT_PUBLIC_BACKEND_URL', `${MAIN}/api`);
});
afterEach(() => vi.unstubAllEnvs());

const checkout = (site?: string) =>
  buildCheckout(
    { url: 'https://pay.example.test', secretKey: 'k' } as any,
    {
      id: 'o1',
      plan: 'STANDARD',
      period: 'MONTHLY',
      amount: 100,
      currency: 'rub',
      language: 'ru',
    },
    site
  ).fields;

describe('where the payment page sends the buyer back', () => {
  it('is the site they are on, the notification stays on the main one', () => {
    const fields = checkout('https://app.example.ru');
    const back = 'https://app.example.ru/billing?order=o1';
    expect(fields.urlReturn).toBe(back);
    expect(fields.urlSuccess).toBe(back);
    expect(fields.urlNotification).toBe(`${MAIN}/api/payment/prodamus`);
  });

  it('is the main site by default', () => {
    expect(checkout().urlReturn).toBe(`${MAIN}/billing?order=o1`);
  });
});
