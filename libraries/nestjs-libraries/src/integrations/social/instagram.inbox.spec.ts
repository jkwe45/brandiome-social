import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InstagramProvider } from './instagram.provider';
import { InstagramStandaloneProvider } from './instagram.standalone.provider';
import { INBOX_OLDER_CALLS } from './inbox.older';

const facebookLogin = {
  internalId: '100',
  token: 'page-token___user-token',
  profile: 'brand',
} as any;
const instagramLogin = { ...facebookLogin, token: 'ig-token' };

const json = (body: any, status = 200) =>
  new Response(JSON.stringify(body), { status });

const comment = (id: string, extra: any = {}) => ({
  id,
  text: `text ${id}`,
  timestamp: '2026-01-01T10:00:00+0000',
  username: 'alice',
  from: { id: '555', username: 'alice' },
  ...extra,
});

const own = (id: string, extra: any = {}) =>
  comment(id, {
    username: 'brand',
    from: { id: '100', username: 'brand' },
    ...extra,
  });

const options = (stored: Record<string, { threadId: string }> = {}) => ({
  known: async (ids: string[]) =>
    Object.fromEntries(ids.filter((i) => stored[i]).map((i) => [i, stored[i]])),
  threadSizes: async (): Promise<Record<string, number>> => ({}),
  knownPosts: async (): Promise<Record<string, { title?: string }>> => ({}),
  waitingPosts: async (ids: string[]): Promise<string[]> => [],
});

const media = () =>
  json({
    data: [
      {
        id: 'm1',
        caption: 'Post one',
        permalink: 'https://instagram.com/p/m1',
        comments_count: 3,
      },
      { id: 'm2', caption: 'Silent', comments_count: 0 },
    ],
  });

