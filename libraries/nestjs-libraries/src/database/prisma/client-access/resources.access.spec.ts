import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Context, databaseUrl, Org, setup } from './test.access.db';

const status = (code: number) => expect.objectContaining({ status: code });

describe.skipIf(!databaseUrl)('what a request body may point at', () => {
  let context: Context;
  let org: Org;
  let mine: { id: string; path: string };
  let theirs: { id: string; path: string };

  beforeAll(async () => {
    context = setup();
    org = await context.createOrg();
    mine = await context.addMedia(org.id, org.member);
    theirs = await context.addMedia(org.id, org.owner);
  });
  afterAll(() => context.prisma.$disconnect());

  const post = (
    channel: string,
    value: Record<string, unknown> = {},
    extra: Record<string, unknown> = {}
  ) => ({
    integration: { id: channel },
    value: [{ content: '<p>hi</p>', image: [], ...value }],
    settings: {},
    ...extra,
  });
  const check = (...posts: unknown[]) =>
    context.access.assertPostsBody(org.id, org.scope, {
      type: 'draft',
      posts,
    });

  it('accepts a post to a channel of the scope with own files', async () => {
    await expect(
      check(post(org.a, { image: [mine] }))
    ).resolves.toBeUndefined();
  });

  it.each(['b', 'loose'] as const)('refuses channel %s', async (channel) => {
    await expect(check(post(org[channel]))).rejects.toEqual(status(404));
  });

  it('refuses a request with one channel in scope and one not', async () => {
    await expect(check(post(org.a), post(org.b))).rejects.toEqual(status(404));
  });

  it('refuses a post id and a group of another client', async () => {
    await expect(check(post(org.a, { id: org.posts.b }))).rejects.toEqual(
      status(404)
    );

    const group = context.next();
    await context.addPost(org.id, org.a, { group });
    await context.addPost(org.id, org.b, { group });
    await expect(check(post(org.a, {}, { group }))).rejects.toEqual(
      status(404)
    );
  });

  it('refuses a repost plug through another channel', async () => {
    const settings = {
      'plug--x-repost--integrations': [{ id: org.b }],
    };
    await expect(check(post(org.a, {}, { settings }))).rejects.toEqual(
      status(404)
    );
  });

  it('refuses a tag of a post of another client', async () => {
    await expect(
      check(post(org.a, { content: `see (post:${org.posts.b})` }))
    ).rejects.toEqual(status(404));
  });

  it('refuses files of others, by id and by address', async () => {
    await expect(check(post(org.a, { image: [theirs] }))).rejects.toEqual(
      status(404)
    );
    await expect(
      check(post(org.a, { image: [{ path: theirs.path }] }))
    ).rejects.toEqual(status(404));
    await expect(
      check(post(org.a, {}, { settings: { thumbnail: { path: theirs.path } } }))
    ).rejects.toEqual(status(404));
  });

  it('lets an edited post keep the file it already had', async () => {
    const id = await context.addPost(org.id, org.a, {
      image: JSON.stringify([theirs]),
    });
    await expect(
      check(post(org.a, { id, image: [theirs] }))
    ).resolves.toBeUndefined();
  });

  it('refuses a body it cannot read', async () => {
    for (const body of [
      undefined,
      {},
      { posts: 'x' },
      { posts: [{}] },
      { order: 'o', posts: [] },
    ]) {
      await expect(
        context.access.assertPostsBody(org.id, org.scope, body)
      ).rejects.toEqual(status(404));
    }
  });

  it('reconnects a channel of the scope on the same platform only', async () => {
    const reconnect = (provider: string, channel: string) =>
      context.access.assertReconnect(
        org.id,
        org.scope,
        provider,
        `internal-${channel}`
      );
    await expect(reconnect('x', org.a)).resolves.toBeUndefined();
    await expect(reconnect('x', org.b)).rejects.toEqual(status(404));
    await expect(reconnect('mastodon', org.a)).rejects.toEqual(status(404));
  });
});
