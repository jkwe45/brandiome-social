import { describe, expect, it } from 'vitest';
import { openingMinutes } from './calendar.scroll';

describe('where the calendar opens', () => {
  it('is an hour before now', () => {
    expect(openingMinutes(15 * 60 + 20, [])).toBe(14 * 60 + 20);
    expect(openingMinutes(15 * 60, [18 * 60])).toBe(14 * 60);
  });

  it('is the first post when that is earlier', () => {
    expect(openingMinutes(15 * 60, [18 * 60, 9 * 60])).toBe(9 * 60);
  });

  it('never goes before midnight', () => {
    expect(openingMinutes(20, [])).toBe(0);
  });
});
