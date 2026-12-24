import { HttpException, Injectable } from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import dayjs from 'dayjs';
import { OrganizationService } from '@gitroom/nestjs-libraries/database/prisma/organizations/organization.service';
import { IntegrationService } from '@gitroom/nestjs-libraries/database/prisma/integrations/integration.service';
import {
  CreateInviteDto,
  SetAccessDto,
} from '@gitroom/nestjs-libraries/dtos/access/access.dto';
import { isBillingEnabled } from '@gitroom/nestjs-libraries/services/billing/billing.enabled';
import { AccessData, AccessRepository } from './access.repository';
import { LimitsService } from './limits.service';
import {
  defaultFreeLimits,
  FreeLimits,
  Limits,
  resolveLimits,
} from './limits';

const PAGE_SIZE = 20;

export const hashToken = (token: string) =>
  createHash('sha256').update(token).digest('hex');

// only these fields reach the database, whatever else a request carried
const pickLimits = (from: FreeLimits): FreeLimits => ({
  channels: from.channels,
  postsPerMonth: from.postsPerMonth,
  aiImages: from.aiImages,
  xPosts: from.xPosts,
  teamMembers: from.teamMembers,
});

const futureDate = (value?: string | null) => {
  if (!value) {
    return null;
  }
  const date = new Date(value);
  if (!(date.getTime() > Date.now())) {
    throw new HttpException('The end date has to be in the future', 400);
  }
  return date;
};

// Grants, hand-assigned plans and invite links, all made by the superadmin
@Injectable()
export class AccessService {
  constructor(
    private _accessRepository: AccessRepository,
    private _limitsService: LimitsService,
    private _organizationService: OrganizationService,
    private _integrationService: IntegrationService
  ) {}

  async listOrganizations(search: string, page: number) {
    const now = new Date();
    const [{ total, rows }, free] = await Promise.all([
      this._accessRepository.listOrganizations(
        search,
        page,
        PAGE_SIZE,
        // the calendar month, the same for every row
        dayjs(now).startOf('month').toDate(),
        dayjs(now).startOf('month').add(1, 'month').toDate()
      ),
      this._limitsService.getFreeSettings(),
    ]);

    return {
      total,
      pageSize: PAGE_SIZE,
      organizations: rows.map((row) => {
        const access = row.accessGrants.filter(
          (record) => !record.expiresAt || record.expiresAt > now
        );
        const limits = resolveLimits({
          subscription: row.subscription,
          access: row.accessGrants,
          free,
          now,
        });
        return {
          id: row.id,
          name: row.name,
          createdAt: row.createdAt,
          ownerEmail: row.users[0]?.user.email || '',
          plan: limits.plan,
          channelLimit: limits.channels,
          channels: row._count.Integration,
          postsThisMonth: row._count.post,
          access,
        };
      }),
    };
  }

  private async assertOrganization(organizationId: string) {
    if (!(await this._accessRepository.organizationExists(organizationId))) {
      throw new HttpException('Organization not found', 404);
    }
  }

  async getOrganizationAccess(organizationId: string) {
    await this.assertOrganization(organizationId);
    return {
      history: await this._accessRepository.getAccessHistory(organizationId),
    };
  }

  async setAccess(
    adminId: string,
    organizationId: string,
    body: SetAccessDto
  ) {
    await this.assertOrganization(organizationId);
    const expiresAt = futureDate(body.expiresAt);
    const data: AccessData =
      body.type === 'PLAN'
        ? {
            type: 'PLAN',
            plan: body.plan,
            channels: 0,
            postsPerMonth: null,
            aiImages: 0,
            xPosts: 0,
            teamMembers: false,
            textAi: false,
            expiresAt,
            note: body.note || null,
          }
        : {
            type: 'GRANT',
            plan: null,
            ...pickLimits(body as FreeLimits),
            textAi: !!body.textAi,
            expiresAt,
            note: body.note || null,
          };

    const before = await this._limitsService.get(organizationId);
    const record = await this._accessRepository.replaceAccess(
      organizationId,
      data,
      adminId
    );
    await this.applyChange(organizationId, before);
    return { id: record.id };
  }

  async revokeAccess(adminId: string, organizationId: string, id: string) {
    const before = await this._limitsService.get(organizationId);
    if (
      !(await this._accessRepository.revokeAccess(organizationId, id, adminId))
    ) {
      throw new HttpException('Not found', 404);
    }
    await this.applyChange(organizationId, before);
    return { id };
  }

  async getFreePlan() {
    return (
      (await this._limitsService.getFreeSettings()) || defaultFreeLimits()
    );
  }

