import { Ability, AbilityBuilder, AbilityClass } from '@casl/ability';
import { isBillingEnabled } from '@gitroom/nestjs-libraries/services/billing/billing.enabled';
import { LimitsService } from '@gitroom/nestjs-libraries/database/prisma/access/limits.service';
import { Injectable } from '@nestjs/common';
import { pricing } from '@gitroom/nestjs-libraries/database/prisma/subscriptions/pricing';
import { SubscriptionService } from '@gitroom/nestjs-libraries/database/prisma/subscriptions/subscription.service';
import { PostsService } from '@gitroom/nestjs-libraries/database/prisma/posts/posts.service';
import { IntegrationService } from '@gitroom/nestjs-libraries/database/prisma/integrations/integration.service';
import { WebhooksService } from '@gitroom/nestjs-libraries/database/prisma/webhooks/webhooks.service';
import { AuthorizationActions, Sections } from './permission.exception.class';

export type AppAbility = Ability<[AuthorizationActions, Sections]>;

@Injectable()
export class PermissionsService {
  constructor(
    private _subscriptionService: SubscriptionService,
    private _postsService: PostsService,
    private _integrationService: IntegrationService,
    private _webhooksService: WebhooksService,
    private _limitsService: LimitsService
  ) {}
  async getPackageOptions(orgId: string) {
    const subscription =
      await this._subscriptionService.getSubscriptionByOrganizationId(orgId);

    if (isBillingEnabled()) {
      const limits = await this._limitsService.get(orgId);
      return {
        subscription,
        options: {
          ...pricing[limits.plan],
          channel: limits.channels,
          posts_per_month: limits.postsPerMonth ?? Number.MAX_SAFE_INTEGER,
          team_members: limits.teamMembers,
          ai: limits.textAi,
          image_generation_count: limits.aiImages,
          public_api: limits.publicApi,
          webhooks: limits.webhooks,
          autoPost: limits.autoPost,
        },
      };
    }

    const tier: string = subscription?.subscriptionTier || 'PRO';

    const { channel, ...all } = pricing[tier];
    return {
      subscription,
      options: {
        ...all,
        ...{ channel: tier === 'FREE' ? channel : -10 },
      },
    };
  }

  // how many more channels the plan takes, counted like the CHANNEL check
  // below; undefined when there is no limit
  async channelsLeft(orgId: string) {
    if (!isBillingEnabled()) {
      return undefined;
    }
    const { subscription, options } = await this.getPackageOptions(orgId);
    const used = (
      await this._integrationService.getIntegrationsList(orgId)
    ).filter((f) => !f.refreshNeeded).length;
    return (
      Math.max(options.channel || 0, subscription?.totalChannels || 0) - used
    );
  }

  async check(
    orgId: string,
    created_at: Date,
    permission: 'USER' | 'ADMIN' | 'SUPERADMIN',
    requestedPermission: Array<[AuthorizationActions, Sections]>,
    refreshChannelId?: string
  ) {
    const { can, build } = new AbilityBuilder<
      Ability<[AuthorizationActions, Sections]>
    >(Ability as AbilityClass<AppAbility>);

    const isAdmin = ['ADMIN', 'SUPERADMIN'].includes(permission);

    if (
      requestedPermission.length === 0 ||
      !isBillingEnabled()
    ) {
      for (const [action, section] of requestedPermission) {
        if (section === Sections.ADMIN && !isAdmin) {
          continue;
        }
        can(action, section);
      }
      return build({
        detectSubjectType: (item) =>
          // eslint-disable-next-line @typescript-eslint/ban-ts-comment
          // @ts-ignore
          item.constructor,
      });
    }

    const { subscription, options } = await this.getPackageOptions(orgId);
    for (const [action, section] of requestedPermission) {
      // check for the amount of channels
      if (section === Sections.CHANNEL) {
        // Refreshing an existing channel doesn't add a new one, so skip the limit check
        // but only if the channel actually belongs to this org
        if (refreshChannelId) {
          const existingIntegration =
            await this._integrationService.getIntegrationByInternalId(
              orgId,
              refreshChannelId
            );
          if (existingIntegration) {
            can(action, section);
            continue;
          }
        }

        const totalChannels = (
          await this._integrationService.getIntegrationsList(orgId)
        ).filter((f) => !f.refreshNeeded).length;

        // the effective limit already holds what the subscription bought
        if (options.channel > totalChannels) {
          can(action, section);
          continue;
        }
      }

      if (section === Sections.WEBHOOKS) {
        const totalWebhooks = await this._webhooksService.getTotal(orgId);
        if (totalWebhooks < options.webhooks) {
          can(AuthorizationActions.Create, section);
          continue;
        }
      }

      // the exact count, for the month each post falls in, is checked when the
      // posts are saved
      if (
        section === Sections.POSTS_PER_MONTH &&
        options.posts_per_month > 0
      ) {
        can(action, section);
        continue;
      }

      if (section === Sections.TEAM_MEMBERS && options.team_members) {
        can(action, section);
        continue;
      }

      if (section === Sections.ADMIN && isAdmin) {
        can(action, section);
        continue;
      }

      if (
        section === Sections.COMMUNITY_FEATURES &&
        options.community_features
      ) {
        can(action, section);
        continue;
      }

      if (
        section === Sections.FEATURED_BY_GITROOM &&
        options.featured_by_gitroom
      ) {
        can(action, section);
        continue;
      }

      if (section === Sections.AUTO_POST && options.autoPost) {
        can(action, section);
        continue;
      }

      if (section === Sections.APPROVALS && options.approvals) {
        can(action, section);
        continue;
      }

      if (section === Sections.REPORTS && options.reports) {
        can(action, section);
        continue;
      }

      if (section === Sections.AI && options.ai) {
        can(action, section);
        continue;
      }

      if (
        section === Sections.IMPORT_FROM_CHANNELS &&
        options.import_from_channels
      ) {
        can(action, section);
      }
    }

    return build({
      detectSubjectType: (item) =>
        // eslint-disable-next-line @typescript-eslint/ban-ts-comment
        // @ts-ignore
        item.constructor,
    });
  }
}
