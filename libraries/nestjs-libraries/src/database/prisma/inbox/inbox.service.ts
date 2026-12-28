import {
  MemberScope,
} from '@gitroom/nestjs-libraries/database/prisma/client-access/member.scope';
import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { createHash } from 'crypto';
import { Integration } from '@prisma/client';
import { TemporalService } from 'nestjs-temporal-core';
import {
  InboxRepository,
  INBOX_SENDING_TIMEOUT,
  isInboxWaiting,
} from '@gitroom/nestjs-libraries/database/prisma/inbox/inbox.repository';
import { IntegrationService } from '@gitroom/nestjs-libraries/database/prisma/integrations/integration.service';
import { IntegrationManager } from '@gitroom/nestjs-libraries/integrations/integration.manager';
import { RefreshIntegrationService } from '@gitroom/nestjs-libraries/integrations/refresh.integration.service';
import {
  InboxError,
  SocialProvider,
} from '@gitroom/nestjs-libraries/integrations/social/social.integrations.interface';
import {
  InboxPostsDto,
  InboxReplyDto,
  InboxSettingsDto,
} from '@gitroom/nestjs-libraries/dtos/inbox/inbox.dto';
import { ioRedis } from '@gitroom/nestjs-libraries/redis/redis.service';
import { timer } from '@gitroom/helpers/utils/timer';
import { AiService } from '@gitroom/nestjs-libraries/ai/ai.service';
import { needsTranslation } from '@gitroom/nestjs-libraries/database/prisma/inbox/inbox.translate.rule';
import { aiAllowed } from '@gitroom/helpers/utils/ai.mode';
import { NotificationService } from '@gitroom/nestjs-libraries/database/prisma/notifications/notification.service';
import { looksLikeLead } from '@gitroom/nestjs-libraries/database/prisma/inbox/inbox.lead.rule';
import { inboxLeadEmail } from '@gitroom/nestjs-libraries/database/prisma/inbox/inbox.lead.email';
import { PolledAutomationService } from '@gitroom/nestjs-libraries/database/prisma/automations/polled.automation.service';

export const INBOX_PAGE_SIZE = 30;
export const INBOX_SYNC_PAGE_SIZE = 20;
export const INBOX_REFRESH_SECONDS = 60;
export const INBOX_DRAFTS_PER_HOUR = 60;
// AI calls, not texts: what is stored is not counted
export const INBOX_TRANSLATIONS_PER_HOUR = 120;
export const INBOX_TRANSLATE_BATCH = 40;
const TRANSLATE_LENGTH = 1000;
// how much of a conversation the model is shown
const DRAFT_COMMENTS = 10;
const DRAFT_COMMENT_LENGTH = 600;
const DRAFT_MAX_LENGTH = 1000;
const DRAFT_OPTIONS = 3;
// older comments are not news
const LEAD_MAX_AGE = 24 * 3600_000;
// what one email takes, the rest goes with the next round
const LEADS_PER_EMAIL = 100;
// a day under the 30 days of YouTube's policies, the purge runs once a day
export const INBOX_RETENTION = 29 * 24 * 3600_000;
export const INBOX_PURGE_BATCH = 1000;
const PURGE_BATCHES = 200;

// what one post view shows of the newest and of the waiting comments
export const INBOX_POST_COMMENTS = 500;
// one like per account in this time: Instagram locks an account for an hour
// past 50 requests in 5 seconds
export const INBOX_LIKE_SPACING = 250;
const LIKE_TRIES = 8;

type PostGroup = Awaited<ReturnType<InboxRepository['getPostGroups']>>[number];

const STATE_FILTERS: Record<string, (post: PostGroup) => boolean> = {
  all: () => true,
  waiting: (post) => post.waiting > 0,
  answered: (post) => post.answered > 0,
  done: (post) => post.resolved > 0,
  leads: (post) => post.leads > 0,
};

// The place of a post in a sort order. The cursor is the place of the last post
// of a page, so comments arriving between two pages do not shift the next one
type Place = [number, number, string];
const placeOf = (post: PostGroup, sort: string): Place => [
  sort === 'waiting' && !post.waiting ? 1 : 0,
  (sort === 'oldest' ? 1 : -1) * post.lastAt.getTime(),
  `${post.integrationId}:${post.postId}`,
];
const comparePlaces = (a: Place, b: Place) =>
  a[0] - b[0] || a[1] - b[1] || a[2].localeCompare(b[2]);
