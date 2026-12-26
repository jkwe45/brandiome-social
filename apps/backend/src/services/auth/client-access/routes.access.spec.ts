// Every authenticated route is classified, and the guard does what the class
// says. A route that comes with an upstream update fails here until somebody
// decides what a limited member may do with it
import 'reflect-metadata';
import { ExecutionContext, RequestMethod } from '@nestjs/common';
import { METHOD_METADATA } from '@nestjs/common/constants';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { authenticatedController } from '@gitroom/backend/api/api.module';
import {
  Context,
  databaseUrl,
  Org,
  setup,
} from '@gitroom/nestjs-libraries/database/prisma/client-access/test.access.db';
import { ClientAccessGuard } from './client.access.guard';
import { classifiedRoutes, findRule, Ref, RefKind } from './access.routes';

const routes = authenticatedController.flatMap((controller: any) =>
  Object.getOwnPropertyNames(controller.prototype)
    .filter(
      (handler) =>
        handler !== 'constructor' &&
        Reflect.getMetadata(METHOD_METADATA, controller.prototype[handler]) !==
          undefined
    )
    .map((handler) => ({
      controller: controller.name as string,
      handler,
      method:
        RequestMethod[
          Reflect.getMetadata(METHOD_METADATA, controller.prototype[handler])
        ],
    }))
);

describe('the classification of the authenticated routes', () => {
  it('covers every route', () => {
    expect(routes.length).toBeGreaterThan(150);
    expect(
      routes
        .filter((r) => !findRule(r.controller, r.handler))
        .map((r) => `${r.controller}.${r.handler}`)
    ).toEqual([]);
  });

  it('names no route that does not exist', () => {
    const existing = new Set(routes.map((r) => `${r.controller}.${r.handler}`));
    expect(classifiedRoutes.filter((r) => !existing.has(r))).toEqual([]);
  });

  it.each([
    'TeamController',
    'constructor',
    'PostsController.toString',
    'PostsController.newRoute',
  ])('has no rule for %s', (name) => {
    const [controller, handler = 'list'] = name.split('.');
    expect(findRule(controller, handler)).toBeUndefined();
  });
});

