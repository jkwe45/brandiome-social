import {
  channelsOf,
  MemberScope,
} from '@gitroom/nestjs-libraries/database/prisma/client-access/member.scope';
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
  // decides what the channel can do, never sent to the client
  scopes: true,
} satisfies Prisma.IntegrationSelect;

// A row this old counts as not stored, so providers that compare sizes read it
// again before it reaches the retention limit
export const INBOX_REREAD_AFTER = 25 * 24 * 3600_000;

// every read is of one organization and never of a deleted channel
const ofOrganization = (organizationId: string, scope?: MemberScope) => ({
  organizationId,
  integration: { deletedAt: null as Date | null, ...channelsOf(scope) },
});

// A comment that waits for an answer. The one definition: counters, the state
// filter and the lead emails all use it
// how many threads of a channel are taken in turn to be read again
const INBOX_STORED_THREADS = 500;

export const INBOX_WAITING = {
  isOwn: false,
  answeredAt: null as Date | null,
  resolvedAt: null as Date | null,
  canReply: true,
};

export const isInboxWaiting = (item: {
  isOwn: boolean;
  answeredAt?: Date | null;
  resolvedAt?: Date | null;
  canReply: boolean;
}) => !item.isOwn && !item.answeredAt && !item.resolvedAt && item.canReply;

export interface InboxPostKey {
  integrationId: string;
  postId: string;
}

@Injectable()
export class InboxRepository {
  constructor(
    private _items: PrismaRepository<'inboxItem'>,
    private _syncs: PrismaRepository<'inboxSync'>,
    private _integrations: PrismaRepository<'integration'>,
    private _settings: PrismaRepository<'inboxSettings'>,
    private _translations: PrismaRepository<'inboxTranslation'>
  ) {}

  getTranslations(organizationId: string, language: string, hashes: string[]) {
    return this._translations.model.inboxTranslation.findMany({
      where: { organizationId, language, hash: { in: hashes } },
      select: { hash: true, text: true },
    });
  }

  saveTranslations(
    organizationId: string,
    language: string,
    rows: { hash: string; text: string }[]
  ) {
    return this._translations.model.inboxTranslation.createMany({
      data: rows.map((row) => ({ ...row, organizationId, language })),
      skipDuplicates: true,
    });
  }

  purgeTranslations(before: Date) {
    return this._translations.model.inboxTranslation.deleteMany({
      where: { createdAt: { lt: before } },
    });
  }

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

