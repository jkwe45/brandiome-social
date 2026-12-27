import { Injectable, Logger } from '@nestjs/common';
import { aiAllowed } from '@gitroom/helpers/utils/ai.mode';
import { isBillingEnabled } from '@gitroom/nestjs-libraries/services/billing/billing.enabled';
import { LimitsService } from '@gitroom/nestjs-libraries/database/prisma/access/limits.service';
import { periodAt } from '@gitroom/nestjs-libraries/database/prisma/access/limits';
import { NotificationService } from '@gitroom/nestjs-libraries/database/prisma/notifications/notification.service';
import { AiProviderError } from '@gitroom/nestjs-libraries/ai/openrouter.client';
import { aiRefused } from '@gitroom/nestjs-libraries/ai/ai.errors';
import {
  AI_CALLS_PER_MINUTE,
  AI_RESERVATION_MICROS,
  AiKind,
  aiDailyUsd,
  aiMonthlyUsd,
  toMicros,
  toUsd,
} from '@gitroom/nestjs-libraries/ai/ai.config';
import {
  AiUsageRepository,
  Refused,
  startOfDay,
  startOfMonth,
} from './ai.usage.repository';

// who asks, taken from the session and never from the request
export interface AiActor {
  organizationId: string;
  userId?: string;
  isSuperAdmin?: boolean;
}

export interface AiCall extends AiActor {
  feature: string;
  kind: AiKind;
  model: string;
}

export interface AiResult<T> {
  // null: the provider answered, but with nothing that can be used
  value: T | null;
  costUsd?: number;
  tokensIn: number;
  tokensOut: number;
}

// The one gate to every paid AI call
@Injectable()
export class AiUsageService {
  private _logger = new Logger(AiUsageService.name);

  constructor(
    private _repository: AiUsageRepository,
    private _limitsService: LimitsService,
    private _notificationService: NotificationService
  ) {}

  async run<T>(input: AiCall, call: () => Promise<AiResult<T>>): Promise<T> {
    if (!aiAllowed(input.isSuperAdmin)) {
      throw aiRefused('AI_OFF');
    }

    const id = await this.reserve(input);
    const reserved = AI_RESERVATION_MICROS[input.kind];

    let result: AiResult<T>;
    try {
      result = await call();
    } catch (err) {
      return this.fail(id, reserved, err);
    }

    await this.settle(id, {
      status: result.value === null ? 'FAILED' : 'DONE',
      costMicros:
        result.costUsd === undefined ? reserved : toMicros(result.costUsd),
      tokensIn: result.tokensIn,
      tokensOut: result.tokensOut,
    });

    if (result.value === null) {
      throw aiRefused('AI_UNAVAILABLE');
    }
    return result.value;
  }

  // the plan's texts a month, null when nothing limits them
  private async textQuota(organizationId: string, now: Date) {
    if (!isBillingEnabled()) {
      return undefined;
    }
    const { limits, anchor } = await this._limitsService.getContext(
      organizationId,
      now
    );
    return { ...periodAt(anchor, now), max: limits.aiTexts };
  }

  // a store that cannot be read or written refuses: nothing is spent unmetered
  private async reserve(input: AiCall) {
    const now = new Date();
    let outcome: { id: string } | { refused: Refused };
    try {
      outcome = await this._repository.reserve({
        organizationId: input.organizationId,
        userId: input.userId,
        feature: input.feature,
        kind: input.kind,
        model: input.model,
        reservedMicros: AI_RESERVATION_MICROS[input.kind],
        now,
        callsPerMinute: AI_CALLS_PER_MINUTE,
        // pictures are counted by the image credits of the plan
        quota:
          input.kind === 'text'
            ? await this.textQuota(input.organizationId, now)
            : undefined,
        dailyMicros: toMicros(aiDailyUsd()),
        monthlyMicros: toMicros(aiMonthlyUsd()),
      });
    } catch (err: any) {
      this._logger.error(`AI usage store failed: ${err?.code || err?.name}`);
      throw aiRefused('AI_UNAVAILABLE');
    }

    if ('id' in outcome) {
      return outcome.id;
    }
    if (outcome.refused === 'rate') {
      throw aiRefused('AI_BUSY');
    }
    if (outcome.refused === 'quota') {
      throw aiRefused('AI_LIMIT');
    }

    const daily = outcome.refused === 'daily';
    const since = daily ? startOfDay(now) : startOfMonth(now);
    await this.notify(
      `${outcome.refused}:${since.toISOString().slice(0, 10)}`,
      `AI ${daily ? 'daily' : 'monthly'} spending limit reached`,
      `AI requests are refused: the ${daily ? 'daily' : 'monthly'} limit of ${
        daily ? aiDailyUsd() : aiMonthlyUsd()
      } USD (${daily ? 'AI_DAILY_USD' : 'AI_MONTHLY_USD'}) is reached.`
    );
    throw aiRefused('AI_UNAVAILABLE');
  }

