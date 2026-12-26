// The real repositories and services over the throwaway database
import { PrismaClient } from '@prisma/client';
import { vi } from 'vitest';
import { PostsRepository } from '../posts/posts.repository';
import { PostsService } from '../posts/posts.service';
import { ApprovalGateService } from './approval.gate.service';
import { ApprovalReviewService } from './approval.review.service';
import { ApprovalStatusService } from './approval.status.service';
import { ApprovalsRepository } from './approvals.repository';
import { ApprovalsService } from './approvals.service';

export const databaseUrl = process.env.APPROVALS_TEST_DATABASE_URL;

export const HOUR = 60 * 60 * 1000;

export const setup = () => {
  const prisma = new PrismaClient({ datasourceUrl: databaseUrl });
  const model = { model: prisma } as any;
  const repository = new ApprovalsRepository(model, model, model, model, model);
  const postsRepository = new PostsRepository(
    model,
    model,
    model,
    model,
    model,
    model,
    { decryptFields: async (value: unknown): Promise<unknown> => value } as any
  );
  const media = { getMediaById: vi.fn() };
  const none = {} as any;
  const posts = new PostsService(
    postsRepository,
    { getSocialIntegration: () => ({}) } as any,
    none,
    media as any,
    none,
    none,
    none,
    none,
    { canAttach: async () => false } as any,
    { getAutoLinkPreview: async (): Promise<null> => null } as any,
    { assertDateChange: vi.fn(), assertPostQuota: vi.fn() } as any,
    repository
  );
  const startWorkflow = vi
    .spyOn(posts, 'startWorkflow')
    .mockResolvedValue(undefined);
  vi.spyOn(posts, 'validatePosts').mockResolvedValue([
    { valid: true, errors: true, emptyContent: false },
  ] as any);
  vi.spyOn(posts as any, 'assertQuota').mockResolvedValue(undefined);

  const notifications = { inAppNotification: vi.fn(async () => undefined) };
  const status = new ApprovalStatusService(repository);
  const team = new ApprovalsService(repository, status, posts);
  const review = new ApprovalReviewService(
    repository,
    status,
    postsRepository,
    notifications as any
  );
  const gate = new ApprovalGateService(
    repository,
    status,
    notifications as any
  );

  const run = `approvals-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  let count = 0;

  const createOrg = async () => {
    const id = `${run}-${++count}`;
    await prisma.organization.create({ data: { id, name: id } });
    const channel = await prisma.integration.create({
      data: {
        id: `${id}-c`,
        internalId: `${id}-c`,
        organizationId: id,
        name: 'Bakery',
        providerIdentifier: 'x',
        type: 'social',
        token: 'fixture-token',
        profile: 'bakery',
      },
    });
    return { id, channel: channel.id };
  };

  type Org = Awaited<ReturnType<typeof createOrg>>;

  // a thread, the first item is the post, the rest are its comments
  const addThread = async (
    org: Org,
    contents: string[] = ['first', 'second'],
    extra: {
      publishDate?: Date;
      state?: 'QUEUE' | 'DRAFT' | 'PUBLISHED';
      image?: unknown[];
    } = {}
  ) => {
    const group = `${run}-g${++count}`;
    const ids: string[] = [];
    for (const [index, content] of contents.entries()) {
      const { id } = await prisma.post.create({
        data: {
          organizationId: org.id,
          integrationId: org.channel,
          content,
          group,
          delay: 0,
          settings: JSON.stringify({ __type: 'x' }),
          image: JSON.stringify(index ? [] : extra.image || []),
          publishDate: extra.publishDate || new Date(Date.now() + 48 * HOUR),
          state: extra.state || 'QUEUE',
          ...(index ? { parentPostId: ids[index - 1] } : {}),
        },
      });
      ids.push(id);
    }
    return { id: ids[0], ids, group };
  };

  // what the publish workflow loads before the gate
  const snapshot = (org: Org, id: string) =>
    posts.getPostsRecursively(id, true, org.id);

  const share = async (org: Org, postIds: string[]) => {
    const link = await team.createLink(org.id, 'user', {
      name: 'Client',
      postIds,
    });
    return { ...link, token: link.url.split('/').pop()! };
  };

  const decide = async (
    token: string,
    postId: string,
    decision: 'APPROVED' | 'CHANGES' = 'APPROVED',
    comment?: string
  ) => {
    const page = await review.view(token);
    const { version } = page.posts.find((p) => p.id === postId)!;
    return review.decide(token, postId, {
      decision,
      comment,
      displayName: 'Anna',
      version,
    });
  };

  const statusOf = async (org: Org, postId: string) =>
    (await team.badges(org.id, [postId]))[postId]?.status;

  return {
    prisma,
    repository,
    postsRepository,
    posts,
    media,
    notifications,
    startWorkflow,
    status,
    team,
    review,
    gate,
    createOrg,
    addThread,
    snapshot,
    share,
    decide,
    statusOf,
  };
};

export type Context = ReturnType<typeof setup>;
