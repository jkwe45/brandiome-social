import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaRepository } from '@gitroom/nestjs-libraries/database/prisma/prisma.service';
import { InboxComment } from '@gitroom/nestjs-libraries/integrations/social/social.integrations.interface';

export type InboxReplyState = 'SENDING' | 'SENT' | 'FAILED' | 'UNKNOWN';

// A send that is older than this never reported back: its outcome is unknown
export const INBOX_SENDING_TIMEOUT = 2 * 60 * 1000;

const channelSelect = {
  id: true,
  name: true,
  picture: true,
  providerIdentifier: true,
} satisfies Prisma.IntegrationSelect;

// A row this old counts as not stored, so providers that compare sizes read it
// again before it reaches the retention limit
export const INBOX_REREAD_AFTER = 25 * 24 * 3600_000;

// every read is of one organization and never of a deleted channel
const ofOrganization = (organizationId: string) => ({
  organizationId,
  integration: { deletedAt: null as Date | null },
});

@Injectable()
export class InboxRepository {
  constructor(
    private _items: PrismaRepository<'inboxItem'>,
    private _syncs: PrismaRepository<'inboxSync'>,
    private _integrations: PrismaRepository<'integration'>,
    private _settings: PrismaRepository<'inboxSettings'>
  ) {}

  getSettings(organizationId: string) {
    return this._settings.model.inboxSettings.findUnique({
      where: { organizationId },
      select: { brandVoice: true, leadEmails: true },
    });
  }

  saveSettings(
    organizationId: string,
    data: { brandVoice?: string | null; leadEmails?: boolean }
  ) {
    return this._settings.model.inboxSettings.upsert({
      where: { organizationId },
      create: { ...data, organizationId },
      update: data,
      select: { organizationId: true },
    });
  }

