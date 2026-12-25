import { metaDay } from '@gitroom/nestjs-libraries/integrations/social/meta.day';
import { followerCount } from '@gitroom/nestjs-libraries/integrations/social/follower.count';
import {
  AnalyticsData,
  AuthTokenDetails,
  InboxComment,
  InboxError,
  InboxReadOptions,
  InboxReplyTarget,
  PendingCheckResponse,
  PostDetails,
  PostResponse,
  SocialProvider,
} from '@gitroom/nestjs-libraries/integrations/social/social.integrations.interface';
import { makeSecureId } from '@gitroom/nestjs-libraries/services/make.secure.id';
import { timer } from '@gitroom/helpers/utils/timer';
import dayjs from 'dayjs';
import {
  BadBody,
  SocialAbstract,
} from '@gitroom/nestjs-libraries/integrations/social.abstract';
import { capitalize, chunk } from 'lodash';
import { Plug } from '@gitroom/helpers/decorators/plug.decorator';
import { Integration } from '@prisma/client';
import { stripHtmlValidation } from '@gitroom/helpers/utils/strip.html.validation';
import { hasExtension } from '@gitroom/helpers/utils/has.extension';
import { ThreadsDto } from '@gitroom/nestjs-libraries/dtos/posts/providers-settings/threads.dto';
import { Rules } from '@gitroom/nestjs-libraries/chat/rules.description.decorator';
import { getSsrfSafeDispatcher } from '@gitroom/nestjs-libraries/dtos/webhooks/ssrf.safe.dispatcher';
import {
  INBOX_LIST_PAGES,
  INBOX_LIST_SIZE,
  INBOX_OLDER_CALLS,
  inboxTurn,
  isWithinInboxAge,
  pickOlderPosts,
} from '@gitroom/nestjs-libraries/integrations/social/inbox.older';

// The inbox reads the replies of the newest posts, a few pages of each
const INBOX_POSTS = 25;
const INBOX_PAGES = 3;
const INBOX_HIDDEN = ['HIDDEN', 'BLOCKED'];
const INBOX_STATUS_CHECKS = 15;

@Rules(
  'If the content of the post (text, pictures or video) was made with AI, ask the user if they want to mark it as AI, and set made_with_ai to true only when they say yes.'
)
export class ThreadsProvider extends SocialAbstract implements SocialProvider {
  identifier = 'threads';
  name = 'Threads';
  isBetweenSteps = false;
  followsAccountName = true;
  scopes = [
    'threads_basic',
    'threads_content_publish',
    'threads_manage_replies',
    'threads_manage_insights',
    // 'threads_profile_discovery',
  ];
  override maxConcurrentJob = 20; // Threads limits are per profile
  refreshCron = true;
  // User insights accept since/until back to April 13, 2024
  analyticsPreviousPeriod = true;

  editor = 'normal' as const;
  inboxReplyMaxLength = 500;
  dto = ThreadsDto;
  maxLength() {
    return 500;
  }

  override handleErrors(body: string):
    | {
        type: 'refresh-token' | 'bad-body' | 'retry';
        value: string;
      }
    | undefined {
    console.log(body);
    if (body.includes('Error validating access token')) {
      return { type: 'refresh-token', value: 'Threads access token expired' };
    }

    if (body.includes('2207051')) {
      return {
        type: 'bad-body',
        value:
          'Error from Meta: We restrict certain activity to protect our community',
      };
    }

    if (body.includes('4279013')) {
      return {
        type: 'bad-body',
        value:
          'User restricted',
      };
    }
    if (body.includes('4279047')) {
      return {
        type: 'bad-body',
        value:
          'Threads rejected the link in this post as an invalid link attachment, please check the link and try again',
      };
    }
    if (body.includes('The media could not be fetched from this URI')) {
      return {
        type: 'bad-body',
        value:
          "One of the media URLs is invalid or inaccessible, make sure it's being uploaded to Brandiome Social first",
      };
    }
    if (body.includes('4279009')) {
      return {
        type: 'retry',
        value:
          'Threads could not find the media container yet, please try again in a few seconds',
      };
    }
    if (body.includes('text must be at most 500 characters')) {
      return {
        type: 'bad-body',
        value: 'Post text exceeds 500 characters limit',
      };
    }

    return undefined;
  }

