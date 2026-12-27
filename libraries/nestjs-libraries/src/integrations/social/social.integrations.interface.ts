import { Integration } from '@prisma/client';

export interface ClientInformation {
  client_id: string;
  client_secret: string;
  instanceUrl: string;
}
export interface IAuthenticator {
  authenticate(
    params: {
      code: string;
      codeVerifier: string;
      refresh?: string;
    },
    clientInformation?: ClientInformation
  ): Promise<AuthTokenDetails | string>;
  refreshToken(refreshToken: string): Promise<AuthTokenDetails>;
  reConnect?(
    id: string,
    requiredId: string,
    accessToken: string
  ): Promise<Omit<AuthTokenDetails, 'refreshToken' | 'expiresIn'>>;
  generateAuthUrl(
    clientInformation?: ClientInformation
  ): Promise<GenerateAuthUrlResponse>;
  // The channel's follower count now, for the daily snapshot: one platform
  // request. Undefined when the platform hides it
  followers?(
    internalId: string,
    accessToken: string
  ): Promise<number | undefined>;
  analytics?(
    id: string,
    accessToken: string,
    date: number,
    offset?: number // Days to move the window back: offset = date loads the previous period
  ): Promise<AnalyticsData[]>;
  analyticsPreviousPeriod?: boolean; // analytics() honors `offset`, so the previous period is loaded for comparison
  analyticsDays?(): number[]; // Date ranges (in days) analytics() supports, empty hides the channel analytics
  postAnalytics?(
    integrationId: string,
    accessToken: string,
    postId: string,
    fromDate: number,
    integration?: Integration
  ): Promise<AnalyticsData[]>;
  resolveReleaseId?(
    accessToken: string,
    releaseId: string,
    integration: Integration,
    settings: any,
    releaseURL: string
  ): Promise<
    | { postId: string; releaseURL: string }
    | { pending: true }
    | { unavailable: true }
    | undefined
  >; // Final id + URL to persist when the stored releaseId is still a publish id, pending when the platform has no final id yet, unavailable when the post will never get one, undefined when nothing to resolve
  releaseUrl?(
    accessToken: string,
    releaseId: string,
    integration: Integration
  ): Promise<string | undefined>; // URL of a post the user connected by hand
  changeNickname?(
    id: string,
    accessToken: string,
    name: string
  ): Promise<{ name: string }>;
  changeProfilePicture?(
    id: string,
    accessToken: string,
    url: string
  ): Promise<{ url: string }>;
  missing?(
    id: string,
    accessToken: string
  ): Promise<{ id: string; url: string }[]>;
}

export interface AnalyticsBreakdown {
  label: string; // The dimension, e.g. 'Content type'
  values: Array<{ label: string; total: string }>;
}

export interface AnalyticsData {
  label: string;
  data: Array<{ total: string; date: string }>;
  percentageChange: number;
  average?: boolean; // averaged instead of summed, and shown with a %
  ratio?: boolean; // The values are 0-1 ratios, shown as percentages
  unit?: 'seconds'; // A duration, never shown as a percentage
  notDaily?: boolean; // The points are not one per day (e.g. a start and an end value): the period total is shown, never charted
  aggregation?: 'sum' | 'average' | 'latest'; // How the daily points make the period value: sum (default), average (daily unique counts like reach) or latest (levels like total followers)
  breakdowns?: AnalyticsBreakdown[]; // The metric split by a dimension (content type, reaction...), shown inside its card
  total?: string; // The period value, set by the analytics service from data and aggregation
  previous?: { total: string; from: string; to: string }; // The same metric over the previous period of the same length, when the provider loads it
}


export type GenerateAuthUrlResponse = {
  url: string;
  codeVerifier: string;
  state: string;
};

export type AuthTokenDetails = {
  id: string;
  name: string;
  error?: string;
  accessToken: string; // The obtained access token
  refreshToken?: string; // The refresh token, if applicable
  expiresIn?: number; // The duration in seconds for which the access token is valid
  picture?: string;
  username: string;
  scopes?: string[]; // The permissions the user granted, when the platform reports them
  additionalSettings?: {
    title: string;
    description: string;
    type: 'checkbox' | 'text' | 'textarea';
    value: any;
    regex?: string;
  }[];
};

