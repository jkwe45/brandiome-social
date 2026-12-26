import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import sharp from 'sharp';
import { BrandingService } from '@gitroom/nestjs-libraries/database/prisma/reports/branding.service';
import { ReportsService } from '@gitroom/nestjs-libraries/database/prisma/reports/reports.service';
import {
  Context,
  databaseUrl,
  Org,
  setup,
} from '@gitroom/nestjs-libraries/database/prisma/reports/test.reports.db';
import { readPdf } from '@gitroom/nestjs-libraries/database/prisma/reports/test.reports.pdf';
import { pricing } from '@gitroom/nestjs-libraries/database/prisma/subscriptions/pricing';
import { ClientAccessService } from '@gitroom/nestjs-libraries/database/prisma/client-access/client.access.service';
import { ClientAccessGuard } from '@gitroom/backend/services/auth/client-access/client.access.guard';
import { PoliciesGuard } from '@gitroom/backend/services/auth/permissions/permissions.guard';
import { PermissionsService } from '@gitroom/backend/services/auth/permissions/permissions.service';
import { ReportsController } from './reports.controller';

interface Member {
  org: Org;
  role?: string;
  limited?: string[];
  plan?: string;
}

describe.skipIf(!databaseUrl)('report routes (Postgres)', () => {
  let ctx: Context;
  let app: INestApplication;
  let url: string;
  let org: Org;
  let other: Org;
  const members = new Map<string, Member>();
  const before = process.env.BILLING_ENABLED;

  beforeAll(async () => {
    process.env.BILLING_ENABLED = 'true';
    ctx = setup();
    org = await ctx.createOrg('Студия Север');
    other = await ctx.createOrg('Other studio');
    members.set('admin', { org, role: 'ADMIN' });
    members.set('user', { org, role: 'USER' });
    members.set('limited', { org, role: 'USER', limited: [org.clientA] });
    members.set('free', { org, role: 'ADMIN', plan: 'FREE' });

    const plans = new Map<string, string>();
    const permissions = new PermissionsService(
      {
        getSubscriptionByOrganizationId: async (): Promise<null> => null,
      } as any,
      {} as any,
      {} as any,
      {} as any,
      {
        get: async (id: string) => ({ plan: plans.get(id) ?? 'PRO' }),
      } as any
    );
    const module = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot([{ ttl: 3600000, limit: 1000 }])],
      controllers: [ReportsController],
      providers: [
        { provide: ReportsService, useValue: ctx.reports },
        { provide: BrandingService, useValue: ctx.branding },
        { provide: PermissionsService, useValue: permissions },
        { provide: ClientAccessService, useValue: ctx.access },
        { provide: APP_GUARD, useClass: PoliciesGuard },
        { provide: APP_GUARD, useClass: ClientAccessGuard },
      ],
    }).compile();
    app = module.createNestApplication({ logger: false });
    app.use((req: any, _res: any, next: () => void) => {
      const member = members.get(req.headers['x-member'] || 'admin')!;
      plans.set(member.org.id, member.plan ?? 'PRO');
      req.user = { id: 'member' };
      req.org = {
        id: member.org.id,
        createdAt: new Date(),
        users: [
          {
            role: member.role,
            limited: !!member.limited,
            clients: (member.limited ?? []).map((customerId) => ({
              customerId,
            })),
          },
        ],
      };
      next();
    });
    app.useGlobalPipes(new ValidationPipe({ transform: true }));
    await app.listen(0);
    url = (await app.getUrl()).replace('[::1]', 'localhost');
  });

  afterAll(async () => {
    process.env.BILLING_ENABLED = before;
    await app?.close();
    await ctx?.prisma.$disconnect();
  });

  const call = (path: string, member = 'admin', init: RequestInit = {}) =>
    fetch(`${url}/reports${path}`, {
      ...init,
      headers: { 'x-member': member, ...(init.headers ?? {}) },
    });

  const pdf = async (query: string, member = 'admin') => {
    const response = await call(`/pdf?date=30&lang=en${query}`, member);
    expect(response.status).toBe(200);
    return readPdf(Buffer.from(await response.arrayBuffer()));
  };

  const rename = (name: unknown, member = 'admin') =>
    call('/branding', member, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name }),
    });

  const upload = (
    file: Buffer,
    member = 'admin',
    headers: Record<string, string> = {}
  ) => {
    const body = new FormData();
    body.append('file', new Blob([new Uint8Array(file)]), 'logo.png');
    return call('/branding/logo', member, { method: 'POST', body, headers });
  };

  const png = () =>
    sharp({
      create: { width: 60, height: 20, channels: 3, background: '#336699' },
    })
      .png()
      .toBuffer();

  it('keeps the free plan out of reports', () => {
    expect(pricing.FREE.reports).toBe(false);
    for (const plan of ['STANDARD', 'PRO', 'ULTIMATE', 'TEAM']) {
      expect(pricing[plan].reports).toBe(true);
    }
  });

  it('sends a PDF with a Cyrillic client name in the headers', async () => {
    const response = await call(`/pdf?date=7&lang=ru&customer=${org.clientA}`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/pdf');
    expect(response.headers.get('cache-control')).toBe('no-store');
    const disposition = response.headers.get('content-disposition')!;
    expect(disposition).toMatch(
      /^attachment; filename="report-\d{4}-\d\d-\d\d\.pdf"; filename\*=UTF-8''/
    );
    expect(decodeURIComponent(disposition)).toContain('Клиника «Улыбка»');
    const report = readPdf(Buffer.from(await response.arrayBuffer()));
    expect(report.text).toContain('Alpha post');
    expect(report.text).not.toContain('Beta');
    expect(report.text).not.toContain('Removed');
  });

  it('reports on one channel or on all of the organization', async () => {
    const one = await pdf(`&integration=${org.b}`);
    expect(one.text).toContain('Beta secret post');
    expect(one.text).not.toContain('Alpha');

    const all = await pdf('');
    expect(all.text).toContain('Free channel');
    expect(all.text).toContain('Alpha post');
    expect(all.text).toContain('Студия Север');
  });

  it('answers 404 for what is foreign, deleted, empty or unknown', async () => {
    for (const query of [
      `customer=${other.clientA}`,
      `customer=${org.gone}`,
      `customer=${org.empty}`,
      'customer=nothing',
      `integration=${other.a}`,
      `integration=${org.removed}`,
      'integration=nothing',
    ]) {
      const response = await call(`/pdf?date=7&lang=en&${query}`);
      expect([query, response.status]).toEqual([query, 404]);
    }
  });

  it.each([
    'date=14&lang=en',
    'date=7&lang=de',
    'lang=en',
    'date=7&lang=en&customer=a&integration=b',
    'date=7&lang=en&customer=a&customer=b',
  ])('answers 400 to %s', async (query) => {
    expect((await call(`/pdf?${query}`)).status).toBe(400);
  });

  it('keeps a limited member inside their clients', async () => {
    const all = await pdf('', 'limited');
    expect(all.text).toContain('Alpha post');
    expect(all.text).not.toMatch(/Beta|Free channel/);
    await pdf(`&customer=${org.clientA}`, 'limited');
    for (const query of [
      `customer=${org.clientB}`,
      `integration=${org.b}`,
      `integration=${org.free}`,
    ]) {
      const response = await call(`/pdf?date=7&lang=en&${query}`, 'limited');
      expect(response.status).toBe(404);
    }

    const options = await (await call('/options', 'limited')).json();
    expect(options.clients).toEqual([
      { id: org.clientA, name: 'Клиника «Улыбка»', channels: 1 },
    ]);
    expect(options.channels.map((c: any) => c.name)).toEqual(['Alpha']);
  });

  it('lists what a report can be made of', async () => {
    const options = await (await call('/options')).json();
    expect(options.available).toBe(true);
    expect(options.clients.map((c: any) => c.name)).toEqual([
      'Bakery',
      'Клиника «Улыбка»',
    ]);
    expect(options.channels).toHaveLength(3);
    expect(Object.keys(options.channels[0]).sort()).toEqual([
      'id',
      'identifier',
      'name',
      'picture',
    ]);
  });

  it('asks for a paid plan', async () => {
    expect((await call('/pdf?date=7&lang=en', 'free')).status).toBe(402);
    expect((await rename('Name', 'free')).status).toBe(402);
    expect((await upload(await png(), 'free')).status).toBe(402);
    const options = await (await call('/options', 'free')).json();
    expect(options.available).toBe(false);
    expect((await call('/branding', 'free')).status).toBe(200);
  });

  it('lets only admins write the branding', async () => {
    for (const member of ['user', 'limited']) {
      expect((await rename('Mine', member)).status).toBe(403);
      expect((await upload(await png(), member)).status).toBe(403);
      const removal = await call('/branding/logo', member, {
        method: 'DELETE',
      });
      expect(removal.status).toBe(403);
      const view = await (await call('/branding', member)).json();
      expect(view).toEqual({
        name: null,
        defaultName: 'Студия Север',
        logo: null,
        canEdit: false,
      });
    }
  });

  it('saves a name and a logo and heads the report with them', async () => {
    expect((await (await rename('  North Studio  ')).json()).name).toBe(
      'North Studio'
    );
    const saved = await (await upload(await png())).json();
    expect(saved.logo).toMatch(/^data:image\/png;base64,/);
    expect(saved.canEdit).toBe(true);

    const report = await pdf('');
    expect(report.raw).toContain('/Subtype /Image');
    expect(report.text).toContain('North Studio');
    expect(report.text).not.toContain('Студия Север');

    const removed = await (
      await call('/branding/logo', 'admin', { method: 'DELETE' })
    ).json();
    expect(removed.logo).toBeNull();
    expect((await (await rename('   ')).json()).name).toBeNull();
    expect((await (await rename(null)).json()).name).toBeNull();
  });

  it.each(['a'.repeat(81), 'bad\u0000name', 'bad\u202Ename', 5, undefined])(
    'refuses the name %j',
    async (name) => {
      expect((await rename(name)).status).toBe(400);
    }
  );

  it('refuses a wrong or too large logo', async () => {
    const svg = await upload(
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')
    );
    expect(svg.status).toBe(400);
    expect((await svg.json()).code).toBe('logo_type');
    expect((await upload(Buffer.alloc(2 * 1024 * 1024 + 1))).status).toBe(413);
    const nothing = await call('/branding/logo', 'admin', { method: 'POST' });
    expect(nothing.status).toBe(400);
  });

  it('limits how often a logo is sent', async () => {
    const headers = { 'x-forwarded-for': '203.0.113.9' };
    let status = 0;
    for (let i = 0; i < 31; i++) {
      status = (await upload(Buffer.from('x'), 'admin', headers)).status;
    }
    expect(status).toBe(429);
  });

  it('makes a report for an organization with nothing in it', async () => {
    const id = `${org.id}-empty`;
    await ctx.prisma.organization.create({ data: { id, name: 'Nobody' } });
    members.set('nobody', {
      org: { id } as Org,
      role: 'SUPERADMIN',
    });
    const report = await pdf('', 'nobody');
    expect(report.text).toContain('There are no channels to report on.');
  });

  it('does not fail when a platform does', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(ctx.reports as any, 'network').mockReturnValue('Fake');
    const analytics = (ctx.reports as any)._analyticsService;
    vi.spyOn(analytics, 'channelMetrics').mockRejectedValue(new Error('down'));
    const report = await pdf('');
    expect(report.text).toContain('failed to load');
    expect(report.text).toContain('no data');
    vi.restoreAllMocks();
  });
});