  async refreshToken(refresh_token: string): Promise<AuthTokenDetails> {
    const { access_token } = await (
      await this.fetch(
        `https://graph.threads.net/refresh_access_token?grant_type=th_refresh_token&access_token=${refresh_token}`
      )
    ).json();

    const { id, name, username, picture } = await this.fetchUserInfo(
      access_token
    );

    return {
      id,
      name,
      accessToken: access_token,
      refreshToken: access_token,
      expiresIn: dayjs().add(58, 'days').unix() - dayjs().unix(),
      picture: picture || '',
      username: '',
    };
  }

  // Reading replies (the inbox) needs threads_read_replies. Meta refuses the
  // whole connect when the app doesn't have a requested permission, so it is
  // asked for only once the administrator says the app has it
  private connectScopes() {
    return [
      ...this.scopes,
      ...(process.env.THREADS_READ_REPLIES === 'true'
        ? ['threads_read_replies']
        : []),
    ];
  }

  // One call, no retries: a repeated publish would post the reply twice
  private async inboxCall(
    path: string,
    params: Record<string, string>,
    method: 'GET' | 'POST' = 'GET',
    publishes = false
  ): Promise<any> {
    const unknown = () =>
      publishes
        ? new InboxError(
            'uncertain',
            'Threads did not confirm the reply, check the post before sending it again'
          )
        : new InboxError('failed', 'Could not reach Threads');

    let response: Response;
    let body: any;
    try {
      response = await fetch(
        `https://graph.threads.net/v1.0/${path}?${new URLSearchParams(params)}`,
        {
          method,
          signal: AbortSignal.timeout(30_000),
          // @ts-ignore - undici-only option
          dispatcher: getSsrfSafeDispatcher(),
        }
      );
      body = await response.json();
    } catch (err) {
      throw unknown();
    }

    if (response.ok && !body?.error) {
      return body;
    }

    const code = Number(body?.error?.code);
    if (code === 190) {
      throw new InboxError('auth', 'Threads access token expired');
    }
    if (
      code === 10 ||
      (code >= 200 && code < 300) ||
      /permission/i.test(body?.error?.message || '')
    ) {
      throw new InboxError(
        'permission',
        method === 'GET'
          ? 'Reading replies needs the threads_read_replies permission. Ask your administrator to enable it, then reconnect this channel'
          : 'Replying needs the threads_manage_replies permission, reconnect this channel'
      );
    }
    if (response.status === 429 || [4, 17, 32, 613].includes(code)) {
      throw new InboxError('quota', 'Threads limit reached, try again later');
    }
    if (response.status >= 400 && response.status < 500) {
      throw new InboxError('rejected', 'Threads refused the request');
    }
    throw unknown();
  }

  async inboxComments(
    integration: Integration,
    options: InboxReadOptions
  ): Promise<InboxComment[]> {
    const posts = await this.inboxPosts(integration);
    const hasReplies = (p: any) => p.has_replies !== false;

    const comments: InboxComment[] = [];
    for (const post of posts.slice(0, INBOX_POSTS).filter(hasReplies)) {
      const read = await this.inboxConversation(integration, post, options);
      comments.push(...read.comments);
    }

    const older = posts
      .slice(INBOX_POSTS)
      .filter((p) => isWithinInboxAge(p.timestamp) && hasReplies(p));
    const waiting = await options.waitingPosts(older.map((p) => p.id));
    let calls = 0;
    for (const post of pickOlderPosts(older, waiting, inboxTurn())) {
      if (calls >= INBOX_OLDER_CALLS) {
        break;
      }
      const read = await this.inboxConversation(integration, post, options);
      calls += read.calls;
      comments.push(...read.comments);
    }
    return comments;
  }

  // newest first, back to the oldest post that is still read
  private async inboxPosts(integration: Integration) {
    const posts: any[] = [];
    let after = '';
    for (let page = 0; page < INBOX_LIST_PAGES; page++) {
      const { data, paging } = await this.inboxCall(
        `${integration.internalId}/threads`,
        {
          fields: 'id,text,permalink,has_replies,timestamp',
          limit: String(INBOX_LIST_SIZE),
          ...(after ? { after } : {}),
          access_token: integration.token,
        }
      );
      posts.push(...(data || []));
      after = paging?.cursors?.after || '';
      if (!after || !isWithinInboxAge(data?.[data.length - 1]?.timestamp)) {
        break;
      }
    }
    return posts;
  }

