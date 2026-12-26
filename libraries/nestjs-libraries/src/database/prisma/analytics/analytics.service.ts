import {
  MemberScope,
} from '@gitroom/nestjs-libraries/database/prisma/client-access/member.scope';
import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { Organization } from '@prisma/client';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import {
  channelTotals,
  MetricValues,
  postTotals,
} from '@gitroom/helpers/analytics/metrics';
import { stripHtmlValidation } from '@gitroom/helpers/utils/strip.html.validation';
import {
  AnalyticsRepository,
  ChannelFilter,
} from '@gitroom/nestjs-libraries/database/prisma/analytics/analytics.repository';
import { IntegrationService } from '@gitroom/nestjs-libraries/database/prisma/integrations/integration.service';
import { PostsService } from '@gitroom/nestjs-libraries/database/prisma/posts/posts.service';
import { IntegrationManager } from '@gitroom/nestjs-libraries/integrations/integration.manager';
import { RefreshIntegrationService } from '@gitroom/nestjs-libraries/integrations/refresh.integration.service';

dayjs.extend(utc);

export const POSTS_PAGE_SIZE = 10;
// An export lists up to this many posts and loads the numbers of the newest
export const EXPORT_MAX_POSTS = 1000;
export const EXPORT_LOAD_LIMIT = 50;
export const SNAPSHOT_PAGE_SIZE = 50;

interface PostsQuery {
  days: number;
  page: number;
  sort: 'date' | 'channel';
  dir: 'asc' | 'desc';
  integrationId?: string;
}

interface PostRow {
  id: string;
  integrationId: string;
  content: string;
  image: string | null;
  publishDate: Date;
  releaseURL: string | null;
}

const isoDay = (date: Date) => date.toISOString().slice(0, 10);

const firstImage = (image: string | null) => {
  try {
    const media = JSON.parse(image || '[]')?.[0];
    return media?.thumbnail || media?.path || '';
  } catch (err) {
    return '';
  }
};

const toPost = (post: PostRow) => ({
  id: post.id,
  integrationId: post.integrationId,
  // by characters, so an emoji is never cut in half
  content: Array.from(stripHtmlValidation('normal', post.content || '', true))
    .slice(0, 200)
    .join(''),
  image: firstImage(post.image),
  publishDate: post.publishDate,
  releaseURL: post.releaseURL,
});

const usable = (integration: {
  disabled: boolean;
  refreshNeeded: boolean;
  inBetweenSteps: boolean;
  deletedAt: Date | null;
}) =>
  !integration.disabled &&
  !integration.refreshNeeded &&
  !integration.inBetweenSteps &&
  !integration.deletedAt;

@Injectable()
export class AnalyticsService {
  constructor(
    private _analyticsRepository: AnalyticsRepository,
    private _integrationService: IntegrationService,
    private _postsService: PostsService,
    private _integrationManager: IntegrationManager,
    private _refreshIntegrationService: RefreshIntegrationService
  ) {}

  // Only the database: what was published and the stored follower counts. The
  // platform numbers are asked per channel, see channelMetrics
  async overview(
    organizationId: string,
    days: number,
    now = new Date(),
    scope?: MemberScope,
    filter?: ChannelFilter
  ) {
    const from = dayjs(now).subtract(days, 'day').toDate();
    const previousFrom = dayjs(now)
      .subtract(days * 2, 'day')
      .toDate();
    const [channels, posts, followers] = await Promise.all([
      this._analyticsRepository.getChannels(organizationId, scope, filter),
      this._analyticsRepository.getPostDates(
        organizationId,
        previousFrom,
        now,
        scope,
        filter
      ),
      this._analyticsRepository.getFollowers(
        organizationId,
        dayjs.utc(from).startOf('day').toDate(),
        scope,
        filter
      ),
    ]);
    const byDay = (list: typeof posts) =>
      list
        .filter((post) => post.publishDate >= from)
        .reduce<Record<string, number>>((all, post) => {
          const day = isoDay(post.publishDate);
          return { ...all, [day]: (all[day] || 0) + 1 };
        }, {});

    return {
      from: isoDay(from),
      to: isoDay(now),
      postsByDay: byDay(posts),
      channels: channels.map((channel) => {
        const provider = this._integrationManager.getSocialIntegration(
          channel.providerIdentifier
        );
        const own = posts.filter((post) => post.integrationId === channel.id);
        const inPeriod = own.filter((post) => post.publishDate >= from).length;
        return {
          id: channel.id,
          internalId: channel.internalId,
          name: channel.name,
          picture: channel.picture,
          identifier: channel.providerIdentifier,
          disabled: channel.disabled,
          needsReconnect: channel.refreshNeeded || channel.inBetweenSteps,
          hasFollowers: !!provider?.followers,
          posts: inPeriod,
          postsByDay: byDay(own),
          previousPosts: own.length - inPeriod,
          followers: followers
            .filter((row) => row.integrationId === channel.id)
            .map((row) => ({
              date: isoDay(row.date),
              followers: row.followers,
            })),
        };
      }),
    };
  }

