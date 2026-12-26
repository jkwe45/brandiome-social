// Invented channels and posts for the tests
import type { ChannelData, PostData } from './report.types';
import type { ReportInput } from './report.data';

export const channel = (extra: Partial<ChannelData> = {}): ChannelData => ({
  id: 'c1',
  name: 'Bakery',
  network: 'Fake',
  posts: 4,
  previousPosts: 2,
  postsByDay: { '2026-03-25': 4 },
  followers: [
    { date: '2026-03-24', followers: 100 },
    { date: '2026-03-31', followers: 110 },
  ],
  status: 'ok',
  totals: {
    views: { value: 500, previous: 400 },
    reactions: { value: 30, previous: 10 },
    comments: { value: 0, previous: 0 },
  },
  viewsByDay: { '2026-03-25': 200, '2026-03-26': 300 },
  ...extra,
});

export const failed = (extra: Partial<ChannelData> = {}) =>
  channel({
    status: 'error',
    totals: {},
    viewsByDay: {},
    followers: [],
    ...extra,
  });

export const post = (extra: Partial<PostData> = {}): PostData => ({
  channel: 'Bakery',
  date: '2026-03-25T10:00:00.000Z',
  content: 'Fresh bread every morning',
  url: 'https://example.test/p/1',
  metrics: { views: 120, reactions: 7, comments: 1 },
  ...extra,
});

export const input = (extra: Partial<ReportInput> = {}): ReportInput => ({
  lang: 'en',
  days: 7,
  agency: 'North Studio',
  from: '2026-03-24',
  to: '2026-03-31',
  generatedAt: new Date('2026-03-31T12:00:00Z'),
  channels: [channel()],
  posts: [post()],
  totalPosts: 1,
  ...extra,
});
