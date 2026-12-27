import { Injectable, Logger } from '@nestjs/common';
import { Integration } from '@prisma/client';
import dayjs from 'dayjs';
import { InboxRepository } from '@gitroom/nestjs-libraries/database/prisma/inbox/inbox.repository';
import { IntegrationManager } from '@gitroom/nestjs-libraries/integrations/integration.manager';
import { RefreshIntegrationService } from '@gitroom/nestjs-libraries/integrations/refresh.integration.service';
import { InboxError } from '@gitroom/nestjs-libraries/integrations/social/social.integrations.interface';
import { PolledAutomationRepository } from './polled.automation.repository';
import { DAILY_CAP_REASON, POLLED_NETWORKS } from './polled.automations';

type Run = {
  id: string;
  organizationId: string;
  integrationId: string;
  platform: string;
  accountId: string;
  eventId: string;
};

export type PolledSend =
  | { skipped: string }
  | { failed: string; code: string }
  | { commentId: string; save: () => Promise<void> };

// Sends the automatic reply of a comment the inbox holds, at most once, and
// keeps the inbox the way a manual reply does
@Injectable()
export class PolledReplyService {
  private _logger = new Logger(PolledReplyService.name);

  constructor(
    private _inboxRepository: InboxRepository,
    private _polledRepository: PolledAutomationRepository,
    private _integrationManager: IntegrationManager,
    private _refreshIntegrationService: RefreshIntegrationService
  ) {}

  async overDailyCap(run: Run) {
    return (
      (await this._polledRepository.countRecentSends(
        run.platform,
        run.accountId,
        dayjs().subtract(24, 'hour').toDate()
      )) >= (POLLED_NETWORKS[run.platform]?.dailyCap || 0)
    );
  }

  // only a token past its date is renewed, never because of what the platform
  // answered to a reply
  private async token(integration: Integration) {
    const provider = this._integrationManager.getSocialIntegration(
      integration.providerIdentifier
    );
    if (
      provider.noRefreshBeforeCall ||
      !integration.tokenExpiration ||
      integration.tokenExpiration.getTime() > Date.now()
    ) {
      return integration;
    }

    const refreshed = await this._refreshIntegrationService.refresh(
      integration
    );
    return refreshed && refreshed.accessToken
      ? { ...integration, token: refreshed.accessToken }
      : null;
  }

  async send(
    run: Run,
    integration: Integration,
    message: string
  ): Promise<PolledSend> {
    if (await this.overDailyCap(run)) {
      return { skipped: DAILY_CAP_REASON };
    }

    const stored = await this._inboxRepository.getStoredComment(
      run.organizationId,
      run.integrationId,
      run.eventId
    );
    if (!stored) {
      return {
        skipped: 'The comment was deleted or could not be confirmed',
      };
    }
    if (stored.answeredAt || stored.resolvedAt || stored.replyState) {
      return { skipped: 'The comment was already answered' };
    }

    const provider = this._integrationManager.getSocialIntegration(
      integration.providerIdentifier
    );
    if (stored.isOwn || !stored.canReply || !provider.inboxReply) {
      return { skipped: 'This comment cannot be replied to' };
    }
    if (message.length > (provider.inboxReplyMaxLength || Infinity)) {
      return { skipped: 'The reply is too long for this network' };
    }

    const current = await this.token(integration);
    if (!current) {
      return { failed: 'The channel must be reconnected', code: 'auth' };
    }

    // the same claim a manual send takes: of the two only one goes out
    if (
      !(await this._inboxRepository.claimReply(
        run.organizationId,
        stored.id,
        run.id,
        false
      ))
    ) {
      return { skipped: 'The comment was already answered' };
    }

    let commentId: string;
    try {
      ({ commentId } = await provider.inboxReply(
        current,
        {
          commentId: stored.commentId,
          threadId: stored.threadId,
          postId: stored.postId,
        },
        message
      ));
    } catch (err: any) {
      const code = err instanceof InboxError ? err.code : 'uncertain';
      // only the message: the error objects of the clients carry tokens
      this._logger.warn(`Auto reply of run ${run.id} failed: ${err?.message}`);
      await this._inboxRepository.setReplyState(
        run.organizationId,
        stored.id,
        code === 'uncertain' ? 'UNKNOWN' : 'FAILED'
      );
      return {
        failed:
          err instanceof InboxError
            ? err.message
            : 'The reply could not be sent',
        code,
      };
    }

    return {
      commentId,
      save: async () => {
        await this._inboxRepository.setReplyState(
          run.organizationId,
          stored.id,
          'SENT'
        );
        await this._inboxRepository.saveComments(
          run.organizationId,
          run.integrationId,
          [
            {
              commentId,
              threadId: stored.threadId,
              parentId: stored.commentId,
              postId: stored.postId,
              postTitle: stored.postTitle || undefined,
              postUrl: stored.postUrl || undefined,
              authorName: integration.name,
              authorPicture: integration.picture || undefined,
              text: message,
              publishedAt: new Date(),
              isOwn: true,
              canReply: true,
            },
          ]
        );
      },
    };
  }
}
