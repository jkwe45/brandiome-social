import { describe, expect, it, vi } from 'vitest';
import {
  CHANNELS_AT_ONCE,
  collectReport,
  CollectRequest,
} from './report.collect';
import { contentDisposition } from './report.filename';

const overviewChannel = (id: string) => ({
  id,
  name: `Channel ${id}`,
  identifier: 'fake',
  posts: 1,
  previousPosts: 0,
  postsByDay: {},
  followers: [] as unknown[],
});

const request: CollectRequest = {
  org: { id: 'org' } as any,
  days: 7,
  now: new Date('2026-03-31T00:00:00Z'),
  filter: {},
  network: () => 'Fake',
};

const service = (count: number, extra: object = {}) => ({
  overview: vi.fn(async () => ({
    from: '2026-03-24',
    to: '2026-03-31',
    channels: Array.from({ length: count }, (_, i) => overviewChannel(`${i}`)),
  })),
  newestPosts: vi.fn(async () => ({
    total: 1,
    posts: [
      {
        id: 'p',
        integrationId: '0',
        content: 'x'.repeat(200),
        publishDate: new Date('2026-03-30T00:00:00Z'),
        releaseURL: null as string | null,
      },
    ],
  })),
  channelMetrics: vi.fn(async () => ({
    status: 'ok',
    totals: { views: { value: 1 } },
    viewsByDay: {},
  })),
  postMetrics: vi.fn(async () => ({ p: { views: 3 } })),
  ...extra,
});

describe('collecting', () => {
  it('asks at most five channels at a time', async () => {
    let now = 0;
    let most = 0;
    const analytics = service(12, {
      channelMetrics: vi.fn(async () => {
        most = Math.max(most, ++now);
        await new Promise((resolve) => setTimeout(resolve, 5));
        now--;
        return { status: 'empty' };
      }),
    });
    const data = await collectReport(analytics as any, request);
    expect(most).toBe(CHANNELS_AT_ONCE);
    expect(data.channels).toHaveLength(12);
  });

  it('keeps a failing and a hanging platform in their rows', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const analytics = service(3, {
      channelMetrics: vi.fn(async (_: unknown, id: string) => {
        if (id === '0') {
          throw new Error('down');
        }
        if (id === '1') {
          return new Promise(() => undefined);
        }
        return { status: 'ok', totals: {}, viewsByDay: {} };
      }),
      postMetrics: vi.fn(() => new Promise(() => undefined)),
    });
    const data = await collectReport(analytics as any, request, {
      channels: 30,
      posts: 60,
    });
    expect(data.channels.map((c) => c.status)).toEqual([
      'error',
      'error',
      'ok',
    ]);
    expect(data.postsCutShort).toBe(true);
    expect(data.posts[0].metrics).toEqual({});
  });

  it('carries the numbers of posts and marks a cut text', async () => {
    const data = await collectReport(service(1) as any, request);
    expect(data.posts[0]).toMatchObject({
      channel: 'Channel 0',
      metrics: { views: 3 },
    });
    expect(data.posts[0].content.endsWith('…')).toBe(true);
    expect(data.postsCutShort).toBe(false);
  });
});

describe('the file name', () => {
  it('is ASCII with the real name beside it', () => {
    const header = contentDisposition('Клиника "Улыбка"\r\n(1)', '2026-03-31');
    expect(header).toMatch(/^[\x20-\x7e]+$/);
    expect(header).toContain('filename="report-2026-03-31.pdf"');
    expect(decodeURIComponent(header.split("filename*=UTF-8''")[1])).toBe(
      'Клиника Улыбка (1) 2026-03-31.pdf'
    );
  });
});
