import {
  channelsOf,
  MemberScope,
} from '@gitroom/nestjs-libraries/database/prisma/client-access/member.scope';
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaRepository } from '@gitroom/nestjs-libraries/database/prisma/prisma.service';

interface PostsQuery {
  from: Date;
  to: Date;
  integrationId?: string;
  sort: 'date' | 'channel';
  dir: 'asc' | 'desc';
  skip: number;
  take: number;
}

// What was published through this service, deleted channels aside
const published = (
  organizationId: string,
  from: Date,
  to: Date,
  scope?: MemberScope
): Prisma.PostWhereInput => ({
  organizationId,
  state: 'PUBLISHED',
  deletedAt: null,
  parentPostId: null,
  publishDate: { gte: from, lte: to },
  integration: { deletedAt: null, type: 'social', ...channelsOf(scope) },
});

@Injectable()
export class AnalyticsRepository {
  constructor(
    private _integration: PrismaRepository<'integration'>,
    private _post: PrismaRepository<'post'>,
    private _followers: PrismaRepository<'followerSnapshot'>
  ) {}

  getChannels(organizationId: string, scope?: MemberScope) {
    return this._integration.model.integration.findMany({
      where: {
        organizationId,
        deletedAt: null,
        type: 'social',
        ...channelsOf(scope),
      },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        name: true,
        picture: true,
        providerIdentifier: true,
        internalId: true,
        disabled: true,
        refreshNeeded: true,
        inBetweenSteps: true,
      },
    });
  }

  getPostDates(
    organizationId: string,
    from: Date,
    to: Date,
    scope?: MemberScope
  ) {
    return this._post.model.post.findMany({
      where: published(organizationId, from, to, scope),
      select: { integrationId: true, publishDate: true },
    });
  }

  async getPosts(
    organizationId: string,
    query: PostsQuery,
    scope?: MemberScope
  ) {
    const where: Prisma.PostWhereInput = {
      ...published(organizationId, query.from, query.to, scope),
      ...(query.integrationId ? { integrationId: query.integrationId } : {}),
    };
    const [total, posts] = await Promise.all([
      this._post.model.post.count({ where }),
      this._post.model.post.findMany({
        where,
        orderBy: [
          ...(query.sort === 'channel'
            ? [{ integration: { name: query.dir } }]
            : []),
          {
            publishDate: query.sort === 'date' ? query.dir : ('desc' as const),
          },
          { id: 'asc' as const },
        ],
        skip: query.skip,
        take: query.take,
        select: {
          id: true,
          integrationId: true,
          content: true,
          image: true,
          publishDate: true,
          releaseURL: true,
        },
      }),
    ]);
    return { total, posts };
  }

  getPostsByIds(organizationId: string, ids: string[]) {
    return this._post.model.post.findMany({
      where: { id: { in: ids }, organizationId, deletedAt: null },
      select: {
        id: true,
        integration: {
          select: {
            id: true,
            providerIdentifier: true,
            disabled: true,
            refreshNeeded: true,
            inBetweenSteps: true,
            deletedAt: true,
          },
        },
      },
    });
  }

  getFollowers(organizationId: string, since: Date, scope?: MemberScope) {
    return this._followers.model.followerSnapshot.findMany({
      where: {
        date: { gte: since },
        integration: {
          organizationId,
          deletedAt: null,
          ...channelsOf(scope),
        },
      },
      orderBy: { date: 'asc' },
      select: { integrationId: true, date: true, followers: true },
    });
  }

  saveFollowers(integrationId: string, date: Date, followers: number) {
    return this._followers.model.followerSnapshot.upsert({
      where: { integrationId_date: { integrationId, date } },
      create: { integrationId, date, followers },
      update: { followers },
    });
  }

  // Working channels that have no count for the day yet, of every organization
  getSnapshotChannels(
    providers: string[],
    date: Date,
    take: number,
    cursor?: string
  ) {
    return this._integration.model.integration.findMany({
      where: {
        type: 'social',
        providerIdentifier: { in: providers },
        deletedAt: null,
        disabled: false,
        refreshNeeded: false,
        inBetweenSteps: false,
        followerSnapshots: { none: { date } },
        ...(cursor ? { id: { gt: cursor } } : {}),
      },
      orderBy: { id: 'asc' },
      take,
      select: { id: true, organizationId: true },
    });
  }
}