export interface ISocialMediaIntegration {
  post(
    id: string,
    accessToken: string,
    postDetails: PostDetails[],
    integration: Integration
  ): Promise<PostResponse[]>; // Schedules a new post

  postPending?(
    id: string,
    accessToken: string,
    postDetails: PostDetails[],
    integration: Integration
  ): Promise<PostResponse[]>; // Like `post`, but may return a `pending` response the workflow resolves via checkPostStatus / finalizePost

  comment?(
    id: string,
    postId: string,
    lastCommentId: string | undefined,
    accessToken: string,
    postDetails: PostDetails[],
    integration: Integration
  ): Promise<PostResponse[]>; // Schedules a new post
}

export type ProviderFeaturePage = 'calendar' | 'analytics' | 'automations';

export type ProviderFeature = {
  key: string;
  title: string;
  description: string;
  scopes: string[];
  // the pages that suggest a reconnect to a channel missing this feature (the
  // calendar suggests every feature); none for a feature every channel was
  // connected with
  pages?: ProviderFeaturePage[];
};

export type PostResponse = {
  id: string; // The db internal id of the post
  postId: string; // The ID of the scheduled post returned by the platform
  releaseURL: string; // The URL of the post on the platform
  status: string; // Status of the operation or initial post status, 'pending' means the workflow must poll checkPostStatus
  pendingData?: any; // Opaque provider state used by checkPostStatus / finalizePost, never inspected by generic code
  note?: string; // Something the user should know about a published post, saved on it
};

// Returned by checkPostStatus / finalizePost:
// 'pending' - the platform is still processing, poll again later
// 'ready' - processing is done, the workflow must call finalizePost to run the remaining mutations
// 'completed' - the post is fully published
//
// Contract: once finalizePost's mutations have actually gone through on the
// platform, checkPostStatus must return 'completed' - never 'ready' again -
// otherwise a finalizePost retry after an unknown-outcome failure would re-run
// the mutations and duplicate the post. The only exception: when finalizePost's
// mutation is idempotent (like setting a thumbnail), returning 'ready' again is
// allowed, since re-running it cannot duplicate anything.
export type PendingCheckResponse =
  | { status: 'pending'; pendingData: any }
  | { status: 'ready'; pendingData: any }
  | { status: 'completed'; postId: string; releaseURL: string; note?: string };

export type PostDetails<T = any> = {
  id: string;
  message: string;
  settings: T;
  media?: MediaContent[];
  poll?: PollDetails;
};

export type PollDetails = {
  options: string[]; // Array of poll options
  duration: number; // Duration in hours for which the poll will be active
};

export type MediaContent = {
  type: 'image' | 'video'; // Type of the media content
  path: string;
  alt?: string;
  thumbnail?: string;
  thumbnailTimestamp?: number;
};

export type FetchPageInformationResult = {
  id: string;
  name: string;
  access_token: string;
  picture: string;
  username: string;
};

