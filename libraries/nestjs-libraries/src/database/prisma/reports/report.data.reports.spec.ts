import { describe, expect, it } from 'vitest';
import { formatNumber, formatPercent, formatSigned } from './report.format';
import { buildReport } from './report.data';
import { postsTitle } from './report.pdf.posts';
import type { PostData } from './report.types';
import { MAX_TAKEAWAYS } from './report.summary';
import { channelFollowers, sumFollowers, sumMetric } from './report.totals';
import { channel, failed, input, post } from './test.reports.data';

describe('honest sums', () => {
  it('keeps a missing number missing and a real 0 as 0', () => {
    expect(sumMetric([failed()], 'views')).toEqual({ reported: 0, total: 1 });
    expect(sumMetric([channel()], 'comments').value).toBe(0);
    expect(sumFollowers([failed()])).toEqual({ reported: 0, total: 1 });
  });

  it('marks a sum over a part of the channels', () => {
    expect(sumMetric([channel(), failed()], 'views')).toMatchObject({
      value: 500,
      reported: 1,
      total: 2,
    });
  });

  it('compares only over the channels that have both numbers', () => {
    const noPrevious = channel({ totals: { views: { value: 1000 } } });
    expect(sumMetric([channel(), noPrevious], 'views')).toMatchObject({
      value: 1500,
      compare: { current: 500, previous: 400, channels: 1 },
    });
    expect(sumMetric([noPrevious], 'views').compare).toBeUndefined();
  });

  it('ignores totals of a channel that did not load', () => {
    const stale = channel({ status: 'reconnect' });
    expect(sumMetric([stale], 'views').value).toBeUndefined();
  });

  it('changes followers only over channels with two counts', () => {
    const once = channel({
      followers: [{ date: '2026-03-31', followers: 50 }],
    });
    expect(channelFollowers(once).change).toBeUndefined();
    expect(sumFollowers([channel(), once])).toMatchObject({
      value: 160,
      reported: 2,
      change: { diff: 10, channels: 1 },
    });
    expect(sumFollowers([once]).change).toBeUndefined();
  });
});

describe('numbers', () => {
  it('formats for the language', () => {
    expect(formatNumber('ru', 1234.5).replace(/\s/g, ' ')).toBe('1 234,5');
    expect(formatNumber('en', 1234.5)).toBe('1,234.5');
    expect(formatSigned('en', -3)).toBe('−3');
  });

  it('gives a percentage only from a previous value of 20', () => {
    expect(formatPercent('en', 40, 19)).toBe('');
    expect(formatPercent('en', 25, 20)).toBe('+25%');
    expect(formatPercent('en', 1001, 1000)).toBe('');
  });
});

describe('takeaways', () => {
  it('says what grew and what fell in English', () => {
    const { takeaways } = buildReport(input());
    expect(takeaways[0]).toBe(
      '4 posts published, 2 more than in the previous period (2).'
    );
    expect(takeaways[1]).toBe(
      'Views went up: 500 against 400 in the previous period (+100, +25%).'
    );
    expect(takeaways.join(' ')).toContain('grew by 10');
    expect(takeaways.length).toBeLessThanOrEqual(MAX_TAKEAWAYS);
  });

  it('says it in Russian', () => {
    const { takeaways } = buildReport(input({ lang: 'ru' }));
    expect(takeaways[0]).toBe(
      'За период вышло 4 публикации: на 2 больше, чем за предыдущий (2).'
    );
    expect(takeaways[1]).toBe(
      'Просмотры выросли: 500 против 400 за предыдущий период (+100, +25%).'
    );
  });

  it('gives no percentage for a small base', () => {
    const small = channel({
      totals: { reactions: { value: 3, previous: 8 } },
    });
    const text = buildReport(input({ channels: [small] })).takeaways.join(' ');
    expect(text).toContain('Reactions went down: 3 against 8');
    expect(text).not.toContain('%');
  });

  it('says so when there is nothing to compare with', () => {
    const fresh = channel({ totals: { views: { value: 7 } } });
    expect(
      buildReport(input({ channels: [fresh] })).takeaways.join(' ')
    ).toContain('Views: 7. There is no earlier figure');
  });

  it.each(['en', 'ru'] as const)(
    'names the best channel, the best post and what is missing (%s)',
    (lang) => {
      const big = channel({
        id: 'c2',
        name: 'Cafe',
        totals: { views: { value: 900 } },
      });
      const text = buildReport(
        input({ lang, channels: [channel(), big, failed({ name: 'Off' })] })
      ).takeaways;
      expect(text).toHaveLength(MAX_TAKEAWAYS);
      expect(text.join(' ')).toContain('120');
      expect(text[text.length - 1]).toMatch(
        lang === 'en' ? /1 of 3/ : /1 из 3/
      );
    }
  );

  it('calls posts without numbers the latest, not the best', () => {
    const title = (posts: PostData[]) =>
      postsTitle(buildReport(input({ posts })));
    expect(title([post({ metrics: {} })])).toBe('Latest posts');
    expect(title([post({ metrics: {} }), post()])).toBe('Best posts');
  });

  it.each(['en', 'ru'] as const)(
    'stays truthful when every channel failed (%s)',
    (lang) => {
      const report = buildReport(
        input({ lang, channels: [failed()], posts: [], totalPosts: 0 })
      );
      const text = report.takeaways.join(' ');
      expect(report.tiles.views.value).toBeUndefined();
      expect(text).toMatch(lang === 'en' ? /are not shown/ : /не показаны/);
      // said once
      expect(report.takeaways).toHaveLength(2);
      expect(report.charts.views).toBeUndefined();
      expect(report.notes.join(' ')).toContain('Bakery');
    }
  );

  it('handles channels without posts and an empty organization', () => {
    const quiet = channel({ posts: 0, previousPosts: 3, postsByDay: {} });
    const report = buildReport(
      input({ channels: [quiet], posts: [], totalPosts: 0 })
    );
    expect(report.takeaways[0]).toBe(
      'No posts were published in this period (3 in the previous one).'
    );
    expect(report.charts.posts).toBeUndefined();

    const empty = buildReport(
      input({ channels: [], posts: [], totalPosts: 0 })
    );
    expect(empty.takeaways).toEqual(['There are no channels to report on.']);
    expect(empty.rows).toEqual([]);
  });

  it('says that only the newest posts were looked at', () => {
    const report = buildReport(input({ totalPosts: 80 }));
    expect(report.takeaways.join(' ')).toContain('of the 1 newest posts');
    expect(report.notes.join(' ')).toContain('1 newest of 80 posts');
  });
});

