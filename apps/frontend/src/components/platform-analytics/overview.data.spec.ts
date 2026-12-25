import { describe, expect, it } from 'vitest';
import {
  chartSeries,
  channelRows,
  engagementTile,
  followersTile,
  metricTile,
  OverviewChannel,
  sortRows,
} from './overview.data';

const channel = (id: string, extra: Partial<OverviewChannel> = {}) =>
  ({
    id,
    name: id,
    posts: 0,
    previousPosts: 0,
    followers: [],
    ...extra,
  } as OverviewChannel);

const ok = (totals: object, viewsByDay = {}) =>
  ({ status: 'ok', totals, viewsByDay } as any);

const channels = [channel('a'), channel('b'), channel('c')];

describe('metricTile', () => {
  it('adds up only the channels that report, and says how many', () => {
    const tile = metricTile(
      channels,
      {
        a: ok({ views: { value: 10, previous: 5 } }),
        b: ok({ views: { value: 30 } }),
        c: { status: 'error' },
      },
      'views'
    );
    expect(tile).toEqual({ value: 40, change: 100, reporting: 2, total: 3 });
  });

  it('has no value, not zero, when nobody reports', () => {
    expect(metricTile(channels, { a: ok({}) }, 'views')).toEqual({
      value: undefined,
      change: undefined,
      reporting: 0,
      total: 3,
    });
  });
});

describe('followersTile', () => {
  it('sums the latest counts and compares only channels with history', () => {
    const tile = followersTile([
      channel('a', {
        followers: [
          { date: '2026-03-01', followers: 10 },
          { date: '2026-03-05', followers: 14 },
        ],
      }),
      channel('b', { followers: [{ date: '2026-03-05', followers: 100 }] }),
      channel('c'),
    ]);
    expect(tile).toEqual({ value: 114, change: 4, reporting: 2, total: 3 });
  });
});

describe('engagementTile', () => {
  it('divides the interactions by the views of the same channels', () => {
    const tile = engagementTile(channels, {
      a: ok({ views: { value: 200 }, reactions: { value: 20 } }),
      b: ok({ reactions: { value: 500 } }),
    });
    expect(tile).toMatchObject({ value: 10, reporting: 1, lowData: false });
  });
});

describe('channel table', () => {
  const rows = channelRows(channels, {
    a: ok({ views: { value: 20 }, reactions: { value: 10 } }),
    b: ok({ views: { value: 1000 }, reactions: { value: 10 } }),
  });

  it('leaves what a channel does not report undefined', () => {
    expect(rows[2].views).toBeUndefined();
    expect(rows[2].followers).toBeUndefined();
  });

  it('puts missing values last in both directions', () => {
    expect(sortRows(rows, 'views', 'asc').map((r) => r.id)).toEqual([
      'a',
      'b',
      'c',
    ]);
    expect(sortRows(rows, 'views', 'desc').map((r) => r.id)).toEqual([
      'b',
      'a',
      'c',
    ]);
  });

  it('does not rank a channel with too little data by engagement', () => {
    expect(sortRows(rows, 'engagement', 'desc').map((r) => r.id)).toEqual([
      'b',
      'a',
      'c',
    ]);
  });

  it('does not change the list it sorts', () => {
    sortRows(rows, 'views', 'desc');
    expect(rows.map((r) => r.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('chartSeries', () => {
  it('covers every day, followers from the first stored one', () => {
    const series = chartSeries(
      '2026-03-01',
      '2026-03-04',
      { '2026-03-02': 2 },
      [
        channel('a', {
          followers: [
            { date: '2026-03-02', followers: 10 },
            { date: '2026-03-04', followers: 12 },
          ],
        }),
        // connected later: a jump in the sum would look like growth
        channel('b', {
          followers: [{ date: '2026-03-04', followers: 500 }],
        }),
      ],
      { a: ok({}, { '2026-03-03': 5 }), b: ok({}, { '2026-03-03': 1 }) }
    );
    expect(series.days).toEqual([
      '2026-03-01',
      '2026-03-02',
      '2026-03-03',
      '2026-03-04',
    ]);
    expect(series.posts).toEqual([0, 2, 0, 0]);
    expect(series.followers).toEqual([null, 10, 10, 12]);
    expect(series.followerChannels).toBe(1);
    expect(series.followersSince).toBe('2026-03-02');
    expect(series.views).toEqual([null, null, 6, null]);
  });
});