  private async inboxConversation(
    integration: Integration,
    post: { id: string; text?: string; permalink?: string },
    options: InboxReadOptions
  ): Promise<{ comments: InboxComment[]; calls: number }> {
    const raw: any[] = [];
    let after = '';
    let calls = 0;

    for (let page = 0; page < INBOX_PAGES; page++) {
      const { data, paging } = await this.inboxCall(`${post.id}/conversation`, {
        fields:
          'id,text,timestamp,username,permalink,replied_to,is_reply_owned_by_me,hide_status',
        reverse: 'true',
        limit: '50',
        ...(after ? { after } : {}),
        access_token: integration.token,
      });
      calls++;
      const replies: any[] = data || [];
      const known = await options.known(replies.map((r) => r.id));
      raw.push(...replies);
      after = paging?.cursors?.after || '';
      // newest first: past a stored reply everything is stored
      if (!after || !replies.length || replies.some((r) => known[r.id])) {
        break;
      }
    }

    // a conversation is the reply to the post with everything under it
    const parents = new Map<string, string>(
      raw.map((r) => [r.id, r.replied_to?.id || post.id])
    );
    const stored = await options.known(
      [...parents.values()].filter((id) => id !== post.id && !parents.has(id))
    );
    const threadOf = (id: string, depth = 0): string => {
      const parent = parents.get(id);
      if (!parent) {
        return stored[id]?.threadId || id;
      }
      return parent === post.id || depth > 100
        ? id
        : threadOf(parent, depth + 1);
    };

    const comments = raw
      .filter((r) => !INBOX_HIDDEN.includes(r.hide_status))
      .map((r) => {
        const isOwn =
          !!r.is_reply_owned_by_me ||
          (!!r.username && r.username === integration.profile);
        const parentId = parents.get(r.id)!;
        return {
          commentId: r.id,
          threadId: threadOf(r.id),
          parentId: parentId === post.id ? undefined : parentId,
          postId: post.id,
          postTitle: (post.text || '').slice(0, 200),
          postUrl: post.permalink,
          commentUrl: r.permalink,
          authorName: r.username || '',
          text: r.text || '',
          publishedAt: new Date(r.timestamp),
          isOwn,
          canReply: true,
          ...(isOwn && parentId !== post.id ? { answers: [parentId] } : {}),
        };
      });
    return { comments, calls };
  }

  async inboxReply(
    integration: Integration,
    comment: InboxReplyTarget,
    text: string
  ) {
    const { id: creationId } = await this.inboxCall(
      `${integration.internalId}/threads`,
      {
        media_type: 'TEXT',
        text,
        reply_to_id: comment.commentId,
        access_token: integration.token,
      },
      'POST'
    );

    for (let check = 1; ; check++) {
      const { status } = await this.inboxCall(creationId, {
        fields: 'status',
        access_token: integration.token,
      });
      if (status === 'FINISHED') {
        break;
      }
      if (
        status === 'ERROR' ||
        status === 'EXPIRED' ||
        check >= INBOX_STATUS_CHECKS
      ) {
        throw new InboxError('rejected', 'Threads could not prepare the reply');
      }
      await timer(1000);
    }

    const { id } = await this.inboxCall(
      `${integration.internalId}/threads_publish`,
      { creation_id: creationId, access_token: integration.token },
      'POST',
      true
    );
    if (!id) {
      throw new InboxError(
        'uncertain',
        'Threads did not confirm the reply, check the post before sending it again'
      );
    }
    return { commentId: id };
  }

  async generateAuthUrl() {
    const state = makeSecureId(6);
    return {
      url:
        'https://www.threads.net/oauth/authorize' +
        `?client_id=${process.env.THREADS_APP_ID}` +
        `&redirect_uri=${encodeURIComponent(
          `${
            process?.env.FRONTEND_URL?.indexOf('https') == -1
              ? `https://redirectmeto.com/${process?.env.FRONTEND_URL}`
              : `${process?.env.FRONTEND_URL}`
          }/integrations/social/threads`
        )}` +
        `&state=${state}` +
        `&scope=${encodeURIComponent(this.connectScopes().join(','))}`,
      codeVerifier: makeSecureId(10),
      state,
    };
  }

