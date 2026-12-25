import { describe, expect, it } from 'vitest';
import { formatPercent, formatSeconds, formatNumber } from './number.format';

const spaces = (value: string) => value.replace(/\s/g, ' ');

describe('numbers in the interface language', () => {
  it('writes a percentage the way the language does', () => {
    expect(spaces(formatPercent(229.4, 'ru'))).toBe('229,4 %');
    expect(formatPercent(229.4, 'en')).toBe('229.4%');
  });

  it('uses the decimal mark of the language', () => {
    expect(formatNumber(4.71, 'ru', false)).toBe('4,71');
    expect(spaces(formatNumber(284000, 'ru'))).toBe('284 тыс.');
    expect(formatNumber(284000, 'en')).toBe('284K');
  });

  it('writes a duration with its unit', () => {
    expect(spaces(formatSeconds(12.34, 'ru'))).toBe('12,3 с');
    expect(formatSeconds(12.34, 'en')).toBe('12.3s');
  });
});