export interface SocialProvider
  extends IAuthenticator,
    ISocialMediaIntegration {
  identifier: string;
  refreshWait?: boolean;
  // A token rejected by finalizePost means its mutation did not run (it makes
  // one mutating call): the post activity then refreshes the token and repeats
  // finalizePost itself. Without it the workflow refreshes and goes back to
  // checkPostStatus, which for an arm -> confirm -> publish provider finds the
  // confirmed attempt and stops with a false "may have already published".
  // Never set it when finalizePost can throw RefreshToken after a mutation
  // that cannot be repeated.
  refreshRepeat?: boolean;
  convertToJPEG?: boolean;
  stripLinks?: (settings?: any) => boolean;
  // The platform charges us for every post: each one, thread parts and comments
  // included, counts against the plan's monthly limit. `plugs` are the plug
  // methods that publish a post of their own
  meteredPosts?: { plugs: string[] };
  // posts without media publish settings.url as a link preview card, so the
  // organization's automatic link preview fills it from the post text
  autoLinkPreview?: boolean;
  // the link a post without autoLinkPreview still publishes as a card
  linkPreviewUrl?: (settings?: any) => string | undefined;
  refreshCron?: boolean;
  // refreshToken() cannot get a new token: the user is warned before the
  // access expires and has to reconnect
  tokenCannotBeRenewed?: boolean;
  // one call that makes several publications: a refusal may come after some of
  // them are out already
  splitsIntoSeveralPosts?(settings: any, mediaCount: number): boolean;
  // The channel is the signed-in account itself, and authenticate() and
  // refreshToken() return its current name: a rename there is taken over. Not
  // for channels whose name is a page's, a bot's or set by us
  followsAccountName?: boolean;
  // The token is never refreshed before an analytics / missing call: it
  // cannot be refreshed and does not expire on its stored expiration date,
  // or those calls don't use it
  noRefreshBeforeCall?: boolean;
  refreshErrorMessage?(err: any): string | undefined;
  dto?: any;
  maxLength: (additionalSettings?: any, settings?: any) => number;
  // scheduling a stored draft runs the same validation as saving it
  validatesOnSchedule?: boolean;
  checkValidity(
    posts: Array<{ path: string; thumbnail?: string; alt?: string }[]>,
    settings: any,
    additionalSettings: any[]
  ): Promise<string | true>;
  checkPostStatus(
    accessToken: string,
    pendingData: any,
    integration: Integration
  ): Promise<PendingCheckResponse>;
  migrationMatch(
    auth: Pick<AuthTokenDetails, 'id' | 'username'>,
    integration: Omit<Integration, 'token' | 'refreshToken'>
  ): boolean;
  finalizePost(
    accessToken: string,
    pendingData: any,
    integration: Integration
  ): Promise<PendingCheckResponse>;
  isWeb3?: boolean;
  isChromeExtension?: boolean;
  extensionCookies?: { name: string; domain: string }[];
  editor: 'none' | 'normal' | 'markdown' | 'html';
  inlineImages?: (settings?: any) => boolean;
  customFields?: () => Promise<
    {
      key: string;
      label: string;
      defaultValue?: string;
      validation: string;
      type: 'text' | 'password';
      hint?: string;
    }[]
  >;
  name: string;
  toolTip?: string;
  oneTimeToken?: boolean;
  isBetweenSteps: boolean;
  // several pages of one login can be picked at once, each saved as a channel
  multiAdd?: boolean;
  pageRequiredToPost?: boolean;
  isPageId?: (internalId: string) => boolean;
  scopes: string[];
  // Asked for at connect only when automations are on (see requestedScopes),
  // never required: a connect without them still works
  optionalScopes?: string[];
  // What a channel connected without a feature's scopes misses: it keeps
  // working and is offered a reconnect (see IntegrationService.missingFeatures)
  features?: ProviderFeature[];
  externalUrl?: (
    url: string
  ) => Promise<{ client_id: string; client_secret: string }>;
  mention?: (
    token: string,
    data: { query: string },
    id: string,
    integration: Integration
  ) => Promise<
    | { id: string; label: string; image: string; doNotCache?: boolean }[]
    | { none: true }
  >;
  mentionFormat?(idOrHandle: string, name: string): string;
  fetchPageInformation?(
    accessToken: string,
    data: any
  ): Promise<FetchPageInformationResult>;
  // Automations: the platform webhooks of comments and messages
  grantedScopes?(integration: Integration): Promise<string[] | undefined>; // The permissions the channel's token has now, asked from the platform: fills them for channels connected before they were saved
  automationWebhookGroup?: string; // Providers with the same group share one webhook callback and take each other's deliveries, so they must read the same payload format (Meta apps have a single Instagram callback for Facebook Login and Instagram Login)
  automationVerification?(
    request: AutomationWebhookRequest
  ): Promise<string | boolean>; // GET: the challenge to answer or false, POST: whether the signature is valid
  automationEvents?(payload: any): AutomationEvent[]; // Every comment and message of one webhook delivery
  subscribeToAutomations?(integration: Integration): Promise<void>; // Without it the platform sends no webhook for this channel
  automationCommentExists?(
    integration: Integration,
    comment: AutomationComment
  ): Promise<boolean>; // Asked before answering: the comment is still there, from that person, on that post and recent. A forged or replayed webhook is never answered
  // Ends the grant at the platform when the channel is deleted: it can end it
  // for every channel of the same login. One attempt, the error has a `status`
  revokeToken?(tokens: {
    token: string; // decrypted
    refreshToken?: string | null;
  }): Promise<void>;
  // Inbox: a provider without inboxComments is not part of it
  inboxComments?(
    integration: Integration, // with a decrypted, current token
    options: InboxReadOptions
  ): Promise<InboxComment[]>; // Recent comments on the channel's content, stopping at those already stored. Throws InboxError
  inboxReply?(
    integration: Integration,
    comment: InboxReplyTarget,
    text: string
  ): Promise<{ commentId: string }>; // One attempt, never retried. Throws InboxError, 'uncertain' when the reply may have been published
  inboxReplyMaxLength?: number;
  // Only where the platform has a like for comments. Liking twice must be
  // harmless. Throws InboxError
  // Where liking needs a permission the app may not have been given yet: the
  // channel's stored scopes decide, and where none are stored the server
  // setting does (off unless it is 'true')
  inboxLikeRequires?: { scope: string; setting: string };
  inboxLike?(
    integration: Integration,
    comment: InboxReplyTarget,
    liked: boolean
  ): Promise<void>;
}