  private async fail(
    id: string,
    reserved: number,
    err: unknown
  ): Promise<never> {
    const provider = err instanceof AiProviderError ? err : undefined;
    const free = !!provider && !provider.charged;
    await this.settle(id, {
      status: free ? 'RELEASED' : 'FAILED',
      costMicros: free ? 0 : reserved,
    });
    this._logger.warn(`AI call failed: ${provider?.status ?? 'no answer'}`);

    if (provider?.status === 402) {
      await this.notify(
        `nocredit:${startOfDay(new Date()).toISOString().slice(0, 10)}`,
        'The AI key has no credit left',
        'OpenRouter refused a request with 402: add credit to the key.'
      );
    }
    throw aiRefused(
      provider?.status === 400 || provider?.status === 403
        ? 'AI_REJECTED'
        : 'AI_UNAVAILABLE'
    );
  }

  // a row that could not be settled stays reserved, so it keeps counting
  private async settle(
    id: string,
    data: Parameters<AiUsageRepository['settle']>[1]
  ) {
    try {
      await this._repository.settle(id, data);
    } catch (err: any) {
      this._logger.error(`AI usage not settled: ${err?.code || err?.name}`);
    }
  }

  // once per key. A letter that could not be sent is tried again next time
  private async notify(key: string, subject: string, text: string) {
    try {
      const to =
        process.env.BILLING_ADMIN_EMAIL || process.env.EMAIL_FROM_ADDRESS;
      if (!to || !(await this._repository.claimNotice(key))) {
        return;
      }
      try {
        await this._notificationService.sendEmail(to, subject, text);
      } catch (err) {
        await this._repository.releaseNotice(key);
        throw err;
      }
    } catch (err) {
      this._logger.error(`Could not send the AI notice ${key}`);
    }
  }

  // what a plan still has this month, nulls when nothing limits it
  async textUsage(organizationId: string) {
    const quota = await this.textQuota(organizationId, new Date());
    if (!quota) {
      return { limit: null, left: null };
    }
    const used = await this._repository.countCalls(
      organizationId,
      'text',
      quota.from,
      quota.to
    );
    return { limit: quota.max, left: Math.max(quota.max - used, 0) };
  }

  // for the superadmin
  async summary(now = new Date()) {
    const [today, month, features, organizations] = await Promise.all([
      this._repository.total(startOfDay(now)),
      this._repository.total(startOfMonth(now)),
      this._repository.byFeature(startOfMonth(now)),
      this._repository.byOrganization(startOfMonth(now)),
    ]);
    const names = new Map(
      (
        await this._repository.organizationNames(
          organizations.map((row) => row.organizationId)
        )
      ).map((row) => [row.id, row.name])
    );
    const spent = (total: { costMicros: number; calls: number }) => ({
      costUsd: toUsd(total.costMicros),
      calls: total.calls,
    });

    return {
      limits: { dailyUsd: aiDailyUsd(), monthlyUsd: aiMonthlyUsd() },
      today: spent(today),
      month: spent(month),
      features: features.map((row) => ({
        feature: row.feature,
        costUsd: toUsd(row._sum.costMicros || 0),
        calls: row._count._all,
      })),
      organizations: organizations.map((row) => ({
        organizationId: row.organizationId,
        name: names.get(row.organizationId) || '',
        costUsd: toUsd(row._sum.costMicros || 0),
        calls: row._count._all,
      })),
    };
  }
}
