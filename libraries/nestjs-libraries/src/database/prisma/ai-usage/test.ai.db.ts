// The real repository and service over the throwaway database
import { PrismaClient } from '@prisma/client';
import { vi } from 'vitest';
import { AiUsageRepository } from './ai.usage.repository';
import { AiUsageService } from './ai.usage.service';

export const databaseUrl = process.env.AI_TEST_DATABASE_URL;

export const setup = () => {
  const prisma = new PrismaClient({ datasourceUrl: databaseUrl });
  const model = { model: prisma } as any;
  const repository = new AiUsageRepository(model, model, model, model);
  const state = {
    texts: 3 as number,
    anchor: new Date('2026-01-15T00:00:00Z'),
  };
  const limits = {
    getContext: vi.fn(async () => ({
      limits: { aiTexts: state.texts, aiImages: 5 },
      anchor: state.anchor,
    })),
  };
  const notifications = { sendEmail: vi.fn(async () => undefined) };
  const service = new AiUsageService(
    repository,
    limits as any,
    notifications as any
  );

  const clear = async () => {
    await prisma.aiUsage.deleteMany({});
    await prisma.aiNotice.deleteMany({});
  };

  return { prisma, repository, service, state, limits, notifications, clear };
};

export const actor = (extra: Record<string, unknown> = {}) => ({
  organizationId: 'ai-org',
  userId: 'ai-user',
  isSuperAdmin: false,
  ...extra,
});
