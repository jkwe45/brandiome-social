// The other doors: apps and the public API, the connect callback, invitations,
// the profile and the uploads
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.JWT_SECRET = 'test-secret';
  process.env.FRONTEND_URL = 'https://app.example.com';
  process.env.NOT_SECURED = 'true';
  delete process.env.STRIPE_SECRET_KEY;
});

import { MediaController } from '@gitroom/backend/api/routes/media.controller';
import { NoAuthIntegrationsController } from '@gitroom/backend/api/routes/no.auth.integrations.controller';
import { SettingsController } from '@gitroom/backend/api/routes/settings.controller';
import { UsersController } from '@gitroom/backend/api/routes/users.controller';
import { AuthService } from '@gitroom/backend/services/auth/auth.service';
import { PublicAuthMiddleware } from '@gitroom/backend/services/auth/public.auth.middleware';
import { AuthService as Crypto } from '@gitroom/helpers/auth/auth.service';
import {
  Context,
  databaseUrl,
  Org,
  setup,
} from '@gitroom/nestjs-libraries/database/prisma/client-access/test.access.db';
import { OAuthRepository } from '@gitroom/nestjs-libraries/database/prisma/oauth/oauth.repository';
import { OAuthService } from '@gitroom/nestjs-libraries/database/prisma/oauth/oauth.service';
import { OrganizationRepository } from '@gitroom/nestjs-libraries/database/prisma/organizations/organization.repository';
import { OrganizationService } from '@gitroom/nestjs-libraries/database/prisma/organizations/organization.service';
import { ioRedis } from '@gitroom/nestjs-libraries/redis/redis.service';
import { rememberConnectMember } from './connect.state';

const status = (code: number) => expect.objectContaining({ status: code });

