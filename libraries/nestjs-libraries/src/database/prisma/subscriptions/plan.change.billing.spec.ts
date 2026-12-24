import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { databaseUrl, grant, setup } from '../access/test.billing.db';
import { SubscriptionService } from './subscription.service';
import { PermissionsService } from '@gitroom/backend/services/auth/permissions/permissions.service';
import {
  AuthorizationActions as Action,
  Sections,
} from '@gitroom/backend/services/auth/permissions/permission.exception.class';

describe.skipIf(!databaseUrl)('upgrade, downgrade, cancel (Postgres)', () => {
  let ctx: ReturnType<typeof setup>;

  beforeAll(() => {
    ctx = setup();
  });

  beforeEach(() => {
    process.env.BILLING_ENABLED = 'true';
    delete process.env.STRIPE_PUBLISHABLE_KEY;
    ctx.notifications.sendEmail.mockClear();
  });

  afterAll(async () => {
    await ctx?.prisma.$disconnect();
  });

  // the channel list the real service would read, from the same database
  const service = () => {
    const integrations = {
      getIntegrationsList: (organizationId: string) =>
        ctx.prisma.integration.findMany({ where: { organizationId } }),
      enableAllIntegrations: vi.fn((organizationId: string) =>
        ctx.prisma.integration.updateMany({
          where: { organizationId },
          data: { disabled: false },
        })
      ),
      changeActiveCron: vi.fn(async () => undefined),
    };
    const organizations = {
      disableOrEnableNonSuperAdminUsers: vi.fn(async () => undefined),
    };
    const repository = {
      getSubscriptionByCustomerId: async () => null as any,
    };
    return {
      integrations,
      organizations,
      service: new SubscriptionService(
        repository as any,
        integrations as any,
        organizations as any,
        ctx.limits
      ),
    };
  };

  const change = (
    s: SubscriptionService,
    orgId: string,
    current: any,
    plan: any,
    channels: number
  ) => (s as any).applyPlanChange(orgId, current, channels, plan);

  const pro = { subscriptionTier: 'PRO', totalChannels: 15 };

  it('keeps the channels and team a grant gives when a subscription ends', async () => {
    const org = await ctx.createOrg(5);
    await ctx.access.setAccess('admin', org.id, grant({ channels: 4 }));
    const s = service();

    await change(s.service, org.id, pro, 'FREE', 1);

    expect(await ctx.enabled(org.id)).toHaveLength(4);
    expect(
      s.organizations.disableOrEnableNonSuperAdminUsers
    ).not.toHaveBeenCalled();
    expect(ctx.notifications.sendEmail).toHaveBeenCalledTimes(1);
  });

  it('turns the newest channels off on cancel and on again on upgrade', async () => {
    const org = await ctx.createOrg(3);
    const s = service();

    await change(s.service, org.id, pro, 'FREE', 1);
    expect(await ctx.enabled(org.id)).toEqual([`${org.id}-c0`]);
    expect(
      s.organizations.disableOrEnableNonSuperAdminUsers
    ).toHaveBeenLastCalledWith(org.id, true);
    expect(s.integrations.changeActiveCron).toHaveBeenCalled();

    await change(s.service, org.id, null, 'STANDARD', 5);
    expect(await ctx.enabled(org.id)).toHaveLength(3);
  });

  it('keeps the oldest channels on a downgrade', async () => {
    const org = await ctx.createOrg(7);
    const s = service();

    await change(s.service, org.id, pro, 'STANDARD', 5);

    expect(await ctx.enabled(org.id)).toEqual(
      [0, 1, 2, 3, 4].map((i) => `${org.id}-c${i}`)
    );
    expect(s.integrations.changeActiveCron).not.toHaveBeenCalled();
  });

  it('gives AI image credits from the grant, and none on the free plan', async () => {
    const org = await ctx.createOrg();
    const row = await ctx.prisma.organization.findUnique({
      where: { id: org.id },
    });
    const limit = (type: string) =>
      (service().service as any).creditsLimit(row, type);

    expect((await limit('ai_images')).max).toBe(0);
    await ctx.access.setAccess('admin', org.id, grant({ aiImages: 7 }));
    expect((await limit('ai_images')).max).toBe(7);
    expect((await limit('ai_videos')).max).toBe(0);
    expect((await limit('clipping_minutes')).max).toBe(0);
  });

  const permissions = (channels = 0, subscription: any = null) =>
    new PermissionsService(
      { getSubscriptionByOrganizationId: async () => subscription } as any,
      {} as any,
      {
        getIntegrationsList: async () =>
          Array.from({ length: channels }, () => ({
            refreshNeeded: false,
          })),
      } as any,
      { getTotal: async () => 0 } as any,
      ctx.limits
    );

  const can = async (
    p: PermissionsService,
    orgId: string,
    section: Sections
  ) => {
    const ability = await p.check(orgId, new Date(), 'ADMIN', [
      [Action.Create, section],
    ]);
    return ability.can(Action.Create, section);
  };

  it('allows what the effective limits allow', async () => {
    const org = await ctx.createOrg();
    expect(await can(permissions(1), org.id, Sections.CHANNEL)).toBe(false);
    expect(await can(permissions(0), org.id, Sections.CHANNEL)).toBe(true);
    for (const section of [
      Sections.TEAM_MEMBERS,
      Sections.AI,
      Sections.WEBHOOKS,
    ]) {
      expect(await can(permissions(), org.id, section)).toBe(false);
    }

    await ctx.access.setAccess('admin', org.id, grant());
    expect(await can(permissions(4), org.id, Sections.CHANNEL)).toBe(true);
    expect(await can(permissions(), org.id, Sections.TEAM_MEMBERS)).toBe(true);
    expect(await can(permissions(), org.id, Sections.AI)).toBe(true);
    // a grant is not a paid plan
    expect(await can(permissions(), org.id, Sections.WEBHOOKS)).toBe(false);
  });

  it('stays as before while billing is off', async () => {
    delete process.env.BILLING_ENABLED;
    const org = await ctx.createOrg();
    expect(await can(permissions(100), org.id, Sections.CHANNEL)).toBe(true);
    const { options } = await permissions().getPackageOptions(org.id);
    // the upstream PRO fallback
    expect(options).toMatchObject({ channel: -10, posts_per_month: 1000000 });
  });
});
