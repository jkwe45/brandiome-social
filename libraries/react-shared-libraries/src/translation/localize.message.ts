// The server and the form validator answer in English. The messages a person
// meets are translated here, by their text, so the API stays as it is
type Translate = (
  key: string,
  fallback: string,
  params?: Record<string, unknown>
) => string;

const EXACT: Record<string, string> = {
  'Invalid user name or password': 'error_invalid_login',
  'Email already exists': 'error_email_exists',
  'Registration is disabled': 'error_registration_disabled',
  'Email with plus sign is not allowed': 'error_email_plus',
  'This email domain is not allowed': 'error_email_domain',
  'Invalid provider token': 'error_provider_token',
  'Sign-in expired, please sign in again': 'error_sign_in_expired',
  'Choose who can see this TikTok post (privacy_level). There is no default.':
    'tiktok_error_privacy',
  'You need to indicate if your content promotes yourself, a third party, or both.':
    'tiktok_block_commercial',
  'Branded content visibility cannot be set to private.':
    'tiktok_block_branded_private',
  'TikTok Business cannot limit who sees a video: it is published with the default privacy of the account. Choose "Public to everyone", or publish it in the TikTok app.':
    'tiktok_error_business_video',
};

const PATTERNS: [RegExp, string, string][] = [
  [/should not be empty$/, 'error_required', 'Fill in this field'],
  [/must be an email$/, 'error_email', 'Enter a valid email address'],
  [/must be a URL address$/, 'error_url', 'Enter a valid address (URL)'],
  [
    /must be longer than or equal to (\d+) characters$/,
    'error_too_short',
    'At least {{count}} characters',
  ],
  [
    /must be shorter than or equal to (\d+) characters$/,
    'error_too_long',
    'No more than {{count}} characters',
  ],
];

export const localizeMessage = <T extends string | undefined>(
  t: Translate,
  message: T
): T | string => {
  if (!message) return message;
  if (EXACT[message]) return t(EXACT[message], message);
  for (const [pattern, key, fallback] of PATTERNS) {
    const match = pattern.exec(message);
    if (match) {
      return t(key, fallback, match[1] ? { count: Number(match[1]) } : {});
    }
  }
  return message;
};
