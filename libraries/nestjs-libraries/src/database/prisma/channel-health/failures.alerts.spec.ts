import { ApprovalGateService } from '../approvals/approval.gate.service';
import { ApprovalStatusService } from '../approvals/approval.status.service';
import { ApprovalsRepository } from '../approvals/approvals.repository';
import { ConflictException, NotFoundException } from '@nestjs/common';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { Context, databaseUrl, fakeTelegram, setup } from './test.alerts.db';

process.env.JWT_SECRET = 'test-secret';
process.env.FRONTEND_URL = 'https://app.example.com';

describe.skipIf(!databaseUrl)('failure reports and retry', () => {
  let ctx: Context;
  let telegram: ReturnType<typeof fakeTelegram>;

  beforeAll(() => {
    ctx = setup();
  });

  beforeEach(() => {
    process.env.TELEGRAM_ALERTS_TOKEN = 'alerts-token';
    telegram = fakeTelegram();
    ctx.startWorkflow.mockReset().mockResolvedValue(undefined);
  });

  afterAll(async () => {
    vi.unstubAllGlobals();
    await ctx.prisma.$disconnect();
  });

  const buttons = (chatId: string) =>
    telegram.messages(chatId)[0].body.reply_markup?.inline_keyboard[0];

  it('alerts the linked members once per run, with a retry button', async () => {
    const org = await ctx.createOrg();
    await ctx.addUser(org.id, `${org.chatId}1`);
    await ctx.addUser(org.id);
    const postId = await ctx.addPost(org);
    await ctx.report(org, postId, { error: 'Too long' }, `run-${postId}`);
    await ctx.report(org, postId, { error: 'Too long' }, `run-${postId}`);

    expect(await ctx.prisma.postFailure.count({ where: { postId } })).toBe(1);
    expect(telegram.messages(org.chatId)).toHaveLength(1);
    expect(telegram.messages(`${org.chatId}1`)).toHaveLength(1);
    const { text } = telegram.messages(org.chatId)[0].body;
    expect(text).toContain('Fresh bread &amp; rolls');
    expect(text).toContain('Too long');
    expect(text).toContain(`https://app.example.com/p/${postId}`);
    expect(buttons(org.chatId)[0].callback_data).toMatch(/^retry:/);
  });

  it('escapes what users and platforms wrote', async () => {
    const org = await ctx.createOrg();
    await ctx.failed(
      org,
      { error: '<a href="https://evil.example">x</a> & <' },
      { content: '&lt;i&gt;tag&lt;/i&gt; & <<' }
    );

    const { text, parse_mode } = telegram.messages(org.chatId)[0].body;
    expect(parse_mode).toBe('HTML');
    expect(text).toContain('&lt;i&gt;tag&lt;/i&gt; &amp; &lt;&lt;');
    expect(text).not.toContain('evil.example">');
  });

  it.each([
    ['UNKNOWN', 'unconfirmed'],
    ['PARTIAL', 'comments_failed'],
  ] as const)('offers no retry for %s', async (outcome, reason) => {
    const org = await ctx.createOrg();
    const { failure } = await ctx.failed(org, { outcome, reason });

    expect(buttons(org.chatId)).toBeUndefined();
    await expect(
      ctx.retries.retry(org.id, failure.id, org.user)
    ).rejects.toBeInstanceOf(ConflictException);
    expect(ctx.startWorkflow).not.toHaveBeenCalled();
  });

  it('knows that a saved release id means a part is out', async () => {
    const org = await ctx.createOrg();
    const { failure } = await ctx.failed(org, {}, { releaseId: 'r1' });

    expect(failure.outcome).toBe('PARTIAL');
  });

  it('is unsure about a refusal of a call that publishes several', async () => {
    const org = await ctx.createOrg();
    const channel = await ctx.addChannel(org.id, {
      providerIdentifier: 'reddit',
    });
    const post = {
      integrationId: channel,
      settings: JSON.stringify({ subreddit: [{}, {}] }),
    };

    const sent = await ctx.failed(org, {}, post);
    const notSent = await ctx.failed(
      org,
      { reason: 'disabled', sent: false },
      post
    );

    expect(sent.failure.outcome).toBe('UNKNOWN');
    expect(notSent.failure.outcome).toBe('NOT_PUBLISHED');
  });

  it('keeps the platform message short', async () => {
    const org = await ctx.createOrg();
    const { failure } = await ctx.failed(org, { error: 'a'.repeat(900) });

    expect(failure.detail).toHaveLength(500);
  });

  it('reports nothing for a deleted post', async () => {
    const org = await ctx.createOrg();
    const postId = await ctx.addPost(org, { deletedAt: new Date() });

    expect(await ctx.report(org, postId)).toBeNull();
    expect(telegram.messages()).toHaveLength(0);
  });

  it('works without the bot: the row is stored, nothing is called', async () => {
    delete process.env.TELEGRAM_ALERTS_TOKEN;
    const org = await ctx.createOrg();
    const { failure } = await ctx.failed(org);

    expect(failure).toBeTruthy();
    expect(telegram.fetch).not.toHaveBeenCalled();
  });

  it('does not wait for Telegram', async () => {
    const org = await ctx.createOrg();
    const postId = await ctx.addPost(org);
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => undefined))
    );

    const result = await ctx.reports.report(
      {
        organizationId: org.id,
        postId,
        outcome: 'NOT_PUBLISHED',
        reason: 'rejected',
      },
      `run-${postId}`
    );

    expect(result!.sending).toBeInstanceOf(Promise);
  });

  it('swallows a Telegram timeout', async () => {
    const org = await ctx.createOrg();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) => {
        expect(init.signal).toBeDefined();
        throw new DOMException('timed out', 'TimeoutError');
      })
    );

    await expect(ctx.failed(org)).resolves.toBeTruthy();
  });

  it('removes the link of a chat that blocked the bot', async () => {
    const org = await ctx.createOrg();
    telegram.state.status = 403;
    await ctx.failed(org);

    expect(await ctx.alerts.findLink(org.user)).toBeNull();
  });

  it('puts the post back with its date and starts it', async () => {
    const org = await ctx.createOrg();
    const { postId, failure } = await ctx.failed(org);
    const before = await ctx.postOf(postId);

    await expect(
      ctx.retries.retry(org.id, failure.id, org.user)
    ).resolves.toEqual({ ok: true });

    const after = await ctx.postOf(postId);
    expect(after).toMatchObject({
      state: 'QUEUE',
      publishDate: before!.publishDate,
      content: before!.content,
      settings: before!.settings,
    });
    expect(ctx.startWorkflow).toHaveBeenCalledWith(
      'x',
      postId,
      org.id,
      'QUEUE'
    );
  });

  it('leaves an approved post approved', async () => {
    const model = { model: ctx.prisma } as any;
    const approvals = new ApprovalsRepository(
      model,
      model,
      model,
      model,
      model
    );
    const status = new ApprovalStatusService(approvals);
    const gate = new ApprovalGateService(approvals, status, {} as any);
    const org = await ctx.createOrg();
    const { postId, failure } = await ctx.failed(org);
    const thread = (await status.getThreads(org.id, [postId])).get(postId)!;
    await ctx.prisma.postApproval.create({
      data: {
        organizationId: org.id,
        postId,
        status: 'APPROVED',
        contentHash: thread.hash,
        approvedPublishDate: thread.posts[0].publishDate,
      },
    });

    await ctx.retries.retry(org.id, failure.id, org.user);

    const sending = await ctx.posts.getPostsRecursively(postId, true, org.id);
    await expect(gate.hold(org.id, postId, sending as any)).resolves.toBe(
      false
    );
    expect((await ctx.postOf(postId))!.state).toBe('QUEUE');
  });

  it('does not wait for Temporal', async () => {
    const org = await ctx.createOrg();
    const { failure } = await ctx.failed(org);
    ctx.startWorkflow.mockReturnValue(new Promise(() => undefined));

    await expect(
      ctx.retries.retry(org.id, failure.id, org.user)
    ).resolves.toEqual({ ok: true });
  });

  it('starts one run for two retries at once', async () => {
    const org = await ctx.createOrg();
    const { failure } = await ctx.failed(org);

    const results = await Promise.allSettled([
      ctx.retries.retry(org.id, failure.id, org.user),
      ctx.retries.retry(org.id, failure.id, org.user),
    ]);

    expect(results.map((r) => r.status).sort()).toEqual([
      'fulfilled',
      'rejected',
    ]);
    expect(ctx.startWorkflow).toHaveBeenCalledTimes(1);
  });

  it('refuses a second retry, also when the post failed again', async () => {
    const org = await ctx.createOrg();
    const { postId, failure } = await ctx.failed(org);
    await ctx.retries.retry(org.id, failure.id, org.user);
    await ctx.prisma.post.update({
      where: { id: postId },
      data: { state: 'ERROR' },
    });

    await expect(
      ctx.retries.retry(org.id, failure.id, org.user)
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('refuses an older failure once a newer run failed', async () => {
    const org = await ctx.createOrg();
    const { postId, failure } = await ctx.failed(org);
    await ctx.report(org, postId, {
      outcome: 'UNKNOWN',
      reason: 'unconfirmed',
    });

    await expect(
      ctx.retries.retry(org.id, failure.id, org.user)
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it.each([
    ['published', { state: 'PUBLISHED' }],
    ['queued again', { state: 'QUEUE' }],
    ['released', { releaseId: 'r1' }],
    ['deleted', { deletedAt: new Date() }],
    ['changed later', { updatedAt: new Date(Date.now() + 5 * 60 * 1000) }],
  ])('refuses a post that is %s', async (_name, change) => {
    const org = await ctx.createOrg();
    const { postId, failure } = await ctx.failed(org);
    await ctx.prisma.post.update({
      where: { id: postId },
      data: change as any,
    });

    await expect(
      ctx.retries.retry(org.id, failure.id, org.user)
    ).rejects.toBeInstanceOf(ConflictException);
    expect(ctx.startWorkflow).not.toHaveBeenCalled();
  });

  it('knows nothing of the failures of another organization', async () => {
    const org = await ctx.createOrg();
    const other = await ctx.createOrg();
    const { failure } = await ctx.failed(org);

    await expect(
      ctx.retries.retry(other.id, failure.id, other.user)
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      ctx.retries.retry(org.id, 'missing', org.user)
    ).rejects.toBeInstanceOf(NotFoundException);
    expect((await ctx.health.failures(other.id)).failures).toEqual([]);
  });
});
