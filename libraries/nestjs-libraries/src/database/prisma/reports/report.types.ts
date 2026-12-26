import type {
  ChannelTotals,
  MetricCode,
  MetricValues,
} from '@gitroom/helpers/analytics/metrics';

export type ReportLang = 'ru' | 'en';
export type ReportDays = 7 | 30 | 90;

export type ChannelStatus =
  | 'ok'
  | 'disabled'
  | 'reconnect'
  | 'unsupported'
  | 'range'
  | 'error'
  | 'empty';

export type ReportMetric = Extract<
  MetricCode,
  'views' | 'reactions' | 'comments'
>;

export const REPORT_METRICS: ReportMetric[] = [
  'views',
  'reactions',
  'comments',
];

// One channel as collected, before anything is summed
export interface ChannelData {
  id: string;
  name: string;
  network: string;
  posts: number;
  previousPosts: number;
  postsByDay: Record<string, number>;
  followers: { date: string; followers: number }[];
  status: ChannelStatus;
  totals: ChannelTotals;
  viewsByDay: Record<string, number>;
}

export interface PostData {
  channel: string;
  date: string;
  content: string;
  url?: string;
  metrics: MetricValues;
}

export interface Comparison {
  current: number;
  previous: number;
  // how many channels both numbers were summed over
  channels: number;
}

export interface MetricSum {
  // missing when no channel reported it, never 0 for that
  value?: number;
  reported: number;
  total: number;
  compare?: Comparison;
}

export interface FollowerSum {
  value?: number;
  reported: number;
  total: number;
  change?: { diff: number; channels: number };
}

export interface Tiles {
  followers: FollowerSum;
  views: MetricSum;
  reactions: MetricSum;
  comments: MetricSum;
  posts: { value: number; previous: number };
}

export interface Series {
  days: string[];
  // a day without data is undefined, not 0
  values: (number | undefined)[];
  // set when the series does not cover all the channels of the report
  channels?: string[];
}

export interface ChannelRow {
  name: string;
  network: string;
  status: ChannelStatus;
  posts: number;
  followers?: number;
  followersChange?: number;
  views?: number;
  reactions?: number;
  comments?: number;
}

// Everything the renderer draws, plain data
export interface ReportModel {
  lang: ReportLang;
  agency: string;
  logo?: Buffer;
  subject: string;
  days: ReportDays;
  from: string;
  to: string;
  generatedAt: Date;
  tiles: Tiles;
  takeaways: string[];
  charts: { posts?: Series; views?: Series };
  rows: ChannelRow[];
  posts: PostData[];
  notes: string[];
}
