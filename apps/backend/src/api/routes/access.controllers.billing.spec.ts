import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it, vi } from 'vitest';
import {
  AccessLimitsDto,
  CreateInviteDto,
  InviteTokenDto,
  SetAccessDto,
} from '@gitroom/nestjs-libraries/dtos/access/access.dto';
import { requireJson } from '@gitroom/backend/services/auth/require.json';
import { AdminAccessController } from './admin.access.controller';
import {
  AccessAcceptController,
  AccessInviteController,
} from './access.controller';

const errors = async (dto: any, body: object) =>
  (await validate(plainToInstance(dto, body) as object)).map((e) => e.property);

const limits = {
  channels: 1,
  postsPerMonth: 10,
  aiImages: 0,
  xPosts: 0,
  teamMembers: false,
};

describe('admin access endpoints', () => {
  const service = {
    listOrganizations: vi.fn(),
    getOrganizationAccess: vi.fn(),
    setAccess: vi.fn(),
    revokeAccess: vi.fn(),
    getFreePlan: vi.fn(),
    saveFreePlan: vi.fn(),
    listInvites: vi.fn(),
    createInvite: vi.fn(),
    revokeInvite: vi.fn(),
  };
  const controller = new AdminAccessController(service as any);
  const calls = (user: any) => [
    () => controller.listOrganizations(user),
    () => controller.getOrganization(user, 'o'),
    () => controller.setAccess(user, 'o', {} as any),
    () => controller.revokeAccess(user, 'o', 'g'),
    () => controller.getFreePlan(user),
    () => controller.saveFreePlan(user, {} as any),
    () => controller.listInvites(user),
    () => controller.createInvite(user, {} as any),
    () => controller.revokeInvite(user, 'i'),
  ];

  it('refuses everyone but a superadmin, on every endpoint', () => {
    for (const user of [{ id: 'u', isSuperAdmin: false }, undefined]) {
      for (const call of calls(user)) {
        expect(call).toThrow('Unauthorized');
      }
    }
    for (const fn of Object.values(service)) {
      expect(fn).not.toHaveBeenCalled();
    }
  });

  it('lets a superadmin through with a bounded search and page', () => {
    for (const call of calls({ id: 'a', isSuperAdmin: true })) {
      call();
    }
    for (const fn of Object.values(service)) {
      expect(fn).toHaveBeenCalled();
    }
    controller.listOrganizations(
      { isSuperAdmin: true } as any,
      'x'.repeat(500),
      '-4'
    );
    expect(service.listOrganizations).toHaveBeenLastCalledWith(
      'x'.repeat(100),
      0
    );
  });

  it('bounds every number', async () => {
    expect(await errors(AccessLimitsDto, limits)).toEqual([]);
    expect(
      await errors(AccessLimitsDto, { ...limits, postsPerMonth: null })
    ).toEqual([]);
    expect(
      await errors(AccessLimitsDto, {
        channels: 1001,
        aiImages: -1,
        xPosts: 10001,
        teamMembers: 'true',
      })
    ).toEqual([
      'channels',
      'postsPerMonth',
      'aiImages',
      'xPosts',
      'teamMembers',
    ]);
    expect(
      await errors(CreateInviteDto, {
        ...limits,
        textAi: false,
        linkDays: 91,
        note: 'n'.repeat(501),
      })
    ).toEqual(['note', 'linkDays']);
  });

  it('needs a plan and an end date for a hand-assigned plan', async () => {
    expect(await errors(SetAccessDto, { type: 'PLAN' })).toEqual([
      'plan',
      'expiresAt',
    ]);
    expect(
      await errors(SetAccessDto, {
        type: 'PLAN',
        plan: 'TEAM',
        expiresAt: '2030-01-01',
      })
    ).toEqual(['plan']);
    expect(
      await errors(SetAccessDto, { type: 'GRANT', ...limits, textAi: true })
    ).toEqual([]);
    expect(await errors(InviteTokenDto, { token: '../etc' })).toEqual([
      'token',
    ]);
  });
});

describe('invite endpoints', () => {
  const response = () => ({ cookie: vi.fn() });
  process.env.FRONTEND_URL = 'https://app.example.test';

  it('keeps a valid token in a cookie, and nothing else', async () => {
    const service = {
      checkInvite: vi.fn(async (t: string) => (t === 'good' ? limits : null)),
    };
    const controller = new AccessInviteController(service as any);

    const bad = response();
    expect(await controller.open({ token: 'bad' }, bad as any)).toEqual({
      invite: null,
    });
    expect(bad.cookie).not.toHaveBeenCalled();

    const good = response();
    await controller.open({ token: 'good' }, good as any);
    expect(good.cookie).toHaveBeenCalledWith(
      'accessinvite',
      'good',
      expect.objectContaining({ httpOnly: true, secure: true })
    );

    expect(
      await controller.pending({ cookies: { accessinvite: 'good' } } as any)
    ).toEqual({ invite: limits });
  });

  it('accepts for the current organization and drops the cookie', async () => {
    const service = { acceptInvite: vi.fn(async () => ({ accepted: true })) };
    const controller = new AccessAcceptController(service as any);
    const res = response();

    await expect(
      controller.accept(
        { id: 'org', users: [{ role: 'USER' }] } as any,
        { id: 'user' } as any,
        { cookies: {} } as any,
        res as any
      )
    ).rejects.toThrow('Only an admin');
    expect(service.acceptInvite).not.toHaveBeenCalled();

    await controller.accept(
      { id: 'org', users: [{ role: 'ADMIN' }] } as any,
      { id: 'user' } as any,
      { cookies: { accessinvite: 'token' } } as any,
      res as any
    );

    expect(service.acceptInvite).toHaveBeenCalledWith('token', 'org', 'user');
    expect(res.cookie).toHaveBeenCalledWith(
      'accessinvite',
      '',
      expect.objectContaining({ expires: new Date(0) })
    );
  });

  it('takes only JSON on the endpoints that change access', () => {
    const run = (method: string, type?: string) => {
      const next = vi.fn();
      const json = vi.fn();
      requireJson(
        { method, headers: type ? { 'content-type': type } : {} },
        { status: () => ({ json }) },
        next
      );
      return next.mock.calls.length === 1;
    };
    expect(run('POST', 'application/json; charset=utf-8')).toBe(true);
    expect(run('GET')).toBe(true);
    expect(run('DELETE')).toBe(true);
    expect(run('POST')).toBe(false);
    expect(run('POST', 'text/plain;application/json')).toBe(false);
    expect(run('PUT', 'application/x-www-form-urlencoded')).toBe(false);
  });
});
