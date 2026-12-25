// One place for what the analytics numbers mean, used by the server and the app

export type MetricCode =
  | 'views'
  | 'reactions'
  | 'comments'
  | 'reposts'
  | 'quotes'
  | 'saves';

export type MetricValues = Partial<Record<MetricCode, number>>;

export type ChannelTotals = Partial<
  Record<MetricCode, { value: number; previous?: number }>
>;

// The names providers use for each metric, the first one found wins
const PROVIDER_NAMES: Record<MetricCode, string[]> = {
  views: ['Views', 'Media views', 'Impressions'],
  reactions: ['Likes', 'Reactions'],
  comments: ['Comments', 'Replies'],
  reposts: ['Reposts', 'Retweets', 'Shares'],
  quotes: ['Quotes'],
  saves: ['Saves', 'Saved', 'Bookmarks'],
};

const CODES = Object.keys(PROVIDER_NAMES) as MetricCode[];

const INTERACTIONS: MetricCode[] = [
  'reactions',
  'comments',
  'reposts',
  'quotes',
  'saves',
];

// Below this many views a rate says nothing: it is not used to rank
export const LOW_DATA_VIEWS = 100;

// (reactions + comments + reposts + quotes + saves) / views * 100
export const engagementRate = (values: MetricValues) => {
  const reported = INTERACTIONS.filter((code) => values[code] !== undefined);
  if (!values.views || !reported.length) {
    return undefined;
  }

  const interactions = reported.reduce((all, code) => all + values[code]!, 0);
  return {
    rate: (interactions / values.views) * 100,
    lowData: values.views < LOW_DATA_VIEWS,
  };
};

const toNumber = (value: unknown) =>
  value === undefined || value === null || value === ''
    ? undefined
    : Number.isFinite(Number(value))
    ? Number(value)
    : undefined;

const byName = <T extends { label: string }>(
  metrics: T[],
  code: MetricCode
): T | undefined => {
  for (const name of PROVIDER_NAMES[code]) {
    const found = metrics.find((metric) => metric.label === name);
    if (found) {
      return found;
    }
  }
  return undefined;
};

interface ChannelMetric {
  label: string;
  total?: string;
  data?: Array<unknown>;
  notDaily?: boolean;
  aggregation?: string;
  previous?: { total: string };
}

// The period totals of a channel. A level taken now (TikTok's lifetime counts,
// a follower total) is not a sum of the period and is left out
export const channelTotals = (metrics: ChannelMetric[]): ChannelTotals => {
  const periodic = metrics.filter(
    (metric) =>
      !metric.notDaily &&
      metric.aggregation !== 'latest' &&
      !!metric.data?.length
  );

  return CODES.reduce<ChannelTotals>((all, code) => {
    const metric = byName(periodic, code);
    const value = toNumber(metric?.total);
    if (value === undefined) {
      return all;
    }
    const previous = toNumber(metric?.previous?.total);
    return {
      ...all,
      [code]: { value, ...(previous === undefined ? {} : { previous }) },
    };
  }, {});
};

export const postTotals = (
  metrics: Array<{ label: string; total?: string }>
): MetricValues =>
  CODES.reduce<MetricValues>((all, code) => {
    const value = toNumber(byName(metrics, code)?.total);
    return value === undefined ? all : { ...all, [code]: value };
  }, {});

// A spreadsheet runs a text cell that starts like a formula
const FORMULA_START = /^[=+\-@\t\r]/;

export const toCsv = (rows: Array<Array<string | number | undefined>>) =>
  rows
    .map((row) =>
      row
        .map((cell) => {
          const text =
            typeof cell === 'string' && FORMULA_START.test(cell)
              ? `'${cell}`
              : String(cell ?? '');
          return `"${text.replace(/"/g, '""')}"`;
        })
        .join(',')
    )
    .join('\r\n');
