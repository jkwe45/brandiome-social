import {
  formatDate,
  formatNumber,
  formatPercent,
  formatSigned,
} from './report.format';
import { ReportTexts, reportTexts, Trend } from './report.texts';
import { channelValue } from './report.totals';
import type {
  ChannelData,
  PostData,
  ReportLang,
  ReportMetric,
  Tiles,
} from './report.types';

export const MAX_TAKEAWAYS = 5;
const MAX_NAME = 40;

export interface SummaryInput {
  lang: ReportLang;
  channels: ChannelData[];
  tiles: Tiles;
  posts: PostData[];
  // published in the period, and how many of them had their numbers asked
  totalPosts: number;
  loadedPosts: number;
}

export const shortName = (name: string) => {
  const letters = Array.from(name);
  return letters.length > MAX_NAME
    ? `${letters.slice(0, MAX_NAME - 1).join('')}…`
    : name;
};

const trendOf = (diff: number): Trend =>
  diff > 0 ? 'up' : diff < 0 ? 'down' : 'same';

// the change in numbers, with a percentage when the base is large enough
const changeText = (lang: ReportLang, current: number, previous: number) =>
  current === previous
    ? ''
    : [
        formatSigned(lang, current - previous),
        formatPercent(lang, current, previous),
      ]
        .filter(Boolean)
        .join(', ');

const metricLine = (
  input: SummaryInput,
  texts: ReportTexts,
  code: ReportMetric
) => {
  const { value, compare, reported } = input.tiles[code];
  if (value === undefined) {
    return undefined;
  }
  if (!compare) {
    return texts.summary.metricNoPrevious(
      code,
      formatNumber(input.lang, value)
    );
  }
  const { current, previous, channels } = compare;
  const partial = channels < reported || channels < input.channels.length;
  return texts.summary.metric(
    code,
    trendOf(current - previous),
    formatNumber(input.lang, current),
    formatNumber(input.lang, previous),
    changeText(input.lang, current, previous),
    partial ? channels : undefined
  );
};

const followersLine = (input: SummaryInput, texts: ReportTexts) => {
  const { change } = input.tiles.followers;
  return change
    ? texts.summary.followers(
        change.diff,
        formatNumber(input.lang, Math.abs(change.diff)),
        change.channels < input.channels.length ? change.channels : undefined
      )
    : undefined;
};

const bestChannelLine = (input: SummaryInput, texts: ReportTexts) => {
  const withViews = input.channels
    .map((channel) => ({ channel, views: channelValue(channel, 'views') }))
    .filter((one) => one.views !== undefined);
  const [best, second] = [...withViews].sort((a, b) => b.views! - a.views!);
  // one channel, or a tie, has no leader
  if (!second || !best.views || best.views === second.views) {
    return undefined;
  }
  return texts.summary.bestChannel(
    shortName(best.channel.name),
    formatNumber(input.lang, best.views),
    formatNumber(input.lang, input.tiles.views.value!)
  );
};

const bestPostLine = (input: SummaryInput, texts: ReportTexts) => {
  const [best] = input.posts
    .filter((post) => !!post.metrics.views)
    .sort((a, b) => b.metrics.views! - a.metrics.views!);
  return best
    ? texts.summary.bestPost(
        formatDate(input.lang, best.date, { day: 'numeric', month: 'long' }),
        shortName(best.channel),
        formatNumber(input.lang, best.metrics.views!),
        input.totalPosts > input.loadedPosts ? input.loadedPosts : undefined
      )
    : undefined;
};

// Sentences made by rules from the numbers. No causes and no advice
export const buildTakeaways = (input: SummaryInput): string[] => {
  const texts = reportTexts(input.lang);
  const { tiles, channels } = input;
  if (!channels.length) {
    return [texts.summary.noChannels];
  }
  const without = channels.filter((channel) => channel.status !== 'ok').length;
  const noStatistics = [tiles.views, tiles.reactions, tiles.comments].every(
    (metric) => metric.value === undefined
  );
  const posts = tiles.posts.value
    ? texts.summary.posts(tiles.posts.value, tiles.posts.previous)
    : texts.summary.noPosts(tiles.posts.previous);
  // the line about no statistics at all already says it
  const missing = without && !noStatistics
    ? texts.summary.missing(without, channels.length)
    : undefined;

  // by importance; what is missing always keeps its place
  const candidates = [
    noStatistics
      ? texts.summary.noStatistics
      : metricLine(input, texts, 'views'),
    followersLine(input, texts),
    bestPostLine(input, texts),
    bestChannelLine(input, texts),
    metricLine(input, texts, 'reactions'),
    metricLine(input, texts, 'comments'),
  ].filter((line): line is string => !!line);
  const room = MAX_TAKEAWAYS - (missing ? 2 : 1);

  return [posts, ...candidates.slice(0, room), ...(missing ? [missing] : [])];
};