const toCursor = (place: Place) => place.join('|');
const fromCursor = (cursor: string): Place => {
  const [rank, time, ...key] = cursor.split('|');
  return [Number(rank), Number(time), key.join('|')];
};

const reconnect = 'This channel needs to be reconnected';

const hashOf = (text: string) =>
  createHash('sha256').update(text).digest('hex');

const storedScopes = (scopes?: string | null): string[] | null => {
  try {
    const list = JSON.parse(scopes || 'null');
    return Array.isArray(list) ? list : null;
  } catch {
    return null;
  }
};

const canLike = (
  provider?: Pick<SocialProvider, 'inboxLike' | 'inboxLikeRequires'>,
  scopes?: string | null
) => {
  if (!provider?.inboxLike) {
    return false;
  }
  const needs = provider.inboxLikeRequires;
  if (!needs) {
    return true;
  }
  const granted = storedScopes(scopes);
  return granted
    ? granted.includes(needs.scope)
    : process.env[needs.setting] === 'true';
};

// What the box offers: the reply, cut to fit, and its translation to read when
// it says something else
const replyOption = (
  answer: Awaited<ReturnType<AiService['inboxDraft']>>[number],
  maxLength: number
) => {
  const text = cutReply(answer.text, maxLength);
  const translation = answer.translation.trim();
  return translation && translation !== answer.text.trim()
    ? { text, translation }
    : { text };
};

// trimmed, and cut at a word boundary where there is one
const cutReply = (answer: string, maxLength: number) => {
  const reply = answer.trim();
  if (reply.length <= maxLength) {
    return reply;
  }
  const cut = reply.slice(0, maxLength + 1);
  return cut.slice(0, cut.lastIndexOf(' ') + 1 || maxLength).trim();
};

@Injectable()
export class InboxService {
  private _logger = new Logger(InboxService.name);

  constructor(
    private _inboxRepository: InboxRepository,
    private _integrationService: IntegrationService,
    private _integrationManager: IntegrationManager,
    private _refreshIntegrationService: RefreshIntegrationService,
    private _temporalService: TemporalService,
    private _aiService: AiService,
    private _notificationService: NotificationService,
    private _polledAutomationService: PolledAutomationService
  ) {}

  private providers() {
    return this._integrationManager
      .getAllowedSocialsIntegrations()
      .filter(
        (identifier) =>
          !!this._integrationManager.getSocialIntegration(identifier)
            .inboxComments
      );
  }

  async getChannels(organizationId: string, scope?: MemberScope) {
    const [channels, waiting] = await Promise.all([
      this._inboxRepository.getChannels(
        organizationId,
        this.providers(),
        scope
      ),
      this._inboxRepository.getWaitingCounts(organizationId, scope),
    ]);

    return channels.map(({ inboxSync, providerIdentifier, ...channel }) => ({
      id: channel.id,
      name: channel.name,
      picture: channel.picture,
      identifier: providerIdentifier,
      disabled: channel.disabled,
      needsReconnect: channel.refreshNeeded || channel.inBetweenSteps,
      waiting: waiting[channel.id] || 0,
      ...this.abilities(providerIdentifier, channel.scopes),
      lastSyncAt: inboxSync?.lastSyncAt || null,
      lastSuccessAt: inboxSync?.lastSuccessAt || null,
      errorCode: inboxSync?.errorCode || null,
      error: inboxSync?.error || null,
    }));
  }

  // what the channel's provider can do
  private abilities(identifier: string, scopes?: string | null) {
    const provider = this._integrationManager.getSocialIntegration(identifier);
    return {
      replyMaxLength: provider?.inboxReplyMaxLength,
      canLike: canLike(provider, scopes),
    };
  }

  private present(item: any) {
    const {
      organizationId,
      replyRequestId,
      replyStartedAt,
      replyState,
      ...rest
    } = item;

    return {
      ...rest,
      waiting: isInboxWaiting(item),
      replyState:
        replyState === 'SENDING' &&
        Date.now() - new Date(replyStartedAt).getTime() > INBOX_SENDING_TIMEOUT
          ? 'UNKNOWN'
          : replyState,
    };
  }

