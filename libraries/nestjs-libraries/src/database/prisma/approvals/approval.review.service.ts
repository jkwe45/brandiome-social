import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PostApproval } from '@prisma/client';
import { NotificationService } from '@gitroom/nestjs-libraries/database/prisma/notifications/notification.service';
import { PostsRepository } from '@gitroom/nestjs-libraries/database/prisma/posts/posts.repository';
import { ApprovalDecisionDto } from '@gitroom/nestjs-libraries/dtos/approvals/approvals.dto';
import { versionOf } from './approval.hash';
import { decisionMessage } from './approval.messages';
import {
  approvalInfo,
  ApprovalStatusService,
  Thread,
} from './approval.status.service';
import { mediaView } from './approval.views';
import { ApprovalsRepository, DecisionData } from './approvals.repository';

const TOKEN = /^[A-Za-z0-9_-]{43}$/;

const notFound = () => new NotFoundException('Not found');

const isUnpublished = (state: string) => state === 'QUEUE' || state === 'DRAFT';

// What the client does with the link, without an account. Everything answered
// here is listed field by field: nothing internal leaves
@Injectable()
export class ApprovalReviewService {
  private readonly _logger = new Logger(ApprovalReviewService.name);

  constructor(
    private _approvalsRepository: ApprovalsRepository,
    private _statusService: ApprovalStatusService,
    private _postsRepository: PostsRepository,
    private _notificationService: NotificationService
  ) {}

  private async openLink(token: string) {
    const link = TOKEN.test(token)
      ? await this._approvalsRepository.findOpenLink(token)
      : null;
    if (!link) {
      throw notFound();
    }
    return link;
  }

  async view(token: string) {
    const link = await this.openLink(token);
    const ids = (await this._approvalsRepository.findLinkPosts([link.id])).map(
      (item) => item.postId
    );
    const [records, threads] = await Promise.all([
      this._approvalsRepository.findByPosts(link.organizationId, ids),
      this._statusService.getThreads(link.organizationId, ids),
    ]);
    const now = new Date();

    return {
      name: link.name,
      posts: records
        .filter((record) => threads.has(record.postId))
        .map((record) =>
          this.postView(record, threads.get(record.postId)!, now)
        )
        .sort((a, b) => a.publishDate.getTime() - b.publishDate.getTime()),
    };
  }

  private postView(record: PostApproval, thread: Thread, now: Date) {
    const [root] = thread.posts;
    const decidable = isUnpublished(root.state);

    return {
      id: root.id,
      version: versionOf(thread.hash, root.publishDate),
      publishDate: root.publishDate,
      overdue: decidable && root.publishDate <= now,
      state: root.state,
      decidable,
      integration: {
        name: root.integration.name,
        picture: root.integration.picture,
        providerIdentifier: root.integration.providerIdentifier,
      },
      items: thread.posts.map((post) => ({
        id: post.id,
        content: post.content,
        image: mediaView(post.image),
      })),
      approval: approvalInfo(record, thread),
    };
  }

  private async load(orgId: string, postId: string) {
    const [record, threads] = await Promise.all([
      this._approvalsRepository.findByPost(orgId, postId),
      this._statusService.getThreads(orgId, [postId]),
    ]);
    const thread = threads.get(postId);
    if (!record || !thread) {
      throw notFound();
    }
    return { record, thread };
  }

  async decide(token: string, postId: string, body: ApprovalDecisionDto) {
    const link = await this.openLink(token);
    if (!(await this._approvalsRepository.isInLink(link.id, postId))) {
      throw notFound();
    }

    const orgId = link.organizationId;
    const { record, thread } = await this.load(orgId, postId);
    const [root] = thread.posts;
    if (!isUnpublished(root.state)) {
      throw new BadRequestException('This post can no longer be reviewed');
    }
    if (body.version !== versionOf(thread.hash, root.publishDate)) {
      throw this.outdated();
    }

    const late = root.publishDate <= new Date();
    const data: DecisionData = {
      status: body.decision,
      contentHash: thread.hash,
      // approved after the time: it holds for whichever time is chosen next
      approvedPublishDate:
        body.decision === 'APPROVED' && late ? null : root.publishDate,
      decidedByName: body.displayName,
      decidedAt: new Date(),
      comment: body.comment || null,
    };

    // the same answer again changes at most who gave it and the text
    const repeated = this.isRepeat(record, data);
    if (
      repeated &&
      record.comment === data.comment &&
      record.decidedByName === data.decidedByName
    ) {
      return approvalInfo(record, thread);
    }

    if (!(await this._approvalsRepository.saveDecision(record, data))) {
      // a double click saves the same thing twice, anything else is a conflict
      const current = await this.load(orgId, postId);
      if (
        this.isRepeat(current.record, data) &&
        current.record.comment === data.comment
      ) {
        return approvalInfo(current.record, current.thread);
      }
      throw this.outdated();
    }

    if (data.status === 'CHANGES' && data.comment !== record.comment) {
      await this._postsRepository.createComment(
        orgId,
        null,
        postId,
        data.comment!,
        { displayName: body.displayName }
      );
    }

    if (!repeated) {
      // not awaited: the decision is saved, the client must not wait for the
      // email queue. It never throws
      void this.notify(orgId, thread, data, late);
    }

    return approvalInfo({ ...record, ...data }, thread);
  }

  private outdated() {
    return new ConflictException(
      'This post was changed meanwhile, reload the page to see it'
    );
  }

  // the same decision about the same content and time
  private isRepeat(record: PostApproval, data: DecisionData) {
    return (
      record.status === data.status &&
      record.contentHash === data.contentHash &&
      record.approvedPublishDate?.getTime() ===
        data.approvedPublishDate?.getTime()
    );
  }

  private async notify(
    orgId: string,
    thread: Thread,
    data: DecisionData,
    late: boolean
  ) {
    const { subject, message } = decisionMessage({
      channel: thread.posts[0].integration,
      decision: data.status as 'APPROVED' | 'CHANGES',
      name: data.decidedByName!,
      comment: data.comment,
      late,
    });
    try {
      await this._notificationService.inAppNotification(
        orgId,
        subject,
        message,
        true,
        false,
        data.status === 'APPROVED' ? 'success' : 'info'
      );
    } catch (err) {
      // the decision is saved, the client must not be told it failed
      this._logger.error(
        `Could not notify ${orgId} about an approval decision`,
        (err as Error)?.stack
      );
    }
  }
}