const run = (
  guard: ClientAccessGuard,
  controller: string,
  handler: string,
  request: Record<string, unknown>
) =>
  guard.canActivate({
    getClass: () => ({ name: controller }),
    getHandler: () => ({ name: handler }),
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext);

const limited = (org: Org, request: Record<string, unknown> = {}) => ({
  user: { id: org.member },
  org: {
    id: org.id,
    users: [
      { role: 'USER', limited: true, clients: [{ customerId: org.clientA }] },
    ],
  },
  params: {},
  query: {},
  body: {},
  ...request,
});

const status = (code: number) => expect.objectContaining({ status: code });

describe('a route that is not open to a limited member', () => {
  const guard = new ClientAccessGuard({} as any);
  const org = { id: 'org', member: 'u', clientA: 'c' } as Org;

  it('answers 403 when it has no classification', async () => {
    await expect(
      run(guard, 'BrandNewController', 'list', limited(org))
    ).rejects.toEqual(status(403));
  });

  it.each(
    routes.filter((r) => findRule(r.controller, r.handler)?.access === 'denied')
  )('answers 403 on $controller.$handler', async (route) => {
    await expect(
      run(guard, route.controller, route.handler, limited(org))
    ).rejects.toEqual(status(403));
  });

  it.each(['generatePosts', 'generatePostsDraft'])('denies %s', (handler) => {
    expect(findRule('PostsController', handler)?.access).toBe('denied');
  });

  it('leaves an unlimited member and a public API call alone', async () => {
    for (const users of [
      [{ role: 'USER', limited: false, clients: [] as unknown[] }],
      [{ role: 'ADMIN', limited: true, clients: [] as unknown[] }],
      [{ users: { role: 'USER' } }],
      undefined,
    ]) {
      await expect(
        run(guard, 'BrandNewController', 'list', {
          user: { id: 'u' },
          org: { id: 'org', users },
        })
      ).resolves.toBe(true);
    }
  });
});

const resourceRoutes = routes.flatMap((route) => {
  const rule = findRule(route.controller, route.handler)!;
  const refs = (rule.refs ?? []).filter((ref) => !ref.optional);
  return rule.access === 'resource' && refs.length
    ? [{ ...route, ref: refs[0] }]
    : [];
});

describe.skipIf(!databaseUrl)('every resource route', () => {
  let context: Context;
  let guard: ClientAccessGuard;
  let org: Org;
  let inside: Record<RefKind, string>;
  let outside: Record<RefKind, string>;

  beforeAll(async () => {
    context = setup();
    guard = new ClientAccessGuard(context.access);
    org = await context.createOrg();
    const { prisma, next } = context;

    const records = async (channel: 'a' | 'b', owner: string) => {
      const group = next();
      const post = await context.addPost(org.id, org[channel], { group });
      const comment = await prisma.comments.create({
        data: {
          organizationId: org.id,
          postId: post,
          userId: org.owner,
          content: 'note',
        },
      });
      const inbox = await prisma.inboxItem.create({
        data: {
          organizationId: org.id,
          integrationId: org[channel],
          postId: 'p',
          threadId: 't',
          commentId: next(),
          authorName: 'Reader',
          text: 'hi',
          publishedAt: new Date(),
          syncedAt: new Date(),
        },
      });
      const failure = await prisma.postFailure.create({
        data: {
          organizationId: org.id,
          postId: post,
          integrationId: org[channel],
          runKey: next(),
          outcome: 'NOT_PUBLISHED',
          reason: 'rejected',
        },
      });
      const link = await prisma.approvalLink.create({
        data: { organizationId: org.id, token: next() },
      });
      await prisma.approvalLinkPost.create({
        data: { linkId: link.id, postId: post },
      });
      const plug = await prisma.plugs.create({
        data: {
          organizationId: org.id,
          integrationId: org[channel],
          plugFunction: next(),
          data: '[]',
        },
      });
      return {
        channel: org[channel],
        post,
        group,
        comment: comment.id,
        inbox: inbox.id,
        failure: failure.id,
        link: link.id,
        plug: plug.id,
        media: (await context.addMedia(org.id, owner)).id,
      };
    };
    inside = await records('a', org.member);
    outside = await records('b', org.owner);
  });
  afterAll(() => context.prisma.$disconnect());

  const request = (ref: Ref, ids: string[]) =>
    limited(org, {
      [ref.from]: {
        [ref.key]:
          ref.many === 'array'
            ? ids
            : ref.many === 'comma'
            ? ids.join(',')
            : ids[0],
      },
    });

  it('has routes to check', () => {
    expect(resourceRoutes.length).toBeGreaterThan(40);
  });

  it.each(resourceRoutes)(
    '$method $controller.$handler',
    async ({ controller, handler, ref }) => {
      const call = (...ids: string[]) =>
        run(guard, controller, handler, request(ref, ids));

      await expect(call(inside[ref.kind])).resolves.toBe(true);
      await expect(call(outside[ref.kind])).rejects.toEqual(status(404));
      await expect(call('no-such-id')).rejects.toEqual(status(404));
      await expect(
        run(guard, controller, handler, limited(org))
      ).rejects.toEqual(status(404));
      if (ref.many) {
        await expect(call(inside[ref.kind], outside[ref.kind])).rejects.toEqual(
          status(404)
        );
      }
    }
  );

  it('narrows an optional channel of a list', async () => {
    const call = (integration?: string) =>
      run(
        guard,
        'AnalyticsController',
        'getPosts',
        limited(org, { query: { integration } })
      );
    await expect(call()).resolves.toBe(true);
    await expect(call(org.a)).resolves.toBe(true);
    await expect(call(org.b)).rejects.toEqual(status(404));
  });

  it('refuses ids sent as something else than a string', async () => {
    await expect(
      run(
        guard,
        'IntegrationsController',
        'mentions',
        limited(org, { body: { id: [org.a, org.b] } })
      )
    ).rejects.toEqual(status(404));
  });

  it('reconnects only a channel in scope, never a new one', async () => {
    const call = (refresh?: string) =>
      run(
        guard,
        'IntegrationsController',
        'getIntegrationUrl',
        limited(org, { params: { integration: 'x' }, query: { refresh } })
      );
    await expect(call(`internal-${org.a}`)).resolves.toBe(true);
    await expect(call(`internal-${org.b}`)).rejects.toEqual(status(404));
    await expect(call()).rejects.toEqual(status(403));
  });

  it('takes own pictures only for the profile and channel nicknames', async () => {
    const own = await context.addMedia(org.id, org.member);
    const other = await context.addMedia(org.id, org.owner);
    const profile = (picture: unknown) =>
      run(
        guard,
        'UsersController',
        'changePersonal',
        limited(org, { body: { picture } })
      );
    const nickname = (picture: string) =>
      run(
        guard,
        'IntegrationsController',
        'setNickname',
        limited(org, { params: { id: org.a }, body: { picture } })
      );
    const video = (path: string) =>
      run(
        guard,
        'MediaController',
        'generateVideo',
        limited(org, { body: { customParams: { images: [{ path }] } } })
      );

    await expect(profile(own)).resolves.toBe(true);
    await expect(profile(other)).rejects.toEqual(status(404));
    await expect(nickname(own.path)).resolves.toBe(true);
    await expect(nickname(other.path)).rejects.toEqual(status(404));
    await expect(video(own.path)).resolves.toBe(true);
    await expect(video(other.path)).rejects.toEqual(status(404));
  });

  it('gives an open route no database work', async () => {
    await expect(
      run(guard, 'PostsController', 'getTags', limited(org))
    ).resolves.toBe(true);
  });
});
