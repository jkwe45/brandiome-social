import { Injectable } from '@nestjs/common';
import { NotificationService } from '@gitroom/nestjs-libraries/database/prisma/notifications/notification.service';
import { effectiveStatus, HashablePost } from './approval.hash';
import { heldMessage } from './approval.messages';
import { ApprovalStatusService } from './approval.status.service';
import { ApprovalsRepository } from './approvals.repository';

// Asked right before a post is published. Errors are never caught here: a check
// that cannot be made must not publish
@Injectable()
export class ApprovalGateService {
  constructor(
    private _approvalsRepository: ApprovalsRepository,
    private _statusService: ApprovalStatusService,
    private _notificationService: NotificationService
  ) {}

  // `sending` is the thread the workflow loaded and is about to publish. When
  // held, the post is a draft and the team was told, both only once
  async hold(orgId: string, postId: string, sending: HashablePost[]) {
    const record = await this._approvalsRepository.findByPost(orgId, postId);
    if (!record) {
      return false;
    }

    const thread = (await this._statusService.getThreads(orgId, [postId])).get(
      postId
    );
    const publishDate = thread?.posts[0].publishDate;
    const stored = thread
      ? effectiveStatus(record, { contentHash: thread.hash, publishDate })
      : 'OUTDATED';
    const loaded = (await this._statusService.hasher(sending))(sending);
    const status =
      stored === 'APPROVED' && loaded !== thread!.hash ? 'OUTDATED' : stored;
    if (status === 'APPROVED') {
      return false;
    }

    if (
      (await this._approvalsRepository.moveToDraft(orgId, postId)) &&
      thread
    ) {
      const { subject, message } = heldMessage(
        thread.posts[0].integration,
        status
      );
      await this._notificationService.inAppNotification(
        orgId,
        subject,
        message,
        true,
        false,
        'fail'
      );
    }

    return true;
  }
}