  async authenticate(params: {
    code: string;
    codeVerifier: string;
    refresh?: string;
  }) {
    const getAccessToken = await (
      await this.fetch(
        'https://graph.threads.net/oauth/access_token' +
          `?client_id=${process.env.THREADS_APP_ID}` +
          `&redirect_uri=${encodeURIComponent(
            `${
              process?.env.FRONTEND_URL?.indexOf('https') == -1
                ? `https://redirectmeto.com/${process?.env.FRONTEND_URL}`
                : `${process?.env.FRONTEND_URL}`
            }/integrations/social/threads`
          )}` +
          `&grant_type=authorization_code` +
          `&client_secret=${process.env.THREADS_APP_SECRET}` +
          `&code=${params.code}`
      )
    ).json();

    const { access_token } = await (
      await this.fetch(
        'https://graph.threads.net/access_token' +
          '?grant_type=th_exchange_token' +
          `&client_secret=${process.env.THREADS_APP_SECRET}` +
          `&access_token=${getAccessToken.access_token}`
      )
    ).json();

    const { id, name, username, picture } = await this.fetchUserInfo(
      access_token
    );

    return {
      id,
      name,
      accessToken: access_token,
      refreshToken: access_token,
      expiresIn: dayjs().add(58, 'days').unix() - dayjs().unix(),
      picture: picture || '',
      username: username,
    };
  }

  // Single, read-only status check of a media container - no loops and no
  // timers, so the post workflow can poll it with durable timers.
  private async checkContainerStatus(
    mediaContainerId: string,
    accessToken: string
  ): Promise<'FINISHED' | 'IN_PROGRESS' | 'PUBLISHED'> {
    const { status, error_message } = await (
      await this.fetch(
        `https://graph.threads.net/v1.0/${mediaContainerId}?fields=status,error_message&access_token=${accessToken}`
      )
    ).json();

    if (status === 'ERROR' || status === 'EXPIRED') {
      throw new BadBody(
        this.identifier,
        JSON.stringify({ status, error_message }),
        '{}',
        error_message && error_message !== 'UNKNOWN'
          ? error_message
          : 'Threads could not process the media, please check the media format and try again'
      );
    }

    if (status === 'FINISHED' || status === 'PUBLISHED') {
      return status;
    }

    return 'IN_PROGRESS';
  }

  private async checkLoaded(
    mediaContainerId: string,
    accessToken: string
  ): Promise<boolean> {
    // Bounded (the old version recursed forever and could hang the activity
    // into a timeout): ~5.5 minutes at 2.2s intervals.
    for (let i = 0; i < 150; i++) {
      const status = await this.checkContainerStatus(
        mediaContainerId,
        accessToken
      );

      if (status === 'FINISHED' || status === 'PUBLISHED') {
        await timer(2000);
        return true;
      }

      await timer(2200);
    }

    throw new BadBody(
      this.identifier,
      '{}',
      '{}',
      'Threads took too long to process the media, please try again'
    );
  }

  private async fetchUserInfo(accessToken: string) {
    const { id, username, threads_profile_picture_url } = await (
      await this.fetch(
        `https://graph.threads.net/v1.0/me?fields=id,username,threads_profile_picture_url&access_token=${accessToken}`
      )
    ).json();

    return {
      id,
      name: username,
      picture: threads_profile_picture_url || '',
      username,
    };
  }

  private async createSingleMediaContent(
    userId: string,
    accessToken: string,
    media: { path: string },
    message: string,
    isCarouselItem = false,
    replyToId?: string,
    madeWithAi = false
  ): Promise<string> {
    const mediaType = hasExtension(media.path, 'mp4')
      ? 'video_url'
      : 'image_url';
    const mediaParams = new URLSearchParams({
      ...(mediaType === 'video_url' ? { video_url: media.path } : {}),
      ...(mediaType === 'image_url' ? { image_url: media.path } : {}),
      ...(isCarouselItem ? { is_carousel_item: 'true' } : {}),
      ...(replyToId ? { reply_to_id: replyToId } : {}),
      // is_made_with_ai is rejected on carousel items, it goes on the carousel
      // container instead
      ...(madeWithAi && !isCarouselItem ? { is_made_with_ai: 'true' } : {}),
      media_type: mediaType === 'video_url' ? 'VIDEO' : 'IMAGE',
      text: message,
      access_token: accessToken,
    });

    const { id: mediaId } = await (
      await this.fetch(
        `https://graph.threads.net/v1.0/${userId}/threads?${mediaParams.toString()}`,
        {
          method: 'POST',
        }
      )
    ).json();

    return mediaId;
  }

