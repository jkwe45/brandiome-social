import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Context, databaseUrl, HOUR, setup } from './test.approvals.db';

describe.skipIf(!databaseUrl)('edits and approvals (Postgres)', () => {
  let ctx: Context;

  beforeAll(() => {
    ctx = setup();
  });

  beforeEach(() => {
    process.env.FRONTEND_URL = 'https://app.example.test';
    process.env.UPLOAD_DIRECTORY = '/uploads';
    ctx.media.getMediaById.mockReset();
  });

  afterAll(async () => {
    await ctx?.prisma.$disconnect();
  });

  const image = { id: 'm1', path: 'https://cdn.example.test/d/a.png' };

  const approved = async (contents = ['first', 'second']) => {
    const org = await ctx.createOrg();
    const thread = await ctx.addThread(org, contents, { image: [image] });
    const link = await ctx.share(org, [thread.id]);
    await ctx.decide(link.token, thread.id);
    expect(await ctx.statusOf(org, thread.id)).toBe('APPROVED');
    return { org, thread, link };
  };

  // what the editor sends for the thread
  const body = async (
    { org, thread }: Awaited<ReturnType<typeof approved>>,
    change: (value: any[]) => any[] = (value) => value
  ) => {
    const rows = (await ctx.snapshot(org, thread.id)) as any[];
    return {
      type: 'update' as const,
      shortLink: false,
      date: rows[0].publishDate.toISOString(),
      tags: [] as any[],
      posts: [
        {
          integration: { id: org.channel },
          group: thread.group,
          settings: { __type: 'x' },
          value: change(
            rows.map((row) => ({
              id: row.id,
              content: row.content,
              delay: row.delay,
              image: JSON.parse(row.image),
            }))
          ),
        },
      ],
    } as any;
  };

  const save = async (
    post: Awaited<ReturnType<typeof approved>>,
    change?: (value: any[]) => any[]
  ) =>
    ctx.posts.createPost(post.org.id, await body(post, change), 'WEB' as any);

  it('keeps the approval when saved without a change', async () => {
    const post = await approved();
    await save(post);

    expect(await ctx.statusOf(post.org, post.thread.id)).toBe('APPROVED');
  });

  it.each<[string, (value: any[]) => any[]]>([
    ['text', ([a, b]) => [{ ...a, content: 'new' }, b]],
    ['media', ([a, b]) => [{ ...a, image: [] }, b]],
    ['comment text', ([a, b]) => [a, { ...b, content: 'new' }]],
    ['comment delay', ([a, b]) => [a, { ...b, delay: 3 }]],
    ['added comment', ([a, b]) => [a, b, { content: 'third', image: [] }]],
    ['removed comment', ([a]) => [a]],
  ])('resets it on a changed %s saved from the editor', async (_n, change) => {
    const post = await approved();
    await save(post, change);

    expect(await ctx.statusOf(post.org, post.thread.id)).toBe('OUTDATED');
  });

  it('resets it on changed settings', async () => {
    const post = await approved();
    await ctx.posts.updatePostSettings(
      post.org.id,
      post.thread.id,
      { who_can_reply_post: 'following' },
      'WEB' as any
    );

    expect(await ctx.statusOf(post.org, post.thread.id)).toBe('OUTDATED');
  });

  it('resets it when moved in the calendar', async () => {
    const post = await approved();
    await ctx.posts.changeDate(
      post.org.id,
      post.thread.id,
      new Date(Date.now() + 96 * HOUR).toISOString()
    );

    expect(await ctx.statusOf(post.org, post.thread.id)).toBe('OUTDATED');
  });

  it.each<[string, (value: any[]) => any[]]>([
    ['removed', ([, b]) => [b]],
    ['moved down', ([a, b]) => [b, a]],
    ['replaced by a new one', ([, b]) => [{ content: 'x', image: [] }, b]],
  ])(
    'keeps the requirement when the first post is %s',
    async (_name, change) => {
      const post = await approved();
      const [saved] = await save(post, change);

      expect(saved.postId).not.toBe(post.thread.id);
      expect(await ctx.statusOf(post.org, saved.postId)).toBe('OUTDATED');
      expect(await ctx.statusOf(post.org, post.thread.id)).toBeUndefined();
      const page = await ctx.review.view(post.link.token);
      expect(page.posts.map((p) => p.id)).toEqual([saved.postId]);
      expect(
        await ctx.gate.hold(
          post.org.id,
          saved.postId,
          (await ctx.snapshot(post.org, saved.postId)) as any
        )
      ).toBe(true);
    }
  );

  it('keeps it when the worker converts a picture on the way out', async () => {
    const post = await approved();
    const row = await ctx.prisma.post.findUnique({
      where: { id: post.thread.id },
    });
    // the normalizer replaced the uploaded file
    ctx.media.getMediaById.mockResolvedValue({
      id: 'm1',
      name: 'a.jpg',
      status: 'ready',
      path: 'https://cdn.example.test/d/a.jpg',
    });
    await ctx.posts.updateMedia(row!.id, JSON.parse(row!.image!), false);

    const stored = await ctx.prisma.post.findUnique({ where: { id: row!.id } });
    expect(stored!.image).toContain('/d/a.jpg');
    expect(await ctx.statusOf(post.org, post.thread.id)).toBe('APPROVED');
  });

  it('resets it when another file is put under the same media id', async () => {
    const post = await approved();
    ctx.media.getMediaById.mockResolvedValue({
      id: 'm1',
      name: 'other.png',
      status: 'ready',
      path: 'https://cdn.example.test/d/other.png',
    });
    await ctx.posts.updateMedia(post.thread.id, [image], false);

    expect(await ctx.statusOf(post.org, post.thread.id)).toBe('OUTDATED');
  });

  it('remembers what a converted file was made from', async () => {
    const post = await approved();
    await ctx.repository.saveMediaAlias(
      `https://cdn.example.test/${post.org.id}.jpg`,
      image.path
    );
    await ctx.repository.saveMediaAlias(
      `https://cdn.example.test/${post.org.id}-2.jpg`,
      `https://cdn.example.test/${post.org.id}.jpg`
    );
    await ctx.prisma.post.update({
      where: { id: post.thread.id },
      data: {
        image: JSON.stringify([
          { ...image, path: `https://cdn.example.test/${post.org.id}-2.jpg` },
        ]),
      },
    });

    expect(await ctx.statusOf(post.org, post.thread.id)).toBe('APPROVED');
  });
});
