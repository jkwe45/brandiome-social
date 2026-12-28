import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { canBuy, prodamusConfig, validPaymentPage } from './prodamus.config';

describe('Prodamus configuration', () => {
  const env = { ...process.env };
  beforeEach(() => {
    process.env.PRODAMUS_URL = 'https://demo.payform.ru';
    process.env.PRODAMUS_SECRET_KEY = 'fixture';
    delete process.env.PRODAMUS_MODE;
    delete process.env.PRODAMUS_WEBHOOK_SECRET_KEY;
    delete process.env.PRODAMUS_WIDGET;
    delete process.env.STRIPE_PUBLISHABLE_KEY;
    process.env.BILLING_ENABLED = 'true';
  });
  afterEach(() => {
    process.env = { ...env };
  });

  it.each([
    'https://demo.payform.ru',
    'https://demo.payform.ru/',
    'https://a.b.prodamus.ru',
    'https://x.prodamus.tech',
  ])('accepts %s', (url) => {
    expect(validPaymentPage(url)).toBe(true);
  });

  it.each([
    'http://demo.payform.ru',
    'https://payform.ru',
    'https://evil.com/payform.ru',
    'https://evil.com@demo.payform.ru',
    'https://demo.payform.ru:8080',
    'https://demo.payform.ru:443',
    'https://demo.payform.ru.evil.com',
    'https://evilpayform.ru',
    'https://demo.payform.ru/path',
    'https://demo.payform.ru?x=1',
    'https://demo.payform.ru\\@evil.com',
    '',
  ])('refuses %s', (url) => {
    expect(validPaymentPage(url)).toBe(false);
  });

  it('is off without a valid address or a key', () => {
    process.env.PRODAMUS_URL = 'http://demo.payform.ru';
    expect(prodamusConfig()).toBeNull();
    process.env.PRODAMUS_URL = 'https://demo.payform.ru';
    delete process.env.PRODAMUS_SECRET_KEY;
    expect(prodamusConfig()).toBeNull();
  });

  it('checks notifications with their own key when there is one', () => {
    expect(prodamusConfig()!.webhookKey).toBe('fixture');
    process.env.PRODAMUS_WEBHOOK_SECRET_KEY = 'service';
    expect(prodamusConfig()!.webhookKey).toBe('service');
  });

  it('opens the payment window only when switched on', () => {
    expect(prodamusConfig()!.widget).toBe(false);
    process.env.PRODAMUS_WIDGET = 'true';
    expect(prodamusConfig()!.widget).toBe(false);
    process.env.PRODAMUS_WIDGET = 'on';
    expect(prodamusConfig()!.widget).toBe(true);
  });

  it('sells to nobody, to the superadmin or to everybody', () => {
    const admin = { isSuperAdmin: true };
    const other = { isSuperAdmin: false };
    expect([canBuy(admin), canBuy(other)]).toEqual([false, false]);
    process.env.PRODAMUS_MODE = 'anything';
    expect(canBuy(admin)).toBe(false);
    process.env.PRODAMUS_MODE = 'admin';
    expect([canBuy(admin), canBuy(other)]).toEqual([true, false]);
    process.env.PRODAMUS_MODE = 'on';
    expect([canBuy(admin), canBuy(other)]).toEqual([true, true]);
  });

  it('does not sell where nothing is limited or Stripe sells', () => {
    process.env.PRODAMUS_MODE = 'on';
    delete process.env.BILLING_ENABLED;
    expect(canBuy({ isSuperAdmin: true })).toBe(false);
    process.env.STRIPE_PUBLISHABLE_KEY = 'pk_test_fixture';
    expect(canBuy({ isSuperAdmin: true })).toBe(false);
  });
});