  private async createCarouselContent(
    userId: string,
    accessToken: string,
    media: { path: string }[],
    message: string,
    replyToId?: string,
    madeWithAi = false
  ): Promise<string> {
    // Create each media item
    const mediaIds = [];
    for (const mediaItem of media) {
      const mediaId = await this.createSingleMediaContent(
        userId,
        accessToken,
        mediaItem,
        message,
        true
      );
      mediaIds.push(mediaId);
    }

    // Wait for all media to be loaded
    await Promise.all(
      mediaIds.map((id: string) => this.checkLoaded(id, accessToken))
    );

    // Create carousel container
    const params = new URLSearchParams({
      text: message,
      media_type: 'CAROUSEL',
      children: mediaIds.join(','),
      ...(replyToId ? { reply_to_id: replyToId } : {}),
      ...(madeWithAi ? { is_made_with_ai: 'true' } : {}),
      access_token: accessToken,
    });

    const { id: containerId } = await (
      await this.fetch(
        `https://graph.threads.net/v1.0/${userId}/threads?${params.toString()}`,
        {
          method: 'POST',
        }
      )
    ).json();

    return containerId;
  }

  private async createTextContent(
    userId: string,
    accessToken: string,
    message: string,
    replyToId?: string,
    quoteId?: string,
    madeWithAi = false
  ): Promise<string> {
    const form = new FormData();
    form.append('media_type', 'TEXT');
    form.append('text', message);
    form.append('access_token', accessToken);

    if (madeWithAi) {
      form.append('is_made_with_ai', 'true');
    }

    if (replyToId) {
      form.append('reply_to_id', replyToId);
    }

    if (quoteId) {
      form.append('quote_post_id', quoteId);
    }

    const { id: contentId, ...all } = await (
      await this.fetch(`https://graph.threads.net/v1.0/${userId}/threads`, {
        method: 'POST',
        body: form,
      })
    ).json();

    return contentId;
  }

  private async publishThread(
    userId: string,
    accessToken: string,
    creationId: string
  ): Promise<{ threadId: string; permalink: string }> {
    await this.checkLoaded(creationId, accessToken);

    const { id: threadId } = await (
      await this.fetch(
        `https://graph.threads.net/v1.0/${userId}/threads_publish?creation_id=${creationId}&access_token=${accessToken}`,
        {
          method: 'POST',
        }
      )
    ).json();

    const { permalink } = await (
      await this.fetch(
        `https://graph.threads.net/v1.0/${threadId}?fields=id,permalink&access_token=${accessToken}`
      )
    ).json();

    return { threadId, permalink };
  }

  private async createThreadContent(
    userId: string,
    accessToken: string,
    postDetails: PostDetails,
    replyToId?: string,
    quoteId?: string
  ): Promise<string> {
    const madeWithAi = this.assetBoolean(postDetails.settings?.made_with_ai);

    // Handle content creation based on media type
    if (!postDetails.media || postDetails.media.length === 0) {
      // Text-only content
      return await this.createTextContent(
        userId,
        accessToken,
        postDetails.message,
        replyToId,
        quoteId,
        madeWithAi
      );
    } else if (postDetails.media.length === 1) {
      // Single media content
      return await this.createSingleMediaContent(
        userId,
        accessToken,
        postDetails.media[0],
        postDetails.message,
        false,
        replyToId,
        madeWithAi
      );
    } else {
      // Carousel content
      return await this.createCarouselContent(
        userId,
        accessToken,
        postDetails.media,
        postDetails.message,
        replyToId,
        madeWithAi
      );
    }
  }

