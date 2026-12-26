// The real repositories and services over the throwaway database, with a fake
// Telegram
import { PrismaClient } from '@prisma/client';
import { vi } from 'vitest';
import { socialIntegrationList } from '../../../integrations/integration.manager';
import { TelegramAlertsClient } from '../../../services/telegram-alerts/telegram.alerts.client';
import { PostsRepository } from '../posts/posts.repository';
import { PostsService } from '../posts/posts.service';
import { AlertDeliveryService } from './alert.delivery.service';
import { AlertsRepository } from './alerts.repository';
import { ChannelHealthRepository } from './channel.health.repository';
import { ChannelHealthService } from './channel.health.service';
import { ChannelWarningService } from './channel.warning.service';
import { FailureReportService } from './failure.report.service';
import { FailureRetryService } from './failure.retry.service';
import { PostFailureReport } from './failure.types';
import { TelegramLinkService } from './telegram.link.service';
import { TelegramUpdatesService } from './telegram.updates.service';

export const databaseUrl = process.env.ALERTS_TEST_DATABASE_URL;

export const HOUR = 60 * 60 * 1000;

export interface Sent {
  method: string;
  body: any;
}

// answers like api.telegram.org, `status` set by a test
export const fakeTelegram = () => {
  const sent: Sent[] = [];
  const state = { status: 200 };
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    const method = url.split('/').pop()!;
    sent.push({ method, body: JSON.parse(String(init.body)) });
    return new Response(
      JSON.stringify({
        ok: state.status === 200,
        result: method === 'getMe' ? { username: 'alerts_bot' } : {},
      }),
      { status: state.status }
    );
  });
  vi.stubGlobal('fetch', fetch);

  return {
    sent,
    state,
    fetch,
    messages: (chatId?: string) =>
      sent.filter(
        (s) =>
          s.method === 'sendMessage' && (!chatId || s.body.chat_id === chatId)
      ),
  };
};

export const setup = () => {
  const prisma = new PrismaClient({ datasourceUrl: databaseUrl });
  const model = { model: prisma } as any;
  const repository = new ChannelHealthRepository(model, model, model);
  const alerts = new AlertsRepository(model, model, model, model);
  const manager = {
    getSocialIntegration: (identifier: string) =>
      socialIntegrationList.find((p) => p.identifier === identifier),
  } as any;
  const postsRepository = new PostsRepository(
    model,
    model,
    model,
    model,
    model,
    model,
    { decryptFields: async (value: unknown): Promise<unknown> => value } as any
  );
  const none = {} as any;
  const posts = new PostsService(
    postsRepository,
    manager,
    none,
    none,
    none,
    none,
    none,
    none,
    none,
    none,
    none,
    none
  );
  const startWorkflow = vi
    .spyOn(posts, 'startWorkflow')
    .mockResolvedValue(undefined);

  const client = new TelegramAlertsClient();
  const delivery = new AlertDeliveryService(alerts, client);
  const reports = new FailureReportService(repository, delivery, manager);
  const retries = new FailureRetryService(repository, posts);
  const health = new ChannelHealthService(repository, manager);
  const warnings = new ChannelWarningService(
    repository,
    alerts,
    delivery,
    manager
  );
  const links = new TelegramLinkService(alerts, client, delivery);
  const updates = new TelegramUpdatesService(
    alerts,
    repository,
    retries,
    delivery,
    client
  );

  const run = `alerts-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  let count = 0;
  const next = () => `${run}-${++count}`;

  const addChannel = async (
    organizationId: string,
    data: Record<string, unknown> = {}
  ) => {
    const id = next();
    await prisma.integration.create({
      data: {
        id,
        internalId: id,
        organizationId,
        name: 'Bakery',
        providerIdentifier: 'x',
        type: 'social',
        token: 'fixture-token',
        refreshToken: 'fixture-refresh',
        ...data,
      },
    });
    return id;
  };

  const addUser = async (organizationId: string, chatId?: string) => {
    const id = next();
    await prisma.user.create({
      data: {
        id,
        email: `${id}@example.com`,
        providerName: 'LOCAL',
        timezone: 0,
        organizations: { create: { organizationId } },
      },
    });
    if (chatId) {
      await alerts.saveLink({
        userId: id,
        chatId,
        username: 'tester',
        language: 'en',
      });
    }
    return id;
  };

  const createOrg = async () => {
    const id = next();
    await prisma.organization.create({ data: { id, name: id } });
    const channel = await addChannel(id);
    // unique over the whole database, like a real chat
    const chatId = `${Math.floor(Math.random() * 1e12)}`;
    const user = await addUser(id, chatId);
    return { id, channel, chatId, user };
  };

  type Org = Awaited<ReturnType<typeof createOrg>>;

  const addPost = async (org: Org, data: Record<string, unknown> = {}) => {
    const { id } = await prisma.post.create({
      data: {
        organizationId: org.id,
        integrationId: org.channel,
        content: '<p>Fresh <b>bread</b> &amp; rolls</p>',
        group: next(),
        delay: 0,
        settings: JSON.stringify({ __type: 'x' }),
        image: '[]',
        publishDate: new Date(Date.now() - 2 * 60 * 1000),
        state: 'ERROR',
        ...data,
      },
    });
    return id;
  };

  // what the workflow reports, waiting for the alert to be sent
  const report = async (
    org: Org,
    postId: string,
    data: Partial<PostFailureReport> = {},
    runKey = next()
  ) => {
    const result = await reports.report(
      {
        organizationId: org.id,
        postId,
        outcome: 'NOT_PUBLISHED',
        reason: 'rejected',
        sent: true,
        ...data,
      },
      runKey
    );
    await result?.sending;
    return prisma.postFailure.findUnique({ where: { runKey } });
  };

  const failed = async (
    org: Org,
    data: Partial<PostFailureReport> = {},
    post: Record<string, unknown> = {}
  ) => {
    const postId = await addPost(org, post);
    const failure = await report(org, postId, data);
    return { postId, failure: failure! };
  };

  const postOf = (id: string) => prisma.post.findUnique({ where: { id } });

  return {
    prisma,
    repository,
    alerts,
    posts,
    startWorkflow,
    client,
    delivery,
    reports,
    retries,
    health,
    warnings,
    links,
    updates,
    createOrg,
    addChannel,
    addUser,
    addPost,
    report,
    failed,
    postOf,
  };
};

export type Context = ReturnType<typeof setup>;