export interface AutomationWebhookRequest {
  method: string;
  query: Record<string, any>;
  headers: Record<string, any>;
  body?: any;
  rawBody?: Buffer;
}

export type AutomationEvent =
  | {
      type: 'comment';
      accountId: string; // The channel's internalId
      postIds: string[]; // The releaseIds the commented post can be stored with
      commentId: string;
      senderId: string;
      senderName?: string;
      text: string;
    }
  | {
      type: 'message';
      accountId: string;
      senderId: string;
      text: string;
    };

export interface AutomationComment {
  id: string;
  postId: string;
  senderId: string;
}

export interface InboxReadOptions {
  // What is stored already of the given comments, so paging can stop there
  known(commentIds: string[]): Promise<Record<string, { threadId: string }>>;
  // How many comments of each thread are stored
  threadSizes(threadIds: string[]): Promise<Record<string, number>>;
  knownPosts(
    postIds: string[]
  ): Promise<Record<string, { title?: string; url?: string }>>;
  // Which of these posts have comments waiting for an answer
  waitingPosts(postIds: string[]): Promise<string[]>;
  // The stored threads of the channel, the latest active first
  storedThreads(): Promise<string[]>;
  // Which of these threads have comments waiting for an answer
  waitingThreads(threadIds: string[]): Promise<string[]>;
}

export interface InboxComment {
  commentId: string;
  threadId: string;
  parentId?: string;
  postId: string;
  postTitle?: string;
  postUrl?: string;
  commentUrl?: string; // The comment's own page, where the platform has one
  authorId?: string;
  authorName: string;
  authorPicture?: string;
  text: string; // Plain text, never HTML
  publishedAt: Date;
  isOwn: boolean;
  canReply: boolean;
  answers?: string[]; // Own comments: the ids of the comments it answers
}

export interface InboxReplyTarget {
  commentId: string;
  threadId: string;
  postId: string;
}

export type InboxErrorCode =
  | 'auth' // the token was rejected
  | 'permission' // the channel misses a permission
  | 'quota' // the platform limit is used up
  | 'rejected' // the platform refused, nothing was published
  | 'uncertain' // the reply may or may not have been published
  | 'failed';

export class InboxError extends Error {
  constructor(public readonly code: InboxErrorCode, message: string) {
    super(message);
    this.name = 'InboxError';
  }
}
