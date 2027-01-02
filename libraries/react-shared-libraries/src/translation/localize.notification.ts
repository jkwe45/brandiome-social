// The server stores a notification as finished English text. It is translated
// here, by that text, when it is shown: old rows too, in the reader's language.
// Anything not recognised stays as it came
import { NOTIFICATION_MESSAGES } from './localize.notification.messages';

type Translate = (
  key: string,
  fallback: string,
  params?: Record<string, unknown>
) => string;

type Render = (t: Translate, match: RegExpExecArray) => string;

const PLATFORMS: Record<string, string> = {
  bluesky: 'Bluesky',
  devto: 'Dev.to',
  discord: 'Discord',
  dribbble: 'Dribbble',
  facebook: 'Facebook',
  gmb: 'Google My Business',
  hashnode: 'Hashnode',
  instagram: 'Instagram',
  'instagram-standalone': 'Instagram',
  kick: 'Kick',
  lemmy: 'Lemmy',
  linkedin: 'LinkedIn',
  'linkedin-page': 'LinkedIn',
  listmonk: 'ListMonk',
  mastodon: 'Mastodon',
  'mastodon-custom': 'Mastodon',
  medium: 'Medium',
  mewe: 'MeWe',
  moltbook: 'Moltbook',
  nostr: 'Nostr',
  pinterest: 'Pinterest',
  reddit: 'Reddit',
  skool: 'Skool',
  slack: 'Slack',
  telegram: 'Telegram',
  threads: 'Threads',
  tiktok: 'TikTok',
  'tiktok-business': 'TikTok',
  tumblr: 'Tumblr',
  twitch: 'Twitch',
  vk: 'VK',
  'vk-community': 'VK',
  whop: 'Whop',
  wordpress: 'WordPress',
  wrapcast: 'Farcaster',
  x: 'X',
  youtube: 'YouTube',
};

const has = (map: object, key: string) =>
  Object.prototype.hasOwnProperty.call(map, key);

const platformName = (id: string) =>
  has(PLATFORMS, id.toLowerCase()) ? PLATFORMS[id.toLowerCase()] : id;

// React escapes on output, i18next must not do it a second time
const say = (
  t: Translate,
  key: string,
  fallback: string,
  params: Record<string, string> = {}
) => t(key, fallback, { ...params, interpolation: { escapeValue: false } });

const LINKEDIN_FAILED: Record<string, string> = {
  video: 'notification_linkedin_video_failed',
  image: 'notification_linkedin_image_failed',
  document: 'notification_linkedin_document_failed',
};

// errors with a value inside, they end a notification like the fixed ones
const MESSAGE_PATTERNS: [RegExp, Render][] = [
  [
    /^The monthly limit of X posts of your plan is used up, so this post was not sent\. See the plans at (\S*)$/,
    (t, [, url]) =>
      say(
        t,
        'notification_x_limit',
        'The monthly limit of X posts of your plan is used up, so this post was not sent. See the plans at {{url}}',
        { url }
      ),
  ],
  [
    /^Media server did not honor the range request \(status (\d+)\)$/,
    (t, [, status]) =>
      say(
        t,
        'notification_range_ignored',
        'Media server did not honor the range request (status {{status}})',
        { status }
      ),
  ],
  [
    /^LinkedIn (video|image|document) processing failed(: [\s\S]*)?$/,
    (t, [, media, reason = '']) =>
      say(t, LINKEDIN_FAILED[media], `LinkedIn ${media} processing failed`) +
      reason,
  ],
  [
    /^Telegram rejected the post: ([\s\S]*)$/,
    (t, [, reason]) =>
      say(
        t,
        'notification_telegram_rejected',
        'Telegram rejected the post: {{reason}}',
        { reason }
      ),
  ],
];

const applyPatterns = (
  t: Translate,
  patterns: [RegExp, Render][],
  text: string
) => {
  for (const [pattern, render] of patterns) {
    const match = pattern.exec(text);
    if (match) {
      return render(t, match);
    }
  }
  return undefined;
};

const localizeReason = (t: Translate, text: string) =>
  has(NOTIFICATION_MESSAGES, text)
    ? say(t, NOTIFICATION_MESSAGES[text], text)
    : applyPatterns(t, MESSAGE_PATTERNS, text) ?? text;

// a channel name can hold any characters, so the fixed words around it anchor
// every pattern
const channelPattern = (
  ending: string,
  key: string,
  fallback: string
): [RegExp, Render] => [
  new RegExp(
    `^We couldn't post to (\\S+) for ([\\s\\S]*) because ${ending.replace(
      /\./g,
      '\\.'
    )}$`
  ),
  (t, [, platform, name]) =>
    say(t, key, fallback, { platform: platformName(platform), name }),
];

