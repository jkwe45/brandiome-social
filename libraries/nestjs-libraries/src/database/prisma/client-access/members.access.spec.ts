import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { OrganizationRepository } from '../organizations/organization.repository';
import { memberScope } from './member.scope';
import { Context, databaseUrl, Org, setup } from './test.access.db';

const status = (code: number) => expect.objectContaining({ status: code });

describe.skipIf(!databaseUrl)('who is limited to what', () => {
  let context: Context;
  let organizations: OrganizationRepository;
  let org: Org;
  let other: Org;

  beforeAll(async () => {
    context = setup();
    const { model } = context;
    organizations = new OrganizationRepository(model, model, model, model);
    org = await context.createOrg();
    other = await context.createOrg();
  });
  afterAll(() => context.prisma.$disconnect());

  const scopeOf = async (userId: string, orgId = org.id) =>
    (await context.access.membership(userId, orgId)).scope;

  // the membership as AuthMiddleware loads it
  const requestScopeOf = async (userId: string) => {
    const [found] = await organizations.getOrgsByUserId(userId);
    return memberScope(found.users[0], userId);
  };

  it('loads the limit with the organization of the request', async () => {
    expect(await requestScopeOf(org.member)).toEqual(org.scope);
    expect(await requestScopeOf(org.free)).toBeUndefined();
    expect(await requestScopeOf(org.admin)).toBeUndefined();
    expect(await requestScopeOf(org.owner)).toBeUndefined();
  });

  it('applies a changed limit to the next request', async () => {
    const userId = await context.addUser(org.id, 'USER');
    expect(await requestScopeOf(userId)).toBeUndefined();

    await context.access.setClients(org.id, userId, true, [org.clientB]);
    expect((await requestScopeOf(userId))?.customerIds).toEqual([org.clientB]);

    await context.access.setClients(org.id, userId, true, []);
    expect((await requestScopeOf(userId))?.customerIds).toEqual([]);

    await context.access.setClients(org.id, userId, false, [org.clientA]);
    expect(await requestScopeOf(userId)).toBeUndefined();
    expect(
      await context.prisma.memberClient.count({
        where: { member: { userId } },
      })
    ).toBe(0);
  });

  it('leaves nothing, never everything, when the client is deleted', async () => {
    const clientId = await context.addClient(org.id);
    const userId = await context.addUser(org.id, 'USER', [clientId]);
    await context.prisma.customer.update({
      where: { id: clientId },
      data: { deletedAt: new Date() },
    });

    expect((await requestScopeOf(userId))?.customerIds).toEqual([]);
  });

  it('refuses a client of another organization and roles above USER', async () => {
    const set = (userId: string, ids: string[]) =>
      context.access.setClients(org.id, userId, true, ids);

    await expect(set(org.free, [other.clientA])).rejects.toEqual(status(400));
    await expect(set(org.admin, [org.clientA])).rejects.toEqual(status(400));
    await expect(set(org.owner, [org.clientA])).rejects.toEqual(status(400));
    await expect(set(other.member, [org.clientA])).rejects.toEqual(status(404));
    expect(await scopeOf(org.free)).toBeUndefined();
  });

  it('clears the limit of a member made ADMIN', async () => {
    const userId = await context.addUser(org.id, 'USER', [org.clientA]);
    await organizations.updateTeamMemberRole(org.id, userId, 'ADMIN');

    expect(
      await context.prisma.userOrganization.findFirst({
        where: { userId },
        select: { limited: true, clients: true },
      })
    ).toEqual({ limited: false, clients: [] });

    await organizations.updateTeamMemberRole(org.id, userId, 'USER');
    expect(await scopeOf(userId)).toBeUndefined();
  });

  it('adds an invited member already limited, without the gone clients', async () => {
    const gone = await context.addClient(org.id);
    await context.prisma.customer.update({
      where: { id: gone },
      data: { deletedAt: new Date() },
    });
    const userId = await context.addUser(other.id, 'USER');

    await organizations.addUserToOrg(userId, context.next(), org.id, 'USER', [
      org.clientA,
      gone,
      other.clientA,
    ]);

    expect((await scopeOf(userId))?.customerIds).toEqual([org.clientA]);
  });

  it('keeps the limit when every invited client is gone', async () => {
    const userId = await context.addUser(other.id, 'USER');
    await organizations.addUserToOrg(userId, context.next(), org.id, 'USER', [
      'no-such-client',
    ]);

    expect((await scopeOf(userId))?.customerIds).toEqual([]);
  });

  it('forgets the clients of a removed member', async () => {
    const userId = await context.addUser(org.id, 'USER', [org.clientA]);
    await organizations.deleteTeamMember(org.id, userId);

    expect(
      await context.prisma.memberClient.count({
        where: { member: { userId } },
      })
    ).toBe(0);
  });

  it('gives admins the team with each limit', async () => {
    const team = await organizations.getTeam(org.id);
    const member = team!.users.find((u) => u.user.id === org.member)!;

    expect(member.limited).toBe(true);
    expect(member.clients.map((c) => c.customer.id)).toEqual([org.clientA]);
  });
});
