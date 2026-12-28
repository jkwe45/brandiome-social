import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  PublicReferralsController,
  ReferralsController,
} from './referrals.controller';
import { AdminReferralsController } from './admin.referrals.controller';
import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { RedeemReferralDto } from '@gitroom/nestjs-libraries/dtos/referrals/redeem.referral.dto';

const service = {
  dashboard: vi.fn(async () => 'dashboard'),
  redeem: vi.fn(async () => 'redeemed'),
  isKnown: vi.fn(async () => true),
  partners: vi.fn(async () => 'partners'),
  partner: vi.fn(async () => 'partner'),
  disable: vi.fn(async () => 'disabled'),
};
const rewards = { refund: vi.fn(async () => 'refunded') };
const mine = new ReferralsController(service as any);
const open = new PublicReferralsController(service as any);
const admin = new AdminReferralsController(service as any, rewards as any);

const org = (role: string) => ({ id: 'o', users: [{ role }] } as any);
const user = { id: 'u', isSuperAdmin: false } as any;
const status = async (run: () => unknown) => {
  try {
    await run();
    return 200;
  } catch (err: any) {
    return err.getStatus?.() ?? err.message;
  }
};

describe('referral routes', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('do not exist with the programme off', async () => {
    vi.stubEnv('REFERRALS_MODE', 'off');
    expect(await status(() => mine.dashboard(org('ADMIN'), user))).toBe(404);
    expect(await status(() => mine.redeem(org('ADMIN'), user, {} as any))).toBe(
      404
    );
    expect(await status(() => open.check('abcdefgh'))).toBe(404);
  });

  it('are for the owner and admins', async () => {
    vi.stubEnv('REFERRALS_MODE', 'on');
    expect(await status(() => mine.dashboard(org('USER'), user))).toBe(403);
    expect(await status(() => mine.redeem(org('USER'), user, {} as any))).toBe(
      403
    );
    expect(await mine.dashboard(org('SUPERADMIN'), user, 'h')).toBe(
      'dashboard'
    );
    expect(await mine.redeem(org('ADMIN'), user, {} as any)).toBe('redeemed');
    expect(await open.check('abcdefgh')).toEqual({ valid: true });
  });

  it('are for a superadmin only in admin mode', async () => {
    vi.stubEnv('REFERRALS_MODE', 'admin');
    expect(await status(() => mine.dashboard(org('ADMIN'), user))).toBe(403);
  });

  it('keep the admin pages to a superadmin', async () => {
    const calls = (who: any) => [
      () => admin.partners(who),
      () => admin.partner(who, 'p'),
      () => admin.disable(who, 'p'),
      () => admin.refund(who, 'o'),
    ];
    for (const call of calls(user)) {
      expect(await status(call)).not.toBe(200);
    }
    for (const call of calls({ id: 'a', isSuperAdmin: true })) {
      expect(await status(call)).toBe(200);
    }
    expect(rewards.refund).toHaveBeenCalledWith('o', 'a');
  });

  it.each([
    { plan: 'PRO', months: -1, currency: 'rub' },
    { plan: 'PRO', months: 1.5, currency: 'rub' },
    { plan: 'PRO', months: 13, currency: 'rub' },
    { plan: 'FREE', months: 1, currency: 'rub' },
    { plan: 'PRO', months: 1, currency: 'usd' },
  ])('refuses to exchange %o', async (body) => {
    expect(
      await validate(plainToInstance(RedeemReferralDto, body))
    ).not.toEqual([]);
  });
});
