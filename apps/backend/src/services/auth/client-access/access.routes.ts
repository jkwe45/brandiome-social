// What a limited member may do on every authenticated route. A route that is
// not listed here answers 403, so a new one stays closed until it is classified
//   open     - no client data in it
//   scoped   - a list: the handler hands the scope down to the query
//   resource - the ids of the request must be in scope, else 404
//   denied   - 403

export type RefKind =
  | 'channel'
  | 'post'
  | 'group'
  | 'comment'
  | 'inbox'
  | 'failure'
  | 'link'
  | 'plug'
  | 'media';

export interface Ref {
  kind: RefKind;
  from: 'params' | 'query' | 'body';
  key: string;
  optional?: boolean;
  many?: 'array' | 'comma';
}

export type RouteCheck =
  | 'postsBody'
  | 'reconnect'
  | 'profilePicture'
  | 'channelPicture'
  | 'videoFiles';

export interface RouteRule {
  access: 'open' | 'scoped' | 'resource' | 'denied';
  refs?: Ref[];
  check?: RouteCheck;
}

const open: RouteRule = { access: 'open' };
const denied: RouteRule = { access: 'denied' };
const scoped = (...refs: Ref[]): RouteRule => ({ access: 'scoped', refs });
const resource = (...refs: Ref[]): RouteRule => ({ access: 'resource', refs });
const checked = (check: RouteCheck, ...refs: Ref[]): RouteRule => ({
  access: 'resource',
  refs,
  check,
});

const param = (kind: RefKind, key = 'id'): Ref => ({
  kind,
  from: 'params',
  key,
});
const query = (kind: RefKind, key: string, extra?: Partial<Ref>): Ref => ({
  kind,
  from: 'query',
  key,
  ...extra,
});
const body = (kind: RefKind, key: string, extra?: Partial<Ref>): Ref => ({
  kind,
  from: 'body',
  key,
  ...extra,
});