  // The thread is live, the permalink is only cosmetic: never fail (and risk
  // re-publishing) a live post over it.
  private async threadPermalink(
    threadId: string,
    accessToken: string,
    integration: Integration
  ): Promise<string> {
    try {
      const { permalink } = await (
        await this.fetch(
          `https://graph.threads.net/v1.0/${threadId}?fields=id,permalink&access_token=${accessToken}`
        )
      ).json();
      return permalink;
    } catch (err) {
      return `https://www.threads.net/@${integration.profile}`;
    }
  }

  async postPending(
    userId: string,
    accessToken: string,
    postDetails: PostDetails<{
      active_thread_finisher: boolean;
      thread_finisher: string;
      made_with_ai?: boolean;
    }>[],
    integration: Integration
  ): Promise<PostResponse[]> {
    if (!postDetails.length) {
      return [];
    }

    const [firstPost] = postDetails;
    const madeWithAi = this.assetBoolean(firstPost.settings?.made_with_ai);

    // Carousels: only create the child containers here, the carousel container
    // itself is created by finalizePost once the children are processed.
    if ((firstPost.media?.length || 0) > 1) {
      const childIds = [];
      for (const mediaItem of firstPost.media!) {
        childIds.push(
          await this.createSingleMediaContent(
            userId,
            accessToken,
            mediaItem,
            firstPost.message,
            true
          )
        );
      }

      return [
        {
          id: firstPost.id,
          postId: '',
          releaseURL: '',
          status: 'pending',
          pendingData: {
            step: 'children',
            childIds,
            message: firstPost.message,
            ...(madeWithAi ? { madeWithAi } : {}),
          },
        },
      ];
    }

    // Text / single media: one container, nothing is visible until
    // threads_publish runs in finalizePost.
    const containerId =
      !firstPost.media || firstPost.media.length === 0
        ? await this.createTextContent(
            userId,
            accessToken,
            firstPost.message,
            undefined,
            undefined,
            madeWithAi
          )
        : await this.createSingleMediaContent(
            userId,
            accessToken,
            firstPost.media[0],
            firstPost.message,
            false,
            undefined,
            madeWithAi
          );

    return [
      {
        id: firstPost.id,
        postId: '',
        releaseURL: '',
        status: 'pending',
        pendingData: { step: 'container', containerId },
      },
    ];
  }

  override async checkPostStatus(
    accessToken: string,
    pendingData: {
      step: 'children' | 'container';
      childIds?: string[];
      containerId?: string;
      message?: string;
      madeWithAi?: boolean;
    },
    integration: Integration
  ): Promise<PendingCheckResponse> {
    // waiting for the carousel children to be processed
    if (pendingData.step === 'children') {
      for (const childId of pendingData.childIds || []) {
        const status = await this.checkContainerStatus(childId, accessToken);
        if (status === 'IN_PROGRESS') {
          return { status: 'pending', pendingData };
        }
      }

      // all children processed, finalizePost creates the carousel container
      return { status: 'ready', pendingData };
    }

    const status = await this.checkContainerStatus(
      pendingData.containerId!,
      accessToken
    );

    if (status === 'IN_PROGRESS') {
      return { status: 'pending', pendingData };
    }

    // a previous finalizePost published but died before reporting: the post is
    // live, never publish again
    if (status === 'PUBLISHED') {
      return {
        status: 'completed',
        postId: pendingData.containerId!,
        releaseURL: `https://www.threads.net/@${integration.profile}`,
      };
    }

    return { status: 'ready', pendingData };
  }

  override async finalizePost(
    accessToken: string,
    pendingData: {
      step: 'children' | 'container';
      childIds?: string[];
      containerId?: string;
      message?: string;
      madeWithAi?: boolean;
    },
    integration: Integration
  ): Promise<PendingCheckResponse> {
    // the carousel children are processed: create the carousel container and
    // hand back to the workflow to wait for it (an orphan container from a
    // crashed run is invisible, so re-running this is safe)
    if (pendingData.step === 'children') {
      const params = new URLSearchParams({
        text: pendingData.message || '',
        media_type: 'CAROUSEL',
        children: (pendingData.childIds || []).join(','),
        ...(pendingData.madeWithAi ? { is_made_with_ai: 'true' } : {}),
        access_token: accessToken,
      });

      const { id: containerId } = await (
        await this.fetch(
          `https://graph.threads.net/v1.0/${integration.internalId}/threads?${params.toString()}`,
          {
            method: 'POST',
          }
        )
      ).json();

      return {
        status: 'pending',
        pendingData: { step: 'container', containerId },
      };
    }

    const { id: threadId } = await (
      await this.fetch(
        `https://graph.threads.net/v1.0/${integration.internalId}/threads_publish?creation_id=${pendingData.containerId}&access_token=${accessToken}`,
        {
          method: 'POST',
        }
      )
    ).json();

    return {
      status: 'completed',
      postId: threadId,
      releaseURL: await this.threadPermalink(threadId, accessToken, integration),
    };
  }

