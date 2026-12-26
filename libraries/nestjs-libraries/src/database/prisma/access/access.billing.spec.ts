import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { databaseUrl, grant, setup } from './test.billing.db';
import { hashToken } from './access.service';
import { defaultFreeLimits } from './limits';

const DAY = 24 * 60 * 60 * 1000;
const later = (days = 30) => new Date(Date.now() + days * DAY).toISOString();
const inviteBody = (extra: Record<string, unknown> = {}) =>
  ({
    channels: 4,
    postsPerMonth: 100,
    aiImages: 0,
    xPosts: 0,
    teamMembers: false,
    textAi: false,
    linkDays: 7,
    ...extra,
  } as any);
const tokenOf = (url: string) => url.split('#')[1];

describe.skipIf(!databaseUrl)('access and limits (Postgres)', () => {
  let ctx: ReturnType<typeof setup>;

  beforeAll(() => {
    ctx = setup();
  });

  beforeEach(async () => {
    process.env.BILLING_ENABLED = 'true';
    process.env.FRONTEND_URL = 'https://app.example.test';
    delete process.env.STRIPE_PUBLISHABLE_KEY;
    ctx.notifications.sendEmail.mockClear();
    ctx.organizations.disableOrEnableNonSuperAdminUsers.mockClear();
    ctx.integrations.changeActiveCron.mockClear();
    await ctx.prisma.freePlanSettings.deleteMany();
  });

  afterAll(async () => {
    await ctx?.prisma.$disconnect();
  });

  it('gives the free plan by default', async () => {
    const org = await ctx.createOrg();
    expect(await ctx.limits.get(org.id)).toMatchObject({
      plan: 'FREE',
      channels: 1,
      postsPerMonth: 30,
      xPosts: 0,
      teamMembers: false,
      publicApi: false,
    });
  });

  it('uses the free plan the superadmin saved, and only known fields', async () => {
    const org = await ctx.createOrg();
    expect(await ctx.access.getFreePlan()).toEqual(defaultFreeLimits());

    const saved = await ctx.access.saveFreePlan('admin', {
      channels: 3,
      postsPerMonth: null,
      aiImages: 1,
      xPosts: 4,
      teamMembers: true,
      id: 'other',
    } as any);

    expect(saved).toEqual({
      channels: 3,
      postsPerMonth: null,
      aiImages: 1,
      xPosts: 4,
      teamMembers: true,
    });
    expect(await ctx.limits.get(org.id)).toMatchObject(saved);
    expect(await ctx.prisma.freePlanSettings.count()).toBe(1);
  });

  it('adds a grant, keeps history when it is changed, and never writes a subscription', async () => {
    const org = await ctx.createOrg();
    await ctx.access.setAccess('admin', org.id, grant({ note: 'client' }));
    await ctx.access.setAccess('admin', org.id, grant({ channels: 9 }));

    expect(await ctx.limits.get(org.id)).toMatchObject({
      plan: 'FREE',
      channels: 9,
      postsPerMonth: null,
      teamMembers: true,
    });
    const { history } = await ctx.access.getOrganizationAccess(org.id);
    expect(history.map((h) => [h.channels, !!h.revokedAt])).toEqual([
      [9, false],
      [5, true],
    ]);
    expect(
      await ctx.prisma.subscription.count({ where: { organizationId: org.id } })
    ).toBe(0);
  });

  it('keeps one active grant when two are saved at once', async () => {
    const org = await ctx.createOrg();
    await Promise.all([
      ctx.access.setAccess('admin', org.id, grant({ channels: 2 })),
      ctx.access.setAccess('admin', org.id, grant({ channels: 3 })),
    ]);
    expect(
      await ctx.prisma.accessGrant.count({
        where: { organizationId: org.id, revokedAt: null },
      })
    ).toBe(1);
  });

  it('disables the newest channels on revoke and writes the owner once', async () => {
    const org = await ctx.createOrg(3);
    const { id } = await ctx.access.setAccess('admin', org.id, grant());
    expect(await ctx.enabled(org.id)).toHaveLength(3);

    await ctx.access.revokeAccess('admin', org.id, id);

    expect(await ctx.enabled(org.id)).toEqual([`${org.id}-c0`]);
    expect(
      await ctx.prisma.integration.count({
        where: { organizationId: org.id, deletedAt: null },
      })
    ).toBe(3);
    expect(ctx.notifications.sendEmail).toHaveBeenCalledTimes(1);
    expect(ctx.notifications.sendEmail.mock.calls[0]).toContain(org.email);
    expect(
      ctx.organizations.disableOrEnableNonSuperAdminUsers
    ).toHaveBeenLastCalledWith(org.id, true);
    expect(ctx.integrations.changeActiveCron).not.toHaveBeenCalled();

    await ctx.limits.disableExcessChannels(org.id, 1);
    expect(ctx.notifications.sendEmail).toHaveBeenCalledTimes(1);
    await expect(
      ctx.access.revokeAccess('admin', org.id, id)
    ).rejects.toThrow('Not found');
  });

  it('assigns a paid plan by hand, apart from the free grant', async () => {
    const org = await ctx.createOrg();
    await ctx.access.setAccess('admin', org.id, grant({ channels: 2 }));
    await ctx.access.setAccess('admin', org.id, {
      type: 'PLAN',
      plan: 'PRO',
      expiresAt: later(),
      channels: 999,
    } as any);

    expect(await ctx.limits.get(org.id)).toMatchObject({
      plan: 'PRO',
      channels: 15,
      publicApi: true,
    });
    expect(
      await ctx.prisma.accessGrant.count({
        where: { organizationId: org.id, revokedAt: null },
      })
    ).toBe(2);
  });

  it('ends an expired plan once: limits at once, channels on the next run', async () => {
    const org = await ctx.createOrg(3);
    const { id } = await ctx.access.setAccess('admin', org.id, {
      type: 'PLAN',
      plan: 'STANDARD',
      expiresAt: later(),
    } as any);
    await ctx.prisma.accessGrant.update({
      where: { id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    expect((await ctx.limits.get(org.id)).channels).toBe(1);
    expect(await ctx.enabled(org.id)).toHaveLength(3);

    await ctx.access.endExpired();
    await ctx.access.endExpired();

    expect(await ctx.enabled(org.id)).toEqual([`${org.id}-c0`]);
    expect(ctx.notifications.sendEmail).toHaveBeenCalledTimes(1);
    // other spec files expire plans in the same database at the same time
    expect(
      (ctx.integrations.changeActiveCron.mock.calls as unknown[][]).filter(
        ([id]) => id === org.id
      )
    ).toHaveLength(1);
  });

  it('tries again when ending an expired grant failed', async () => {
    const org = await ctx.createOrg(2);
    const { id } = await ctx.access.setAccess(
      'admin',
      org.id,
      grant({ expiresAt: later() })
    );
    await ctx.prisma.accessGrant.update({
      where: { id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    ctx.organizations.disableOrEnableNonSuperAdminUsers.mockRejectedValueOnce(
      new Error('down')
    );

    await ctx.access.endExpired();
    expect(
      (await ctx.prisma.accessGrant.findUnique({ where: { id } }))!.endedAt
    ).toBeNull();

    await ctx.access.endExpired();
    expect(
      (await ctx.prisma.accessGrant.findUnique({ where: { id } }))!.endedAt
    ).not.toBeNull();
    spy.mockRestore();
  });

  it('refuses an end date in the past and an unknown organization', async () => {
    const org = await ctx.createOrg();
    await expect(
      ctx.access.setAccess('admin', org.id, grant({ expiresAt: later(-1) }))
    ).rejects.toThrow('future');
    await expect(
      ctx.access.setAccess('admin', 'nope', grant())
    ).rejects.toThrow('Organization not found');
  });

  it('never revokes a grant through another organization', async () => {
    const mine = await ctx.createOrg();
    const other = await ctx.createOrg();
    const { id } = await ctx.access.setAccess('admin', mine.id, grant());

    await expect(
      ctx.access.revokeAccess('admin', other.id, id)
    ).rejects.toThrow('Not found');
    expect((await ctx.limits.get(mine.id)).channels).toBe(5);
    expect((await ctx.limits.get(other.id)).channels).toBe(1);
  });

  it('changes nothing about channels while billing is off', async () => {
    delete process.env.BILLING_ENABLED;
    const org = await ctx.createOrg(3);
    const { id } = await ctx.access.setAccess('admin', org.id, grant());
    await ctx.access.revokeAccess('admin', org.id, id);

    expect(await ctx.enabled(org.id)).toHaveLength(3);
    expect(ctx.notifications.sendEmail).not.toHaveBeenCalled();
    await ctx.limits.assertPostQuota(org.id, [
      {
        integrationId: `${org.id}-c0`,
        metered: true,
        ids: [],
        parts: 100000,
        date: new Date(),
      },
    ]);
    expect(await ctx.limits.reserveMeteredPost(org.id, 'k')).toBe(true);
    await ctx.limits.releaseMeteredPost(org.id, 'k');
    expect(
      await ctx.prisma.credits.count({ where: { organizationId: org.id } })
    ).toBe(0);
  });

  it('stores only the hash of a 256 bit invite token', async () => {
    const { url, id } = await ctx.access.createInvite('admin', inviteBody());
    const token = tokenOf(url);
    expect(url.startsWith('https://app.example.test/invite#')).toBe(true);
    expect(Buffer.from(token, 'base64url')).toHaveLength(32);

    const stored = await ctx.prisma.accessInvite.findUnique({ where: { id } });
    expect(stored!.tokenHash).toBe(hashToken(token));
    expect(JSON.stringify(stored)).not.toContain(token);
    expect(JSON.stringify(await ctx.access.listInvites())).not.toContain(
      'tokenHash'
    );
  });

  it('can be redeemed once, even by parallel requests', async () => {
    const orgs = [await ctx.createOrg(), await ctx.createOrg()];
    const { url } = await ctx.access.createInvite('admin', inviteBody());

    const results = await Promise.allSettled(
      Array.from({ length: 10 }, (_, i) =>
        ctx.access.acceptInvite(
          tokenOf(url),
          orgs[i % 2].id,
          orgs[i % 2].userId
        )
      )
    );

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(
      await ctx.prisma.accessGrant.count({
        where: { organizationId: { in: orgs.map((o) => o.id) } },
      })
    ).toBe(1);
    expect(await ctx.access.checkInvite(tokenOf(url))).toBeNull();
  });

  it('refuses a revoked, expired, unknown or missing invite', async () => {
    const revoked = await ctx.access.createInvite('admin', inviteBody());
    await ctx.access.revokeInvite(revoked.id);
    const expired = await ctx.access.createInvite('admin', inviteBody());
    await ctx.prisma.accessInvite.update({
      where: { id: expired.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const ended = await ctx.access.createInvite(
      'admin',
      inviteBody({ accessExpiresAt: later() })
    );
    await ctx.prisma.accessInvite.update({
      where: { id: ended.id },
      data: { accessExpiresAt: new Date(Date.now() - 1000) },
    });

    for (const token of [
      tokenOf(revoked.url),
      tokenOf(expired.url),
      tokenOf(ended.url),
      'x'.repeat(43),
      undefined,
    ]) {
      expect(await ctx.access.checkInvite(token)).toBeNull();
      expect(await ctx.access.claimInvite(token)).toBeNull();
    }
    await expect(ctx.access.revokeInvite(revoked.id)).rejects.toThrow(
      'Not found'
    );
  });

  it('gives the invite back when redeeming it failed', async () => {
    const org = await ctx.createOrg();
    const { url } = await ctx.access.createInvite('admin', inviteBody());

    await expect(
      ctx.access.acceptInvite(tokenOf(url), 'no-such-org', org.userId)
    ).rejects.toThrow();
    await ctx.access.acceptInvite(tokenOf(url), org.id, org.userId);
    expect((await ctx.limits.get(org.id)).channels).toBe(4);
  });

  it('lists organizations with owner, plan, grant, channels and posts', async () => {
    const org = await ctx.createOrg(2);
    await ctx.access.setAccess('admin', org.id, grant());
    await ctx.addPost(org.id, `${org.id}-c0`);
    await ctx.addPost(org.id, `${org.id}-c0`, { state: 'DRAFT' });

    const byEmail = await ctx.access.listOrganizations(org.email, 0);

    expect(byEmail.total).toBe(1);
    expect(byEmail.organizations[0]).toMatchObject({
      id: org.id,
      ownerEmail: org.email,
      plan: 'FREE',
      channelLimit: 5,
      channels: 2,
      postsThisMonth: 1,
      access: [{ type: 'GRANT' }],
    });
    expect((await ctx.access.listOrganizations('', 0)).total).toBeGreaterThan(1);
  });
});
