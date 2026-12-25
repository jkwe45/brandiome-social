import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThreadsProvider } from './threads.provider';

const integration = {
  internalId: '100',
  token: 'fixture-token',
  profile: 'brand',
} as any;

const reply = (id: string, parent: string, extra: any = {}) => ({
  id,
  text: `text ${id}`,
  timestamp: '2026-01-01T10:00:00+0000',
  username: 'alice',
  replied_to: { id: parent },
  hide_status: 'NOT_HUSHED',
  ...extra,
});

const json = (body: any, status = 200) =>
  new Response(JSON.stringify(body), { status });

const options = (stored: Record<string, { threadId: string }> = {}) => ({
  known: async (ids: string[]) =>
    Object.fromEntries(ids.filter((i) => stored[i]).map((i) => [i, stored[i]])),
  threadSizes: async (): Promise<Record<string, number>> => ({}),
  knownPosts: async (): Promise<Record<string, { title?: string }>> => ({}),
  waitingPosts: async (ids: string[]): Promise<string[]> => [],
});

describe('Threads inbox', () => {
  const provider = new ThreadsProvider();
  const fetchMock = vi.fn();
  const posts = json.bind(null, {
    data: [
      { id: 'p1', text: 'Post one', permalink: 'https://threads.net/p1' },
      { id: 'p2', has_replies: false },
    ],
  });

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('normalises a conversation into threads', async () => {
    fetchMock.mockResolvedValueOnce(posts()).mockResolvedValueOnce(
      json({
        data: [
          reply('r3', 'r2', {
            username: 'brand',
            is_reply_owned_by_me: true,
          }),
          reply('r2', 'r1'),
          reply('r1', 'p1', { permalink: 'https://threads.net/r1' }),
          reply('spam', 'p1', { hide_status: 'HIDDEN' }),
        ],
      })
    );

    const comments = await provider.inboxComments(integration, options());

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(comments.map((c) => [c.commentId, c.threadId, c.isOwn])).toEqual([
      ['r3', 'r1', true],
      ['r2', 'r1', false],
      ['r1', 'r1', false],
    ]);
    expect(comments[0].answers).toEqual(['r2']);
    expect(comments[2]).toMatchObject({
      parentId: undefined,
      postId: 'p1',
      postTitle: 'Post one',
      postUrl: 'https://threads.net/p1',
      commentUrl: 'https://threads.net/r1',
      authorName: 'alice',
    });
  });

  it('stops at a stored reply and takes its thread', async () => {
    fetchMock.mockResolvedValueOnce(posts()).mockResolvedValueOnce(
      json({
        data: [reply('r9', 'r1'), reply('r2', 'r1')],
        paging: { cursors: { after: 'next' } },
      })
    );

    const comments = await provider.inboxComments(
      integration,
      options({ r2: { threadId: 'r1' }, r1: { threadId: 'r1' } })
    );

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(comments[0].threadId).toBe('r1');
  });

  it('reports a missing permission in words', async () => {
    fetchMock
      .mockResolvedValueOnce(posts())
      .mockResolvedValueOnce(
        json(
          { error: { code: 10, message: 'Application does not have it' } },
          400
        )
      );

    await expect(
      provider.inboxComments(integration, options())
    ).rejects.toMatchObject({
      code: 'permission',
      message: expect.stringContaining('threads_read_replies'),
    });
  });

  it('asks for threads_read_replies only when enabled', async () => {
    const without = await provider.generateAuthUrl();
    vi.stubEnv('THREADS_READ_REPLIES', 'true');
    const withIt = await provider.generateAuthUrl();

    expect(without.url).not.toContain('threads_read_replies');
    expect(withIt.url).toContain('threads_read_replies');
  });

  const target = { commentId: 'r1', threadId: 'r1', postId: 'p1' };

  it('creates, waits and publishes a reply', async () => {
    fetchMock
      .mockResolvedValueOnce(json({ id: 'container' }))
      .mockResolvedValueOnce(json({ status: 'FINISHED' }))
      .mockResolvedValueOnce(json({ id: 'published' }));

    expect(await provider.inboxReply(integration, target, 'Hi')).toEqual({
      commentId: 'published',
    });
    expect(fetchMock.mock.calls[0][0]).toContain('reply_to_id=r1');
    expect(fetchMock.mock.calls[2][0]).toContain(
      '/100/threads_publish?creation_id=container'
    );
  });

  it.each([
    ['a 500', () => Promise.resolve(json({}, 500))],
    ['a lost connection', () => Promise.reject(new Error('reset'))],
  ])('does not repeat a publish after %s', async (_name, outcome) => {
    fetchMock
      .mockResolvedValueOnce(json({ id: 'container' }))
      .mockResolvedValueOnce(json({ status: 'FINISHED' }))
      .mockImplementationOnce(outcome);

    await expect(
      provider.inboxReply(integration, target, 'Hi')
    ).rejects.toMatchObject({ code: 'uncertain' });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('is certain nothing was sent when the container fails', async () => {
    fetchMock.mockRejectedValueOnce(new Error('reset'));

    await expect(
      provider.inboxReply(integration, target, 'Hi')
    ).rejects.toMatchObject({ code: 'failed' });
  });

  it('re-reads posts that fell out of the newest ones', async () => {
    const day = 24 * 3600_000;
    const post = (i: number, age: number) => ({
      id: `p${i}`,
      permalink: `https://threads.net/p${i}`,
      timestamp: new Date(Date.now() - age * day).toISOString(),
      has_replies: true,
    });
    const first = Array.from({ length: 30 }, (_, i) => post(i, i / 10));
    const second = [post(30, 20), post(31, 40)];
    fetchMock.mockImplementation(async (input: string) => {
      const url = new URL(input);
      if (!url.pathname.endsWith('/threads')) {
        return json({ data: [] });
      }
      return url.searchParams.get('after')
        ? json({ data: second })
        : json({ data: first, paging: { cursors: { after: 'more' } } });
    });
    const read = () =>
      fetchMock.mock.calls
        .map(([input]) => new URL(input).pathname.split('/'))
        .filter((path) => path.at(-1) === 'conversation')
        .map((path) => path.at(-2));

    await provider.inboxComments(integration, {
      ...options(),
      waitingPosts: async (ids) => ids.filter((id) => id === 'p30'),
    });

    // the 25 newest, the waiting one and the rest of the last 30 days
    expect(read()).toHaveLength(25 + 6);
    expect(read()).toContain('p30');
    // past 30 days
    expect(read()).not.toContain('p31');
  });
});
