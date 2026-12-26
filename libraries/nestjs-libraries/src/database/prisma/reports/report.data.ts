import { formatDay } from './report.format';
import { buildTakeaways, shortName } from './report.summary';
import { reportTexts } from './report.texts';
import { buildTiles, channelFollowers, channelValue } from './report.totals';
import type {
  ChannelData,
  ChannelRow,
  PostData,
  ReportDays,
  ReportLang,
  ReportModel,
  Series,
} from './report.types';

export const BEST_POSTS = 5;

export interface ReportInput {
  lang: ReportLang;
  days: ReportDays;
  agency: string;
  logo?: Buffer;
  // a client or channel name, none for all channels
  subject?: string;
  from: string;
  to: string;
  generatedAt: Date;
  channels: ChannelData[];
  // the newest posts, the ones whose numbers were asked
  posts: PostData[];
  totalPosts: number;
  // the numbers of some posts did not arrive in time
  postsCutShort?: boolean;
}

const daysBetween = (from: string, to: string) => {
  const end = Date.parse(`${to}T00:00:00Z`);
  const days: string[] = [];
  for (
    let day = Date.parse(`${from}T00:00:00Z`);
    day <= end;
    day += 24 * 60 * 60 * 1000
  ) {
    days.push(new Date(day).toISOString().slice(0, 10));
  }
  return days;
};

const byDay = (values: Record<string, number>) =>
  Object.fromEntries(
    Object.entries(values)
      .filter(([, value]) => Number.isFinite(value))
      .map(([day, value]) => [day.slice(0, 10), value])
  );

const postsSeries = (
  channels: ChannelData[],
  days: string[]
): Series | undefined =>
  channels.some((channel) => channel.posts)
    ? {
        days,
        values: days.map((day) =>
          channels.reduce((all, c) => all + (c.postsByDay[day] || 0), 0)
        ),
      }
    : undefined;

// a day is drawn only when every channel of the chart has a number for it:
// a sum over some of them would look like a fall
const viewsSeries = (
  channels: ChannelData[],
  days: string[]
): Series | undefined => {
  const withSeries = channels
    .filter((channel) => channel.status === 'ok')
    .map((channel) => ({
      name: channel.name,
      values: byDay(channel.viewsByDay),
    }))
    .filter((one) => days.some((day) => one.values[day] !== undefined));
  const values = days.map((day) =>
    withSeries.length &&
    withSeries.every((one) => one.values[day] !== undefined)
      ? withSeries.reduce((all, one) => all + one.values[day], 0)
      : undefined
  );
  if (values.filter((value) => value !== undefined).length < 2) {
    return undefined;
  }
  return {
    days,
    values,
    ...(withSeries.length < channels.length
      ? { channels: withSeries.map((one) => one.name) }
      : {}),
  };
};

const toRow = (channel: ChannelData): ChannelRow => {
  const followers = channelFollowers(channel);
  return {
    name: channel.name,
    network: channel.network,
    status: channel.status,
    posts: channel.posts,
    followers: followers.latest,
    followersChange: followers.change,
    views: channelValue(channel, 'views'),
    reactions: channelValue(channel, 'reactions'),
    comments: channelValue(channel, 'comments'),
  };
};

// posts with views first, the others after them by reactions, newer first
const rank = (a: PostData, b: PostData) =>
  (b.metrics.views ?? -1) - (a.metrics.views ?? -1) ||
  (b.metrics.reactions ?? -1) - (a.metrics.reactions ?? -1) ||
  b.date.localeCompare(a.date);

const followerNote = (input: ReportInput) => {
  const texts = reportTexts(input.lang);
  const starts = input.channels
    .map((channel) => ({ name: channel.name, ...channelFollowers(channel) }))
    .filter((one) => one.since !== undefined);
  const late = starts.filter((one) => one.since! > input.from);
  if (!late.length) {
    return undefined;
  }
  const same = late.every((one) => one.since === late[0].since);
  return same && late.length === starts.length
    ? texts.notes.followersSince(formatDay(input.lang, late[0].since!))
    : texts.notes.followersLater(
        late
          .map(
            (one) =>
              `${shortName(one.name)} (${formatDay(input.lang, one.since!)})`
          )
          .join(', ')
      );
};

// forty channels with long names still make a readable note
const shortNames = (channels: { name: string }[]) =>
  channels.map(({ name }) => shortName(name)).join(', ');

const statusNotes = (input: ReportInput) => {
  const { notes } = reportTexts(input.lang);
  return (Object.keys(notes.status) as (keyof typeof notes.status)[]).flatMap(
    (status) => {
      const found = input.channels.filter(
        (channel) => channel.status === status
      );
      return found.length
        ? [`${notes.status[status]}: ${shortNames(found)}.`]
        : [];
    }
  );
};

const buildNotes = (input: ReportInput): string[] => {
  const { notes } = reportTexts(input.lang);
  return [
    ...statusNotes(input),
    notes.partial,
    notes.publishedOnly,
    notes.perChannel,
    input.totalPosts > input.posts.length
      ? notes.newest(input.posts.length, input.totalPosts)
      : undefined,
    input.postsCutShort ? notes.notLoaded : undefined,
    followerNote(input),
    notes.meaning,
    notes.utc,
  ].filter((note): note is string => !!note);
};

export const buildReport = (input: ReportInput): ReportModel => {
  const { channels, lang } = input;
  const tiles = buildTiles(channels);
  const days = daysBetween(input.from, input.to);
  return {
    lang,
    agency: input.agency,
    logo: input.logo,
    subject: input.subject ?? reportTexts(lang).allChannels,
    days: input.days,
    from: input.from,
    to: input.to,
    generatedAt: input.generatedAt,
    tiles,
    takeaways: buildTakeaways({
      lang,
      channels,
      tiles,
      posts: input.posts,
      totalPosts: input.totalPosts,
      loadedPosts: input.posts.length,
    }),
    charts: {
      posts: postsSeries(channels, days),
      views: viewsSeries(channels, days),
    },
    rows: channels.map(toRow),
    posts: [...input.posts].sort(rank).slice(0, BEST_POSTS),
    notes: buildNotes(input),
  };
};
