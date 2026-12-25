import { describe, expect, it } from 'vitest';
import {
  channelTotals,
  engagementRate,
  LOW_DATA_VIEWS,
  postTotals,
  toCsv,
} from './metrics';

describe('engagementRate', () => {
  it('adds reactions, comments, reposts, quotes and saves over views', () => {
    const result = engagementRate({
      views: 200,
      reactions: 10,
      comments: 4,
      reposts: 3,
      quotes: 2,
      saves: 1,
    });
    expect(result).toEqual({ rate: 10, lowData: false });
  });

  it('gives nothing without views', () => {
    expect(engagementRate({ reactions: 5 })).toBeUndefined();
    expect(engagementRate({ views: 0, reactions: 5 })).toBeUndefined();
  });

  it('gives nothing when no interaction is reported, not zero', () => {
    expect(engagementRate({ views: 500 })).toBeUndefined();
    expect(engagementRate({ views: 500, reactions: 0 })?.rate).toBe(0);
  });

  it('marks a small number of views as too little data', () => {
    expect(
      engagementRate({ views: LOW_DATA_VIEWS - 1, reactions: 1 })?.lowData
    ).toBe(true);
    expect(
      engagementRate({ views: LOW_DATA_VIEWS, reactions: 1 })?.lowData
    ).toBe(false);
  });
});

const metric = (label: string, total: string, extra: object = {}) => ({
  label,
  total,
  data: [{ total, date: '2026-01-01' }],
  ...extra,
});

describe('channelTotals', () => {
  it('maps provider names to codes, with the previous period', () => {
    expect(
      channelTotals([
        metric('Views', '100', { previous: { total: '80' } }),
        metric('Likes', '7'),
        metric('Replies', '3'),
        metric('Shares', '2'),
      ])
    ).toEqual({
      views: { value: 100, previous: 80 },
      reactions: { value: 7 },
      comments: { value: 3 },
      reposts: { value: 2 },
    });
  });

  it('prefers comments over replies and reposts over shares', () => {
    const totals = channelTotals([
      metric('Replies', '9'),
      metric('Comments', '4'),
      metric('Shares', '8'),
      metric('Reposts', '1'),
    ]);
    expect(totals.comments).toEqual({ value: 4 });
    expect(totals.reposts).toEqual({ value: 1 });
  });

  it('leaves out levels taken now and metrics without points', () => {
    expect(
      channelTotals([
        metric('Views', '1000', { aggregation: 'latest' }),
        { label: 'Likes', total: '0', data: [] },
      ])
    ).toEqual({});
  });
});

describe('postTotals', () => {
  it('keeps only what the platform returned', () => {
    expect(
      postTotals([
        { label: 'Impressions', total: '50' },
        { label: 'Likes', total: '0' },
        { label: 'Bookmarks', total: '' },
      ])
    ).toEqual({ views: 50, reactions: 0 });
  });
});

describe('toCsv', () => {
  it('quotes cells and doubles quotes', () => {
    expect(toCsv([['a "b"', 'c,d\ne']])).toBe('"a ""b""","c,d\ne"');
  });

  it('defuses formulas at the start of a cell', () => {
    for (const cell of ['=1+1', '+1', '-1', '@x', '\t=1', '\r=1']) {
      expect(toCsv([[cell]])).toBe(`"'${cell}"`);
    }
  });

  it('keeps numbers as numbers and empty for a missing value', () => {
    expect(toCsv([[-5, undefined, 0]])).toBe('"-5","","0"');
  });
});
