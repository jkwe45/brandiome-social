import {
  ChannelTotals,
  engagementRate,
  MetricCode,
  MetricValues,
} from '@gitroom/helpers/analytics/metrics';

export interface OverviewChannel {
  id: string;
  internalId: string;
  name: string;
  picture: string | null;
  identifier: string;
  disabled: boolean;
  needsReconnect: boolean;
  hasFollowers: boolean;
  posts: number;
  previousPosts: number;
  postsByDay: Record<string, number>;
  followers: Array<{ date: string; followers: number }>;
}

export interface ChannelResult {
  status:
    | 'ok'
    | 'empty'
    | 'error'
    | 'reconnect'
    | 'disabled'
    | 'unsupported'
    | 'range';
  totals?: ChannelTotals;
  viewsByDay?: Record<string, number>;
}

export type ChannelResults = Record<string, ChannelResult | undefined>;

export interface Tile {
  value?: number;
  change?: number;
  reporting: number;
  total: number;
}

export const percentChange = (current?: number, previous?: number) =>
  current === undefined || !previous
    ? undefined
    : ((current - previous) / previous) * 100;

const sum = (values: number[]) =>
  values.length ? values.reduce((all, value) => all + value, 0) : undefined;

export const metricTile = (
  channels: OverviewChannel[],
  results: ChannelResults,
  code: MetricCode
): Tile => {
  const reported = channels.flatMap((channel) => {
    const metric = results[channel.id]?.totals?.[code];
    return metric ? [metric] : [];
  });
  // the change compares the channels that have both periods
  const compared = reported.filter((metric) => metric.previous !== undefined);
  return {
    value: sum(reported.map((metric) => metric.value)),
    change: percentChange(
      sum(compared.map((metric) => metric.value)),
      sum(compared.map((metric) => metric.previous!))
    ),
    reporting: reported.length,
    total: channels.length,
  };
};

const latest = (channel: OverviewChannel) =>
  channel.followers[channel.followers.length - 1]?.followers;

// Followers change by count: the latest one minus the first stored in the period
export const followersTile = (channels: OverviewChannel[]): Tile => {
  const reported = channels.filter((channel) => channel.followers.length);
  const grown = reported.filter((channel) => channel.followers.length > 1);
  return {
    value: sum(reported.map(latest)),
    change: sum(
      grown.map((channel) => latest(channel) - channel.followers[0].followers)
    ),
    reporting: reported.length,
    total: channels.length,
  };
};

const INTERACTIONS: MetricCode[] = [
  'reactions',
  'comments',
  'reposts',
  'quotes',
  'saves',
];

const values = (
  totals: ChannelTotals,
  pick: 'value' | 'previous'
): MetricValues =>
  Object.fromEntries(
    Object.entries(totals).flatMap(([code, metric]) =>
      metric?.[pick] === undefined ? [] : [[code, metric[pick]]]
    )
  );

const addUp = (all: MetricValues[]): MetricValues =>
  Object.fromEntries(
    (['views', ...INTERACTIONS] as MetricCode[]).flatMap((code) => {
      const total = sum(
        all.flatMap((item) => (item[code] === undefined ? [] : [item[code]!]))
      );
      return total === undefined ? [] : [[code, total]];
    })
  );

export const engagementTile = (
  channels: OverviewChannel[],
  results: ChannelResults
) => {
  const counted = channels.flatMap((channel) => {
    const totals = results[channel.id]?.totals;
    return totals && engagementRate(values(totals, 'value')) ? [totals] : [];
  });
  const now = engagementRate(addUp(counted.map((t) => values(t, 'value'))));
  const compared = counted.filter((totals) => totals.views?.previous);
  const current = engagementRate(
    addUp(compared.map((t) => values(t, 'value')))
  );
  const before = engagementRate(
    addUp(compared.map((t) => values(t, 'previous')))
  );
  return {
    value: now?.rate,
    lowData: !!now?.lowData,
    // in percentage points
    change: current && before ? current.rate - before.rate : undefined,
    reporting: counted.length,
    total: channels.length,
  };
};

export const channelRows = (
  channels: OverviewChannel[],
  results: ChannelResults
) =>
  channels.map((channel) => {
    const totals = results[channel.id]?.totals || {};
    const rate = engagementRate(values(totals, 'value'));
    return {
      id: channel.id,
      name: channel.name,
      channel,
      posts: channel.posts,
      views: totals.views?.value,
      reactions: totals.reactions?.value,
      comments: totals.comments?.value,
      engagement: rate?.rate,
      lowData: !!rate?.lowData,
      followers: latest(channel),
    };
  });

export type ChannelRow = ReturnType<typeof channelRows>[number];

export type SortKey =
  | 'name'
  | 'posts'
  | 'views'
  | 'reactions'
  | 'comments'
  | 'engagement'
  | 'followers';

// Missing values go last whichever the direction, and so do rates of too few
// views, so that a tiny channel does not top the list
export const sortRows = (
  rows: ChannelRow[],
  key: SortKey,
  dir: 'asc' | 'desc'
) => {
  const rank = (row: ChannelRow) =>
    row[key] === undefined ? 2 : key === 'engagement' && row.lowData ? 1 : 0;
  const sign = dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    if (rank(a) !== rank(b)) {
      return rank(a) - rank(b);
    }
    if (rank(a) === 2) {
      return 0;
    }
    return key === 'name'
      ? sign * a.name.localeCompare(b.name)
      : sign * (Number(a[key]) - Number(b[key]));
  });
};

const DAY = 86400000;

const daysBetween = (from: string, to: string) => {
  const start = Date.parse(`${from}T00:00:00Z`);
  const count = Math.round((Date.parse(`${to}T00:00:00Z`) - start) / DAY) + 1;
  return Array.from({ length: Math.max(0, count) }, (_, i) =>
    new Date(start + i * DAY).toISOString().slice(0, 10)
  );
};

export const chartSeries = (
  from: string,
  to: string,
  postsByDay: Record<string, number>,
  channels: OverviewChannel[],
  results: ChannelResults
) => {
  const days = daysBetween(from, to);

  // Only the channels whose history starts where the line starts: one added
  // later would make a jump that looks like growth
  const since = channels
    .flatMap((channel) => channel.followers.slice(0, 1).map((row) => row.date))
    .sort()[0];
  const followed = channels.filter(
    (channel) =>
      !!since &&
      !!channel.followers.length &&
      Date.parse(channel.followers[0].date) - Date.parse(since) <= DAY
  );
  const followers = days.map((day) => {
    if (!since || day < since) {
      return null;
    }
    return followed.reduce(
      (all, channel) =>
        all +
        (
          [...channel.followers].reverse().find((row) => row.date <= day) ||
          channel.followers[0]
        ).followers,
      0
    );
  });

  const views = days.map((day) => {
    const found = channels.flatMap((channel) => {
      const value = results[channel.id]?.viewsByDay?.[day];
      return value === undefined ? [] : [value];
    });
    return sum(found) ?? null;
  });

  return {
    days,
    posts: days.map((day) => postsByDay[day] || 0),
    followers,
    followerChannels: followed.length,
    followersSince: since,
    views,
  };
};