const table: Record<string, Record<string, RouteRule>> = {
  UsersController: {
    getChatbaseToken: open,
    getSelf: open,
    getPersonalInformation: open,
    // platform super admins only, asserted by the handlers: an impersonating
    // one has to be able to leave the limited member
    getImpersonate: open,
    setImpersonate: open,
    switchUser: open,
    changePersonal: checked('profilePicture'),
    getEmailNotifications: open,
    updateEmailNotifications: open,
    getReviewAsk: open,
    setReviewAsk: open,
    updateTimezone: open,
    rotateApiKey: denied,
    getSubscription: open,
    tiers: open,
    joinOrg: open,
    getOrgs: open,
    changeOrg: open,
    getDeleteAccountInfo: open,
    deleteAccount: open,
    sendDeletionLink: denied,
    logout: open,
    trackEvent: open,
  },
  AnalyticsController: {
    getOverview: scoped(),
    getOverviewChannel: resource(param('channel', 'integration')),
    getPosts: scoped(query('channel', 'integration', { optional: true })),
    getPostsMetrics: resource(query('post', 'ids', { many: 'comma' })),
    getPostsExport: scoped(query('channel', 'integration', { optional: true })),
    getIntegration: resource(param('channel', 'integration')),
    getIntegrationPosts: resource(param('channel', 'integration')),
    getPostAnalytics: resource(param('post', 'postId')),
  },
  IntegrationsController: {
    // picking a page connects a new channel
    saveProviderPage: denied,
    getInternalPlugs: open,
    getCustomers: scoped(),
    updateCustomerName: denied,
    updateIntegrationGroup: denied,
    updateOnCustomerName: denied,
    updateCustomName: resource(param('channel')),
    getIntegrationList: scoped(),
    updateProviderSettings: resource(param('channel')),
    setNickname: checked('channelPicture', param('channel')),
    getSingleIntegration: resource(param('channel')),
    getIntegrationUrl: checked('reconnect'),
    setTime: resource(param('channel')),
    mentions: resource(body('channel', 'id')),
    functionIntegration: resource(body('channel', 'id')),
    disableChannel: denied,
    enableChannel: denied,
    deleteChannel: denied,
    getPlugList: open,
    getPlugsByIntegrationId: resource(param('channel')),
    postPlugsByIntegrationId: resource(param('channel')),
    changePlugActivation: resource(param('plug')),
    getTelegramLinks: denied,
    getUpdates: denied,
    moltbookRegister: denied,
    moltbookStatus: denied,
  },
  SettingsController: {
    getTeam: denied,
    inviteTeamMember: denied,
    addTeamMember: denied,
    updateTeamMemberRole: denied,
    updateTeamMemberClients: denied,
    deleteTeamMember: denied,
    getShortlinkPreference: open,
    updateShortlinkPreference: denied,
    getAutoLinkPreview: open,
    updateAutoLinkPreview: denied,
  },
  PostsController: {
    getStatistics: resource(param('post')),
    getMissingContent: resource(param('post')),
    getReleaseURL: resource(param('post')),
    updateReleaseId: resource(param('post')),
    shouldShortlink: open,
    createComment: resource(param('post')),
    resolveComment: resource(param('comment', 'commentId')),
    getTags: open,
    createTag: open,
    editTag: denied,
    deleteTag: denied,
    getPosts: scoped(),
    findSlot: scoped(),
    findSlotIntegration: resource(param('channel')),
    getPostsList: scoped(),
    searchPosts: scoped(),
    linkPreview: open,
    oldPosts: scoped(),
    getPostGroupDebugExport: resource(param('group', 'group')),
    getPostsByGroup: resource(param('group', 'group')),
    getPost: resource(param('post')),
    validatePosts: checked('postsBody'),
    createPost: checked('postsBody'),
    generatePostsDraft: denied,
    generatePosts: denied,
    deletePost: resource(param('group', 'group')),
    changeDate: resource(param('post')),
    separatePosts: open,
  },
  // generated files are stored as the member's own, the credits are the
  // organization's
  MediaController: {
    deleteMedia: resource(param('media')),
    generateVideo: checked('videoFiles'),
    generateImage: open,
    generateImageFromText: open,
    uploadServer: open,
    saveMediaInformation: resource(body('media', 'id')),
    uploadSimple: open,
    uploadFile: open,
    getMediaStatus: resource(param('media')),
    getMedia: scoped(),
    getVideos: open,
    videoFunction: open,
    generateVideoAllowed: open,
  },
  ClippingController: {
    startClipping: denied,
    getClippings: denied,
    getClipping: denied,
  },
  NotificationsController: {
    mainPageList: scoped(),
    notifications: scoped(),
  },
  // the text comes with the request, the brand voice is open in the inbox
  // settings, and the plan's limits are the organization's
  AiController: {
    status: open,
    text: open,
  },
  CopilotController: {
    chatAgent: denied,
    agent: denied,
    calculateCredits: open,
    getMessagesList: denied,
    getList: denied,
  },
  SignatureController: {
    getSignatures: open,
    getDefaultSignature: open,
    createSignature: denied,
    deleteSignature: denied,
    updateSignature: denied,
  },
  AnnouncementsController: {
    getAnnouncements: open,
    createAnnouncement: denied,
    deleteAnnouncement: denied,
  },
  InboxController: {
    posts: scoped(query('channel', 'integrationId', { optional: true })),
    post: resource(query('channel', 'integrationId')),
    markRead: resource(body('channel', 'integrationId')),
    translate: resource(body('channel', 'integrationId')),
    channels: scoped(),
    // asks the platforms for new comments, answers nothing about them
    refresh: open,
    // the organization's writing style and email switch
    settings: open,
    saveSettings: denied,
    resolve: resource(param('inbox')),
    unresolve: resource(param('inbox')),
    like: resource(param('inbox')),
    unlike: resource(param('inbox')),
    reply: resource(param('inbox')),
    draft: resource(param('inbox')),
  },
  ApprovalsController: {
    candidates: scoped(),
    links: scoped(),
    createLink: resource(body('post', 'postIds', { many: 'array' })),
    revoke: resource(param('link')),
    badges: resource(query('post', 'ids', { many: 'comma' })),
    cancel: resource(param('post', 'postId')),
  },
  ReportsController: {
    // the organization's name and logo, no client data
    branding: open,
    saveBranding: denied,
    uploadLogo: denied,
    removeLogo: denied,
    options: scoped(),
    // a client is checked against the scope by the service
    pdf: scoped(query('channel', 'integration', { optional: true })),
  },
  ChannelHealthController: {
    channels: scoped(),
    failures: scoped(),
    retry: resource(param('failure')),
    // the member's own Telegram link
    telegram: open,
    link: open,
    unlink: open,
    test: open,
  },
};

const allDenied = [
  'BillingController',
  'ProdamusBillingController',
  'WebhookController',
  'AutomationsController',
  'AutopostController',
  'SetsController',
  'ThirdPartyController',
  'OAuthAppController',
  'ApprovedAppsController',
  'OAuthAuthorizedController',
  'AdminController',
  'AdminAccessController',
  'AdminAiController',
  'AccessAcceptController',
  'ReferralsController',
  'AdminReferralsController',
];

// own keys only, a handler called like an Object method has no rule
const has = (object: object, key: string) =>
  Object.prototype.hasOwnProperty.call(object, key);

export const findRule = (
  controller: string,
  handler: string
): RouteRule | undefined => {
  if (allDenied.includes(controller)) {
    return denied;
  }
  return has(table, controller) && has(table[controller], handler)
    ? table[controller][handler]
    : undefined;
};

export const classifiedRoutes = Object.entries(table).flatMap(
  ([controller, handlers]) =>
    Object.keys(handlers).map((handler) => `${controller}.${handler}`)
);
