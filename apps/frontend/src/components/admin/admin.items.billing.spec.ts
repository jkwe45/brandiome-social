import { describe, expect, it } from 'vitest';
import { adminItems } from './admin.items';

describe('admin section of the menu', () => {
  it('is empty for everyone but the superadmin', () => {
    expect(adminItems(undefined)).toEqual([]);
    expect(adminItems({})).toEqual([]);
    expect(adminItems({ admin: false })).toEqual([]);
  });

  it('lists every admin tool for the superadmin', () => {
    expect(adminItems({ admin: true }).map((i) => i.key)).toEqual([
      'access',
      'users',
      'announcement',
      'errors',
      'stats',
      'import',
    ]);
  });
});
