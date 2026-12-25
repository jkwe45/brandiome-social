import { describe, expect, it } from 'vitest';
import {
  buyState,
  defaultCurrency,
  formatSum,
  termsUrl,
} from './prodamus.logic';

describe('buying on the billing page', () => {
  it('starts with roubles for Russian readers, dollars for the rest', () => {
    expect([
      defaultCurrency('ru'),
      defaultCurrency('en'),
      defaultCurrency(),
    ]).toEqual(['rub', 'usd', 'usd']);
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