describe('the report', () => {
  it('ranks posts by views, the rest by reactions, five at most', () => {
    const posts = [
      post({ content: 'none', metrics: {} }),
      post({ content: 'liked', metrics: { reactions: 9 } }),
      post({ content: 'zero', metrics: { views: 0 } }),
      post({ content: 'seen', metrics: { views: 10 } }),
      post({ content: 'a', metrics: {} }),
      post({ content: 'b', metrics: {} }),
    ];
    const report = buildReport(input({ posts, totalPosts: 6 }));
    expect(report.posts.map((p) => p.content).slice(0, 3)).toEqual([
      'seen',
      'zero',
      'liked',
    ]);
    expect(report.posts).toHaveLength(5);
  });

  it('draws a day of views only when every channel of the chart has it', () => {
    const own = channel({
      viewsByDay: { '2026-03-25': 5, '2026-03-26': 6, '2026-03-27': 7 },
    });
    const other = channel({
      name: 'Cafe',
      viewsByDay: { '2026-03-26': 1, '2026-03-27': 2 },
    });
    const { views } = buildReport(input({ channels: [own, other] })).charts;
    expect(views!.values.filter((v) => v !== undefined)).toEqual([7, 9]);
    expect(views!.channels).toBeUndefined();
  });

  it('draws 90 days and names the channels of a partial chart', () => {
    const series = { '2026-03-25': 2, '2026-03-26': 0 };
    const report = buildReport(
      input({
        days: 90,
        from: '2025-12-31',
        channels: [
          channel({ viewsByDay: series }),
          channel({ name: 'Mute', viewsByDay: {} }),
        ],
      })
    );
    expect(report.charts.views!.days).toHaveLength(91);
    expect(report.charts.views!.channels).toEqual(['Bakery']);
    expect(report.charts.views!.values.filter((v) => v === 0)).toHaveLength(1);
  });

  it('says from which day followers were counted', () => {
    const late = channel({
      followers: [{ date: '2026-03-28', followers: 1 }],
    });
    expect(buildReport(input({ channels: [late] })).notes.join(' ')).toContain(
      'The counts start on 28 Mar'
    );
    expect(buildReport(input()).notes.join(' ')).not.toContain('counts start');
  });
});

describe('large and long values', () => {
  it('formats the numbers inside sentences', () => {
    const busy = channel({ posts: 12000, previousPosts: 1500 });
    const { takeaways } = buildReport(input({ channels: [busy] }));
    expect(takeaways[0]).toBe(
      '12,000 posts published, 10,500 more than in the previous period (1,500).'
    );
  });

  it('shortens long channel names in the notes', () => {
    const long = failed({ name: 'n'.repeat(500) });
    const { notes } = buildReport(input({ channels: [long] }));
    expect(notes[0].length).toBeLessThan(90);
  });
});