  private presentChannel(integration: {
    id: string;
    name: string;
    picture?: string | null;
    providerIdentifier: string;
    scopes?: string | null;
  }) {
    return {
      id: integration.id,
      name: integration.name,
      picture: integration.picture,
      identifier: integration.providerIdentifier,
      ...this.abilities(integration.providerIdentifier, integration.scopes),
    };
  }

  async listPosts(
    organizationId: string,
    query: InboxPostsDto,
    scope?: MemberScope
  ) {
    const sort = query.sort || 'waiting';
    const after = query.cursor ? fromCursor(query.cursor) : null;
    const posts = (
      await this._inboxRepository.getPostGroups(
        organizationId,
        query.integrationId,
        undefined,
        scope
      )
    )
      .filter(STATE_FILTERS[query.state || 'all'])
      .map((post) => ({ post, place: placeOf(post, sort) }))
      .filter(({ place }) => !after || comparePlaces(place, after) > 0)
      .sort((a, b) => comparePlaces(a.place, b.place));
    const page = posts.slice(0, INBOX_PAGE_SIZE);

    const headers = page.length
      ? await this._inboxRepository.getPostHeaders(
          organizationId,
          page.map(({ post: { integrationId, postId } }) => ({
            integrationId,
            postId,
          }))
        )
      : [];
    const headerOf = new Map(
      headers.map((h) => [`${h.integrationId}:${h.postId}`, h])
    );

    return {
      items: page.flatMap(({ post }) => {
        const header = headerOf.get(`${post.integrationId}:${post.postId}`);
        return header
          ? [
              {
                ...post,
                postTitle: header.postTitle,
                postUrl: header.postUrl,
                channel: this.presentChannel(header.integration),
              },
            ]
          : [];
      }),
      nextCursor:
        posts.length > INBOX_PAGE_SIZE
          ? toCursor(page[page.length - 1].place)
          : null,
    };
  }

  // The waiting threads first, by their newest waiting comment
  private threadsOf(
    comments: ReturnType<InboxService['present']>[]
  ): { threadId: string; comments: any[] }[] {
    const threads = new Map<string, any[]>();
    for (const comment of [...comments].sort(
      (a, b) => a.publishedAt.getTime() - b.publishedAt.getTime()
    )) {
      threads.set(comment.threadId, [
        ...(threads.get(comment.threadId) || []),
        comment,
      ]);
    }
    const newest = (list: any[]) =>
      Math.max(0, ...list.map((c) => c.publishedAt.getTime()));

    return [...threads]
      .map(([threadId, list]) => ({ threadId, comments: list }))
      .sort(
        (a, b) =>
          newest(b.comments.filter((c) => c.waiting)) -
            newest(a.comments.filter((c) => c.waiting)) ||
          newest(b.comments) - newest(a.comments)
      );
  }

  async getPost(organizationId: string, integrationId: string, postId: string) {
    const [post] = await this._inboxRepository.getPostGroups(
      organizationId,
      integrationId,
      postId
    );
    if (!post) {
      throw new HttpException('Post not found', HttpStatus.NOT_FOUND);
    }
    const [[header], rows] = await Promise.all([
      this._inboxRepository.getPostHeaders(organizationId, [
        { integrationId, postId },
      ]),
      this._inboxRepository.getPostComments(
        organizationId,
        integrationId,
        postId,
        INBOX_POST_COMMENTS
      ),
    ]);
    const comments = rows.map((row) => this.present(row));

    return {
      ...post,
      postTitle: header.postTitle,
      postUrl: header.postUrl,
      channel: this.presentChannel(header.integration),
      // the date of the post itself is not stored
      firstAt: new Date(
        Math.min(...rows.map((row) => row.publishedAt.getTime()))
      ),
      truncated: comments.filter((c) => !c.isOwn).length < post.total,
      threads: this.threadsOf(comments),
    };
  }

  async markPostRead(
    organizationId: string,
    integrationId: string,
    postId: string
  ) {
    await this._inboxRepository.markPostRead(
      organizationId,
      integrationId,
      postId
    );
    return { success: true };
  }

