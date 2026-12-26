// Asks AnalyticsService for everything a report shows. One failing or slow
// platform stays in its row and never fails the report
import type { Organization } from '@prisma/client';
import pLimit from 'p-limit';
import type { MetricValues } from '@gitroom/helpers/analytics/metrics';
import type { AnalyticsService } from '../analytics/analytics.service';
import type { ChannelFilter } from '../analytics/analytics.repository';
import type { MemberScope } from '../client-access/member.scope';
import type { ChannelData, PostData, ReportDays } from './report.types';

export const CHANNELS_AT_ONCE = 5;
export const POSTS_WITH_NUMBERS = 50;
const POSTS_PER_CALL = 5;

// the proxy gives up on an answer after a minute, what has not arrived by
// these times is shown as not loaded
export interface Budget {
  channels: number;
  posts: number;
}
export const DEFAULT_BUDGET: Budget = { channels: 30_000, posts: 45_000 };

export interface CollectRequest {
  org: Organization;
  days: ReportDays;
  now: Date;
  scope?: MemberScope;
  filter: ChannelFilter;
  network: (identifier: string) => string;
}

const LATE = Symbol('late');

const before = async <T>(
  deadline: number,
  work: () => Promise<T>
): Promise<T | typeof LATE> => {
  const left = deadline - Date.now();
  if (left <= 0) {
    return LATE;
  }
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<typeof LATE>((resolve) => {
    timer = setTimeout(() => resolve(LATE), left);
  });
  try {
    return await Promise.race([work(), late]);
  } finally {
    clearTimeout(timer);
  }
};

type Overview = Awaited<ReturnType<AnalyticsService['overview']>>;
type OverviewChannel = Overview['channels'][number];

const loadChannel = async (
  analytics: AnalyticsService,
  request: CollectRequest,
  channel: OverviewChannel,
  deadline: number
): Promise<ChannelData> => {
  let result: any;
  try {
    result = await before(deadline, () =>
      analytics.channelMetrics(request.org, channel.id, request.days)
    );
  } catch (err) {
    console.warn(
      'Report channel failed:',
      channel.identifier,
      (err as Error)?.message
    );
    result = { status: 'error' };
  }
  const loaded = result === LATE ? { status: 'error' } : result;
  return {
    id: channel.id,
    name: channel.name,
    network: request.network(channel.identifier),
    posts: channel.posts,
    previousPosts: channel.previousPosts,
    postsByDay: channel.postsByDay,
    followers: channel.followers,
    status: loaded.status,
    totals: loaded.totals ?? {},
    viewsByDay: loaded.viewsByDay ?? {},
  };
};

type Post = Awaited<
  ReturnType<AnalyticsService['newestPosts']>
>['posts'][number];

// one channel's posts a few at a time, what arrived before the time is kept
const loadPostNumbers = async (
  analytics: AnalyticsService,
  request: CollectRequest,
  posts: Post[],
  deadline: number
) => {
  const ids = posts.map((post) => post.id);
  let numbers: Record<string, MetricValues> = {};
  for (let from = 0; from < ids.length; from += POSTS_PER_CALL) {
    try {
      const loaded = await before(deadline, () =>
        analytics.postMetrics(
          request.org.id,
          ids.slice(from, from + POSTS_PER_CALL),
          request.days
        )
      );
      if (loaded === LATE) {
        return { numbers, late: true };
      }
      numbers = { ...numbers, ...loaded };
    } catch (err) {
      console.warn('Report post numbers failed:', (err as Error)?.message);
    }
  }
  return { numbers, late: false };
};

export const collectReport = async (
  analytics: AnalyticsService,
  request: CollectRequest,
  budget: Budget = DEFAULT_BUDGET
) => {
  const { org, days, now, scope, filter } = request;
  const started = Date.now();
  const [overview, newest] = await Promise.all([
    analytics.overview(org.id, days, now, scope, filter),
    analytics.newestPosts(
      org.id,
      { ...filter, days, take: POSTS_WITH_NUMBERS },
      now,
      scope
    ),
  ]);

  const limit = pLimit(CHANNELS_AT_ONCE);
  const channels = await Promise.all(
    overview.channels.map((channel) =>
      limit(() =>
        loadChannel(analytics, request, channel, started + budget.channels)
      )
    )
  );
  const byChannel = overview.channels
    .map((channel) =>
      newest.posts.filter((post) => post.integrationId === channel.id)
    )
    .filter((posts) => posts.length);
  const loaded = await Promise.all(
    byChannel.map((posts) =>
      limit(() =>
        loadPostNumbers(analytics, request, posts, started + budget.posts)
      )
    )
  );
  const numbers: Record<string, MetricValues> = Object.assign(
    {},
    ...loaded.map((one) => one.numbers)
  );
  const names = Object.fromEntries(
    channels.map((channel) => [channel.id, channel.name])
  );

  return {
    from: overview.from,
    to: overview.to,
    channels,
    totalPosts: newest.total,
    postsCutShort: loaded.some((one) => one.late),
    posts: newest.posts.map(
      (post): PostData => ({
        channel: names[post.integrationId] ?? '',
        date: post.publishDate.toISOString(),
        // the analytics keep the first 200 characters
        content:
          Array.from(post.content).length >= 200
            ? `${post.content}…`
            : post.content,
        url: post.releaseURL ?? undefined,
        metrics: numbers[post.id] ?? {},
      })
    ),
  };
};
