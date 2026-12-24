import { Injectable } from '@nestjs/common';
import { IntegrationManager } from '@gitroom/nestjs-libraries/integrations/integration.manager';
import { NotificationService } from '@gitroom/nestjs-libraries/database/prisma/notifications/notification.service';
import { isBillingEnabled } from '@gitroom/nestjs-libraries/services/billing/billing.enabled';
import {
  AuthorizationActions,
  Sections,
  SubscriptionException,
} from '@gitroom/backend/services/auth/permissions/permission.exception.class';
import { AccessRepository } from './access.repository';
import { isActiveAccess, Limits, periodAt, resolveLimits } from './limits';

export const X_POSTS_CREDIT = 'x_posts';

// one integration of a request to save posts
export interface PostsToSave {
  integrationId: string;
  // the platform charges us for every post
  metered: boolean;
  // ids the request sends, saved posts among them are not counted twice
  ids: string[];
  parts: number;
  date: Date;
}

const limitHit = (section: Sections) =>
  new SubscriptionException({
    action: AuthorizationActions.Create,
    section,
  });

const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (char) => `&#${char.charCodeAt(0).toString(10)};`
  );

// The one place that says what an organization may do. Permissions, credits,
// channel counting, /user/self and the publishing all read it
@Injectable()
export class LimitsService {
  constructor(
    private _accessRepository: AccessRepository,
    private _integrationManager: IntegrationManager,
    private _notificationService: NotificationService
  ) {}

  async getContext(organizationId: string, now = new Date()) {
    const [sources, free] = await Promise.all([
      this._accessRepository.getLimitSources(organizationId),
      this._accessRepository.getFreeSettings(),
    ]);

    const subscription =
      sources?.subscription && !sources.subscription.deletedAt
        ? sources.subscription
        : null;
    const access = (sources?.accessGrants || []).filter((record) =>
      isActiveAccess(record, now)
    );

    return {
      limits: resolveLimits({ subscription, access, free, now }),
      // the day of the month the monthly counters start again
      anchor: subscription?.createdAt || sources?.createdAt || now,
      access,
      subscription,
    };
  }

  async get(organizationId: string): Promise<Limits> {
    return (await this.getContext(organizationId)).limits;
  }

  getFreeSettings() {
    return this._accessRepository.getFreeSettings();
  }

  private isMetered(providerIdentifier: string) {
    return !!this._integrationManager.getSocialIntegration(providerIdentifier)
      ?.meteredPosts;
  }

  private async meteredChannelIds(organizationId: string) {
    return (await this._accessRepository.getChannelProviders(organizationId))
      .filter((channel) => this.isMetered(channel.providerIdentifier))
      .map((channel) => channel.id);
  }

  // published (charged) plus still scheduled in the window
  private async countMetered(
    organizationId: string,
    period: { from: Date; to: Date },
    excludeIds?: string[]
  ) {
    const [published, queued] = await Promise.all([
      this._accessRepository.sumCredits(
        organizationId,
        X_POSTS_CREDIT,
        period.from,
        period.to
      ),
      this._accessRepository.countQueuedPosts(
        organizationId,
        await this.meteredChannelIds(organizationId),
        period.from,
        period.to,
        excludeIds
      ),
    ]);
    return published + queued;
  }

  async usage(organizationId: string) {
    const now = new Date();
    const { limits, anchor, access } = await this.getContext(
      organizationId,
      now
    );
    const period = periodAt(anchor, now);
    const [channels, posts, aiImages, xPosts] = await Promise.all([
      this._accessRepository.getEnabledChannels(organizationId),
      this._accessRepository.countPosts(organizationId, period.from, period.to),
      this._accessRepository.sumCredits(
        organizationId,
        'ai_images',
        period.from,
        period.to
      ),
      this.countMetered(organizationId, period),
    ]);

    return {
      limits,
      access,
      period,
      usage: { channels: channels.length, posts, aiImages, xPosts },
    };
  }

