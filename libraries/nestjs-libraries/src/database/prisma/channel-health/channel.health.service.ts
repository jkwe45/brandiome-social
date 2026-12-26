import { Injectable } from '@nestjs/common';
import { PostFailure } from '@prisma/client';
import { IntegrationManager } from '@gitroom/nestjs-libraries/integrations/integration.manager';
import {
  ChannelHealthRepository,
  ChannelRow,
} from './channel.health.repository';
import { cannotRenew, FailureView, failureView } from './failure.view';

const DAY = 24 * 60 * 60 * 1000;
export const WARN_AHEAD = 7 * DAY;
const LIST_DAYS = 30 * DAY;
const LIST_SIZE = 100;
// deleted posts drop out of what was read
const SCAN_SIZE = 500;

@Injectable()
export class ChannelHealthService {
  constructor(
    private _repository: ChannelHealthRepository,
    private _integrationManager: IntegrationManager
  ) {}

  async failures(organizationId: string) {
    const recent = await this._repository.findRecentFailures(
      organizationId,
      new Date(Date.now() - LIST_DAYS),
      SCAN_SIZE
    );
    return { failures: (await this.views(recent)).slice(0, LIST_SIZE) };
  }

  async channels(organizationId: string) {
    const [channels, published, failures] = await Promise.all([
      this._repository.findChannels(organizationId),
      this._repository.findLastPublished(organizationId),
      this._repository.findRecentFailures(
        organizationId,
        new Date(0),
        SCAN_SIZE
      ),
    ]);
    const views = await this.views(failures);

    return {
      channels: channels.map((channel) => {
        const lastPublishedAt = published.get(channel.id) || null;
        const lastFailure =
          views.find((view) => view.integration.id === channel.id) || null;
        const expiresAt = this.expiry(channel);

        return {
          id: channel.id,
          name: channel.name,
          picture: channel.picture || '',
          providerIdentifier: channel.providerIdentifier,
          customer: channel.customer,
          state: this.state(channel, expiresAt, lastPublishedAt, lastFailure),
          expiresAt: expiresAt?.toISOString() || null,
          lastPublishedAt: lastPublishedAt?.toISOString() || null,
          lastFailure,
        };
      }),
    };
  }

  // only for access the system cannot renew
  private expiry(channel: ChannelRow) {
    const provider = this._integrationManager.getSocialIntegration(
      channel.providerIdentifier
    );
    return cannotRenew(provider, channel) ? channel.tokenExpiration : null;
  }

  private state(
    channel: ChannelRow,
    expiresAt: Date | null,
    lastPublishedAt: Date | null,
    lastFailure: FailureView | null
  ) {
    if (channel.disabled) {
      return 'DISABLED';
    }
    if (channel.refreshNeeded || channel.inBetweenSteps) {
      return 'RECONNECT';
    }
    if (
      lastFailure &&
      (!lastPublishedAt || new Date(lastFailure.createdAt) > lastPublishedAt)
    ) {
      return 'FAILING';
    }
    return expiresAt && expiresAt.getTime() <= Date.now() + WARN_AHEAD
      ? 'EXPIRING'
      : 'OK';
  }

  // newest first, without the posts that are gone
  private async views(failures: PostFailure[]) {
    const postIds = [...new Set(failures.map((failure) => failure.postId))];
    const [posts, latest] = await Promise.all([
      this._repository.findPosts(postIds),
      this._repository.findLatestIds(postIds),
    ]);
    const byId = new Map(posts.map((post) => [post.id, post]));

    return failures.flatMap((failure) => {
      const post = byId.get(failure.postId);
      return post && !post.deletedAt
        ? [failureView(failure, post, latest.has(failure.id))]
        : [];
    });
  }
}
