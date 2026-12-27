import { Injectable } from '@nestjs/common';
import { Organization } from '@prisma/client';
import { aiAllowed } from '@gitroom/helpers/utils/ai.mode';
import { isBillingEnabled } from '@gitroom/nestjs-libraries/services/billing/billing.enabled';
import { LimitsService } from '@gitroom/nestjs-libraries/database/prisma/access/limits.service';
import { SubscriptionService } from '@gitroom/nestjs-libraries/database/prisma/subscriptions/subscription.service';
import { AiUsageService } from '@gitroom/nestjs-libraries/database/prisma/ai-usage/ai.usage.service';

const UNLIMITED = { limit: null as number | null, left: null as number | null };

// what the dashboard shows: is AI on for this person, what is left this month
@Injectable()
export class AiStatusService {
  constructor(
    private _usage: AiUsageService,
    private _limitsService: LimitsService,
    private _subscriptionService: SubscriptionService
  ) {}

  private async pictures(organization: Organization) {
    if (!isBillingEnabled()) {
      return UNLIMITED;
    }
    const [limits, { credits }] = await Promise.all([
      this._limitsService.get(organization.id),
      this._subscriptionService.checkCredits(organization),
    ]);
    return { limit: limits.aiImages, left: Math.max(credits, 0) };
  }

  async status(
    organization: Organization,
    user: { isSuperAdmin?: boolean | null }
  ) {
    if (!aiAllowed(user.isSuperAdmin)) {
      return { enabled: false, texts: UNLIMITED, pictures: UNLIMITED };
    }
    const [texts, pictures] = await Promise.all([
      this._usage.textUsage(organization.id),
      this.pictures(organization),
    ]);
    return { enabled: true, texts, pictures };
  }
}
