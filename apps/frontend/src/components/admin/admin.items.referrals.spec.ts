import { describe, expect, it } from 'vitest';
import { adminItems } from './admin.items';

describe('partners in the admin menu', () => {
  const keys = (user: any) => adminItems(user).map((item) => item.key);

  it('is there for a superadmin only while the programme is on', () => {
    expect(keys({ admin: true })).not.toContain('referrals');
    expect(keys({ admin: true, referralsAdmin: true })).toContain('referrals');
    expect(keys({ referralsAdmin: true })).toEqual([]);
  });
});
