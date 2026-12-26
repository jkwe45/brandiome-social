import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import { ApprovalReviewService } from '@gitroom/nestjs-libraries/database/prisma/approvals/approval.review.service';
import { ApprovalsService } from '@gitroom/nestjs-libraries/database/prisma/approvals/approvals.service';
import {
  Context,
  databaseUrl,
  setup,
} from '@gitroom/nestjs-libraries/database/prisma/approvals/test.approvals.db';
import { CHECK_POLICIES_KEY } from '@gitroom/backend/services/auth/permissions/permissions.ability';
import { ClientAccessService } from '@gitroom/nestjs-libraries/database/prisma/client-access/client.access.service';
import { ApprovalsController } from './approvals.controller';
import { PublicApprovalsController } from './public.approvals.controller';

describe.skipIf(!databaseUrl)('approval routes (Postgres)', () => {
  let ctx: Context;
  let app: INestApplication;
  let url: string;
  let org: Awaited<ReturnType<Context['createOrg']>>;
  let thread: Awaited<ReturnType<Context['addThread']>>;
  let token: string;

  beforeAll(async () => {
    process.env.FRONTEND_URL = 'https://app.example.test';
    process.env.UPLOAD_DIRECTORY = '/uploads';
    process.env.NEXT_PUBLIC_UPLOAD_STATIC_DIRECTORY = 'uploads';
    ctx = setup();
    org = await ctx.createOrg();
    thread = await ctx.addThread(org, ['first', 'second'], {
      image: [{ id: 'm1', path: '/uploads/2026/a.png', secret: 'no' }],
    });

    const module = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot([{ ttl: 1000, limit: 1000 }])],
      controllers: [ApprovalsController, PublicApprovalsController],
      providers: [
        { provide: ApprovalsService, useValue: ctx.team },
        { provide: ApprovalReviewService, useValue: ctx.review },
        // only asked for a limited member
        { provide: ClientAccessService, useValue: {} },
      ],
    }).compile();
    app = module.createNestApplication({ logger: false });
    app.use((req: any, _res: any, next: () => void) => {
      req.org = { id: org.id };
      req.user = { id: 'user1' };
      next();
    });
    app.useGlobalPipes(new ValidationPipe({ transform: true }));
    await app.listen(0);
    url = (await app.getUrl()).replace('[::1]', 'localhost');
  });

  afterAll(async () => {
    await app?.close();
    await ctx?.prisma.$disconnect();
  });

  const send = (path: string, body: unknown, method = 'POST') =>
    fetch(`${url}${path}`, {
      method,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('asks for the plan to make a link', () => {
    expect(
      Reflect.getMetadata(
        CHECK_POLICIES_KEY,
        ApprovalsController.prototype.createLink
      )
    ).toEqual([['create', 'approvals']]);
  });

  it.each([
    { postIds: [] },
    { postIds: Array.from({ length: 51 }, (_, i) => `p${i}`) },
    { postIds: [1] },
    {},
    { postIds: ['a'], name: 'x'.repeat(101) },
  ])('refuses the link request %j', async (body) => {
    expect((await send('/approvals/links', body)).status).toBe(400);
  });

  it('refuses too many ids for badges', async () => {
    const ids = Array.from({ length: 201 }, (_, i) => `p${i}`).join(',');
    expect((await fetch(`${url}/approvals/posts?ids=${ids}`)).status).toBe(400);
  });

  it('serves the team routes', async () => {
    const created = await send('/approvals/links', { postIds: [thread.id] });
    expect(created.status).toBe(201);
    const link = await created.json();
    token = link.url.split('/').pop();

    const [candidate] = await (
      await fetch(`${url}/approvals/candidates`)
    ).json();
    expect(candidate.approval.status).toBe('PENDING');
    expect(candidate.image).toEqual([
      { path: 'https://app.example.test/uploads/2026/a.png' },
    ]);
    const links = await (await fetch(`${url}/approvals/links`)).json();
    expect(links[0].id).toBe(link.id);
    const badges = await (
      await fetch(`${url}/approvals/posts?ids=${thread.id},nope`)
    ).json();
    expect(Object.keys(badges)).toEqual([thread.id]);
  });

  it('shows the client the posts and nothing internal', async () => {
    const response = await fetch(`${url}/public/approvals/${token}`);
    const text = await response.text();
    const page = JSON.parse(text);

    expect(response.status).toBe(200);
    expect(Object.keys(page).sort()).toEqual(['name', 'posts']);
    expect(Object.keys(page.posts[0]).sort()).toEqual([
      'approval',
      'decidable',
      'id',
      'integration',
      'items',
      'overdue',
      'publishDate',
      'state',
      'version',
    ]);
    expect(Object.keys(page.posts[0].integration).sort()).toEqual([
      'name',
      'picture',
      'providerIdentifier',
    ]);
    expect(page.posts[0].items.map((i: any) => Object.keys(i))).toEqual([
      ['id', 'content', 'image'],
      ['id', 'content', 'image'],
    ]);
    for (const hidden of [
      org.id,
      org.channel,
      thread.group,
      'fixture-token',
      'settings',
      'secret',
      'user1',
    ]) {
      expect(text).not.toContain(hidden);
    }
  });

  it.each([
    { decision: 'MAYBE', displayName: 'A', version: 'v' },
    { decision: 'APPROVED', displayName: '   ', version: 'v' },
    { decision: 'APPROVED', displayName: 'x'.repeat(81), version: 'v' },
    { decision: 'APPROVED', displayName: 'A' },
    { decision: 'CHANGES', displayName: 'A', version: 'v' },
    { decision: 'CHANGES', displayName: 'A', comment: '  ', version: 'v' },
    {
      decision: 'CHANGES',
      displayName: 'A',
      comment: 'x'.repeat(3001),
      version: 'v',
    },
  ])('refuses the decision %j', async (body) => {
    const response = await send(
      `/public/approvals/${token}/posts/${thread.id}/decision`,
      body
    );
    expect(response.status).toBe(400);
  });

  it('takes a decision, then cancels and revokes', async () => {
    const [post] = (
      await (await fetch(`${url}/public/approvals/${token}`)).json()
    ).posts;
    const response = await send(
      `/public/approvals/${token}/posts/${thread.id}/decision`,
      { decision: 'APPROVED', displayName: ' Anna ', version: post.version }
    );
    expect(await response.json()).toMatchObject({
      status: 'APPROVED',
      decidedByName: 'Anna',
    });

    const [link] = await (await fetch(`${url}/approvals/links`)).json();
    expect(
      await (await send(`/approvals/posts/${thread.id}`, {}, 'DELETE')).json()
    ).toEqual({ ok: true });
    expect(
      await (await send(`/approvals/links/${link.id}/revoke`, {})).json()
    ).toEqual({ ok: true });
    expect((await fetch(`${url}/public/approvals/${token}`)).status).toBe(404);
    expect((await fetch(`${url}/public/approvals/short`)).status).toBe(404);
  });
});
