import {
  channelsOf,
  MemberScope,
} from '@gitroom/nestjs-libraries/database/prisma/client-access/member.scope';
import { Injectable } from '@nestjs/common';
import { PrismaRepository } from '@gitroom/nestjs-libraries/database/prisma/prisma.service';
import { PostFailureOutcome, PostFailureReason } from './failure.types';

const channelSelect = {
  id: true,
  organizationId: true,
  name: true,
  picture: true,
  providerIdentifier: true,
  disabled: true,
  refreshNeeded: true,
  inBetweenSteps: true,
  tokenExpiration: true,
  deletedAt: true,
  // only to know whether there is one, never returned
  refreshToken: true,
  customer: { select: { id: true, name: true } },
};

const postSelect = {
  id: true,
  organizationId: true,
  state: true,
  content: true,
  publishDate: true,
  releaseId: true,
  parentPostId: true,
  settings: true,
  image: true,
  updatedAt: true,
  deletedAt: true,
  integration: { select: channelSelect },
};

const live = { deletedAt: null as Date | null };

@Injectable()
export class ChannelHealthRepository {
  constructor(
    private _failure: PrismaRepository<'postFailure'>,
    private _post: PrismaRepository<'post'>,
    private _integration: PrismaRepository<'integration'>
  ) {}

  findPost(organizationId: string, postId: string) {
    return this._post.model.post.findFirst({
      where: { id: postId, organizationId },
      select: postSelect,
    });
  }

  findPosts(ids: string[]) {
    return this._post.model.post.findMany({
      where: { id: { in: ids } },
      select: postSelect,
    });
  }

  // nothing when this run was already reported
  async createFailure(data: {
    organizationId: string;
    postId: string;
    integrationId: string;
    runKey: string;
    outcome: PostFailureOutcome;
    reason: PostFailureReason;
    detail: string | null;
  }) {
    const { count } = await this._failure.model.postFailure.createMany({
      data: [data],
      skipDuplicates: true,
    });
    return count === 1
      ? this._failure.model.postFailure.findUnique({
          where: { runKey: data.runKey },
        })
      : null;
  }

  findFailure(id: string) {
    return this._failure.model.postFailure.findUnique({ where: { id } });
  }

  findRecentFailures(
    organizationId: string,
    since: Date,
    take: number,
    channelIds?: string[]
  ) {
    return this._failure.model.postFailure.findMany({
      where: {
        organizationId,
        createdAt: { gte: since },
        ...(channelIds ? { integrationId: { in: channelIds } } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take,
    });
  }

  // the newest failure of each post: only that one may be retried
  async findLatestIds(postIds: string[]) {
    const rows = await this._failure.model.postFailure.findMany({
      where: { postId: { in: postIds } },
      orderBy: { createdAt: 'desc' },
      distinct: ['postId'],
      select: { id: true },
    });
    return new Set(rows.map((row) => row.id));
  }

  // true for the one call that put the failed post back in the queue
  async requeuePost(organizationId: string, postId: string, seenAt: Date) {
    const { count } = await this._post.model.post.updateMany({
      where: {
        ...live,
        id: postId,
        organizationId,
        state: 'ERROR',
        releaseId: null,
        parentPostId: null,
        updatedAt: seenAt,
      },
      data: { state: 'QUEUE', error: null },
    });
    return count === 1;
  }

  async markRetried(id: string, userId: string) {
    await this._failure.model.postFailure.updateMany({
      where: { id, retriedAt: null },
      data: { retriedAt: new Date(), retriedBy: userId },
    });
  }

  findChannels(organizationId: string, scope?: MemberScope) {
    return this._integration.model.integration.findMany({
      where: { ...live, organizationId, ...channelsOf(scope) },
      orderBy: { createdAt: 'asc' },
      select: channelSelect,
    });
  }

  async findLastPublished(organizationId: string) {
    const groups = await this._post.model.post.groupBy({
      by: ['integrationId'],
      where: {
        ...live,
        organizationId,
        state: 'PUBLISHED',
        parentPostId: null,
      },
      _max: { publishedAt: true, publishDate: true },
    });
    return new Map(
      groups.map((group) => [
        group.integrationId,
        group._max.publishedAt || group._max.publishDate,
      ])
    );
  }

  findDisconnected(take: number) {
    return this._integration.model.integration.findMany({
      where: {
        ...live,
        refreshNeeded: true,
        disabled: false,
        organization: live,
      },
      select: channelSelect,
      take,
    });
  }

  findConnected(ids: string[]) {
    return this._integration.model.integration.findMany({
      where: { id: { in: ids }, refreshNeeded: false },
      select: { id: true },
    });
  }

  findExpiring(from: Date, to: Date) {
    return this._integration.model.integration.findMany({
      where: {
        ...live,
        tokenExpiration: { gte: from, lte: to },
        refreshNeeded: false,
        inBetweenSteps: false,
        disabled: false,
        organization: live,
      },
      orderBy: { tokenExpiration: 'asc' },
      select: channelSelect,
    });
  }

  findLatePosts(from: Date, to: Date, take: number) {
    return this._post.model.post.findMany({
      where: {
        ...live,
        state: 'QUEUE',
        parentPostId: null,
        publishDate: { gte: from, lte: to },
        organization: live,
        integration: live,
      },
      orderBy: { publishDate: 'desc' },
      select: postSelect,
      take,
    });
  }

  async findRetriedSince(postIds: string[], since: Date) {
    const rows = await this._failure.model.postFailure.findMany({
      where: { postId: { in: postIds }, retriedAt: { gte: since } },
      select: { postId: true },
    });
    return new Set(rows.map((row) => row.postId));
  }

  // platform messages do not outlive a deleted post (data deletion requests)
  async dropDetailsOfDeletedPosts(since: Date) {
    const rows = await this._failure.model.postFailure.findMany({
      where: { detail: { not: null }, createdAt: { gte: since } },
      select: { postId: true },
    });
    if (!rows.length) {
      return;
    }
    const deleted = await this._post.model.post.findMany({
      where: {
        id: { in: rows.map((row) => row.postId) },
        deletedAt: { not: null },
      },
      select: { id: true },
    });
    await this._failure.model.postFailure.updateMany({
      where: { postId: { in: deleted.map((post) => post.id) } },
      data: { detail: null },
    });
  }

  async deleteOrganizationData(organizationId: string) {
    await this._failure.model.postFailure.deleteMany({
      where: { organizationId },
    });
  }
}

export type ChannelRow = Awaited<
  ReturnType<ChannelHealthRepository['findChannels']>
>[number];
export type PostRow = NonNullable<
  Awaited<ReturnType<ChannelHealthRepository['findPost']>>
>;
