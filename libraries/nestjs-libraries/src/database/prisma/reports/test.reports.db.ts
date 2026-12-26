// The real repositories and services over the throwaway database; platforms
// are fakes, nothing leaves the machine
import { PrismaClient } from '@prisma/client';
import { vi } from 'vitest';
import { AnalyticsRepository } from '../analytics/analytics.repository';
import { AnalyticsService } from '../analytics/analytics.service';
import { ClientAccessRepository } from '../client-access/client.access.repository';
import { ClientAccessService } from '../client-access/client.access.service';
import { IntegrationRepository } from '../integrations/integration.repository';
import { BrandingRepository } from './branding.repository';
import { BrandingService } from './branding.service';
import { ReportsService } from './reports.service';

export const databaseUrl = process.env.REPORTS_TEST_DATABASE_URL;

const DAY = 24 * 60 * 60 * 1000;

export const setup = () => {
  const prisma = new PrismaClient({ datasourceUrl: databaseUrl });
  const model = { model: prisma } as any;
  const none = {} as any;
  const integrationRepository = new IntegrationRepository(
    model,
    model,
    model,
    model,
    model,
    model,
    none,
    none
  );
  const integrations = {
    customers: integrationRepository.customers.bind(integrationRepository),
    getIntegrationById: (organizationId: string, id: string) =>
      prisma.integration.findFirst({ where: { id, organizationId } }),
    checkAnalytics: vi.fn(async () => [
      { label: 'Views', total: '40', data: [{ date: '', total: '40' }] },
    ]),
  };
  const posts = {
    checkPostAnalytics: vi.fn(async () => [{ label: 'Views', total: '9' }]),
  };
  const manager = {
    getSocialIntegration: () => ({
      name: 'Fake\n(Business)',
      analytics: vi.fn(),
      analyticsDays: () => [7, 30, 90],
    }),
    getAllowedSocialsIntegrations: (): string[] => [],
  };
  const analyticsRepository = new AnalyticsRepository(model, model, model);
  const analytics = new AnalyticsService(
    analyticsRepository,
    integrations as any,
    posts as any,
    manager as any,
    none
  );
  const branding = new BrandingService(new BrandingRepository(model, model));
  const reports = new ReportsService(
    analytics,
    analyticsRepository,
    integrations as any,
    manager as any,
    branding
  );
  const access = new ClientAccessService(
    new ClientAccessRepository(
      model,
      model,
      model,
      model,
      model,
      model,
      model,
      model,
      model,
      model,
      model,
      model
    )
  );

  const run = `reports-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  let count = 0;
  const next = () => `${run}-${++count}`;

  const addClient = async (orgId: string, name: string, deleted = false) =>
    (
      await prisma.customer.create({
        data: {
          orgId,
          name,
          ...(deleted ? { deletedAt: new Date() } : {}),
        },
      })
    ).id;

  const addChannel = async (
    organizationId: string,
    name: string,
    customerId?: string,
    deleted = false
  ) => {
    const id = next();
    await prisma.integration.create({
      data: {
        id,
        internalId: id,
        organizationId,
        customerId,
        name,
        providerIdentifier: 'fake',
        type: 'social',
        token: 'fixture-token',
        ...(deleted ? { deletedAt: new Date() } : {}),
      },
    });
    return id;
  };

  const addPost = (
    organizationId: string,
    integrationId: string,
    content: string
  ) =>
    prisma.post.create({
      data: {
        organizationId,
        integrationId,
        content,
        group: next(),
        delay: 0,
        state: 'PUBLISHED',
        releaseURL: 'https://example.test/post',
        publishDate: new Date(Date.now() - DAY),
      },
    });

  // two clients with a channel and a post each, a channel without a client, a
  // client without channels and a deleted one
  const createOrg = async (name = next()) => {
    const id = next();
    await prisma.organization.create({ data: { id, name } });
    const clientA = await addClient(id, 'Клиника «Улыбка»');
    const clientB = await addClient(id, 'Bakery');
    const empty = await addClient(id, 'Empty');
    const gone = await addClient(id, 'Gone', true);
    const a = await addChannel(id, 'Alpha', clientA);
    const b = await addChannel(id, 'Beta', clientB);
    const free = await addChannel(id, 'Free channel');
    const removed = await addChannel(id, 'Removed', clientA, true);
    await addPost(id, a, 'Alpha post');
    await addPost(id, b, 'Beta secret post');
    return { id, name, clientA, clientB, empty, gone, a, b, free, removed };
  };

  return { prisma, branding, reports, access, createOrg };
};

export type Context = ReturnType<typeof setup>;
export type Org = Awaited<ReturnType<Context['createOrg']>>;
