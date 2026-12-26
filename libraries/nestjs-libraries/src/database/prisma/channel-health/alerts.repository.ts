import { Injectable } from '@nestjs/common';
import { Role } from '@prisma/client';
import { PrismaRepository } from '@gitroom/nestjs-libraries/database/prisma/prisma.service';

// Members who may hear about these channels. With no channel named a limited
// member is left out
const mayHear = (channelIds: string[]) => ({
  OR: [
    { limited: false },
    { role: { not: Role.USER } },
    ...(channelIds.length
      ? [
          {
            AND: channelIds.map((id) => ({
              clients: {
                some: {
                  customer: {
                    deletedAt: null as Date | null,
                    integrations: { some: { id } },
                  },
                },
              },
            })),
          },
        ]
      : []),
  ],
});

// Who is linked to the alert bot, the codes that link them and what was warned
@Injectable()
export class AlertsRepository {
  constructor(
    private _link: PrismaRepository<'telegramAlertLink'>,
    private _code: PrismaRepository<'telegramAlertCode'>,
    private _warning: PrismaRepository<'channelWarning'>,
    private _member: PrismaRepository<'userOrganization'>
  ) {}

  findLink(userId: string) {
    return this._link.model.telegramAlertLink.findUnique({ where: { userId } });
  }

  findLinksByChat(chatId: string) {
    return this._link.model.telegramAlertLink.findMany({ where: { chatId } });
  }

  saveLink(data: {
    userId: string;
    chatId: string;
    username: string | null;
    language: string;
  }) {
    const { userId, ...rest } = data;
    return this._link.model.telegramAlertLink.upsert({
      where: { userId },
      create: data,
      update: rest,
    });
  }

  async deleteLinksByChat(chatId: string) {
    await this._link.model.telegramAlertLink.deleteMany({ where: { chatId } });
  }

  async deleteUserData(userId: string) {
    await this._link.model.telegramAlertLink.deleteMany({ where: { userId } });
    await this._code.model.telegramAlertCode.deleteMany({ where: { userId } });
  }

  async saveCode(data: {
    codeHash: string;
    userId: string;
    language: string;
    expiresAt: Date;
  }) {
    // only the newest link of a user works
    await this._code.model.telegramAlertCode.deleteMany({
      where: { userId: data.userId },
    });
    await this._code.model.telegramAlertCode.create({ data });
  }

  // nothing for an unknown or expired code, and only once for a good one
  async consumeCode(codeHash: string) {
    const where = { codeHash, expiresAt: { gt: new Date() } };
    const code = await this._code.model.telegramAlertCode.findFirst({ where });
    if (!code) {
      return undefined;
    }
    const { count } = await this._code.model.telegramAlertCode.deleteMany({
      where,
    });
    return count === 1 ? code : undefined;
  }

  // the linked chats of the people who are in the organization now
  async findRecipients(organizationId: string, integrationId?: string) {
    const members = await this._member.model.userOrganization.findMany({
      where: {
        organizationId,
        disabled: false,
        organization: { deletedAt: null },
        user: { deletedAt: null },
        ...mayHear(integrationId ? [integrationId] : []),
      },
      select: { userId: true, user: { select: { timezoneName: true } } },
    });
    const links = await this._link.model.telegramAlertLink.findMany({
      where: { userId: { in: members.map((member) => member.userId) } },
    });

    return links.map((link) => ({
      ...link,
      timeZone: members.find((member) => member.userId === link.userId)?.user
        .timezoneName,
    }));
  }

  // asked at the moment of a tap, about the channels the answer acts on
  async isMember(
    userId: string,
    organizationId: string,
    channelIds: string[] = []
  ) {
    return !!(await this._member.model.userOrganization.findFirst({
      where: {
        userId,
        organizationId,
        disabled: false,
        organization: { deletedAt: null },
        user: { deletedAt: null },
        ...mayHear(channelIds),
      },
      select: { id: true },
    }));
  }

  // true for the one caller that may send this warning
  async claimWarning(data: {
    integrationId: string;
    organizationId: string;
    kind: string;
    key: string;
  }) {
    const { count } = await this._warning.model.channelWarning.createMany({
      data: [data],
      skipDuplicates: true,
    });
    return count === 1;
  }

  findWarnings(kind: string) {
    return this._warning.model.channelWarning.findMany({
      where: { kind },
      select: { id: true, integrationId: true },
    });
  }

  async deleteWarnings(ids: string[]) {
    await this._warning.model.channelWarning.deleteMany({
      where: { id: { in: ids } },
    });
  }

  async deleteOrganizationData(organizationId: string) {
    await this._warning.model.channelWarning.deleteMany({
      where: { organizationId },
    });
  }
}