  // One channel's numbers, so that one failing platform stays in its row
  async channelMetrics(org: Organization, integrationId: string, days: number) {
    const channel = await this._integrationService.getIntegrationById(
      org.id,
      integrationId
    );
    if (!channel || channel.deletedAt) {
      throw new HttpException('Channel not found', HttpStatus.NOT_FOUND);
    }
    if (channel.disabled) {
      return { status: 'disabled' as const };
    }
    if (channel.refreshNeeded || channel.inBetweenSteps) {
      return { status: 'reconnect' as const };
    }
    const provider = this._integrationManager.getSocialIntegration(
      channel.providerIdentifier
    );
    if (!provider?.analytics) {
      return { status: 'unsupported' as const };
    }
    if (!provider.analyticsDays?.().includes(days)) {
      return { status: 'range' as const };
    }

    let metrics;
    try {
      metrics = await this._integrationService.checkAnalytics(
        org,
        integrationId,
        String(days),
        false,
        true
      );
    } catch (err) {
      console.warn(
        'Channel analytics failed:',
        channel.providerIdentifier,
        (err as Error)?.message
      );
      return { status: 'error' as const };
    }

    if (!metrics.length) {
      const after = await this._integrationService.getIntegrationById(
        org.id,
        integrationId
      );
      return {
        status: after?.refreshNeeded
          ? ('reconnect' as const)
          : ('empty' as const),
      };
    }

    const views = channelTotals(metrics).views
      ? metrics.find((metric) =>
          ['Views', 'Media views', 'Impressions'].includes(metric.label)
        )
      : undefined;
    return {
      status: 'ok' as const,
      totals: channelTotals(metrics),
      // only a real series: one total for the period is not a day's value
      viewsByDay: Object.fromEntries(
        (views?.data || []).map((point) => [point.date, Number(point.total)])
      ),
    };
  }

  async posts(
    organizationId: string,
    query: PostsQuery,
    now = new Date(),
    scope?: MemberScope
  ) {
    const { total, posts } = await this._analyticsRepository.getPosts(
      organizationId,
      {
        from: dayjs(now).subtract(query.days, 'day').toDate(),
        to: now,
        integrationId: query.integrationId,
        sort: query.sort,
        dir: query.dir,
        skip: query.page * POSTS_PAGE_SIZE,
        take: POSTS_PAGE_SIZE,
      },
      scope
    );
    return {
      total,
      page: query.page,
      pages: Math.ceil(total / POSTS_PAGE_SIZE),
      posts: posts.map(toPost),
    };
  }

  // The newest posts of a period, for a report on one client or channel
  async newestPosts(
    organizationId: string,
    query: ChannelFilter & { days: number; take: number },
    now = new Date(),
    scope?: MemberScope
  ) {
    const { total, posts } = await this._analyticsRepository.getPosts(
      organizationId,
      {
        from: dayjs(now).subtract(query.days, 'day').toDate(),
        to: now,
        integrationId: query.integrationId,
        customerId: query.customerId,
        sort: 'date',
        dir: 'desc',
        skip: 0,
        take: query.take,
      },
      scope
    );
    return { total, posts: posts.map(toPost) };
  }