  getChannels(organizationId: string, providers: string[]) {
    return this._integrations.model.integration.findMany({
      where: {
        organizationId,
        providerIdentifier: { in: providers },
        type: 'social',
        deletedAt: null,
      },
      // never the tokens
      select: {
        ...channelSelect,
        disabled: true,
        refreshNeeded: true,
        inBetweenSteps: true,
        inboxSync: {
          select: {
            lastSyncAt: true,
            lastSuccessAt: true,
            errorCode: true,
            error: true,
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  // One page of the channels to synchronise, of one organization or of all
  getSyncChannels(
    providers: string[],
    take: number,
    organizationId?: string,
    cursor?: string
  ) {
    return this._integrations.model.integration.findMany({
      where: {
        ...(organizationId ? { organizationId } : {}),
        ...(cursor ? { id: { gt: cursor } } : {}),
        providerIdentifier: { in: providers },
        type: 'social',
        deletedAt: null,
        disabled: false,
        inBetweenSteps: false,
        refreshNeeded: false,
        organization: { deletedAt: null },
      },
      select: { id: true, organizationId: true },
      orderBy: { id: 'asc' },
      take,
    });
  }

  async getKnown(integrationId: string, commentIds: string[]) {
    const items = await this._items.model.inboxItem.findMany({
      where: { integrationId, commentId: { in: commentIds } },
      select: { commentId: true, threadId: true },
    });
    return Object.fromEntries(
      items.map((i) => [i.commentId, { threadId: i.threadId }])
    );
  }

  async getThreadSizes(integrationId: string, threadIds: string[]) {
    const groups = await this._items.model.inboxItem.groupBy({
      by: ['threadId'],
      where: {
        integrationId,
        threadId: { in: threadIds },
        syncedAt: { gte: new Date(Date.now() - INBOX_REREAD_AFTER) },
      },
      _count: { _all: true },
    });
    return Object.fromEntries(groups.map((g) => [g.threadId, g._count._all]));
  }

  async getKnownPosts(integrationId: string, postIds: string[]) {
    const items = await this._items.model.inboxItem.findMany({
      where: {
        integrationId,
        postId: { in: postIds },
        postTitle: { not: null },
      },
      distinct: ['postId'],
      select: { postId: true, postTitle: true },
    });
    return Object.fromEntries(
      items.map((i) => [i.postId, { title: i.postTitle! }])
    );
  }

  async hasSynced(integrationId: string) {
    const sync = await this._syncs.model.inboxSync.findUnique({
      where: { integrationId },
      select: { lastSuccessAt: true },
    });
    return !!sync?.lastSuccessAt;
  }

  // `history`: the comments of a first sync, they never make an email
  async saveComments(
    organizationId: string,
    integrationId: string,
    comments: (InboxComment & { lead?: boolean })[],
    history = false
  ) {
    for (const { answers, ...comment } of comments) {
      await this._items.model.inboxItem.upsert({
        where: {
          integrationId_commentId: {
            integrationId,
            commentId: comment.commentId,
          },
        },
        create: {
          ...comment,
          organizationId,
          integrationId,
          syncedAt: new Date(),
          ...(history ? { leadHandledAt: new Date() } : {}),
        },
        // the platform's side of the comment only, never the team's state
        update: {
          text: comment.text,
          authorName: comment.authorName,
          authorPicture: comment.authorPicture,
          canReply: comment.canReply,
          postTitle: comment.postTitle,
          isOwn: comment.isOwn,
          lead: comment.lead,
          syncedAt: new Date(),
        },
        select: { id: true },
      });
    }

    for (const own of comments.filter((c) => c.answers?.length)) {
      await this._items.model.inboxItem.updateMany({
        where: {
          organizationId,
          integrationId,
          commentId: { in: own.answers! },
          isOwn: false,
          answeredAt: null,
        },
        data: { answeredAt: own.publishedAt, replyState: null },
      });
      // whoever answered, here or in the network's own app, has read it
      await this._items.model.inboxItem.updateMany({
        where: {
          organizationId,
          integrationId,
          commentId: { in: own.answers! },
          isOwn: false,
          readAt: null,
        },
        data: { readAt: own.publishedAt },
      });
    }
  }

  async deleteChannelData(organizationId: string, integrationId: string) {
    const where = { organizationId, integrationId };
    await this._items.model.inboxItem.deleteMany({ where });
    await this._syncs.model.inboxSync.deleteMany({ where });
  }

  async deleteOrganizationData(organizationId: string) {
    const where = { organizationId };
    await this._items.model.inboxItem.deleteMany({ where });
    await this._syncs.model.inboxSync.deleteMany({ where });
    await this._settings.model.inboxSettings.deleteMany({ where });
  }

  // One batch of the rows that may not be kept: not read from the platform
  // since `before`, or left by a deleted channel
  async purge(before: Date, take: number) {
    const items = await this._items.model.inboxItem.findMany({
      where: {
        OR: [
          { syncedAt: { lt: before } },
          { integration: { deletedAt: { not: null } } },
        ],
      },
      select: { id: true },
      take,
    });
    const { count } = await this._items.model.inboxItem.deleteMany({
      where: { id: { in: items.map((i) => i.id) } },
    });
    return count;
  }

  markSync(
    organizationId: string,
    integrationId: string,
    failure?: { code: string; message: string }
  ) {
    const now = new Date();
    const data = {
      lastSyncAt: now,
      errorCode: failure?.code || null,
      error: failure?.message || null,
      ...(failure ? {} : { lastSuccessAt: now }),
    };
    return this._syncs.model.inboxSync.upsert({
      where: { integrationId },
      create: { ...data, organizationId, integrationId },
      update: data,
      select: { integrationId: true },
    });
  }

  list(
    organizationId: string,
    filters: {
      integrationId?: string;
      unread?: boolean;
      unanswered?: boolean;
      lead?: boolean;
      cursor?: string;
    },
    take: number
  ) {
    return this._items.model.inboxItem.findMany({
      where: {
        ...ofOrganization(organizationId),
        isOwn: false,
        ...(filters.integrationId
          ? { integrationId: filters.integrationId }
          : {}),
        ...(filters.unread ? { readAt: null } : {}),
        ...(filters.unanswered ? { answeredAt: null } : {}),
        ...(filters.lead ? { lead: true } : {}),
      },
      include: { integration: { select: channelSelect } },
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
      take,
      ...(filters.cursor ? { cursor: { id: filters.cursor }, skip: 1 } : {}),
    });
  }

  // Buying questions still waiting for their email
  private pendingLeads(since: Date, organizationId?: string) {
    return {
      ...(organizationId ? { organizationId } : {}),
      integration: { deletedAt: null as Date | null },
      lead: true,
      leadHandledAt: null as Date | null,
      isOwn: false,
      answeredAt: null as Date | null,
      publishedAt: { gte: since },
    };
  }

  async getLeadOrganizations(since: Date, organizationId?: string) {
    const groups = await this._items.model.inboxItem.groupBy({
      by: ['organizationId'],
      where: this.pendingLeads(since, organizationId),
    });
    return groups.map((g) => g.organizationId);
  }

  // Marks the leads as handled and returns the ones this call marked: of two
  // concurrent rounds only one gets each
  async claimLeads(organizationId: string, since: Date, take: number) {
    const items = await this._items.model.inboxItem.findMany({
      where: this.pendingLeads(since, organizationId),
      select: {
        id: true,
        authorName: true,
        text: true,
        postTitle: true,
        integration: { select: { name: true } },
      },
      orderBy: [{ publishedAt: 'asc' }, { id: 'asc' }],
      take,
    });

    const claimed: typeof items = [];
    for (const item of items) {
      const { count } = await this._items.model.inboxItem.updateMany({
        where: { id: item.id, organizationId, leadHandledAt: null },
        data: { leadHandledAt: new Date() },
      });
      if (count) {
        claimed.push(item);
      }
    }
    return claimed;
  }

  async getUnreadCounts(organizationId: string) {
    const groups = await this._items.model.inboxItem.groupBy({
      by: ['integrationId'],
      where: { organizationId, isOwn: false, readAt: null },
      _count: { _all: true },
    });
    return Object.fromEntries(
      groups.map((g) => [g.integrationId, g._count._all])
    );
  }

  getItem(organizationId: string, id: string) {
    return this._items.model.inboxItem.findFirst({
      where: { id, ...ofOrganization(organizationId) },
      include: { integration: { select: channelSelect } },
    });
  }

  getThread(organizationId: string, integrationId: string, threadId: string) {
    return this._items.model.inboxItem.findMany({
      where: {
        ...ofOrganization(organizationId),
        integrationId,
        threadId,
      },
      orderBy: [{ publishedAt: 'asc' }, { id: 'asc' }],
      take: 200,
    });
  }

  markThreadRead(
    organizationId: string,
    integrationId: string,
    threadId: string
  ) {
    return this._items.model.inboxItem.updateMany({
      where: { organizationId, integrationId, threadId, readAt: null },
      data: { readAt: new Date() },
    });
  }

  // Takes the comment for one send in a single statement: of two concurrent
  // requests only one matches. `again` is the user's explicit choice to reply
  // to an answered comment, or after a send with an unknown outcome
  async claimReply(
    organizationId: string,
    id: string,
    requestId: string,
    again: boolean
  ) {
    const { count } = await this._items.model.inboxItem.updateMany({
      where: {
        id,
        organizationId,
        AND: [
          {
            OR: [
              { replyRequestId: null },
              { replyRequestId: { not: requestId } },
            ],
          },
          again
            ? {
                OR: [
                  { replyState: null },
                  { replyState: { in: ['FAILED', 'SENT', 'UNKNOWN'] } },
                  {
                    replyState: 'SENDING',
                    replyStartedAt: {
                      lt: new Date(Date.now() - INBOX_SENDING_TIMEOUT),
                    },
                  },
                ],
              }
            : {
                answeredAt: null,
                OR: [{ replyState: null }, { replyState: 'FAILED' }],
              },
        ],
      },
      data: {
        replyState: 'SENDING',
        replyRequestId: requestId,
        replyStartedAt: new Date(),
      },
    });
    return count === 1;
  }

  setReplyState(organizationId: string, id: string, state: InboxReplyState) {
    return this._items.model.inboxItem.updateMany({
      where: { id, organizationId },
      data: {
        replyState: state,
        ...(state === 'SENT'
          ? { answeredAt: new Date(), readAt: new Date() }
          : {}),
      },
    });
  }
}