describe.skipIf(!databaseUrl)('other ways in', () => {
  let context: Context;
  let org: Org;
  let organizations: OrganizationService;

  beforeAll(async () => {
    context = setup();
    const { model } = context;
    organizations = new OrganizationService(
      new OrganizationRepository(model, model, model, model),
      {} as any,
      {} as any,
      context.access
    );
    org = await context.createOrg();
  });
  afterAll(() => context.prisma.$disconnect());

  describe('a token a user approved', () => {
    const token = async (userId: string) => {
      const value = `pos_${context.next()}`;
      const app = await context.prisma.oAuthApp.create({
        data: {
          name: 'App',
          redirectUrl: 'https://app.example.com/cb',
          clientId: context.next(),
          organizationId: org.id,
        },
      });
      await context.prisma.oAuthAuthorization.create({
        data: {
          oauthAppId: app.id,
          userId,
          organizationId: org.id,
          accessToken: Crypto.fixedEncryption(value),
        },
      });
      return value;
    };

    const call = async (authorization: string) => {
      const { model } = context;
      const middleware = new PublicAuthMiddleware(
        { getOrgByApiKey: async () => ({ id: org.id }) } as any,
        new OAuthService(new OAuthRepository(model, model, model), {} as any),
        {} as any
      );
      const answer: { status?: number; body?: any } = {};
      const res: any = {
        status: (code: number): unknown => {
          answer.status = code;
          return { json: (body: unknown): unknown => (answer.body = body) };
        },
      };
      const next = vi.fn();
      await middleware.use({ headers: { authorization } } as any, res, next);
      return { ...answer, passed: next.mock.calls.length === 1 };
    };

    it('works until its user is limited, then answers 403', async () => {
      const userId = await context.addUser(org.id, 'USER');
      const value = await token(userId);
      expect((await call(value)).passed).toBe(true);

      await context.access.setClients(org.id, userId, true, [org.clientA]);
      const refused = await call(value);

      expect(refused.passed).toBe(false);
      expect(refused.status).toBe(403);
      expect(refused.body.msg).toContain('limited');
    });

    it('leaves the organization key as before', async () => {
      expect((await call('organization-key')).passed).toBe(true);
    });
  });

  describe('the profile', () => {
    const self = (userId: string, scope?: Org['scope']) =>
      new UsersController(
        {} as any,
        {} as any,
        {} as any,
        organizations,
        {} as any,
        {} as any,
        {} as any
      ).getSelf(
        { id: userId } as any,
        { id: org.id, apiKey: 'secret', users: [{ role: 'USER' }] } as any,
        { cookies: {}, headers: {} } as any,
        scope
      );

    it('says limited and never carries the API key', async () => {
      const answer = await self(org.member, org.scope);

      expect(answer.limited).toBe(true);
      expect(answer.publicApi).toBe('');
      expect(JSON.stringify(answer)).not.toContain('secret');
      expect((await self(org.free)).limited).toBe(false);
    });
  });

  describe('the team', () => {
    const controller = () =>
      new SettingsController(organizations, context.access);
    const actor = (role: string) => ({ id: org.id, users: [{ role }] } as any);

    it('lets only an admin change the clients of a member', async () => {
      const userId = await context.addUser(org.id, 'USER');
      const body = { limited: true, clientIds: [org.clientB] };

      expect(() =>
        controller().updateTeamMemberClients(actor('USER'), userId, body)
      ).toThrow();
      await expect(
        controller().updateTeamMemberClients(actor('ADMIN'), userId, body)
      ).resolves.toEqual({ ok: true });
    });

    const invite = async (body: Record<string, unknown>) => {
      const { url } = await organizations.inviteTeamMember(
        { id: org.id } as any,
        {} as any,
        { sendEmail: false, email: 'x@example.com', ...body } as any
      );
      return url.split('?org=')[1];
    };
    const read = (token: string) =>
      AuthService.prototype.getOrgFromCookie(token);
    const join = async (token: string) => {
      const invitation = read(token);
      if (!invitation) {
        throw new Error('invalid invitation');
      }
      const other = await context.createOrg();
      const userId = await context.addUser(other.id, 'USER');
      await organizations.addUserToOrg(
        userId,
        invitation.id,
        invitation.orgId,
        invitation.role,
        invitation
      );
      return (await context.access.membership(userId, org.id)).scope;
    };

    it('carries the limit, without a client deleted before joining', async () => {
      const gone = await context.addClient(org.id);
      const token = await invite({
        role: 'USER',
        limited: true,
        clientIds: [org.clientA, gone],
      });
      await context.prisma.customer.update({
        where: { id: gone },
        data: { deletedAt: new Date() },
      });

      expect((await join(token))?.customerIds).toEqual([org.clientA]);
    });

    it('invites without a limit as before', async () => {
      const token = await invite({ role: 'USER' });

      expect(read(token)).not.toHaveProperty('limited');
      expect(await join(token)).toBeUndefined();
    });

    it('refuses a tampered token', async () => {
      const token = await invite({
        role: 'USER',
        limited: true,
        clientIds: [org.clientA],
      });
      const [header, payload, signature] = token.split('.');
      const forged = Buffer.from(
        JSON.stringify({
          ...JSON.parse(Buffer.from(payload, 'base64url').toString()),
          limited: false,
        })
      ).toString('base64url');

      expect(read(`${header}.${forged}.${signature}`)).toBe(false);
    });

    it('refuses a client of another organization and a limited ADMIN', async () => {
      const other = await context.createOrg();

      await expect(
        invite({ role: 'USER', limited: true, clientIds: [other.clientA] })
      ).rejects.toEqual(status(400));
      await expect(
        invite({ role: 'ADMIN', limited: true, clientIds: [org.clientA] })
      ).rejects.toEqual(status(400));
    });
  });

  describe('the connect callback', () => {
    const connect = async (userId: string, signedInAs: string) => {
      const state = context.next();
      const refresh = `internal-${org.a}`;
      await rememberConnectMember(state, userId, refresh);
      await ioRedis.set(`login:${state}`, 'verifier');
      await ioRedis.set(`organization:${state}`, org.id);
      await ioRedis.set(`refresh:${state}`, refresh);

      const saved = vi.fn(async () => ({ id: org.a }));
      const moved = vi.fn(async (): Promise<void> => undefined);
      const controller = new NoAuthIntegrationsController(
        {
          getAllowedSocialsIntegrations: () => ['x'],
          getSocialIntegration: () => ({
            identifier: 'x',
            customFields: true,
            authenticate: async () => ({
              id: signedInAs,
              name: 'Account',
              accessToken: 'a',
              refreshToken: 'r',
              expiresIn: 1,
              username: 'account',
              picture: '',
            }),
          }),
        } as any,
        {
          migrateIntegration: moved,
          migrateIntegrationOnConnect: moved,
          getIntegrationByInternalId: async () => ({
            providerIdentifier: 'x',
          }),
          createOrUpdateIntegration: saved,
          followAccountName: async (): Promise<void> => undefined,
        } as any,
        { startRefreshWorkflow: async (): Promise<void> => undefined } as any,
        { getOrgById: async () => ({ id: org.id }) } as any,
        {} as any,
        context.access
      );
      const run = () =>
        controller.connectSocialMedia(
          'x',
          { state, code: 'e30=', timezone: '0' } as any,
          { cookies: {} } as any
        );
      return { run, saved, moved, state, controller };
    };

    it('saves the channel being reconnected', async () => {
      const { run, saved } = await connect(org.member, `internal-${org.a}`);

      await expect(run()).resolves.toBeDefined();
      expect(saved).toHaveBeenCalledTimes(1);
    });

    it('attaches no other account, on the first try or a retry', async () => {
      const { run, saved, moved } = await connect(
        org.member,
        `internal-${org.b}`
      );

      await expect(run()).rejects.toThrow();
      await expect(run()).rejects.toThrow();
      expect(saved).not.toHaveBeenCalled();
      expect(moved).not.toHaveBeenCalled();
    });

    it('refuses when the channel left the scope after the start', async () => {
      const userId = await context.addUser(org.id, 'USER', [org.clientB]);
      const { run, saved } = await connect(userId, `internal-${org.a}`);

      await expect(run()).rejects.toEqual(status(404));
      expect(saved).not.toHaveBeenCalled();
    });

    it('refuses to choose a page for a limited member', async () => {
      const { controller, state } = await connect(org.member, 'any');

      await expect(
        controller.saveProviderPage(org.b, { state })
      ).rejects.toEqual(status(403));
    });
  });

  describe('uploads', () => {
    it('are recorded as the member’s own', async () => {
      const saveFile = vi.fn(async () => ({ id: 'm' }));
      const controller = new MediaController({ saveFile } as any, {} as any);

      await controller.uploadServer(
        { id: org.id } as any,
        { filename: 'f', path: 'p', originalname: 'o' } as any,
        { id: org.member } as any
      );

      expect(saveFile).toHaveBeenCalledWith(org.id, 'f', 'p', 'o', org.member);
    });
  });
});
