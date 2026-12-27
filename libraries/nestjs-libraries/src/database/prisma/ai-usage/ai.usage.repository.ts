import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  PrismaRepository,
  PrismaTransaction,
} from '@gitroom/nestjs-libraries/database/prisma/prisma.service';
import { AiKind } from '@gitroom/nestjs-libraries/ai/ai.config';

// What is stored about a call: who, which feature, which model, what it cost.
// Never what was asked or answered

export interface Reservation {
  organizationId: string;
  userId?: string;
  feature: string;
  kind: AiKind;
  model: string;
  reservedMicros: number;
  now: Date;
  callsPerMinute: number;
  quota?: { from: Date; to: Date; max: number };
  dailyMicros: number;
  monthlyMicros: number;
}

export type Refused = 'rate' | 'quota' | 'daily' | 'monthly';

export const startOfDay = (now: Date) =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
export const startOfMonth = (now: Date) =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

// calls that succeeded or are still running count against a plan
const counted = (
  organizationId: string,
  kind: AiKind,
  from: Date,
  to: Date
): Prisma.AiUsageWhereInput => ({
  organizationId,
  kind,
  status: { in: ['RESERVED', 'DONE'] },
  createdAt: { gte: from, lt: to },
});

@Injectable()
export class AiUsageRepository {
  constructor(
    private _usage: PrismaRepository<'aiUsage'>,
    private _notice: PrismaRepository<'aiNotice'>,
    private _organization: PrismaRepository<'organization'>,
    private _transaction: PrismaTransaction
  ) {}

  // One lock for the instance: the limits of the instance are shared by all, so
  // the check and the row it adds cannot be split by a call running beside it
  reserve(input: Reservation): Promise<{ id: string } | { refused: Refused }> {
    const { now } = input;

    return this._transaction.model.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('ai-usage'))`;

        if (
          input.userId &&
          (await tx.aiUsage.count({
            where: {
              userId: input.userId,
              createdAt: { gt: new Date(now.getTime() - 60_000) },
            },
          })) >= input.callsPerMinute
        ) {
          return { refused: 'rate' as const };
        }

        if (
          input.quota &&
          (await tx.aiUsage.count({
            where: counted(
              input.organizationId,
              input.kind,
              input.quota.from,
              input.quota.to
            ),
          })) >= input.quota.max
        ) {
          return { refused: 'quota' as const };
        }

        for (const [refused, from, max] of [
          ['daily', startOfDay(now), input.dailyMicros],
          ['monthly', startOfMonth(now), input.monthlyMicros],
        ] as const) {
          const { _sum } = await tx.aiUsage.aggregate({
            where: { createdAt: { gte: from } },
            _sum: { costMicros: true },
          });
          if ((_sum.costMicros || 0) + input.reservedMicros > max) {
            return { refused };
          }
        }

        return tx.aiUsage.create({
          data: {
            organizationId: input.organizationId,
            userId: input.userId,
            feature: input.feature,
            kind: input.kind,
            model: input.model,
            status: 'RESERVED',
            costMicros: input.reservedMicros,
            createdAt: now,
          },
          select: { id: true },
        });
      },
      { maxWait: 10_000, timeout: 10_000 }
    );
  }

  settle(
    id: string,
    data: {
      status: 'DONE' | 'FAILED' | 'RELEASED';
      costMicros: number;
      tokensIn?: number;
      tokensOut?: number;
    }
  ) {
    return this._usage.model.aiUsage.update({
      where: { id },
      data,
      select: { id: true },
    });
  }

  countCalls(organizationId: string, kind: AiKind, from: Date, to: Date) {
    return this._usage.model.aiUsage.count({
      where: counted(organizationId, kind, from, to),
    });
  }

  // true for the one caller that wrote the key first
  async claimNotice(key: string) {
    const { count } = await this._notice.model.aiNotice.createMany({
      data: [{ key }],
      skipDuplicates: true,
    });
    return count === 1;
  }

  releaseNotice(key: string) {
    return this._notice.model.aiNotice.deleteMany({ where: { key } });
  }

  async total(from: Date) {
    const where: Prisma.AiUsageWhereInput = {
      createdAt: { gte: from },
      status: { not: 'RELEASED' },
    };
    const [{ _sum }, calls] = await Promise.all([
      this._usage.model.aiUsage.aggregate({
        where,
        _sum: { costMicros: true },
      }),
      this._usage.model.aiUsage.count({ where }),
    ]);
    return { costMicros: _sum.costMicros || 0, calls };
  }

  byFeature(from: Date) {
    return this._usage.model.aiUsage.groupBy({
      by: ['feature'],
      where: { createdAt: { gte: from }, status: { not: 'RELEASED' } },
      _sum: { costMicros: true },
      _count: { _all: true },
      orderBy: { _sum: { costMicros: 'desc' } },
    });
  }

  byOrganization(from: Date) {
    return this._usage.model.aiUsage.groupBy({
      by: ['organizationId'],
      where: { createdAt: { gte: from }, status: { not: 'RELEASED' } },
      _sum: { costMicros: true },
      _count: { _all: true },
      orderBy: { _sum: { costMicros: 'desc' } },
      take: 50,
    });
  }

  organizationNames(ids: string[]) {
    return this._organization.model.organization.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true },
    });
  }
}