  private async getItemOrFail(organizationId: string, id: string) {
    const item = await this._inboxRepository.getItem(organizationId, id);
    if (!item) {
      throw new HttpException('Comment not found', HttpStatus.NOT_FOUND);
    }
    return item;
  }

  private async getCommentOfOthers(organizationId: string, id: string) {
    const item = await this.getItemOrFail(organizationId, id);
    if (item.isOwn) {
      throw new HttpException(
        'This is a reply of the channel',
        HttpStatus.BAD_REQUEST
      );
    }
    return item;
  }

  // Done without a reply, or back to waiting
  async resolve(organizationId: string, id: string, resolved: boolean) {
    await this.getCommentOfOthers(organizationId, id);
    await this._inboxRepository.setResolved(
      organizationId,
      id,
      resolved ? new Date() : null
    );
    return { success: true };
  }

  // waits for the account's next free slot
  private async spaceLikes(integration: Integration) {
    const key = `inbox:like:${integration.providerIdentifier}:${integration.internalId}`;
    for (let attempt = 0; attempt < LIKE_TRIES; attempt++) {
      if (await ioRedis.set(key, '1', 'PX', INBOX_LIKE_SPACING, 'NX')) {
        return;
      }
      await timer(INBOX_LIKE_SPACING);
    }
    throw new HttpException(
      'Too many likes at once, try again',
      HttpStatus.TOO_MANY_REQUESTS
    );
  }

  async like(organizationId: string, id: string, liked: boolean) {
    const item = await this.getCommentOfOthers(organizationId, id);
    const stored = await this._integrationService.getIntegrationById(
      organizationId,
      item.integrationId
    );
    if (!this.usable(stored)) {
      throw new HttpException(reconnect, HttpStatus.BAD_REQUEST);
    }
    const provider = this._integrationManager.getSocialIntegration(
      stored!.providerIdentifier
    );
    if (!canLike(provider, stored!.scopes)) {
      throw new HttpException(
        'This network does not allow likes from other apps',
        HttpStatus.BAD_REQUEST
      );
    }
    const integration = await this.withCurrentToken(stored!, provider).catch(
      () => {
        throw new HttpException(reconnect, HttpStatus.BAD_REQUEST);
      }
    );
    await this.spaceLikes(integration);

    try {
      await provider.inboxLike!(
        integration,
        {
          commentId: item.commentId,
          threadId: item.threadId,
          postId: item.postId,
        },
        liked
      );
    } catch (err: any) {
      const code = err instanceof InboxError ? err.code : 'failed';
      this._logger.warn(`Inbox like of ${id} failed: ${err?.message}`);
      if (code === 'auth') {
        await this.refreshToken(integration).catch((): null => null);
      }
      throw new HttpException(
        {
          code,
          message:
            err instanceof InboxError
              ? err.message
              : 'Could not change the like, try again',
        },
        HttpStatus.UNPROCESSABLE_ENTITY
      );
    }

    await this._inboxRepository.setLiked(
      organizationId,
      id,
      liked ? new Date() : null
    );
    return { success: true };
  }

  private async refreshToken(integration: Integration) {
    const refreshed = await this._refreshIntegrationService.refresh(
      integration
    );
    if (!refreshed || !refreshed.accessToken) {
      throw new InboxError('auth', reconnect);
    }

    const provider = this._integrationManager.getSocialIntegration(
      integration.providerIdentifier
    );
    if (provider.refreshWait) {
      await timer(10000);
    }

    return { ...integration, token: refreshed.accessToken };
  }

  private async withCurrentToken(
    integration: Integration,
    provider: SocialProvider
  ) {
    const expired =
      !!integration.tokenExpiration &&
      integration.tokenExpiration.getTime() < Date.now();

    return expired && !provider.noRefreshBeforeCall
      ? this.refreshToken(integration)
      : integration;
  }

  private usable(integration: Integration | null) {
    return (
      !!integration &&
      integration.type === 'social' &&
      !integration.deletedAt &&
      !integration.disabled &&
      !integration.inBetweenSteps &&
      !integration.refreshNeeded
    );
  }

