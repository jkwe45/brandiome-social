import { Injectable, Logger } from '@nestjs/common';
import { PostFailure } from '@prisma/client';
import { IntegrationManager } from '@gitroom/nestjs-libraries/integrations/integration.manager';
import {
  failureMessage,
  texts,
} from '@gitroom/nestjs-libraries/services/telegram-alerts/telegram.alerts.messages';
import { AlertDeliveryService } from './alert.delivery.service';
import { ChannelHealthRepository, PostRow } from './channel.health.repository';
import { PostFailureReport } from './failure.types';
import { canRetry } from './failure.view';
import { postUrl } from './links';

const DETAIL_LENGTH = 500;

const parse = (value: string | null, fallback: unknown) => {
  try {
    return JSON.parse(value || '') ?? fallback;
  } catch (err) {
    return fallback;
  }
};

@Injectable()
export class FailureReportService {
  private _logger = new Logger(FailureReportService.name);

  constructor(
    private _repository: ChannelHealthRepository,
    private _delivery: AlertDeliveryService,
    private _integrationManager: IntegrationManager
  ) {}

  // `runKey` names the failed run: one row and one alert for it. The alert is
  // handed back still being sent, publishing does not wait for Telegram
  async report(report: PostFailureReport, runKey: string) {
    const post = await this._repository.findPost(
      report.organizationId,
      report.postId
    );
    if (!post || post.deletedAt) {
      return undefined;
    }

    const failure = await this._repository.createFailure({
      organizationId: report.organizationId,
      postId: post.id,
      integrationId: post.integration.id,
      runKey,
      ...this.verdict(report, post),
      detail: report.error?.slice(0, DETAIL_LENGTH) || null,
    });
    if (!failure) {
      return undefined;
    }

    return {
      sending: this.alert(failure, post).catch((err) => {
        this._logger.error(
          `Could not send a failure alert: ${(err as Error)?.name}`
        );
      }),
    };
  }

  // what the workflow cannot see: a part that is already out
  private verdict(report: PostFailureReport, post: PostRow) {
    const { outcome, reason, sent } = report;
    if (outcome !== 'NOT_PUBLISHED') {
      return { outcome, reason };
    }
    if (post.releaseId) {
      return { outcome: 'PARTIAL' as const, reason };
    }
    const provider = this._integrationManager.getSocialIntegration(
      post.integration.providerIdentifier
    );
    const several =
      sent &&
      provider?.splitsIntoSeveralPosts?.(
        parse(post.settings, {}),
        (parse(post.image, []) as unknown[]).length
      );
    return several
      ? { outcome: 'UNKNOWN' as const, reason: 'unconfirmed' as const }
      : { outcome, reason };
  }

  private async alert(failure: PostFailure, post: PostRow) {
    const recipients = await this._delivery.recipients(
      failure.organizationId,
      post.integration.id
    );
    const retry = canRetry(failure, post, true);

    await this._delivery.sendTo(recipients, (to) => ({
      text: failureMessage(
        to,
        {
          channel: post.integration.name,
          platform: post.integration.providerIdentifier,
          content: post.content,
          publishDate: post.publishDate,
          url: postUrl(post.id),
        },
        {
          reason: failure.reason as PostFailureReport['reason'],
          outcome: failure.outcome,
          detail: failure.detail,
        }
      ),
      buttons: retry
        ? [
            {
              text: texts(to.language).retry,
              callback_data: `retry:${failure.id}`,
            },
          ]
        : undefined,
    }));
  }
}