  // Old blocking behavior, kept for workflow versions before v1.0.6 that don't
  // know how to resolve a `pending` response.
  async post(
    userId: string,
    accessToken: string,
    postDetails: PostDetails<{
      active_thread_finisher: boolean;
      thread_finisher: string;
      made_with_ai?: boolean;
    }>[],
    integration: Integration
  ): Promise<PostResponse[]> {
    if (!postDetails.length) {
      return [];
    }

    const [firstPost] = postDetails;
    const [response] = await this.postPending(
      userId,
      accessToken,
      postDetails,
      integration
    );

    let pendingData = response.pendingData;
    const started = Date.now();

    // eslint-disable-next-line no-constant-condition
    while (true) {
      // Cap below the 10-minute activity timeout of the old workflows using
      // this method: failing here (non-retryable) is safe, timing the
      // activity out is not - a retried activity would publish again.
      if (Date.now() - started > 8 * 60 * 1000) {
        throw new BadBody(
          this.identifier,
          '{}',
          '{}',
          'Threads took too long to process the media, please try again'
        );
      }

      const check = await this.checkPostStatus(
        accessToken,
        pendingData,
        integration
      );

      if (check.status === 'pending') {
        pendingData = check.pendingData;
        await timer(2200);
        continue;
      }

      const result =
        check.status === 'ready'
          ? await this.finalizePost(accessToken, check.pendingData, integration)
          : check;

      if (result.status === 'completed') {
        return [
          {
            id: firstPost.id,
            postId: result.postId,
            status: 'success',
            releaseURL: result.releaseURL,
          },
        ];
      }

      pendingData = result.pendingData;
      await timer(2200);
    }
  }

  async comment(
    userId: string,
    postId: string,
    lastCommentId: string | undefined,
    accessToken: string,
    postDetails: PostDetails<{
      active_thread_finisher: boolean;
      thread_finisher: string;
      made_with_ai?: boolean;
    }>[],
    integration: Integration
  ): Promise<PostResponse[]> {
    if (!postDetails.length) {
      return [];
    }

    const [commentPost] = postDetails;
    const replyToId = lastCommentId || postId;

    // Create reply content
    const replyContentId = await this.createThreadContent(
      userId,
      accessToken,
      commentPost,
      replyToId
    );

    // Publish the reply
    const { threadId: replyThreadId, permalink } = await this.publishThread(
      userId,
      accessToken,
      replyContentId
    );

    return [
      {
        id: commentPost.id,
        postId: replyThreadId,
        status: 'success',
        releaseURL: permalink,
      },
    ];
  }

  async followers(id: string, accessToken: string) {
    const { data, error } = await (
      await fetch(
        `https://graph.threads.net/v1.0/${id}/threads_insights?metric=followers_count&access_token=${accessToken}`
      )
    ).json();
    if (error) {
      throw new Error(error.message);
    }
    return followerCount(data?.[0]?.total_value?.value);
  }

  analyticsDays() {
    return [7, 30];
  }

  async analytics(
    id: string,
    accessToken: string,
    date: number,
    offset = 0
  ): Promise<AnalyticsData[]> {
    // offset moves the window back, its length stays `date` days
    // an earlier window ends the day before the current one starts
    const end = dayjs().subtract(offset ? offset + 1 : 0, 'day');
    const until = end.endOf('day').unix();
    const since = end.subtract(date, 'day').unix();

    const { data, ...all } = await (
      await fetch(
        `https://graph.threads.net/v1.0/${id}/threads_insights?metric=views,likes,replies,reposts,quotes&access_token=${accessToken}&period=day&since=${since}&until=${until}`
      )
    ).json();

    return (
      data?.map((d: any) => ({
        label: capitalize(d.name),
        percentageChange: 5,
        // views comes per day, the others as one total of the period
        aggregation: 'sum',
        data: d.total_value
          ? [{ total: d.total_value.value, date: end.format('YYYY-MM-DD') }]
          : d.values.map((v: any) => ({
              total: v.value,
              date: metaDay(v.end_time),
            })),
      })) || []
    );
  }