  getSyncChannels(organizationId?: string, cursor?: string) {
    return this._inboxRepository.getSyncChannels(
      this.providers(),
      INBOX_SYNC_PAGE_SIZE,
      organizationId,
      cursor
    );
  }

  // Never throws: the failure is saved on the channel, the others go on
  async syncChannel(organizationId: string, integrationId: string) {
    try {
      const stored = await this._integrationService.getIntegrationById(
        organizationId,
        integrationId
      );
      if (!this.usable(stored)) {
        return;
      }
      const provider = this._integrationManager.getSocialIntegration(
        stored!.providerIdentifier
      );
      if (!provider?.inboxComments) {
        return;
      }

      let integration = await this.withCurrentToken(stored!, provider);
      const read = () =>
        provider.inboxComments!(integration, {
          known: (ids) => this._inboxRepository.getKnown(integrationId, ids),
          threadSizes: (ids) =>
            this._inboxRepository.getThreadSizes(integrationId, ids),
          knownPosts: (ids) =>
            this._inboxRepository.getKnownPosts(integrationId, ids),
          waitingPosts: (ids) =>
            this._inboxRepository.getWaitingPosts(integrationId, ids),
          storedThreads: () =>
            this._inboxRepository.getStoredThreads(integrationId),
          waitingThreads: (ids) =>
            this._inboxRepository.getWaitingThreads(integrationId, ids),
        });

      const comments = await read().catch(async (err) => {
        if (!(err instanceof InboxError) || err.code !== 'auth') {
          throw err;
        }
        integration = await this.refreshToken(integration);
        return read();
      });

      // asked before they are stored, afterwards nothing is new
      const fresh = await this._polledAutomationService.newComments(
        integration,
        comments
      );

      await this._inboxRepository.saveComments(
        organizationId,
        integrationId,
        comments.map((comment) => ({
          ...comment,
          lead: !comment.isOwn && looksLikeLead(comment.text),
        })),
        !(await this._inboxRepository.hasSynced(integrationId))
      );
      await this._inboxRepository.markSync(organizationId, integrationId);
      await this._polledAutomationService.answer(
        organizationId,
        integration,
        fresh
      );
    } catch (err: any) {
      // only the message: the error objects of the clients carry tokens
      this._logger.warn(
        `Inbox sync of channel ${integrationId} failed: ${err?.message}`
      );
      await this._inboxRepository
        .markSync(
          organizationId,
          integrationId,
          err instanceof InboxError
            ? { code: err.code, message: err.message }
            : { code: 'failed', message: 'Could not read the comments' }
        )
        .catch((saveError) =>
          this._logger.error(
            `Could not save the inbox error of ${integrationId}: ${saveError?.message}`
          )
        );
    }
  }

  // Bounded: what is left over goes the next day
  async purge() {
    const before = new Date(Date.now() - INBOX_RETENTION);
    for (let batch = 0; batch < PURGE_BATCHES; batch++) {
      const count = await this._inboxRepository.purge(
        before,
        INBOX_PURGE_BATCH
      );
      if (count < INBOX_PURGE_BATCH) {
        break;
      }
    }
    await this._inboxRepository.purgeTranslations(before);
  }

  // One email per organization with the buying questions of the round. A
  // comment is marked before the email goes, so it is never sent twice.
  // Never throws
  async notifyLeads(organizationId?: string) {
    const since = new Date(Date.now() - LEAD_MAX_AGE);
    const organizations = await this._inboxRepository.getLeadOrganizations(
      since,
      organizationId
    );

    for (const id of organizations) {
      try {
        const settings = await this._inboxRepository.getSettings(id);
        const leads = await this._inboxRepository.claimLeads(
          id,
          since,
          LEADS_PER_EMAIL
        );
        if (!leads.length || settings?.leadEmails === false) {
          continue;
        }
        const { subject, html } = inboxLeadEmail(leads);
        await this._notificationService.sendEmailsToOrg(
          id,
          subject,
          html,
          'info'
        );
      } catch (err: any) {
        this._logger.warn(`Inbox lead email of ${id} failed: ${err?.name}`);
      }
    }
  }

