import { Injectable, Logger } from '@nestjs/common';
import { Integration } from '@prisma/client';
import { polledAutomationsEnabled } from '@gitroom/helpers/utils/automations.enabled';
import { InboxRepository } from '@gitroom/nestjs-libraries/database/prisma/inbox/inbox.repository';
import { InboxComment } from '@gitroom/nestjs-libraries/integrations/social/social.integrations.interface';
import { AutomationService } from './automation.service';
import { canBeAnswered, isPolledPlatform } from './polled.automations';

type Channel = Pick<
  Integration,
  'id' | 'name' | 'providerIdentifier' | 'internalId'
>;

// The inbox sync's way into the automations. Nothing here throws: a failed
// automation never breaks the sync
@Injectable()
export class PolledAutomationService {
  private _logger = new Logger(PolledAutomationService.name);

  constructor(
    private _inboxRepository: InboxRepository,
    private _automationService: AutomationService
  ) {}

  // Asked before the read comments are stored: the ones an automation may
  // answer that are not stored yet. None on the first sync of a channel
  async newComments(channel: Channel, comments: InboxComment[]) {
    try {
      if (
        !polledAutomationsEnabled() ||
        !isPolledPlatform(channel.providerIdentifier)
      ) {
        return [];
      }

      const candidates = comments.filter((comment) => canBeAnswered(comment));
      if (
        !candidates.length ||
        !(await this._inboxRepository.hasSynced(channel.id))
      ) {
        return [];
      }

      const known = await this._inboxRepository.getKnown(
        channel.id,
        candidates.map((comment) => comment.commentId)
      );
      return candidates.filter((comment) => !known[comment.commentId]);
    } catch (err: any) {
      this._logger.warn(
        `Auto replies of channel ${channel.id} skipped: ${err?.message}`
      );
      return [];
    }
  }

  // Asked after they are stored: the team may have answered some already
  async answer(
    organizationId: string,
    channel: Channel,
    comments: InboxComment[]
  ) {
    if (!comments.length) {
      return;
    }

    try {
      const waiting = await this._inboxRepository.getWaitingComments(
        organizationId,
        channel.id,
        comments.map((comment) => comment.commentId)
      );
      for (const item of waiting) {
        await this._automationService
          .queuePolledComment({ ...channel, organizationId }, item)
          .catch((err) =>
            this._logger.warn(
              `Auto reply to ${item.commentId} not queued: ${err?.message}`
            )
          );
      }
    } catch (err: any) {
      this._logger.warn(
        `Auto replies of channel ${channel.id} failed: ${err?.message}`
      );
    }
  }
}
