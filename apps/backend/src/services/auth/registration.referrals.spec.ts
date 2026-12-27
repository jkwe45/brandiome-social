import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@gitroom/nestjs-libraries/redis/redis.service', () => ({
  ioRedis: { get: vi.fn(async () => 'provider-token'), set: vi.fn() },
}));
vi.mock('@gitroom/nestjs-libraries/newsletter/newsletter.service', () => ({
  NewsletterService: { register: vi.fn() },
}));

import { Provider } from '@prisma/client';
import { CreateOrgUserDto } from '@gitroom/nestjs-libraries/dtos/auth/create.org.user.dto';
import { LoginUserDto } from '@gitroom/nestjs-libraries/dtos/auth/login.user.dto';
import { AuthController } from '@gitroom/backend/api/routes/auth.controller';
import { AuthService } from './auth.service';

let existing: any;
const attribute = vi.fn(async () => undefined);

beforeEach(() => {
  existing = null;
  attribute.mockReset();
  vi.stubEnv('JWT_SECRET', 'test-secret');
  vi.stubEnv('FRONTEND_URL', 'https://app.example.com');
  vi.stubEnv('DISABLE_REGISTRATION', undefined);
});
afterEach(() => vi.unstubAllEnvs());

const created = { id: 'org-new', users: [{ user: { id: 'u-new' } }] };
const service = () =>
  new AuthService(
    {
      getUserByEmail: async () => existing,
      getUserByProvider: async () => existing,
    } as any,
    {
      createOrgAndUser: async () => created,
      addUserToOrg: async () => ({ organizationId: 'team' }),
    } as any,
    { sendEmailSync: vi.fn(), hasProvider: () => false } as any,
    {
      getProvider: () => ({
        getUser: async () => ({ id: 'p1', email: 'new@example.com' }),
      }),
    } as any,
    { lead: async () => {} } as any,
    {} as any,
    {} as any,
    {} as any,
    { attribute } as any
  );

const local = () =>
  Object.assign(new CreateOrgUserDto(), {
    provider: 'LOCAL',
    email: 'New@example.com',
    password: 'secret1',
    company: 'New',
  });
const social = (provider: string) =>
  Object.assign(new CreateOrgUserDto(), {
    provider,
    providerToken: 't',
    company: 'New',
  });
const register = (
  body: CreateOrgUserDto,
  team?: any,
  code: string | undefined = 'abcdefgh'
) =>
  service().routeAuth(
    body.provider as Provider,
    body,
    'ip',
    'agent',
    team,
    undefined,
    undefined,
    code
  );

describe('who sent a new organization', () => {
  it('is stored for a registration with a password', async () => {
    await register(local());
    expect(attribute).toHaveBeenCalledWith('org-new', 'abcdefgh');
  });

  it.each(['GOOGLE', 'GITHUB', 'GENERIC', 'FARCASTER', 'WALLET', 'APPLE'])(
    'is stored for a registration with %s',
    async (provider) => {
      await register(social(provider));
      expect(attribute).toHaveBeenCalledWith('org-new', 'abcdefgh');
    }
  );

  it('is not stored without a cookie', async () => {
    await register(local(), undefined, '');
    expect(attribute).not.toHaveBeenCalled();
  });

  it('is not stored for somebody who already has an account', async () => {
    existing = { id: 'u1', activated: true };
    await register(social('GOOGLE'));
    expect(attribute).not.toHaveBeenCalled();
  });

  it('is not stored for joining a team by invitation', async () => {
    const team = { id: 'i', orgId: 'team', role: 'USER' };
    await register(local(), team);
    await register(social('GOOGLE'), team);
    expect(attribute).not.toHaveBeenCalled();
  });

  it('never fails the registration', async () => {
    attribute.mockRejectedValue(new Error('down'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(register(local())).resolves.toMatchObject({
      addedOrg: false,
    });
  });

  it.each(['register', 'login'] as const)(
    'is read from the cookie by /auth/%s',
    async (route) => {
      const controller = new AuthController(
        service(),
        { hasProvider: () => false } as any,
        {} as any,
        {} as any
      );
      const body =
        route === 'register'
          ? social('GOOGLE')
          : (Object.assign(new LoginUserDto(), {
              provider: 'GOOGLE',
              providerToken: 't',
            }) as any);
      const response: any = {
        cookie: vi.fn(),
        header: vi.fn(),
        status: vi.fn(() => response),
        json: vi.fn(),
        send: vi.fn(),
        type: vi.fn(() => response),
      };
      await controller[route](
        { cookies: { referral: 'abcdefgh' } } as any,
        body,
        response,
        'ip',
        'agent'
      );
      expect(attribute).toHaveBeenCalledWith('org-new', 'abcdefgh');
    }
  );
});
