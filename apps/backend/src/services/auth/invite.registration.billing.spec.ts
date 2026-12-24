import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from './auth.service';

describe('registration with an invite', () => {
  const access = {
    checkInvite: vi.fn(),
    claimInvite: vi.fn(),
    releaseInvite: vi.fn(async () => undefined),
    redeemInvite: vi.fn(async () => undefined),
  };
  const organizations = {
    getCount: vi.fn(async () => 1),
    createOrgAndUser: vi.fn(async () => ({
      id: 'org',
      users: [{ user: { id: 'user' } }],
    })),
  };
  const service = new (AuthService as any)(
    {},
    organizations,
    {},
    {},
    {},
    {},
    {},
    access
  ) as any;
  const create = (token?: string) =>
    service.createAccount('LOCAL', {} as any, 'ip', 'agent', token);

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.DISABLE_REGISTRATION = 'true';
  });

  it('refuses without a valid invite while registration is closed', async () => {
    access.claimInvite.mockResolvedValue(null);
    await expect(create()).rejects.toThrow('Registration is disabled');
    await expect(create('used')).rejects.toThrow('Registration is disabled');
    expect(organizations.createOrgAndUser).not.toHaveBeenCalled();
    expect(await service.canRegister('LOCAL', 'used')).toBe(false);
  });

  it('takes the invite first, then creates and redeems', async () => {
    access.checkInvite.mockResolvedValue({});
    access.claimInvite.mockResolvedValue({ id: 'i' });
    expect(await service.canRegister('LOCAL', 'good')).toBe(true);

    await create('good');

    expect(access.claimInvite.mock.invocationCallOrder[0]).toBeLessThan(
      organizations.createOrgAndUser.mock.invocationCallOrder[0]
    );
    expect(access.redeemInvite).toHaveBeenCalledWith({ id: 'i' }, 'org', 'user');
  });

  it('gives the invite back when the account or the grant failed', async () => {
    access.claimInvite.mockResolvedValue({ id: 'i' });
    organizations.createOrgAndUser.mockRejectedValueOnce(new Error('taken'));
    await expect(create('good')).rejects.toThrow('taken');
    expect(access.releaseInvite).toHaveBeenCalledWith('i');

    access.releaseInvite.mockClear();
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    access.redeemInvite.mockRejectedValueOnce(new Error('down'));
    await expect(create('good')).resolves.toMatchObject({ id: 'org' });
    expect(access.releaseInvite).toHaveBeenCalledWith('i');
    spy.mockRestore();
  });

  it('works as before with open registration and no invite', async () => {
    delete process.env.DISABLE_REGISTRATION;
    await create();
    expect(access.claimInvite).not.toHaveBeenCalled();
    expect(access.redeemInvite).not.toHaveBeenCalled();
  });
});