  async refresh(organizationId: string) {
    const key = `inbox:refresh:${organizationId}`;
    if (!(await ioRedis.set(key, '1', 'EX', INBOX_REFRESH_SECONDS, 'NX'))) {
      throw new HttpException(
        'The inbox was just refreshed, try again in a minute',
        HttpStatus.TOO_MANY_REQUESTS
      );
    }

    try {
      await this._temporalService.client
        .getRawClient()!
        .workflow.start('inboxRefreshWorkflow', {
          workflowId: `inbox_refresh_${organizationId}`,
          args: [{ organizationId }],
          taskQueue: 'main',
          workflowIdConflictPolicy: 'USE_EXISTING',
        });
    } catch (err: any) {
      this._logger.error(`Could not start the inbox refresh: ${err?.message}`);
      await ioRedis.del(key);
      throw new HttpException(
        'Could not start the refresh, try again',
        HttpStatus.SERVICE_UNAVAILABLE
      );
    }

    return { success: true };
  }

  async getSettings(organizationId: string, user?: { isSuperAdmin?: boolean }) {
    const settings = await this._inboxRepository.getSettings(organizationId);
    return {
      brandVoice: settings?.brandVoice || '',
      leadEmails: settings?.leadEmails ?? true,
      aiDrafts: aiAllowed(user?.isSuperAdmin),
    };
  }

  async saveSettings(organizationId: string, body: InboxSettingsDto) {
    await this._inboxRepository.saveSettings(organizationId, {
      ...(body.brandVoice === undefined
        ? {}
        : { brandVoice: body.brandVoice.trim() || null }),
      ...(body.leadEmails === undefined ? {} : { leadEmails: body.leadEmails }),
    });
    return { success: true };
  }

