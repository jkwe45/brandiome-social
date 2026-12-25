import { Injectable } from '@nestjs/common';
import { AccessGrantType, Prisma, Role } from '@prisma/client';
import {
  PrismaRepository,
  PrismaTransaction,
} from '@gitroom/nestjs-libraries/database/prisma/prisma.service';
import type { FreeLimits } from './limits';

export interface AccessData extends FreeLimits {
  type: AccessGrantType;
  plan?: 'STANDARD' | 'PRO' | 'ULTIMATE' | null;
  textAi: boolean;
  expiresAt: Date | null;
  note?: string | null;
}

export interface InviteData extends FreeLimits {
  textAi: boolean;
  accessExpiresAt: Date | null;
  note?: string | null;
  expiresAt: Date;
}

const FREE_SETTINGS_ID = 'free';

// a paid plan carries no limits of its own, pricing.ts has them
export const planAccess = (
  plan: AccessData['plan'],
  expiresAt: Date | null,
  note: string | null
): AccessData => ({
  type: 'PLAN',
  plan,
  channels: 0,
  postsPerMonth: null,
  aiImages: 0,
  xPosts: 0,
  teamMembers: false,
  textAi: false,
  expiresAt,
  note,
});

// one active row per organization and type, the replaced one stays as history.
// The update of the organization takes its row lock
export const replaceAccessIn = async (
  tx: Prisma.TransactionClient,
  organizationId: string,
  data: AccessData,
  grantedById: string
) => {
  await tx.organization.update({
    where: { id: organizationId },
    data: { updatedAt: new Date() },
    select: { id: true },
  });
  await tx.accessGrant.updateMany({
    where: { organizationId, type: data.type, revokedAt: null },
    data: { revokedAt: new Date(), revokedById: grantedById },
  });
  return tx.accessGrant.create({
    data: { ...data, organizationId, grantedById },
  });
};

// posts that count against the monthly limit: still scheduled, or published
const countedPosts = (
  from: Date,
  to: Date,
  excludeIds: string[] = []
): Prisma.PostWhereInput => ({
  publishDate: { gte: from, lt: to },
  ...(excludeIds.length ? { id: { notIn: excludeIds } } : {}),
  OR: [{ deletedAt: null, state: 'QUEUE' }, { state: 'PUBLISHED' }],
});

@Injectable()
export class AccessRepository {
  constructor(
    private _organization: PrismaRepository<'organization'>,
    private _accessGrant: PrismaRepository<'accessGrant'>,
    private _accessInvite: PrismaRepository<'accessInvite'>,
    private _freePlan: PrismaRepository<'freePlanSettings'>,
    private _integration: PrismaRepository<'integration'>,
    private _post: PrismaRepository<'post'>,
    private _credits: PrismaRepository<'credits'>,
    private _userOrg: PrismaRepository<'userOrganization'>,
    private _transaction: PrismaTransaction
  ) {}