  getChannels(
    organizationId: string,
    providers: string[],
    scope?: MemberScope
  ) {
    return this._integrations.model.integration.findMany({
      where: {
        ...channelsOf(scope),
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

  async getWaitingPosts(integrationId: string, postIds: string[]) {
    const groups = await this._items.model.inboxItem.groupBy({
      by: ['postId'],
      where: {
        integrationId,
        postId: { in: postIds },
        ...INBOX_WAITING,
      },
    });
    return groups.map((g) => g.postId);
  }

  async getStoredThreads(integrationId: string) {
    const groups = await this._items.model.inboxItem.groupBy({
      by: ['threadId'],
      where: { integrationId },
      orderBy: { _max: { publishedAt: 'desc' } },
      take: INBOX_STORED_THREADS,
    });
    return groups.map((g) => g.threadId);
  }

  async getWaitingThreads(integrationId: string, threadIds: string[]) {
    const groups = await this._items.model.inboxItem.groupBy({
      by: ['threadId'],
      where: {
        integrationId,
        threadId: { in: threadIds },
        ...INBOX_WAITING,
      },
    });
    return groups.map((g) => g.threadId);
  }

  // one comment as stored, for an automatic reply
  getStoredComment(
    organizationId: string,
    integrationId: string,
    commentId: string
  ) {
    return this._items.model.inboxItem.findFirst({
      where: { ...ofOrganization(organizationId), integrationId, commentId },
    });
  }

  // of these comments the ones nobody has answered, oldest first
  getWaitingComments(
    organizationId: string,
    integrationId: string,
    commentIds: string[]
  ) {
    return this._items.model.inboxItem.findMany({
      where: {
        ...ofOrganization(organizationId),
        ...INBOX_WAITING,
        integrationId,
        commentId: { in: commentIds },
        replyState: null,
      },
      orderBy: [{ publishedAt: 'asc' }, { id: 'asc' }],
    });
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
          postUrl: comment.postUrl,
          commentUrl: comment.commentUrl,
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
    // not stored per channel, and only a cache: all of it goes
    await this._translations.model.inboxTranslation.deleteMany({
      where: { organizationId },
    });
  }

  async deleteOrganizationData(organizationId: string) {
    const where = { organizationId };
    await this._items.model.inboxItem.deleteMany({ where });
    await this._syncs.model.inboxSync.deleteMany({ where });
    await this._settings.model.inboxSettings.deleteMany({ where });
    await this._translations.model.inboxTranslation.deleteMany({ where });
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

  // The posts with comments of others, with what became of them. One query per
  // count: the rows are kept for a month only, so the groups stay few
  async getPostGroups(
    organizationId: string,
    integrationId?: string,
    postId?: string,
    memberScope?: MemberScope
  ) {
    const scope = {
      ...ofOrganization(organizationId, memberScope),
      isOwn: false,
      ...(integrationId ? { integrationId } : {}),
      ...(postId ? { postId } : {}),
    };
    const count = async (where: Prisma.InboxItemWhereInput) => {
      const groups = await this._items.model.inboxItem.groupBy({
        by: ['integrationId', 'postId'],
        where: { AND: [scope, where] },
        _count: { _all: true },
      });
      return new Map(
        groups.map((g) => [`${g.integrationId}:${g.postId}`, g._count._all])
      );
    };

    const [all, waiting, answered, resolved, handled, leads] =
      await Promise.all([
        this._items.model.inboxItem.groupBy({
          by: ['integrationId', 'postId'],
          where: scope,
          _count: { _all: true },
          _max: { publishedAt: true },
        }),
        count(INBOX_WAITING),
        count({ answeredAt: { not: null } }),
        count({ resolvedAt: { not: null } }),
        count({
          OR: [{ answeredAt: { not: null } }, { resolvedAt: { not: null } }],
        }),
        count({ lead: true }),
      ]);

    return all.map((group) => {
      const key = `${group.integrationId}:${group.postId}`;
      return {
        integrationId: group.integrationId,
        postId: group.postId,
        total: group._count._all,
        waiting: waiting.get(key) || 0,
        answered: answered.get(key) || 0,
        resolved: resolved.get(key) || 0,
        handled: handled.get(key) || 0,
        leads: leads.get(key) || 0,
        lastAt: group._max.publishedAt!,
      };
    });
  }

  // Title, link and channel of the given posts, one row each
  getPostHeaders(organizationId: string, keys: InboxPostKey[]) {
    return this._items.model.inboxItem.findMany({
      where: {
        ...ofOrganization(organizationId),
        OR: keys.map(({ integrationId, postId }) => ({
          integrationId,
          postId,
        })),
      },
      distinct: ['integrationId', 'postId'],
      // a row that knows the title first
      orderBy: [
        { postTitle: { sort: 'desc', nulls: 'last' } },
        { publishedAt: 'asc' },
      ],
      select: {
        integrationId: true,
        postId: true,
        postTitle: true,
        postUrl: true,
        integration: { select: channelSelect },
      },
    });
  }

  // The newest comments of a post, and the waiting ones however old they are
  async getPostComments(
    organizationId: string,
    integrationId: string,
    postId: string,
    take: number
  ) {
    const where = {
      ...ofOrganization(organizationId),
      integrationId,
      postId,
    };
    const orderBy = [{ publishedAt: 'desc' as const }, { id: 'desc' as const }];
    const [newest, waiting] = await Promise.all([
      this._items.model.inboxItem.findMany({ where, orderBy, take }),
      this._items.model.inboxItem.findMany({
        where: { ...where, ...INBOX_WAITING },
        orderBy,
        take,
      }),
    ]);
    return [...new Map([...newest, ...waiting].map((r) => [r.id, r])).values()];
  }

  markPostRead(organizationId: string, integrationId: string, postId: string) {
    return this._items.model.inboxItem.updateMany({
      where: { organizationId, integrationId, postId, readAt: null },
      data: { readAt: new Date() },
    });
  }

  setResolved(organizationId: string, id: string, resolvedAt: Date | null) {
    return this._items.model.inboxItem.updateMany({
      where: { id, organizationId, isOwn: false },
      data: { resolvedAt, ...(resolvedAt ? { readAt: resolvedAt } : {}) },
    });
  }

  setLiked(organizationId: string, id: string, likedAt: Date | null) {
    return this._items.model.inboxItem.updateMany({
      where: { id, organizationId, isOwn: false },
      data: { likedAt },
    });
  }

  // Buying questions still waiting for their email
  private pendingLeads(since: Date, organizationId?: string) {
    return {
      ...(organizationId ? { organizationId } : {}),
      integration: { deletedAt: null as Date | null },
      lead: true,
      leadHandledAt: null as Date | null,
      ...INBOX_WAITING,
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

  async getWaitingCounts(organizationId: string, scope?: MemberScope) {
    const groups = await this._items.model.inboxItem.groupBy({
      by: ['integrationId'],
      where: { ...ofOrganization(organizationId, scope), ...INBOX_WAITING },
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