const held = (key: string, reason: string) => {
  const ending = `${reason}. It was moved to drafts. Once it is approved, choose a new time and schedule it again.`;
  return channelPattern(
    ending,
    key,
    `We couldn't post to {{platform}} for {{name}} because ${ending}`
  );
};

const decision = (
  t: Translate,
  key: string,
  fallback: string,
  [, author, platform, name, comment = '']: RegExpExecArray
) =>
  say(t, key, fallback, {
    author,
    platform: platformName(platform),
    name,
    comment,
  });

const PATTERNS: [RegExp, Render][] = [
  [
    /^Your post has been published on (\S+) at ([\s\S]*)$/,
    (t, [, platform, url]) =>
      say(
        t,
        'notification_published',
        'Your post has been published on {{platform}} at {{url}}',
        { platform: platformName(platform), url }
      ),
  ],
  [
    /^An error occurred while posting( comments)? on ([^\s:]+)(?:: ([\s\S]*))?$/,
    (t, [, comments, id, reason]) => {
      const platform = platformName(id);
      const [plain, withReason] = comments
        ? ['notification_comments_error', 'notification_comments_error_reason']
        : ['notification_post_error', 'notification_post_error_reason'];
      const fallback = `An error occurred while posting${
        comments || ''
      } on {{platform}}`;
      return reason
        ? say(t, withReason, `${fallback}: {{reason}}`, {
            platform,
            reason: localizeReason(t, reason),
          })
        : say(t, plain, fallback, { platform });
    },
  ],
  channelPattern(
    'you need to reconnect it. Please enable it and try again.',
    'notification_needs_reconnect',
    "We couldn't post to {{platform}} for {{name}} because you need to reconnect it. Please enable it and try again."
  ),
  channelPattern(
    "it's disabled. Please enable it and try again.",
    'notification_channel_disabled',
    "We couldn't post to {{platform}} for {{name}} because it's disabled. Please enable it and try again."
  ),
  held('notification_held_pending', 'your client has not approved it yet'),
  held('notification_held_changes', 'your client asked for changes'),
  held(
    'notification_held_outdated',
    'it was changed after your client reviewed it'
  ),
  held('notification_held_invalid', 'it has no valid approval'),
  [
    /^Your post was sent to ([^\s,]+), but we couldn't confirm it was published\. Please check your ([\s\S]*) account before posting again to avoid duplicates\.$/,
    (t, [, platform, name]) =>
      say(
        t,
        'notification_unconfirmed',
        "Your post was sent to {{platform}}, but we couldn't confirm it was published. Please check your {{name}} account before posting again to avoid duplicates.",
        { platform: platformName(platform), name }
      ),
  ],
  [
    /^Could not refresh your (\S+) channel ([\s\S]*)\. Please go back to the system and connect it again (\S*)$/,
    (t, [, id, cause, url]) => {
      const platform = platformName(id);
      // the translation puts its own full stop after the reason
      const reason = localizeReason(t, cause).replace(/\.+$/, '');
      return reason
        ? say(
            t,
            'notification_refresh_failed_reason',
            'Could not refresh your {{platform}} channel {{reason}}. Please go back to the system and connect it again {{url}}',
            { platform, reason, url }
          )
        : say(
            t,
            'notification_refresh_failed',
            'Could not refresh your {{platform}} channel. Please go back to the system and connect it again {{url}}',
            { platform, url }
          );
    },
  ],
  // these start with a guest's name, so they come after the fixed openings
  [
    /^([\s\S]*?) asked for changes to your post on (\S+) for ([\s\S]*?): ([\s\S]*)$/,
    (t, match) =>
      decision(
        t,
        'notification_changes_requested',
        '{{author}} asked for changes to your post on {{platform}} for {{name}}: {{comment}}',
        match
      ),
  ],
  [
    /^([\s\S]*?) approved your post on (\S+) for ([\s\S]*)\. Its publish time has passed, choose a new time\.$/,
    (t, match) =>
      decision(
        t,
        'notification_approved_late',
        '{{author}} approved your post on {{platform}} for {{name}}. Its publish time has passed, choose a new time.',
        match
      ),
  ],
  [
    /^([\s\S]*?) approved your post on (\S+) for ([\s\S]*)\.$/,
    (t, match) =>
      decision(
        t,
        'notification_approved',
        '{{author}} approved your post on {{platform}} for {{name}}.',
        match
      ),
  ],
];

export const localizeNotification = (t: Translate, text: string): string =>
  applyPatterns(t, PATTERNS, text) ?? localizeReason(t, text);
