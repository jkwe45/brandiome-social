import type { ReportTexts, Trend } from './report.texts';
import type { ReportMetric } from './report.types';
import { formatNumber, plural } from './report.format';

const channels = (n: number) =>
  plural('en', n, { one: 'channel', other: 'channels' });
const posts = (n: number) => plural('en', n, { one: 'post', other: 'posts' });
const METRIC: Record<ReportMetric, string> = {
  views: 'Views',
  reactions: 'Reactions',
  comments: 'Comments',
};
const TREND: Record<Trend, string> = {
  up: 'went up',
  down: 'went down',
  same: 'did not change',
};

export const en: ReportTexts = {
  title: 'Social media report',
  allChannels: 'All channels',
  made: (date) => `Made on ${date}`,
  period: (from, to, days) => `${from} – ${to} (${days} days)`,
  page: (page, pages) => `Page ${page} of ${pages}`,
  noData: 'no data',
  tiles: {
    followers: 'Followers',
    views: 'Views',
    reactions: 'Reactions',
    comments: 'Comments',
    posts: 'Posts published',
    noPrevious: 'nothing to compare with',
    noChange: 'no change',
    changeForPeriod: 'over the period',
    compared:
      'Changes are against the previous period of the same length; for followers, within the period.',
    ofChannels: (count, total) => `${count} of ${total} ${channels(total)}`,
    comparedIn: (count) => `compared in ${count} ${channels(count)}`,
    changeIn: (count) => `change in ${count} ${channels(count)}`,
  },
  sections: {
    summary: 'In short',
    charts: 'Day by day',
    channels: 'By channel',
    posts: 'Best posts',
    newestPosts: 'Latest posts',
    about: 'About the numbers',
    continued: (title) => `${title} (continued)`,
  },
  chart: {
    posts: 'Posts per day',
    views: 'Views per day',
    max: (value) => `highest: ${value}`,
    viewsFrom: (names) => `Daily views only from: ${names}`,
  },
  table: {
    channel: 'Channel',
    followers: 'Followers',
    views: 'Views',
    reactions: 'Reactions',
    comments: 'Comments',
    posts: 'Posts',
    note: 'Note',
    empty: 'No channels are connected.',
  },
  status: {
    disabled: 'turned off',
    reconnect: 'needs reconnecting',
    unsupported: 'no statistics',
    range: 'period not available',
    error: 'failed to load',
    empty: 'nothing returned',
  },
  post: {
    open: 'Open the post',
    noText: 'Post without text',
    unreadable: 'The text cannot be shown in this report',
    none: 'no data on views and reactions',
    views: 'Views',
    reactions: 'Reactions',
    comments: 'Comments',
  },
  summary: {
    noChannels: 'There are no channels to report on.',
    posts: (count, previous) => {
      const diff = count - previous;
      const tail = diff
        ? `${formatNumber('en', Math.abs(diff))} ${
            diff > 0 ? 'more' : 'fewer'
          } than`
        : 'the same number as';
      return `${formatNumber('en', count)} ${posts(
        count
      )} published, ${tail} in the previous period (${formatNumber(
        'en',
        previous
      )}).`;
    },
    noPosts: (previous) =>
      `No posts were published in this period (${formatNumber(
        'en',
        previous
      )} in the previous one).`,
    metric: (code, trend, current, previous, change, count) =>
      `${METRIC[code]} ${
        TREND[trend]
      }: ${current} against ${previous} in the previous period${
        change ? ` (${change})` : ''
      }${
        count
          ? `, counted in ${count} ${channels(
              count
            )} with data for both periods`
          : ''
      }.`,
    metricNoPrevious: (code, value) =>
      `${METRIC[code]}: ${value}. There is no earlier figure to compare with.`,
    noStatistics:
      'No platform statistics were received, so views, reactions and comments are not shown; see “About the numbers”.',
    followers: (diff, amount, count) => {
      const head = diff
        ? `The number of followers ${diff > 0 ? 'grew' : 'fell'} by ${amount}`
        : 'The number of followers did not change';
      return `${head}${
        count ? ` (counted in ${count} ${channels(count)})` : ''
      }.`;
    },
    bestChannel: (name, views, total) =>
      `Most views came from “${name}”: ${views} of ${total}.`,
    bestPost: (date, channel, views, newest) =>
      `The most viewed ${
        newest ? `of the ${newest} newest posts` : 'post'
      } was published on ${date} in “${channel}”: ${views} views.`,
    missing: (count, total) =>
      `No statistics from ${count} of ${total} ${channels(
        total
      )}; see “About the numbers”.`,
  },
  notes: {
    status: {
      disabled: 'The channel is turned off',
      reconnect: 'The channel needs to be reconnected',
      unsupported: 'The platform gives no statistics',
      range: 'The platform does not provide this period',
      error: 'The statistics failed to load',
      empty: 'The platform returned nothing',
    },
    partial:
      'Totals include only the channels that reported the figure; where this is not all of them, it is stated.',
    publishedOnly:
      'The post count and the list of posts include only posts published through the publishing service; posts made directly in a social network are not included.',
    perChannel:
      'Views, reactions and comments by channel are the figures each platform reports.',
    newest: (loaded, total) =>
      `Figures for individual posts were loaded for the ${loaded} newest of ${total} posts.`,
    notLoaded: 'Figures for some individual posts could not be loaded in time.',
    followersSince: (date) =>
      `Followers are counted once a day. The counts start on ${date}, so the change is measured from that day.`,
    followersLater: (list) =>
      `Followers are counted once a day. For some channels the counts start later than the period, and the change is measured from then: ${list}.`,
    meaning:
      '“Views” is how many times content was seen, not how many people saw it; platforms count views in their own ways.',
    utc: 'Days are counted in UTC time.',
  },
};
