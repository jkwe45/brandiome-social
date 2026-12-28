import { describe, expect, it } from 'vitest';
import {
  buyState,
  defaultCurrency,
  fitsWidget,
  formatSum,
  statusView,
  awaitsPayment,
  termsUrl,
} from './prodamus.logic';

describe('buying on the billing page', () => {
  it('starts with roubles, euros only where the site takes them', () => {
    expect([
      defaultCurrency(['rub', 'eur'], 'ru'),
      defaultCurrency(['rub', 'eur'], 'en'),
      defaultCurrency(['rub', 'eur']),
      defaultCurrency(['rub'], 'en'),
    ]).toEqual(['rub', 'eur', 'eur', 'rub']);
  });

  it('writes sums of minor units', () => {
    expect(formatSum(129000, 'ru-RU')).toMatch(/^1\s290$/);
    expect(formatSum(900, 'en-US')).toBe('9');
    expect(formatSum(1950, 'en-US')).toBe('19.50');
  });

  it('links the offer in the language of the reader', () => {
    expect(termsUrl('ru')).toBe('https://social.brandiome.ru/terms/');
    expect(termsUrl('de')).toBe('https://brandiome.com/social/terms/');
  });

  const later = '2027-05-01T00:00:00Z';

  it.each([
    [null, 'PRO', 'buy'],
    [{ plan: 'PRO', expiresAt: later }, 'PRO', 'extend'],
    [{ plan: 'STANDARD', expiresAt: later }, 'PRO', 'buy'],
    [{ plan: 'ULTIMATE', expiresAt: later }, 'PRO', 'higher_plan'],
    [{ plan: 'PRO', expiresAt: null }, 'PRO', 'no_end_date'],
    [
      { plan: 'STANDARD', expiresAt: '2099-01-01T00:00:00Z' },
      'PRO',
      'no_end_date',
    ],
    [{ plan: 'TEAM', expiresAt: later }, 'PRO', 'unsupported_plan'],
  ])('with %o offers %s as %s', (assigned, tier, state) => {
    expect(buyState(tier, assigned, new Date('2027-03-01Z'))).toBe(state);
  });
});

const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)';
const WEBKIT = 'AppleWebKit/537.36 (KHTML, like Gecko)';
const CHROME = `${WEBKIT} Chrome/131.0.0.0 Safari/537.36`;

describe('where the payment window fits', () => {
  it.each([
    ['Chrome', `${WINDOWS} ${CHROME}`],
    ['Chrome on a Mac', `${MAC} ${CHROME}`],
    ['Edge', `${WINDOWS} ${CHROME} Edg/131.0.0.0`],
    [
      'Yandex',
      `${WINDOWS} ${WEBKIT} Chrome/130.0.0.0 YaBrowser/24.12.0.0 Safari/537.36`,
    ],
    [
      'Firefox',
      'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
    ],
  ])('opens on desktop %s', (_, userAgent) => {
    expect(fitsWidget({ width: 1440, userAgent })).toBe(true);
    expect(fitsWidget({ width: 768, userAgent })).toBe(true);
    expect(fitsWidget({ width: 767, userAgent })).toBe(false);
  });

  it.each([
    [
      'Safari',
      `${MAC} AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15`,
    ],
    [
      'an iPhone',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
    ],
    [
      'an iPad',
      'Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.0.0 Mobile/15E148 Safari/604.1',
    ],
    [
      'an iPad asking for desktop pages',
      `${MAC} AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.0.0 Version/11.1.1 Safari/605.1.15`,
    ],
    [
      'an iPod',
      'Mozilla/5.0 (iPod touch; CPU iPhone OS 15_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
    ],
    [
      'an Android phone',
      `Mozilla/5.0 (Linux; Android 10; K) ${WEBKIT} Chrome/131.0.0.0 Mobile Safari/537.36`,
    ],
    ['an Android tablet', `Mozilla/5.0 (Linux; Android 10; K) ${CHROME}`],
    [
      'Firefox on Android',
      'Mozilla/5.0 (Android 14; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0',
    ],
    ['an unknown browser', ''],
  ])('sends %s to the page', (_, userAgent) => {
    expect(fitsWidget({ width: 1440, userAgent })).toBe(false);
  });
});

describe('the status of an order', () => {
  it('follows the order after the return from the payment page', () => {
    expect(statusView(undefined, undefined, false)).toBe('checking');
    expect(statusView('PENDING', undefined, false)).toBe('checking');
    expect(statusView('PENDING', undefined, true)).toBe('waiting');
  });

  it('says nothing under an open window until there is news', () => {
    expect(statusView(undefined, 'open', false)).toBe('hidden');
    expect(statusView('PENDING', 'open', false)).toBe('hidden');
    expect(statusView('PAID', 'open', false)).toBe('paid');
  });

  it('never tells who closed the window that payment is unconfirmed', () => {
    expect(statusView(undefined, 'closed', false)).toBe('closed');
    expect(statusView('PENDING', 'closed', false)).toBe('closed');
    expect(statusView('PENDING', 'closed', true)).toBe('hidden');
  });

  it.each([
    ['PAID', 'paid'],
    ['FAILED', 'failed'],
    ['REVIEW', 'review'],
  ] as const)('shows %s in any case', (status, view) => {
    expect(statusView(status, undefined, true)).toBe(view);
    expect(statusView(status, 'closed', true)).toBe(view);
  });
});

describe('awaitsPayment', () => {
  it('goes on after a refused card only for an order in the window', () => {
    expect(awaitsPayment('PENDING', undefined)).toBe(true);
    expect(awaitsPayment('FAILED', undefined)).toBe(false);
    expect(awaitsPayment('FAILED', 'open')).toBe(true);
    expect(awaitsPayment('FAILED', 'closed')).toBe(true);
    expect(awaitsPayment('PAID', 'open')).toBe(false);
    expect(awaitsPayment('REVIEW', 'open')).toBe(false);
    expect(awaitsPayment(undefined, 'open')).toBe(false);
  });
});