  @Plug({
    identifier: 'threads-autoPlugPost',
    title: 'Auto plug post',
    description:
      'When a post reached a certain number of likes, add another post to it so you followers get a notification about your promotion',
    runEveryMilliseconds: 21600000,
    totalRuns: 3,
    fields: [
      {
        name: 'likesAmount',
        type: 'number',
        placeholder: 'Amount of likes',
        description: 'The amount of likes to trigger the repost',
        validation: /^\d+$/,
      },
      {
        name: 'post',
        type: 'richtext',
        placeholder: 'Post to plug',
        description: 'Message content to plug',
        validation: /^[\s\S]{3,}$/g,
      },
    ],
  })
  async autoPlugPost(
    integration: Integration,
    id: string,
    fields: { likesAmount: string; post: string }
  ) {
    const { data } = await (
      await fetch(
        `https://graph.threads.net/v1.0/${id}/insights?metric=likes&access_token=${integration.token}`
      )
    ).json();

    const {
      values: [value],
    } = data.find((p: any) => p.name === 'likes');

    if (value.value >= fields.likesAmount) {
      await timer(2000);

      const form = new FormData();
      form.append('media_type', 'TEXT');
      form.append('text', stripHtmlValidation('normal', fields.post, true));
      form.append('reply_to_id', id);
      form.append('access_token', integration.token);

      const { id: replyId } = await (
        await this.fetch('https://graph.threads.net/v1.0/me/threads', {
          method: 'POST',
          body: form,
        })
      ).json();

      await (
        await this.fetch(
          `https://graph.threads.net/v1.0/${integration.internalId}/threads_publish?creation_id=${replyId}&access_token=${integration.token}`,
          {
            method: 'POST',
          }
        )
      ).json();
      return true;
    }

    return false;
  }

  async postAnalytics(
    integrationId: string,
    accessToken: string,
    postId: string,
    date: number
  ): Promise<AnalyticsData[]> {
    const today = dayjs().format('YYYY-MM-DD');

    try {
      // Fetch thread insights from Threads API
      const { data } = await (
        await fetch(
          `https://graph.threads.net/v1.0/${postId}/insights?metric=views,likes,replies,reposts,quotes&access_token=${accessToken}`
        )
      ).json();

      if (!data || data.length === 0) {
        return [];
      }

      const result: AnalyticsData[] = [];

      for (const metric of data) {
        const value = metric.values?.[0]?.value ?? metric.total_value?.value;
        if (value === undefined) continue;

        let label = '';

        switch (metric.name) {
          case 'views':
            label = 'Views';
            break;
          case 'likes':
            label = 'Likes';
            break;
          case 'replies':
            label = 'Replies';
            break;
          case 'reposts':
            label = 'Reposts';
            break;
          case 'quotes':
            label = 'Quotes';
            break;
        }

        if (label) {
          result.push({
            label,
            percentageChange: 0,
            data: [{ total: String(value), date: today }],
          });
        }
      }

      return result;
    } catch (err: any) {
      console.error(
        'Error fetching Threads post analytics:',
        err?.cause?.code || err?.message || err
      );
      return [];
    }
  }

  // override async mention(
  //   token: string,
  //   data: { query: string },
  //   id: string,
  //   integration: Integration
  // ) {
  //   const p = await (
  //     await fetch(
  //       `https://graph.threads.net/v1.0/profile_lookup?username=${data.query}&access_token=${integration.token}`
  //     )
  //   ).json();
  //
  //   return [
  //     {
  //       id: String(p.id),
  //       label: p.name,
  //       image: p.profile_picture_url,
  //     },
  //   ];
  // }
  //
  // mentionFormat(idOrHandle: string, name: string) {
  //   return `@${idOrHandle}`;
  // }
}