  // applies to what is done from now on, no channel is turned off by it
  async saveFreePlan(adminId: string, body: FreeLimits) {
    await this._accessRepository.saveFreeSettings(pickLimits(body), adminId);
    return this.getFreePlan();
  }

  async createInvite(adminId: string, body: CreateInviteDto) {
    const token = randomBytes(32).toString('base64url');
    const invite = await this._accessRepository.createInvite(
      {
        ...pickLimits(body),
        textAi: body.textAi,
        note: body.note || null,
        accessExpiresAt: futureDate(body.accessExpiresAt),
        expiresAt: dayjs().add(body.linkDays, 'day').toDate(),
      },
      hashToken(token),
      adminId
    );

    // after the #: browsers never send it, so it stays out of server logs.
    // Returned this once, only its hash is stored
    return {
      id: invite.id,
      expiresAt: invite.expiresAt,
      url: `${process.env.FRONTEND_URL}/invite#${token}`,
    };
  }

  listInvites() {
    return this._accessRepository.listInvites();
  }

  async revokeInvite(id: string) {
    if (!(await this._accessRepository.revokeInvite(id))) {
      throw new HttpException('Not found', 404);
    }
    return { id };
  }

  // what an unused invite gives, null for every other token
  async checkInvite(token?: string) {
    if (!token) {
      return null;
    }
    const invite = await this._accessRepository.findOpenInvite(
      hashToken(token),
      new Date()
    );
    if (
      !invite ||
      (invite.accessExpiresAt && invite.accessExpiresAt <= new Date())
    ) {
      return null;
    }

    return {
      ...pickLimits(invite),
      textAi: invite.textAi,
      accessExpiresAt: invite.accessExpiresAt,
      expiresAt: invite.expiresAt,
    };
  }

  // Takes the invite for one caller. It has to be followed by redeemInvite, or
  // releaseInvite when what it was taken for did not happen
  async claimInvite(token?: string) {
    if (!(await this.checkInvite(token))) {
      return null;
    }
    return this._accessRepository.claimInvite(hashToken(token!), new Date());
  }

  releaseInvite(id: string) {
    return this._accessRepository.releaseInvite(id);
  }

  async redeemInvite(
    invite: NonNullable<Awaited<ReturnType<AccessService['claimInvite']>>>,
    organizationId: string,
    userId: string
  ) {
    const before = await this._limitsService.get(organizationId);
    await this._accessRepository.replaceAccess(
      organizationId,
      {
        type: 'GRANT',
        plan: null,
        ...pickLimits(invite),
        textAi: invite.textAi,
        expiresAt: invite.accessExpiresAt,
        note: invite.note,
      },
      invite.createdById
    );
    await this._accessRepository.completeInvite(
      invite.id,
      organizationId,
      userId
    );
    await this.applyChange(organizationId, before);
  }

  async acceptInvite(
    token: string | undefined,
    organizationId: string,
    userId: string
  ) {
    const invite = await this.claimInvite(token);
    if (!invite) {
      throw new HttpException('This invitation is not valid any more', 400);
    }

    try {
      await this.redeemInvite(invite, organizationId, userId);
    } catch (err) {
      await this.releaseInvite(invite.id);
      throw err;
    }
    return { accepted: true };
  }

  private async applyChange(organizationId: string, before: Limits) {
    if (!isBillingEnabled()) {
      return;
    }

    const after = await this._limitsService.get(organizationId);
    await this._limitsService.disableExcessChannels(
      organizationId,
      after.channels
    );

    if (before.teamMembers !== after.teamMembers) {
      await this._organizationService.disableOrEnableNonSuperAdminUsers(
        organizationId,
        !after.teamMembers
      );
    }

    if (before.autoPost && !after.autoPost) {
      await this._integrationService.changeActiveCron(organizationId);
    }
  }

  // Run on a schedule: takes away what an expired grant or plan gave
  async endExpired(now = new Date()) {
    const expired = await this._accessRepository.getExpiredAccess(now);
    let ended = 0;
    for (const record of expired) {
      if (!(await this._accessRepository.markEnded(record.id, now))) {
        continue;
      }

      try {
        const { limits } = await this._limitsService.getContext(
          record.organizationId,
          new Date(record.expiresAt!.getTime() - 1)
        );
        await this.applyChange(record.organizationId, limits);
        ended++;
      } catch (err) {
        // the next round tries again
        await this._accessRepository.markEnded(record.id, null);
        console.error(`Could not end the access ${record.id}`);
      }
    }
    return ended;
  }
}
