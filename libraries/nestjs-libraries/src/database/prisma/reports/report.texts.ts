import type { ChannelStatus, ReportLang, ReportMetric } from './report.types';
import { en } from './report.texts.en';
import { ru } from './report.texts.ru';

export type Trend = 'up' | 'down' | 'same';

export interface ReportTexts {
  title: string;
  allChannels: string;
  made: (date: string) => string;
  period: (from: string, to: string, days: number) => string;
  page: (page: number, pages: number) => string;
  noData: string;
  tiles: {
    followers: string;
    views: string;
    reactions: string;
    comments: string;
    posts: string;
    noPrevious: string;
    noChange: string;
    changeForPeriod: string;
    compared: string;
    ofChannels: (count: number, total: number) => string;
    comparedIn: (count: number) => string;
    changeIn: (count: number) => string;
  };
  sections: {
    summary: string;
    charts: string;
    channels: string;
    posts: string;
    // when no post has numbers, so there is nothing to rank by
    newestPosts: string;
    about: string;
    continued: (title: string) => string;
  };
  chart: {
    posts: string;
    views: string;
    viewsFrom: (channels: string) => string;
    max: (value: string) => string;
  };
  table: {
    channel: string;
    followers: string;
    views: string;
    reactions: string;
    comments: string;
    posts: string;
    note: string;
    empty: string;
  };
  status: Record<Exclude<ChannelStatus, 'ok'>, string>;
  post: {
    open: string;
    noText: string;
    unreadable: string;
    none: string;
    views: string;
    reactions: string;
    comments: string;
  };
  summary: {
    noChannels: string;
    posts: (count: number, previous: number) => string;
    noPosts: (previous: number) => string;
    metric: (
      code: ReportMetric,
      trend: Trend,
      current: string,
      previous: string,
      change: string,
      channels?: number
    ) => string;
    metricNoPrevious: (code: ReportMetric, value: string) => string;
    noStatistics: string;
    followers: (diff: number, amount: string, channels?: number) => string;
    bestChannel: (name: string, views: string, total: string) => string;
    bestPost: (
      date: string,
      channel: string,
      views: string,
      newest?: number
    ) => string;
    missing: (count: number, total: number) => string;
  };
  notes: {
    status: Record<Exclude<ChannelStatus, 'ok'>, string>;
    partial: string;
    publishedOnly: string;
    perChannel: string;
    newest: (loaded: number, total: number) => string;
    notLoaded: string;
    followersSince: (date: string) => string;
    followersLater: (list: string) => string;
    meaning: string;
    utc: string;
  };
}

export const reportTexts = (lang: ReportLang): ReportTexts =>
  lang === 'ru' ? ru : en;