describe('Instagram inbox', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const url = (call: number) => new URL(fetchMock.mock.calls[call][0]);

  it.each([
    [
      'Facebook Login',
      new InstagramProvider(),
      facebookLogin,
      'graph.facebook.com',
      'page-token',
    ],
    [
      'Instagram Login',
      new InstagramStandaloneProvider(),
      instagramLogin,
      'graph.instagram.com',
      'ig-token',
    ],
  ])(
    'reads comments and replies with %s',
    async (_name, provider, integration, host, token) => {
      fetchMock.mockResolvedValueOnce(media()).mockResolvedValueOnce(
        json({
          data: [
            comment('c1', {
              replies: {
                data: [
                  own('r1', { parent_id: 'c1', text: '@bob sure' }),
                  comment('r0', {
                    parent_id: 'c1',
                    username: 'bob',
                    from: { id: '777', username: 'bob' },
                  }),
                ],
              },
            }),
            comment('spam', { hidden: true }),
          ],
        })
      );

      const comments = await provider.inboxComments(integration, options());

      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(url(0).host).toBe(host);
      expect(url(0).pathname).toMatch(/\/100\/media$/);
      expect(url(0).searchParams.get('access_token')).toBe(token);
      expect(url(1).pathname).toMatch(/\/m1\/comments$/);
      expect(comments.map((c) => [c.commentId, c.threadId, c.isOwn])).toEqual([
        ['c1', 'c1', false],
        ['r1', 'c1', true],
        ['r0', 'c1', false],
      ]);
      expect(comments[0]).toMatchObject({
        postId: 'm1',
        postTitle: 'Post one',
        postUrl: 'https://instagram.com/p/m1',
        // Instagram has no page for a comment: its post stands for it
        commentUrl: 'https://instagram.com/p/m1',
        authorName: 'alice',
        parentId: undefined,
      });
      expect(comments[1].answers).toEqual(['c1', 'r0']);
    }
  );

  const provider = new InstagramProvider();

  it('reads further reply pages and stops at the page cap', async () => {
    const next = (after: string) => ({
      cursors: { after },
      next: 'https://graph.facebook.com/next',
    });
    fetchMock
      .mockResolvedValueOnce(media())
      .mockResolvedValueOnce(
        json({
          data: [
            comment('c1', {
              replies: {
                data: [comment('r1', { parent_id: 'c1' })],
                paging: next('a'),
              },
            }),
          ],
          paging: next('p2'),
        })
      )
      .mockResolvedValueOnce(
        json({ data: [comment('r2')], paging: next('b') })
      )
      .mockResolvedValueOnce(
        json({ data: [comment('r3')], paging: next('c') })
      )
      .mockResolvedValueOnce(
        json({ data: [comment('c9')], paging: next('p3') })
      );

    const comments = await provider.inboxComments(facebookLogin, options());

    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(url(2).pathname).toMatch(/\/c1\/replies$/);
    expect(url(2).searchParams.get('after')).toBe('a');
    expect(url(4).searchParams.get('after')).toBe('p2');
    expect(comments.map((c) => c.commentId)).toEqual([
      'c1',
      'r1',
      'r2',
      'r3',
      'c9',
    ]);
    expect(comments[2]).toMatchObject({ threadId: 'c1', parentId: 'c1' });
  });

  it('stops paging at a stored comment', async () => {
    fetchMock.mockResolvedValueOnce(media()).mockResolvedValueOnce(
      json({
        data: [comment('c1')],
        paging: { cursors: { after: 'p2' }, next: 'https://x' },
      })
    );

    await provider.inboxComments(
      facebookLogin,
      options({ c1: { threadId: 'c1' } })
    );

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['auth', 400, { code: 190 }],
    ['permission', 400, { code: 10 }],
    ['permission', 403, { code: 200 }],
    ['quota', 400, { code: 80002 }],
    ['quota', 429, {}],
    ['rejected', 400, { code: 100 }],
    ['failed', 500, {}],
  ])('reports %s for a %s answer', async (code, status, error) => {
    fetchMock.mockResolvedValueOnce(json({ error }, status));

    await expect(
      provider.inboxComments(facebookLogin, options())
    ).rejects.toMatchObject({ code });
  });

  const target = { commentId: 'r0', threadId: 'c1', postId: 'm1' };

  it('replies to the top level comment of the thread', async () => {
    fetchMock.mockResolvedValueOnce(json({ id: 'new' }));

    expect(
      await new InstagramStandaloneProvider().inboxReply(
        instagramLogin,
        target,
        'Hi & bye'
      )
    ).toEqual({ commentId: 'new' });
    expect(url(0).host).toBe('graph.instagram.com');
    expect(url(0).pathname).toMatch(/\/c1\/replies$/);
    expect(url(0).searchParams.get('message')).toBe('Hi & bye');
    expect(fetchMock.mock.calls[0][1].method).toBe('POST');
  });

  it.each([
    ['a 500', () => Promise.resolve(json({}, 500))],
    ['a lost connection', () => Promise.reject(new Error('reset'))],
    ['no id', () => Promise.resolve(json({}))],
  ])('does not repeat a reply after %s', async (_name, outcome) => {
    fetchMock.mockImplementationOnce(outcome);

    await expect(
      provider.inboxReply(facebookLogin, target, 'Hi')
    ).rejects.toMatchObject({ code: 'uncertain' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    [true, 'POST'],
    [false, 'DELETE'],
  ])('likes a comment (%s) with %s', async (liked, method) => {
    fetchMock.mockResolvedValueOnce(json({ success: true }));

    await provider.inboxLike(
      facebookLogin,
      { commentId: 'c1', threadId: 'c1', postId: 'm1' },
      liked
    );

    expect(url(0).host).toBe('graph.facebook.com');
    expect(url(0).pathname).toMatch(/\/100\/likes$/);
    expect(url(0).searchParams.get('comment_id')).toBe('c1');
    expect(url(0).searchParams.get('access_token')).toBe('page-token');
    expect(fetchMock.mock.calls[0][1].method).toBe(method);
  });

  it('names the missing permission of a refused like', async () => {
    fetchMock.mockResolvedValueOnce(json({ error: { code: 200 } }, 400));

    await expect(
      provider.inboxLike(
        facebookLogin,
        { commentId: 'c1', threadId: 'c1', postId: 'm1' },
        true
      )
    ).rejects.toMatchObject({
      code: 'permission',
      message: expect.stringContaining('like'),
    });
  });

  it('is not offered with Instagram Login', () => {
    expect((new InstagramStandaloneProvider() as any).inboxLike).toBeUndefined();
  });

  it('re-reads media that fell out of the newest ones, within a budget', async () => {
    const day = 24 * 3600_000;
    const item = (i: number) => ({
      id: `m${i}`,
      comments_count: 1,
      timestamp: new Date(Date.now() - (i / 10) * day).toISOString(),
    });
    fetchMock.mockImplementation(async (input: string) =>
      new URL(input).pathname.endsWith('/media')
        ? json({ data: Array.from({ length: 60 }, (_, i) => item(i)) })
        : json({ data: [] })
    );

    await provider.inboxComments(facebookLogin, {
      ...options(),
      waitingPosts: async (ids) => ids.filter((id) => id === 'm50'),
    });

    const read = fetchMock.mock.calls
      .map(([input]) => new URL(input).pathname.split('/'))
      .filter((path) => path.at(-1) === 'comments')
      .map((path) => path.at(-2));
    expect(read).toHaveLength(25 + INBOX_OLDER_CALLS);
    expect(read).toContain('m50');
  });
});