  private async countHourly(
    name: 'draft' | 'translate',
    organizationId: string,
    max: number,
    message: string
  ) {
    // a counter per clock hour
    const key = `inbox:${name}:${organizationId}:${Math.floor(
      Date.now() / 3600_000
    )}`;
    const used = await ioRedis.incr(key);
    if (used === 1) {
      await ioRedis.expire(key, 3600);
    }
    if (used > max) {
      throw new HttpException(message, HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  // Only suggestions for the reply box: nothing here can send
  async draft(
    organizationId: string,
    id: string,
    user?: { id?: string; isSuperAdmin?: boolean },
    interfaceLanguage?: string
  ) {
    if (!aiAllowed(user?.isSuperAdmin)) {
      throw new HttpException(
        'AI drafts are not configured',
        HttpStatus.BAD_REQUEST
      );
    }
    const item = await this.getItemOrFail(organizationId, id);
    if (item.isOwn || !item.canReply) {
      throw new HttpException(
        'This comment cannot be replied to',
        HttpStatus.BAD_REQUEST
      );
    }
    await this.countHourly(
      'draft',
      organizationId,
      INBOX_DRAFTS_PER_HOUR,
      'Too many drafts, try again later'
    );

    const platform = item.integration.providerIdentifier;
    const maxLength = Math.min(
      this._integrationManager.getSocialIntegration(platform)
        ?.inboxReplyMaxLength || DRAFT_MAX_LENGTH,
      DRAFT_MAX_LENGTH
    );
    const [thread, settings] = await Promise.all([
      this._inboxRepository.getThread(
        organizationId,
        item.integrationId,
        item.threadId
      ),
      this._inboxRepository.getSettings(organizationId),
    ]);

    let answers: Awaited<ReturnType<AiService['inboxDraft']>> = [];
    try {
      answers = await this._aiService.inboxDraft(
        {
          organizationId,
          userId: user?.id,
          isSuperAdmin: !!user?.isSuperAdmin,
        },
        {
          brandVoice: settings?.brandVoice || undefined,
          interfaceLanguage,
          maxLength,
          platform,
          postTitle: (item.postTitle || '').slice(0, 200),
          thread: thread.slice(-DRAFT_COMMENTS).map((comment) => ({
            author: comment.authorName,
            fromUs: comment.isOwn,
            text: comment.text.slice(0, DRAFT_COMMENT_LENGTH),
          })),
          replyTo: {
            author: item.authorName,
            text: (item.text || '').slice(0, DRAFT_COMMENT_LENGTH * 2),
          },
        }
      );
    } catch (err: any) {
      // the gate's refusal says why: the limit, too fast, switched off
      if (err instanceof HttpException) {
        throw err;
      }
      // never the message: it can repeat the comment or the prompt
      this._logger.warn(`Inbox draft failed: ${err?.status || err?.name}`);
    }

    const drafts = answers
      .map((answer) => replyOption(answer, maxLength))
      .filter(
        ({ text }, index, all) =>
          text && all.findIndex((other) => other.text === text) === index
      )
      .slice(0, DRAFT_OPTIONS);
    if (!drafts.length) {
      throw new HttpException(
        'Could not write a draft, try again',
        HttpStatus.SERVICE_UNAVAILABLE
      );
    }
    return { drafts };
  }

  // Translations of a post and its comments, to read only. The texts are the
  // stored ones, never the client's; at most one AI call
  async translatePost(
    organizationId: string,
    integrationId: string,
    postId: string,
    user?: { id?: string; isSuperAdmin?: boolean },
    interfaceLanguage?: string
  ) {
    if (!aiAllowed(user?.isSuperAdmin)) {
      throw new HttpException(
        'AI is not configured',
        HttpStatus.BAD_REQUEST
      );
    }
    const language = interfaceLanguage || 'en';
    const post = await this.getPost(organizationId, integrationId, postId);
    const entries = [
      { id: null as string | null, text: post.postTitle || '' },
      ...post.threads.flatMap((thread) => thread.comments),
    ].map(({ id, text }) => {
      const source = (text || '').trim();
      return {
        id,
        source,
        hash: needsTranslation(source, language) ? hashOf(source) : null,
      };
    });

    const sources = new Map(
      entries.flatMap((x) => (x.hash ? [[x.hash, x.source] as const] : []))
    );
    const known = new Map(
      sources.size
        ? (
            await this._inboxRepository.getTranslations(
              organizationId,
              language,
              [...sources.keys()]
            )
          ).map((row) => [row.hash, row.text])
        : []
    );
    const missing = [...sources].filter(([hash]) => !known.has(hash));
    const batch = missing.slice(0, INBOX_TRANSLATE_BATCH);

    let failed = false;
    if (batch.length) {
      const fresh = await this.translateTexts(
        organizationId,
        user,
        language,
        batch.map(([, source]) => source)
      );
      const rows = batch.flatMap(([hash], index) => {
        const text = fresh[index];
        return text === undefined ? [] : [{ hash, text }];
      });
      failed = rows.length < batch.length;
      rows.forEach(({ hash, text }) => known.set(hash, text));
      if (rows.length) {
        await this._inboxRepository
          .saveTranslations(organizationId, language, rows)
          .catch((err) =>
            this._logger.warn(`Translations not stored: ${err?.code}`)
          );
      }
    }

    // empty: nothing to show under this text
    const resolved = entries.flatMap(({ id, hash }) => {
      const text = hash ? known.get(hash) : '';
      return text === undefined ? [] : [{ id, text }];
    });
    const title = resolved.find((x) => x.id === null)?.text;
    return {
      items: Object.fromEntries(
        resolved.flatMap(({ id, text }) => (id ? [[id, text]] : []))
      ) as Record<string, string>,
      ...(title ? { post: title } : {}),
      more: missing.length > batch.length,
      ...(failed ? { failed } : {}),
    };
  }

  // In the order of the sources, undefined where there is no translation
  private async translateTexts(
    organizationId: string,
    user: { id?: string; isSuperAdmin?: boolean } | undefined,
    language: string,
    sources: string[]
  ): Promise<(string | undefined)[]> {
    const texts = sources.map((source, index) => ({
      id: index + 1,
      text: source.slice(0, TRANSLATE_LENGTH),
    }));
    try {
      await this.countHourly(
        'translate',
        organizationId,
        INBOX_TRANSLATIONS_PER_HOUR,
        'Too many translations, try again later'
      );
      const answers = new Map(
        (
          await this._aiService.translate(
            {
              organizationId,
              userId: user?.id,
              isSuperAdmin: !!user?.isSuperAdmin,
            },
            texts,
            language
          )
        ).map((answer) => [answer.id, answer.text.trim()])
      );
      return texts.map(({ id, text }, index) => {
        const answer = answers.get(id);
        if (answer === undefined) {
          return undefined;
        }
        if (!answer || answer === text.trim()) {
          return '';
        }
        // says that only the start of the text is translated
        return sources[index].length > TRANSLATE_LENGTH
          ? `${answer}…`
          : answer;
      });
    } catch (err: any) {
      // AI that is off stays a refusal, the rest only leaves texts as they are
      if (err instanceof HttpException) {
        if ((err.getResponse() as any)?.code === 'AI_OFF') {
          throw err;
        }
      } else {
        // never the message: it can repeat the comments
        this._logger.warn(`Translation failed: ${err?.status || err?.name}`);
      }
      return new Array<undefined>();
    }
  }

  private async saveReply(
    organizationId: string,
    item: NonNullable<Awaited<ReturnType<InboxRepository['getItem']>>>,
    integration: Integration,
    reply: { commentId: string; text: string }
  ) {
    await this._inboxRepository.setReplyState(organizationId, item.id, 'SENT');
    await this._inboxRepository.saveComments(
      organizationId,
      item.integrationId,
      [
        {
          commentId: reply.commentId,
          threadId: item.threadId,
          parentId: item.commentId,
          postId: item.postId,
          postTitle: item.postTitle || undefined,
          postUrl: item.postUrl || undefined,
          authorName: integration.name,
          authorPicture: integration.picture || undefined,
          text: reply.text,
          publishedAt: new Date(),
          isOwn: true,
          canReply: true,
        },
      ]
    );
  }

  // Only ever called for a user's explicit send, and sends at most once
  async reply(organizationId: string, id: string, body: InboxReplyDto) {
    const item = await this.getItemOrFail(organizationId, id);
    const stored = await this._integrationService.getIntegrationById(
      organizationId,
      item.integrationId
    );
    if (!this.usable(stored)) {
      throw new HttpException(reconnect, HttpStatus.BAD_REQUEST);
    }

    const provider = this._integrationManager.getSocialIntegration(
      stored!.providerIdentifier
    );
    const message = body.message.trim();
    if (item.isOwn || !item.canReply || !provider.inboxReply) {
      throw new HttpException(
        'This comment cannot be replied to',
        HttpStatus.BAD_REQUEST
      );
    }
    if (
      !message ||
      message.length > (provider.inboxReplyMaxLength || Infinity)
    ) {
      throw new HttpException(
        `The reply must have 1 to ${provider.inboxReplyMaxLength} characters`,
        HttpStatus.BAD_REQUEST
      );
    }

    const integration = await this.withCurrentToken(stored!, provider).catch(
      () => {
        throw new HttpException(reconnect, HttpStatus.BAD_REQUEST);
      }
    );

    if (
      !(await this._inboxRepository.claimReply(
        organizationId,
        id,
        body.requestId,
        !!body.again
      ))
    ) {
      throw new HttpException(
        'This comment is already answered or a reply is being sent, reload the page',
        HttpStatus.CONFLICT
      );
    }

    let commentId: string;
    try {
      ({ commentId } = await provider.inboxReply(
        integration,
        {
          commentId: item.commentId,
          threadId: item.threadId,
          postId: item.postId,
        },
        message
      ));
    } catch (err: any) {
      // anything unexpected may have reached the platform
      const code = err instanceof InboxError ? err.code : 'uncertain';
      this._logger.warn(`Inbox reply to ${id} failed: ${err?.message}`);
      await this._inboxRepository.setReplyState(
        organizationId,
        id,
        code === 'uncertain' ? 'UNKNOWN' : 'FAILED'
      );
      if (code === 'auth') {
        // renew for the next attempt, which is the user's to make
        await this.refreshToken(integration).catch((): null => null);
      }
      throw new HttpException(
        {
          code,
          message:
            err instanceof InboxError
              ? err.message
              : 'The reply may or may not have been sent, check before sending it again',
        },
        HttpStatus.UNPROCESSABLE_ENTITY
      );
    }

    // the reply is live from here on: a failure to save it must not read as a
    // failure to send it (the next sync brings the reply in)
    await this.saveReply(organizationId, item, integration, {
      commentId,
      text: message,
    }).catch((err) =>
      this._logger.error(
        `The reply to ${id} was sent but not saved: ${err?.message}`
      )
    );

    return { success: true };
  }
}