  // Before anything is saved: does every month the posts fall in still hold them
  async assertPostQuota(organizationId: string, posts: PostsToSave[]) {
    if (!isBillingEnabled()) {
      return;
    }

    // editing a post that is already out publishes nothing new
    const fresh: PostsToSave[] = [];
    for (const post of posts) {
      if (
        !post.ids.length ||
        !(await this._accessRepository.hasPublished(organizationId, post.ids))
      ) {
        fresh.push(post);
      }
    }
    if (!fresh.length) {
      return;
    }

    const { limits, anchor } = await this.getContext(organizationId);
    const exclude = fresh.flatMap((post) => post.ids);
    const months = new Map<number, PostsToSave[]>();
    for (const post of fresh) {
      const key = periodAt(anchor, post.date).from.getTime();
      months.set(key, [...(months.get(key) || []), post]);
    }

    for (const group of months.values()) {
      const period = periodAt(anchor, group[0].date);
      const added = group.reduce((all, post) => all + post.parts, 0);
      if (
        limits.postsPerMonth !== null &&
        (await this._accessRepository.countPosts(
          organizationId,
          period.from,
          period.to,
          exclude
        )) +
          added >
          limits.postsPerMonth
      ) {
        throw limitHit(Sections.POSTS_PER_MONTH);
      }

      const metered = group
        .filter((post) => post.metered)
        .reduce((all, post) => all + post.parts, 0);
      if (
        metered &&
        (await this.countMetered(organizationId, period, exclude)) + metered >
          limits.xPosts
      ) {
        throw limitHit(Sections.X_POSTS);
      }
    }
  }

  // A scheduled thread moved to another date lands in another month's count
  async assertDateChange(organizationId: string, postId: string, date: Date) {
    if (!isBillingEnabled()) {
      return;
    }

    const thread = await this._accessRepository.getThread(
      organizationId,
      postId
    );
    if (!thread.length) {
      return;
    }

    const metered = (await this.meteredChannelIds(organizationId)).includes(
      thread[0].integrationId
    );

    await this.assertPostQuota(organizationId, [
      {
        integrationId: thread[0].integrationId,
        metered,
        ids: thread.map((post) => post.id),
        parts: thread.length,
        date,
      },
    ]);
  }

  // Right before a post the platform charges for is sent. The key names the
  // publication, so a retry is not charged twice. Answers false when the
  // monthly limit is used up
  async reserveMeteredPost(organizationId: string, key: string) {
    if (!isBillingEnabled()) {
      return true;
    }

    const now = new Date();
    const { limits, anchor } = await this.getContext(organizationId, now);
    return this._accessRepository.reserveCredit({
      id: `${X_POSTS_CREDIT}_${key}`,
      organizationId,
      type: X_POSTS_CREDIT,
      ...periodAt(anchor, now),
      max: limits.xPosts,
    });
  }

  async releaseMeteredPost(organizationId: string, key: string) {
    if (!isBillingEnabled()) {
      return;
    }
    await this._accessRepository.releaseCredit(
      organizationId,
      `${X_POSTS_CREDIT}_${key}`
    );
  }

  // Channels above the limit are disabled, never deleted, the oldest stay. The
  // owner is written only by the call that disabled something
  async disableExcessChannels(organizationId: string, limit: number) {
    const channels = await this._accessRepository.getEnabledChannels(
      organizationId
    );
    const excess = channels.slice(Math.max(limit, 0));
    if (
      !excess.length ||
      !(await this._accessRepository.disableChannels(
        organizationId,
        excess.map((channel) => channel.id)
      ))
    ) {
      return [];
    }

    if (isBillingEnabled()) {
      await this.notifyDisabled(
        organizationId,
        limit,
        excess.map((channel) => channel.name)
      );
    }

    return excess.map((channel) => channel.id);
  }

  private async notifyDisabled(
    organizationId: string,
    limit: number,
    names: string[]
  ) {
    try {
      const email = await this._accessRepository.getOwnerEmail(organizationId);
      if (!email) {
        return;
      }
      await this._notificationService.sendEmail(
        email,
        'Some of your channels were turned off',
        `Your plan now includes ${limit} channel(s), so these channels were turned off: ${names
          .map(escapeHtml)
          .join(
            ', '
          )}. Nothing was deleted. You can choose which channels stay on, or see the plans at <a href="${
          process.env.FRONTEND_URL
        }/billing">${process.env.FRONTEND_URL}/billing</a>.`
      );
    } catch (err) {
      console.error(
        `Could not send the disabled channels email for ${organizationId}`
      );
    }
  }
}
