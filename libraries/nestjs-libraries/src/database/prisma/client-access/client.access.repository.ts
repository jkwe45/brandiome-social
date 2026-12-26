import { Injectable } from '@nestjs/common';
import { PrismaRepository } from '@gitroom/nestjs-libraries/database/prisma/prisma.service';
import {
  channelsOf,
  memberAccessSelect,
  MemberScope,
} from '@gitroom/nestjs-libraries/database/prisma/client-access/member.scope';

const unique = (ids: string[]) => [...new Set(ids)];

const liveChannels = (scope: MemberScope) => ({
  deletedAt: null as Date | null,
  ...channelsOf(scope),
});

const postSelect = {
  id: true,
  organizationId: true,
  image: true,
  settings: true,
  automationId: true,
  integration: { select: { customerId: true, deletedAt: true } },
} as const;

@Injectable()
export class ClientAccessRepository {
  constructor(
    private _member: PrismaRepository<'userOrganization'>,
    private _customer: PrismaRepository<'customer'>,
    private _channel: PrismaRepository<'integration'>,
    private _post: PrismaRepository<'post'>,
    private _comment: PrismaRepository<'comments'>,
    private _inbox: PrismaRepository<'inboxItem'>,
    private _failure: PrismaRepository<'postFailure'>,
    private _link: PrismaRepository<'approvalLink'>,
    private _linkPost: PrismaRepository<'approvalLinkPost'>,
    private _plug: PrismaRepository<'plugs'>,
    private _media: PrismaRepository<'media'>,
    private _user: PrismaRepository<'user'>
  ) {}

  findMember(userId: string, organizationId: string) {
    return this._member.model.userOrganization.findFirst({
      where: { userId, organizationId, disabled: false },
      select: { role: true, ...memberAccessSelect },
    });
  }

  // also a member switched off by the plan can be given a limit
  findAnyMember(userId: string, organizationId: string) {
    return this._member.model.userOrganization.findFirst({
      where: { userId, organizationId },
      select: { role: true },
    });
  }

  countCustomers(organizationId: string, ids: string[]) {
    return this._customer.model.customer.count({
      where: { id: { in: ids }, orgId: organizationId, deletedAt: null },
    });
  }

  // one write: the flag and the list never disagree
  saveMember(
    userId: string,
    organizationId: string,
    limited: boolean,
    customerIds: string[]
  ) {
    return this._member.model.userOrganization.update({
      where: { userId_organizationId: { userId, organizationId } },
      data: {
        limited,
        clients: {
          deleteMany: {},
          create: unique(customerIds).map((customerId) => ({ customerId })),
        },
      },
      select: { id: true },
    });
  }

  async hasChannels(orgId: string, scope: MemberScope, ids: string[]) {
    const wanted = unique(ids);
    const found = await this._channel.model.integration.count({
      where: {
        id: { in: wanted },
        organizationId: orgId,
        ...liveChannels(scope),
      },
    });
    return found === wanted.length;
  }

  findChannel(
    orgId: string,
    scope: MemberScope,
    where: { internalId: string }
  ) {
    return this._channel.model.integration.findFirst({
      where: {
        ...where,
        organizationId: orgId,
        ...liveChannels(scope),
      },
      select: {
        id: true,
        internalId: true,
        providerIdentifier: true,
        picture: true,
      },
    });
  }

  findChannelById(orgId: string, id: string) {
    return this._channel.model.integration.findFirst({
      where: { id, organizationId: orgId },
      select: { picture: true },
    });
  }

  async hasPosts(orgId: string, scope: MemberScope, ids: string[]) {
    const wanted = unique(ids);
    const found = await this._post.model.post.count({
      where: {
        id: { in: wanted },
        organizationId: orgId,
        integration: liveChannels(scope),
      },
    });
    return found === wanted.length;
  }

  // of any organization: an id that exists may never be taken for a new post
  findPosts(ids: string[]) {
    return this._post.model.post.findMany({
      where: { id: { in: unique(ids) } },
      select: postSelect,
    });
  }

  findGroup(orgId: string, group: string) {
    return this._post.model.post.findMany({
      where: { organizationId: orgId, group, deletedAt: null },
      select: postSelect,
    });
  }

  async findCommentPost(commentId: string) {
    return (
      await this._comment.model.comments.findFirst({
        where: { id: commentId },
        select: { postId: true },
      })
    )?.postId;
  }

  async findInboxChannel(orgId: string, id: string) {
    return (
      await this._inbox.model.inboxItem.findFirst({
        where: { id, organizationId: orgId },
        select: { integrationId: true },
      })
    )?.integrationId;
  }

  findFailure(orgId: string, id: string) {
    return this._failure.model.postFailure.findFirst({
      where: { id, organizationId: orgId },
      select: { integrationId: true, postId: true },
    });
  }

  findLinks(orgId: string, ids?: string[]) {
    return this._link.model.approvalLink.findMany({
      where: { organizationId: orgId, ...(ids ? { id: { in: ids } } : {}) },
      select: { id: true },
    });
  }

  findLinkPosts(linkIds: string[]) {
    return this._linkPost.model.approvalLinkPost.findMany({
      where: { linkId: { in: linkIds } },
      select: { linkId: true, postId: true },
    });
  }

  async findPostIdsInScope(orgId: string, scope: MemberScope, ids: string[]) {
    return (
      await this._post.model.post.findMany({
        where: {
          id: { in: ids },
          organizationId: orgId,
          integration: liveChannels(scope),
        },
        select: { id: true },
      })
    ).map((post) => post.id);
  }

  async findPlugChannel(orgId: string, id: string) {
    return (
      await this._plug.model.plugs.findFirst({
        where: { id, organizationId: orgId },
        select: { integrationId: true },
      })
    )?.integrationId;
  }

  findOwnMedia(orgId: string, userId: string, ids: string[], paths: string[]) {
    return this._media.model.media.findMany({
      where: {
        organizationId: orgId,
        uploadedBy: userId,
        deletedAt: null,
        OR: [
          { id: { in: ids } },
          { path: { in: paths } },
          { thumbnail: { in: paths } },
        ],
      },
      select: { id: true, path: true, thumbnail: true },
    });
  }

  findUserPicture(userId: string) {
    return this._user.model.user.findUnique({
      where: { id: userId },
      select: { picture: { select: { id: true, path: true } } },
    });
  }
}
