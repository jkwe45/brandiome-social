import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = {
  commentThreads: { list: vi.fn() },
  comments: { list: vi.fn(), insert: vi.fn() },
  videos: { list: vi.fn() },
};

vi.mock('googleapis', () => ({
  google: {
    auth: {
      OAuth2: class {
        setCredentials() {}
      },
    },
    youtube: () => api,
  },
}));

import { YoutubeProvider } from './youtube.provider';

const integration = { internalId: 'UC-own', token: 'fixture-token' } as any;

const comment = (id: string, author: string, extra: any = {}) => ({
  id,
  snippet: {
    authorDisplayName: author,
    authorChannelId: { value: author === 'owner' ? 'UC-own' : `UC-${author}` },
    textDisplay: `<b>${id}</b>`,
    publishedAt: '2026-01-01T10:00:00Z',
    ...extra,
  },
});

const thread = (id: string, replies: any[] = [], total = replies.length) => ({
  id,
  snippet: {
    videoId: 'vid1',
    canReply: true,
    totalReplyCount: total,
    topLevelComment: comment(id, 'alice'),
  },
  ...(replies.length ? { replies: { comments: replies } } : {}),
});

const options = (known: string[] = []) => ({
  known: async (ids: string[]) =>
    Object.fromEntries(
      ids.filter((i) => known.includes(i)).map((i) => [i, { threadId: i }])
    ),
  threadSizes: async (): Promise<Record<string, number>> => ({}),
  knownPosts: async (): Promise<Record<string, { title?: string }>> => ({}),
});

const page = (items: any[], nextPageToken?: string) => ({
  data: { items, nextPageToken },
});

describe('YouTube inbox', () => {
  const provider = new YoutubeProvider();

  beforeEach(() => {
    vi.resetAllMocks();
    api.videos.list.mockResolvedValue({
      data: { items: [{ id: 'vid1', snippet: { title: 'My video' } }] },
    });
  });

  it('normalises a thread with the channel reply', async () => {
    const reply = comment('t1.r1', 'owner', {
      parentId: 't1',
      publishedAt: '2026-01-02T10:00:00Z',
      textOriginal: 'Thanks <3',
    });
    api.commentThreads.list.mockResolvedValue(page([thread('t1', [reply])]));

    const [top, own] = await provider.inboxComments(integration, options());

    expect(api.commentThreads.list).toHaveBeenCalledWith(
      expect.objectContaining({
        allThreadsRelatedToChannelId: 'UC-own',
        textFormat: 'plainText',
      })
    );
    expect(top).toMatchObject({
      commentId: 't1',
      threadId: 't1',
      postId: 'vid1',
      postTitle: 'My video',
      postUrl: 'https://www.youtube.com/watch?v=vid1',
      commentUrl: 'https://www.youtube.com/watch?v=vid1&lc=t1',
      authorName: 'alice',
      isOwn: false,
      publishedAt: new Date('2026-01-01T10:00:00Z'),
    });
    expect(own).toMatchObject({
      parentId: 't1',
      isOwn: true,
      text: 'Thanks <3',
      answers: ['t1'],
    });
  });

  it('stops paging at a thread that is already stored', async () => {
    api.commentThreads.list
      .mockResolvedValueOnce(page([thread('new')], 'p2'))
      .mockResolvedValueOnce(page([thread('old')], 'p3'));

    await provider.inboxComments(integration, options(['old']));

    expect(api.commentThreads.list).toHaveBeenCalledTimes(2);
  });

  it('caps the pages of a channel nothing is stored of', async () => {
    let n = 0;
    api.commentThreads.list.mockImplementation(async () =>
      page([thread(`t${n++}`)], 'more')
    );

    await provider.inboxComments(integration, options());

    expect(api.commentThreads.list).toHaveBeenCalledTimes(3);
  });

  it('lists all replies only when some are not stored', async () => {
    api.commentThreads.list.mockResolvedValue(page([thread('t1', [], 7)]));
    api.comments.list.mockResolvedValue({ data: { items: [] } });

    await provider.inboxComments(integration, options());
    await provider.inboxComments(integration, {
      ...options(),
      threadSizes: async () => ({ t1: 8 }),
    });

    expect(api.comments.list).toHaveBeenCalledTimes(1);
  });

  it('replies under the top comment, once', async () => {
    api.comments.insert.mockResolvedValue({ data: { id: 'new-id' } });

    const result = await provider.inboxReply(
      integration,
      { commentId: 't1.r1', threadId: 't1', postId: 'vid1' },
      'Hi'
    );

    expect(result).toEqual({ commentId: 'new-id' });
    expect(api.comments.insert).toHaveBeenCalledWith(
      {
        part: ['snippet'],
        requestBody: { snippet: { parentId: 't1', textOriginal: 'Hi' } },
      },
      { retry: false }
    );
  });

  it.each([
    [{ response: { status: 500 } }, 'uncertain'],
    [new Error('socket hang up'), 'uncertain'],
    [{ response: { status: 400 } }, 'rejected'],
    [{ response: { status: 401 } }, 'auth'],
    [{ response: { status: 403, data: 'quotaExceeded' } }, 'quota'],
  ])('classifies a failed reply %#', async (error, code) => {
    api.comments.insert.mockRejectedValue(error);

    await expect(
      provider.inboxReply(
        integration,
        { commentId: 't1', threadId: 't1', postId: 'vid1' },
        'Hi'
      )
    ).rejects.toMatchObject({ code });
    expect(api.comments.insert).toHaveBeenCalledTimes(1);
  });
});
