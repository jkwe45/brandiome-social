import { Injectable } from '@nestjs/common';
import { PrismaRepository } from '@gitroom/nestjs-libraries/database/prisma/prisma.service';

// how many comments of one conversation are looked at
const THREAD_COMMENTS = 500;

@Injectable()
export class PolledAutomationRepository {
  constructor(
    private _items: PrismaRepository<'inboxItem'>,
    private _runs: PrismaRepository<'automationRun'>
  ) {}

  // an automation already took part in this conversation
  async threadHasRun(integrationId: string, threadId: string) {
    const ids = (
      await this._items.model.inboxItem.findMany({
        where: { integrationId, threadId },
        select: { commentId: true },
        orderBy: { publishedAt: 'desc' },
        take: THREAD_COMMENTS,
      })
    ).map((item) => item.commentId);

    return !!(await this._runs.model.automationRun.count({
      where: {
        integrationId,
        OR: [{ eventId: { in: [threadId, ...ids] } }, { replyId: { in: ids } }],
      },
    }));
  }

  // the comment is one of our automatic replies, sent by any channel
  async isAutoReply(platform: string, commentId: string) {
    return !!(await this._runs.model.automationRun.count({
      where: { platform, replyId: commentId },
    }));
  }

  // an account connected to two organizations is answered by one of them
  async hasRunForComment(
    platform: string,
    accountId: string,
    commentId: string
  ) {
    return !!(await this._runs.model.automationRun.count({
      where: { platform, accountId, eventId: commentId },
    }));
  }

  // the sends of the account, a failed one used the platform's quota too
  countRecentSends(platform: string, accountId: string, since: Date) {
    return this._runs.model.automationRun.count({
      where: {
        platform,
        accountId,
        // by creation: the cleanup touches old runs, which are no sends of today
        createdAt: { gte: since },
        OR: [
          { status: { in: ['SENT', 'FAILED'] } },
          { replyId: { not: null } },
        ],
      },
    });
  }

  // the run stays for the counters, what the person wrote does not
  erasePersonalData(platforms: string[], before: Date) {
    return this._runs.model.automationRun.updateMany({
      where: {
        platform: { in: platforms },
        createdAt: { lt: before },
        OR: [{ text: { not: '' } }, { senderName: { not: null } }],
      },
      data: { text: '', senderName: null },
    });
  }
}
