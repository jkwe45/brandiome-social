import { Injectable, Logger } from '@nestjs/common';
import { IntegrationManager } from '@gitroom/nestjs-libraries/integrations/integration.manager';
import { alertsToken } from '@gitroom/nestjs-libraries/services/telegram-alerts/telegram.alerts.config';
import {
  channelMessage,
  Recipient,
  stuckMessage,
} from '@gitroom/nestjs-libraries/services/telegram-alerts/telegram.alerts.messages';
import { AlertDeliveryService } from './alert.delivery.service';
import { AlertsRepository } from './alerts.repository';
import {
  ChannelHealthRepository,
  ChannelRow,
} from './channel.health.repository';
import { WARN_AHEAD } from './channel.health.service';
import { cannotRenew } from './failure.view';
import { channelHealthUrl, postUrl } from './links';

const HOUR = 60 * 60 * 1000;
// publishing may take half an hour
const LATE_AFTER = HOUR;
// older ones are history, not news
const LOOK_BACK = 7 * 24 * HOUR;
const BATCH = 500;
// the sweep runs inside an activity with its own time limit
const TIME_BUDGET = 2 * 60 * 1000;

interface Warning {
  integrationId: string;
  organizationId: string;
  kind: 'reconnect' | 'expiring' | 'stuck';
  key: string;
  text: (to: Recipient) => string;
}

const channelFields = (channel: ChannelRow) => ({
  name: channel.name,
  platform: channel.providerIdentifier,
  url: channelHealthUrl(),
});

@Injectable()
export class ChannelWarningService {
  private _logger = new Logger(ChannelWarningService.name);

  constructor(
    private _repository: ChannelHealthRepository,
    private _alertsRepository: AlertsRepository,
    private _delivery: AlertDeliveryService,
    private _integrationManager: IntegrationManager
  ) {}

  // Hourly. Each warning is sent once, and only marked as sent when there was
  // somebody to send it to
  async sweep(now = new Date()) {
    await this._repository.dropDetailsOfDeletedPosts(
      new Date(now.getTime() - 30 * 24 * HOUR)
    );
    if (!alertsToken()) {
      return;
    }
    await this.forgetReconnected();

    const warnings = [
      ...(await this.disconnected()),
      ...(await this.expiring(now)),
      ...(await this.late(now)),
    ];
    const deadline = Date.now() + TIME_BUDGET;
    for (const { text, ...warning } of warnings) {
      if (Date.now() > deadline) {
        return;
      }
      try {
        const recipients = await this._delivery.recipients(
          warning.organizationId,
          warning.integrationId
        );
        if (
          recipients.length &&
          (await this._alertsRepository.claimWarning(warning))
        ) {
          await this._delivery.sendTo(recipients, (to) => ({ text: text(to) }));
        }
      } catch (err) {
        this._logger.error(
          `Could not send a ${warning.kind} warning: ${(err as Error)?.name}`
        );
      }
    }
  }

  // a channel that lost access again is warned about again
  private async forgetReconnected() {
    const sent = await this._alertsRepository.findWarnings('reconnect');
    if (!sent.length) {
      return;
    }
    const connected = new Set(
      (
        await this._repository.findConnected(sent.map((w) => w.integrationId))
      ).map((channel) => channel.id)
    );
    await this._alertsRepository.deleteWarnings(
      sent.filter((w) => connected.has(w.integrationId)).map((w) => w.id)
    );
  }

  private async disconnected(): Promise<Warning[]> {
    const channels = await this._repository.findDisconnected(BATCH);
    return channels.map((channel) => ({
      integrationId: channel.id,
      organizationId: channel.organizationId,
      kind: 'reconnect',
      key: channel.id,
      text: (to) => channelMessage(to, channelFields(channel)),
    }));
  }

  private async expiring(now: Date): Promise<Warning[]> {
    const channels = await this._repository.findExpiring(
      new Date(now.getTime() - LOOK_BACK),
      new Date(now.getTime() + WARN_AHEAD)
    );
    return channels
      .filter((channel) =>
        cannotRenew(
          this._integrationManager.getSocialIntegration(
            channel.providerIdentifier
          ),
          channel
        )
      )
      .map((channel) => ({
        integrationId: channel.id,
        organizationId: channel.organizationId,
        kind: 'expiring',
        key: `${channel.id}:${channel
          .tokenExpiration!.toISOString()
          .slice(0, 10)}`,
        text: (to) =>
          channelMessage(to, {
            ...channelFields(channel),
            expiresAt: channel.tokenExpiration!,
          }),
      }));
  }

  private async late(now: Date): Promise<Warning[]> {
    const posts = await this._repository.findLatePosts(
      new Date(now.getTime() - LOOK_BACK),
      new Date(now.getTime() - LATE_AFTER),
      BATCH
    );
    // a retried post keeps its old date and is only now being published
    const retried = await this._repository.findRetriedSince(
      posts.map((post) => post.id),
      new Date(now.getTime() - LATE_AFTER)
    );
    return posts
      .filter((post) => !retried.has(post.id))
      .map((post) => ({
        integrationId: post.integration.id,
        organizationId: post.organizationId,
        kind: 'stuck',
        key: `${post.id}:${post.publishDate.getTime()}`,
        text: (to) =>
          stuckMessage(to, {
            channel: post.integration.name,
            platform: post.integration.providerIdentifier,
            content: post.content,
            publishDate: post.publishDate,
            url: postUrl(post.id),
          }),
      }));
  }
}
