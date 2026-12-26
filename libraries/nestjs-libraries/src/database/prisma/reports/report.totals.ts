import type {
  ChannelData,
  FollowerSum,
  MetricSum,
  ReportMetric,
  Tiles,
} from './report.types';

const sum = (values: number[]) => values.reduce((all, one) => all + one, 0);

export interface ChannelFollowers {
  latest?: number;
  since?: string;
  change?: number;
}

export const channelFollowers = (channel: ChannelData): ChannelFollowers => {
  const points = channel.followers;
  if (!points.length) {
    return {};
  }
  const latest = points[points.length - 1].followers;
  return {
    latest,
    since: points[0].date,
    // one count says nothing about a change
    ...(points.length > 1 ? { change: latest - points[0].followers } : {}),
  };
};

export const channelValue = (channel: ChannelData, code: ReportMetric) =>
  channel.status === 'ok' ? channel.totals[code]?.value : undefined;

export const sumMetric = (
  channels: ChannelData[],
  code: ReportMetric
): MetricSum => {
  const reported = channels.filter(
    (channel) => channelValue(channel, code) !== undefined
  );
  // the same set of channels on both sides of a comparison
  const both = reported.filter(
    (channel) => channel.totals[code]!.previous !== undefined
  );
  return {
    ...(reported.length
      ? { value: sum(reported.map((c) => c.totals[code]!.value)) }
      : {}),
    reported: reported.length,
    total: channels.length,
    ...(both.length
      ? {
          compare: {
            current: sum(both.map((c) => c.totals[code]!.value)),
            previous: sum(both.map((c) => c.totals[code]!.previous!)),
            channels: both.length,
          },
        }
      : {}),
  };
};

export const sumFollowers = (channels: ChannelData[]): FollowerSum => {
  const all = channels.map(channelFollowers);
  const known = all.filter((one) => one.latest !== undefined);
  const changed = all.filter((one) => one.change !== undefined);
  return {
    ...(known.length ? { value: sum(known.map((one) => one.latest!)) } : {}),
    reported: known.length,
    total: channels.length,
    ...(changed.length
      ? {
          change: {
            diff: sum(changed.map((one) => one.change!)),
            channels: changed.length,
          },
        }
      : {}),
  };
};

export const buildTiles = (channels: ChannelData[]): Tiles => ({
  followers: sumFollowers(channels),
  views: sumMetric(channels, 'views'),
  reactions: sumMetric(channels, 'reactions'),
  comments: sumMetric(channels, 'comments'),
  posts: {
    value: sum(channels.map((c) => c.posts)),
    previous: sum(channels.map((c) => c.previousPosts)),
  },
});