  getLimitSources(organizationId: string) {
    return this._organization.model.organization.findUnique({
      where: { id: organizationId },
      select: {
        createdAt: true,
        subscription: {
          select: {
            subscriptionTier: true,
            totalChannels: true,
            createdAt: true,
            deletedAt: true,
          },
        },
        accessGrants: {
          where: { revokedAt: null },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
  }

  getFreeSettings() {
    return this._freePlan.model.freePlanSettings.findUnique({
      where: { id: FREE_SETTINGS_ID },
      select: {
        channels: true,
        postsPerMonth: true,
        aiImages: true,
        xPosts: true,
        teamMembers: true,
      },
    });
  }

  saveFreeSettings(data: FreeLimits, updatedById: string) {
    return this._freePlan.model.freePlanSettings.upsert({
      where: { id: FREE_SETTINGS_ID },
      create: { id: FREE_SETTINGS_ID, ...data, updatedById },
      update: { ...data, updatedById },
    });
  }

  getEnabledChannels(organizationId: string) {
    return this._integration.model.integration.findMany({
      where: { organizationId, deletedAt: null, disabled: false },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true, name: true, providerIdentifier: true },
    });
  }

  getChannelProviders(organizationId: string) {
    return this._integration.model.integration.findMany({
      where: { organizationId, deletedAt: null },
      select: { id: true, providerIdentifier: true },
    });
  }

  // returns how many were still enabled, so only one caller acts on it
  async disableChannels(organizationId: string, ids: string[]) {
    const { count } = await this._integration.model.integration.updateMany({
      where: { id: { in: ids }, organizationId, disabled: false },
      data: { disabled: true },
    });
    return count;
  }

  countPosts(
    organizationId: string,
    from: Date,
    to: Date,
    excludeIds?: string[]
  ) {
    return this._post.model.post.count({
      where: { organizationId, ...countedPosts(from, to, excludeIds) },
    });
  }

  async hasPublished(organizationId: string, ids: string[]) {
    return !!(await this._post.model.post.findFirst({
      where: { organizationId, id: { in: ids }, state: 'PUBLISHED' },
      select: { id: true },
    }));
  }

  countQueuedPosts(
    organizationId: string,
    integrationIds: string[],
    from: Date,
    to: Date,
    excludeIds: string[] = []
  ) {
    return this._post.model.post.count({
      where: {
        organizationId,
        integrationId: { in: integrationIds },
        state: 'QUEUE',
        deletedAt: null,
        publishDate: { gte: from, lt: to },
        ...(excludeIds.length ? { id: { notIn: excludeIds } } : {}),
      },
    });
  }

  // the posts of one thread, the given one and everything below it
  async getThread(organizationId: string, id: string) {
    const thread: { id: string; integrationId: string; state: string }[] = [];
    let where: Prisma.PostWhereInput = { id };
    for (;;) {
      const post = await this._post.model.post.findFirst({
        where: { ...where, organizationId, deletedAt: null },
        select: { id: true, integrationId: true, state: true },
      });
      if (!post || thread.some((p) => p.id === post.id)) {
        return thread;
      }
      thread.push(post);
      where = { parentPostId: post.id };
    }
  }

  async sumCredits(
    organizationId: string,
    type: string,
    from: Date,
    to: Date
  ) {
    const load = await this._credits.model.credits.aggregate({
      where: { organizationId, type, createdAt: { gte: from, lt: to } },
      _sum: { credits: true },
    });
    return load._sum.credits || 0;
  }

  // The id names the publication, so a retry is the same row. The update of the
  // organization takes its row lock: parallel publications count each other
  reserveCredit(data: {
    id: string;
    organizationId: string;
    type: string;
    from: Date;
    to: Date;
    max: number;
  }) {
    const { id, organizationId, type, from, to, max } = data;
    return this._transaction.model.$transaction(async (tx) => {
      await tx.organization.update({
        where: { id: organizationId },
        data: { updatedAt: new Date() },
        select: { id: true },
      });

      if (await tx.credits.findUnique({ where: { id }, select: { id: true } })) {
        return true;
      }

      const used = await tx.credits.aggregate({
        where: { organizationId, type, createdAt: { gte: from, lt: to } },
        _sum: { credits: true },
      });
      if ((used._sum.credits || 0) >= max) {
        return false;
      }

      await tx.credits.create({
        data: { id, organizationId, type, credits: 1 },
        select: { id: true },
      });
      return true;
    });
  }

  releaseCredit(organizationId: string, id: string) {
    return this._credits.model.credits.deleteMany({
      where: { id, organizationId },
    });
  }

  async getOwnerEmail(organizationId: string) {
    const owner = await this._userOrg.model.userOrganization.findFirst({
      where: {
        organizationId,
        role: Role.SUPERADMIN,
        user: { deletedAt: null },
      },
      orderBy: { createdAt: 'asc' },
      select: { user: { select: { email: true } } },
    });
    return owner?.user.email || null;
  }

  organizationExists(organizationId: string) {
    return this._organization.model.organization.findFirst({
      where: { id: organizationId, deletedAt: null },
      select: { id: true },
    });
  }

  replaceAccess(
    organizationId: string,
    data: AccessData,
    grantedById: string
  ) {
    return this._transaction.model.$transaction((tx) =>
      replaceAccessIn(tx, organizationId, data, grantedById)
    );
  }

  async revokeAccess(organizationId: string, id: string, revokedById: string) {
    const { count } = await this._accessGrant.model.accessGrant.updateMany({
      where: { id, organizationId, revokedAt: null },
      data: { revokedAt: new Date(), revokedById },
    });
    return count === 1;
  }

  getAccessHistory(organizationId: string) {
    return this._accessGrant.model.accessGrant.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  getExpiredAccess(now: Date) {
    return this._accessGrant.model.accessGrant.findMany({
      where: { endedAt: null, revokedAt: null, expiresAt: { lte: now } },
      orderBy: { expiresAt: 'asc' },
      take: 100,
      select: { id: true, organizationId: true, expiresAt: true },
    });
  }

  async markEnded(id: string, endedAt: Date | null) {
    const { count } = await this._accessGrant.model.accessGrant.updateMany({
      where: { id, ...(endedAt ? { endedAt: null } : {}) },
      data: { endedAt },
    });
    return count === 1;
  }

  createInvite(data: InviteData, tokenHash: string, createdById: string) {
    return this._accessInvite.model.accessInvite.create({
      data: { ...data, tokenHash, createdById },
      select: { id: true, expiresAt: true },
    });
  }

  listInvites() {
    return this._accessInvite.model.accessInvite.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
      omit: { tokenHash: true },
    });
  }

  async revokeInvite(id: string) {
    const { count } = await this._accessInvite.model.accessInvite.updateMany({
      where: { id, redeemedAt: null, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return count === 1;
  }

  findOpenInvite(tokenHash: string, now: Date) {
    return this._accessInvite.model.accessInvite.findFirst({
      where: {
        tokenHash,
        redeemedAt: null,
        revokedAt: null,
        expiresAt: { gt: now },
      },
    });
  }

  // one conditional update: of two parallel redemptions only one matches
  async claimInvite(tokenHash: string, now: Date) {
    const { count } = await this._accessInvite.model.accessInvite.updateMany({
      where: {
        tokenHash,
        redeemedAt: null,
        revokedAt: null,
        expiresAt: { gt: now },
      },
      data: { redeemedAt: now },
    });
    return count === 1
      ? this._accessInvite.model.accessInvite.findUnique({
          where: { tokenHash },
        })
      : null;
  }

  releaseInvite(id: string) {
    return this._accessInvite.model.accessInvite.updateMany({
      where: { id, redeemedOrgId: null },
      data: { redeemedAt: null },
    });
  }

  completeInvite(id: string, redeemedOrgId: string, redeemedUserId: string) {
    return this._accessInvite.model.accessInvite.update({
      where: { id },
      data: { redeemedOrgId, redeemedUserId },
      select: { id: true },
    });
  }

  async listOrganizations(
    search: string,
    page: number,
    pageSize: number,
    from: Date,
    to: Date
  ) {
    const where: Prisma.OrganizationWhereInput = {
      deletedAt: null,
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' } },
              {
                users: {
                  some: {
                    user: {
                      email: { contains: search, mode: 'insensitive' },
                    },
                  },
                },
              },
            ],
          }
        : {}),
    };

    const [total, rows] = await Promise.all([
      this._organization.model.organization.count({ where }),
      this._organization.model.organization.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: page * pageSize,
        take: pageSize,
        select: {
          id: true,
          name: true,
          createdAt: true,
          users: {
            where: { role: Role.SUPERADMIN },
            orderBy: { createdAt: 'asc' },
            take: 1,
            select: { user: { select: { email: true } } },
          },
          subscription: {
            select: {
              subscriptionTier: true,
              totalChannels: true,
              deletedAt: true,
            },
          },
          accessGrants: {
            where: { revokedAt: null },
            orderBy: { createdAt: 'desc' },
          },
          _count: {
            select: {
              Integration: { where: { deletedAt: null, disabled: false } },
              post: { where: countedPosts(from, to) },
            },
          },
        },
      }),
    ]);

    return { total, rows };
  }
}