  // The numbers of a page of posts. One channel's posts one after another, so
  // a token refresh made by the first is reused instead of raced
  async postMetrics(organizationId: string, ids: string[], days: number) {
    const posts = (
      await this._analyticsRepository.getPostsByIds(organizationId, ids)
    ).filter((post) => usable(post.integration));
    const byChannel = posts.reduce<Record<string, string[]>>(
      (all, post) => ({
        ...all,
        [post.integration.id]: [...(all[post.integration.id] || []), post.id],
      }),
      {}
    );

    const loaded = await Promise.all(
      Object.values(byChannel).map(async (channelPosts) => {
        const results: Array<[string, MetricValues]> = [];
        for (const id of channelPosts) {
          const metrics = await this._postsService
            .checkPostAnalytics(organizationId, id, days)
            .catch(() => undefined);
          if (Array.isArray(metrics) && metrics.length) {
            results.push([
              id,
              postTotals(
                metrics.map((metric) => ({
                  label: metric.label,
                  total: metric.total ?? String(metric.data?.[0]?.total ?? ''),
                }))
              ),
            ]);
          }
        }
        return results;
      })
    );
    return Object.fromEntries(loaded.flat());
  }

  async exportPosts(
    organizationId: string,
    days: number,
    integrationId?: string,
    now = new Date(),
    scope?: MemberScope
  ) {
    const { total, posts } = await this._analyticsRepository.getPosts(
      organizationId,
      {
        from: dayjs(now).subtract(days, 'day').toDate(),
        to: now,
        integrationId,
        sort: 'date',
        dir: 'desc',
        skip: 0,
        take: EXPORT_MAX_POSTS,
      },
      scope
    );
    const metrics = await this.postMetrics(
      organizationId,
      posts.slice(0, EXPORT_LOAD_LIMIT).map((post) => post.id),
      days
    );
    return {
      total,
      metricsLimit: EXPORT_LOAD_LIMIT,
      posts: posts.map((post) => ({
        ...toPost(post),
        metrics: metrics[post.id] || {},
      })),
    };
  }

  private followerProviders() {
    return this._integrationManager
      .getAllowedSocialsIntegrations()
      .filter(
        (identifier) =>
          !!this._integrationManager.getSocialIntegration(identifier)?.followers
      );
  }

  // One page of today's counts, returns where the next one starts. A channel
  // with a count for today is not asked again: one request per channel a day
  async snapshotPage(now = new Date(), cursor?: string) {
    const today = dayjs.utc(now).startOf('day').toDate();
    const channels = await this._analyticsRepository.getSnapshotChannels(
      this.followerProviders(),
      today,
      SNAPSHOT_PAGE_SIZE,
      cursor
    );

    for (const { id, organizationId } of channels) {
      try {
        await this.snapshot(organizationId, id, today);
      } catch (err) {
        console.warn('Follower snapshot failed:', id, (err as Error)?.message);
      }
    }

    return channels.length === SNAPSHOT_PAGE_SIZE
      ? channels[channels.length - 1].id
      : undefined;
  }

  private async snapshot(organizationId: string, id: string, date: Date) {
    const channel = await this._integrationService.getIntegrationById(
      organizationId,
      id
    );
    if (!channel) {
      return;
    }
    const provider = this._integrationManager.getSocialIntegration(
      channel.providerIdentifier
    );
    let token = channel.token;
    if (
      dayjs(channel.tokenExpiration).isBefore(dayjs()) &&
      !provider.noRefreshBeforeCall
    ) {
      const refreshed = await this._refreshIntegrationService.refresh(channel);
      if (!refreshed || !refreshed.accessToken) {
        return;
      }
      token = refreshed.accessToken;
    }
    const followers = await provider.followers!(channel.internalId, token);
    if (followers !== undefined) {
      await this._analyticsRepository.saveFollowers(id, date, followers);
    }
  }
}
