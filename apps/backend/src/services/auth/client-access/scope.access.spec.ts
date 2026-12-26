// Every scoped route, over HTTP: the scope read for the request reaches the
// service, and an unlimited member sends none
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AnalyticsController } from '@gitroom/backend/api/routes/analytics.controller';
import { ApprovalsController } from '@gitroom/backend/api/routes/approvals.controller';
import { ChannelHealthController } from '@gitroom/backend/api/routes/channel-health.controller';
import { InboxController } from '@gitroom/backend/api/routes/inbox.controller';
import { IntegrationsController } from '@gitroom/backend/api/routes/integrations.controller';
import { MediaController } from '@gitroom/backend/api/routes/media.controller';
import { NotificationsController } from '@gitroom/backend/api/routes/notifications.controller';
import { PostsController } from '@gitroom/backend/api/routes/posts.controller';
import { ReportsController } from '@gitroom/backend/api/routes/reports.controller';
import { PermissionsService } from '@gitroom/backend/services/auth/permissions/permissions.service';
import { ClientAccessService } from '@gitroom/nestjs-libraries/database/prisma/client-access/client.access.service';
import { ThrottlerRealIpGuard } from '@gitroom/nestjs-libraries/throttler/throttler.provider';
import { ClientAccessGuard } from './client.access.guard';
import { classifiedRoutes, findRule } from './access.routes';

const scope = { userId: 'member', customerIds: ['client-a'] };
const range = 'startDate=2026-01-01T00:00:00Z&endDate=2026-02-01T00:00:00Z';

// path, the controller handler, and what the service must be given
const routes: [string, string, unknown][] = [
  ['/analytics/overview?date=7', 'AnalyticsController.getOverview', scope],
  ['/analytics/posts?date=7', 'AnalyticsController.getPosts', scope],
  [
    '/analytics/posts/export?date=7',
    'AnalyticsController.getPostsExport',
    scope,
  ],
  ['/integrations/customers', 'IntegrationsController.getCustomers', scope],
  ['/integrations/list', 'IntegrationsController.getIntegrationList', scope],
  [`/posts?${range}`, 'PostsController.getPosts', scope],
  ['/posts/find-slot', 'PostsController.findSlot', scope],
  ['/posts/list', 'PostsController.getPostsList', scope],
  ['/posts/search?keywords=news', 'PostsController.searchPosts', scope],
  ['/posts/old?date=2026-01-01', 'PostsController.oldPosts', scope],
  ['/media?page=1', 'MediaController.getMedia', scope.userId],
  ['/notifications', 'NotificationsController.mainPageList', true],
  ['/notifications/list', 'NotificationsController.notifications', true],
  ['/inbox/posts', 'InboxController.posts', scope],
  ['/inbox/channels', 'InboxController.channels', scope],
  ['/approvals/candidates', 'ApprovalsController.candidates', scope],
  ['/approvals/links', 'ApprovalsController.links', ['link-a']],
  ['/channel-health', 'ChannelHealthController.channels', scope],
  ['/channel-health/failures', 'ChannelHealthController.failures', scope],
  ['/reports/options', 'ReportsController.options', scope],
  ['/reports/pdf?date=7&lang=en', 'ReportsController.pdf', scope],
];

const hooks = [
  'then',
  'onModuleInit',
  'onApplicationBootstrap',
  'onModuleDestroy',
  'beforeApplicationShutdown',
  'onApplicationShutdown',
];

describe('scoped routes', () => {
  let app: INestApplication;
  let url: string;
  let calls: unknown[][] = [];

  // any service: records what it was asked for
  const recorder = () =>
    new Proxy(
      {},
      {
        get: (_, name) =>
          typeof name !== 'string' || hooks.includes(name)
            ? undefined
            : async (...args: unknown[]) => {
                calls.push(args);
                return name === 'visibleLinkIds' ? ['link-a'] : [];
              },
      }
    );

  beforeAll(async () => {
    const access = recorder();
    const module = await Test.createTestingModule({
      controllers: [
        AnalyticsController,
        ApprovalsController,
        ChannelHealthController,
        InboxController,
        IntegrationsController,
        MediaController,
        NotificationsController,
        PostsController,
        ReportsController,
      ],
      providers: [
        { provide: ClientAccessService, useValue: access },
        { provide: APP_GUARD, useClass: ClientAccessGuard },
        // the report options also ask what the plan allows
        {
          provide: PermissionsService,
          useValue: { check: async () => ({ can: () => true }) },
        },
      ],
    })
      .useMocker(() => recorder())
      .overrideGuard(ThrottlerRealIpGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = module.createNestApplication();
    app.use((req: any, _: unknown, next: () => void) => {
      const limited = req.headers['x-limited'] === 'yes';
      req.user = { id: 'member' };
      req.org = {
        id: 'org',
        users: [
          {
            role: 'USER',
            limited,
            clients: limited ? [{ customerId: 'client-a' }] : [],
          },
        ],
      };
      next();
    });
    app.useGlobalPipes(new ValidationPipe({ transform: true }));
    await app.listen(0);
    url = `http://127.0.0.1:${
      (app.getHttpServer().address() as AddressInfo).port
    }`;
  });

  beforeEach(() => {
    calls = [];
  });

  afterAll(() => app.close());

  const get = async (path: string, limited: boolean) => {
    const response = await fetch(`${url}${path}`, {
      headers: { 'x-limited': limited ? 'yes' : 'no' },
    });
    return { status: response.status, args: calls.flat() };
  };

  it('lists every scoped route of the table', () => {
    const scoped = classifiedRoutes.filter((name) => {
      const [controller, handler] = name.split('.');
      return findRule(controller, handler)!.access === 'scoped';
    });
    expect(routes.map((r) => r[1]).sort()).toEqual(scoped.sort());
  });

  it.each(routes)('%s', async (path, _, expected) => {
    const limited = await get(path, true);
    expect(limited.status).toBe(200);
    expect(limited.args).toContainEqual(expected);

    calls = [];
    const free = await get(path, false);
    expect(free.status).toBe(200);
    expect(free.args).not.toContainEqual(expected);
    expect(JSON.stringify(free.args)).not.toContain('client-a');
  });
});
