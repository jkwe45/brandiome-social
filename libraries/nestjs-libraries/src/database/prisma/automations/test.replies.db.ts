// The real repositories and services over the throwaway database
import { PrismaClient } from '@prisma/client';
import { vi } from 'vitest';
import { AccessRepository } from '@gitroom/nestjs-libraries/database/prisma/access/access.repository';
import { LimitsService } from '@gitroom/nestjs-libraries/database/prisma/access/limits.service';
import { InboxRepository } from '@gitroom/nestjs-libraries/database/prisma/inbox/inbox.repository';
import { InboxService } from '@gitroom/nestjs-libraries/database/prisma/inbox/inbox.service';
import { AutomationRepository } from './automation.repository';
import { AutomationService } from './automation.service';
import { PolledAutomationRepository } from './polled.automation.repository';
import { PolledAutomationService } from './polled.automation.service';
import { PolledReplyService } from './polled.reply.service';

export const databaseUrl = process.env.REPLIES_TEST_DATABASE_URL;

export const setup = async (prisma: PrismaClient) => {
  const model = { model: prisma } as any;
  const run = `replies-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const orgId = run;
  const channelId = `${run}-c`;
  await prisma.organization.create({ data: { id: orgId, name: run } });
  await prisma.accessGrant.create({
    data: { organizationId: orgId, grantedById: 'test', channels: 5 },
  });
  await prisma.integration.create({
    data: {
      id: channelId,
      internalId: channelId,
      organizationId: orgId,
      name: 'Brand',
      providerIdentifier: 'youtube',
      type: 'social',
      token: 'fixture-token',
    },
  });
  await prisma.inboxSync.create({
    data: {
      integrationId: channelId,
      organizationId: orgId,
      lastSuccessAt: new Date(),
    },
  });

  let sent = 0;
  let read: any[] = [];
  const sentId = () => `${run}-sent-${sent}`;
  const provider = {
    name: 'YouTube',
    identifier: 'youtube',
    inboxReplyMaxLength: 1000,
    inboxComments: vi.fn(async () => read),
    inboxReply: vi.fn(async (..._: any[]) => {
      sent++;
      return { commentId: sentId() };
    }),
  };
  const manager = {
    getAllowedSocialsIntegrations: () => ['youtube'],
    getSocialIntegration: (id: string) =>
      id === 'youtube' ? provider : undefined,
    getAllAutomations: (): any[] => [],
    isHiddenProvider: () => false,
  } as any;
  const integrations = {
    getIntegrationById: (org: string, id: string) =>
      prisma.integration.findFirst({ where: { id, organizationId: org } }),
    getGrantedScopes: (): string[] => [],
  } as any;
  const notifications = {
    inAppNotification: vi.fn(async (..._: any[]) => undefined),
    sendEmailsToOrg: vi.fn(async () => undefined),
  };
  const signal = vi.fn(async () => ({}));
  const temporal = {
    client: { getRawClient: () => ({ workflow: { signalWithStart: signal } }) },
  } as any;
  const refresh = { refresh: vi.fn() } as any;

  const automationRepository = new AutomationRepository(
    model,
    model,
    model,
    model,
    model
  );
  const inboxRepository = new InboxRepository(model, model, model, model, model);
  const polledRepository = new PolledAutomationRepository(model, model);
  const limits = new LimitsService(
    new AccessRepository(
      model,
      model,
      model,
      model,
      model,
      model,
      model,
      model,
      model
    ),
    manager,
    notifications as any
  );
  const replies = new PolledReplyService(
    inboxRepository,
    polledRepository,
    manager,
    refresh
  );
  const automations = new AutomationService(
    automationRepository,
    manager,
    integrations,
    notifications as any,
    temporal,
    limits,
    replies,
    polledRepository
  );
  const polled = new PolledAutomationService(inboxRepository, automations);
  const inbox = new InboxService(
    inboxRepository,
    integrations,
    manager,
    refresh,
    temporal,
    {} as any,
    notifications as any,
    polled
  );

  // ids of this run, so tests never meet each other's comments
  const id = (name: string) => (name.startsWith(run) ? name : `${run}-${name}`);
  const comment = (name: string, extra: any = {}) => ({
    commentId: id(name),
    threadId: id(name),
    postId: 'p1',
    authorId: `${run}-alice`,
    authorName: 'alice',
    text: 'what is the price?',
    publishedAt: new Date(Date.now() + 1000),
    isOwn: false,
    canReply: true,
    ...extra,
  });
  const body = (extra: any = {}) => ({
    name: 'Price',
    platform: 'youtube',
    trigger: { match: 'word' as const, keywords: ['price'] },
    reply: ['It is free'],
    dm: [] as string[],
    channels: [channelId],
    ...extra,
  });

  return {
    orgId,
    provider,
    notifications,
    signal,
    services: { automations },
    id,
    sentId,
    comment,
    body,
    automation: (extra: any = {}) =>
      automations.createOrUpdateAutomation(orgId, body(extra)) as Promise<{
        id: string;
      }>,
    post: (releaseId: string, automationId: string) =>
      prisma.post.create({
        data: {
          organizationId: orgId,
          integrationId: channelId,
          content: 'text',
          group: run,
          publishDate: new Date(),
          state: 'PUBLISHED',
          releaseId,
          automationId,
        },
      }),
    sync: async (comments: any[]) => {
      read = comments;
      await inbox.syncChannel(orgId, channelId);
    },
    // what the channel's workflow does
    work: async () => {
      let next: string | undefined;
      while ((next = await automations.nextRun(channelId))) {
        await automations.runAutomation(next);
      }
    },
    forgetSync: () =>
      prisma.inboxSync.delete({ where: { integrationId: channelId } }),
    pastSends: async (count: number) => {
      const automation = await prisma.automation.findFirstOrThrow({
        where: { organizationId: orgId },
      });
      await prisma.automationRun.createMany({
        data: Array.from({ length: count }, (_, i) => ({
          organizationId: orgId,
          automationId: automation.id,
          integrationId: channelId,
          platform: 'youtube',
          accountId: channelId,
          releaseId: `old-${i}`,
          eventId: `${run}-old-${i}`,
          senderId: `old-${i}`,
          text: 'x',
          status: 'SENT' as const,
          replyId: `${run}-r${i}`,
        })),
      });
    },
    items: () =>
      prisma.inboxItem.findMany({ where: { organizationId: orgId } }),
    runs: () =>
      prisma.automationRun.findMany({
        where: {
          organizationId: orgId,
          NOT: { releaseId: { startsWith: 'old-' } },
        },
      }),
  };
};
