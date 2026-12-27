// The real repository, limits and access services over the throwaway database
import { PrismaClient } from '@prisma/client';
import { vi } from 'vitest';
import { AccessRepository } from './access.repository';
import { AccessService } from './access.service';
import { LimitsService } from './limits.service';

export const databaseUrl = process.env.BILLING_TEST_DATABASE_URL;

export const setup = (url = databaseUrl) => {
  const prisma = new PrismaClient({ datasourceUrl: url });
  const model = { model: prisma } as any;
  const repository = new AccessRepository(
    model,
    model,
    model,
    model,
    model,
    model,
    model,
    model,
    model
  );
  const manager = {
    getSocialIntegration: (identifier: string) =>
      identifier === 'x' ? { meteredPosts: { plugs: ['autoPlugPost'] } } : {},
  } as any;
  const notifications = { sendEmail: vi.fn(async () => undefined) };
  const limits = new LimitsService(repository, manager, notifications as any);
  const organizations = {
    disableOrEnableNonSuperAdminUsers: vi.fn(async () => undefined),
  };
  const integrations = { changeActiveCron: vi.fn(async () => undefined) };
  const access = new AccessService(
    repository,
    limits,
    organizations as any,
    integrations as any
  );

  const run = `billing-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  let count = 0;

  const createOrg = async (channels = 0, provider = 'youtube') => {
    const id = `${run}-${++count}`;
    await prisma.organization.create({ data: { id, name: id } });
    const user = await prisma.user.create({
      data: {
        id: `${id}-u`,
        email: `${id}@example.test`,
        providerName: 'LOCAL',
        timezone: 0,
      },
    });
    await prisma.userOrganization.create({
      data: { userId: user.id, organizationId: id, role: 'SUPERADMIN' },
    });
    for (let i = 0; i < channels; i++) {
      await addChannel(id, i, provider);
    }
    return { id, userId: user.id, email: user.email };
  };

  const addChannel = (orgId: string, index: number, provider = 'youtube') =>
    prisma.integration.create({
      data: {
        id: `${orgId}-c${index}`,
        internalId: `${orgId}-c${index}`,
        organizationId: orgId,
        name: `channel ${index}`,
        providerIdentifier: provider,
        type: 'social',
        token: 'fixture-token',
        createdAt: new Date(2026, 0, 1, 0, index),
      },
    });

  const enabled = async (orgId: string) =>
    (await repository.getEnabledChannels(orgId)).map((c) => c.id);

  const addPost = (
    orgId: string,
    integrationId: string,
    data: {
      id?: string;
      publishDate?: Date;
      state?: 'QUEUE' | 'DRAFT' | 'PUBLISHED';
      parentPostId?: string;
    } = {}
  ) =>
    prisma.post.create({
      data: {
        organizationId: orgId,
        integrationId,
        content: 'text',
        group: `${run}-g${++count}`,
        publishDate: new Date(),
        state: 'QUEUE',
        ...data,
      },
    });

  return {
    prisma,
    repository,
    limits,
    access,
    notifications,
    organizations,
    integrations,
    createOrg,
    addChannel,
    addPost,
    enabled,
  };
};

export const grant = (extra: Record<string, unknown> = {}) =>
  ({
    type: 'GRANT',
    channels: 5,
    postsPerMonth: null,
    aiImages: 3,
    xPosts: 2,
    teamMembers: true,
    textAi: true,
    ...extra,
  } as any);
