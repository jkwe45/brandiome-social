import { describe, expect, it } from 'vitest';
import { metaDay } from './meta.day';

describe('metaDay', () => {
  it('names the day that ends at end_time, not the one that starts then', () => {
    expect(metaDay('2026-12-26T08:00:00+0000')).toBe('2026-12-25');
    expect(metaDay('2026-07-01T07:00:00+0000')).toBe('2026-06-30');
  });
});
