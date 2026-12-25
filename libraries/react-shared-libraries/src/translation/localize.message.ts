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
