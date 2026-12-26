export type ChannelState =
  | 'OK'
  | 'RECONNECT'
  | 'EXPIRING'
  | 'DISABLED'
  | 'FAILING';

export type FailureOutcome = 'NOT_PUBLISHED' | 'UNKNOWN' | 'PARTIAL';

export interface Failure {
  id: string;
  postId: string;
  content: string;
  publishDate: string;
  createdAt: string;
  reason: string;
  detail: string | null;
  outcome: FailureOutcome;
  canRetry: boolean;
  integration: {
    id: string;
    name: string;
    picture: string;
    providerIdentifier: string;
  };
}

export interface Channel {
  id: string;
  name: string;
  picture: string;
  providerIdentifier: string;
  customer: { id: string; name: string } | null;
  state: ChannelState;
  expiresAt: string | null;
  lastPublishedAt: string | null;
  lastFailure: Failure | null;
}

export interface TelegramStatus {
  available: boolean;
  linked: boolean;
  username: string | null;
}

export interface Text {
  key: string;
  fallback: string;
}

const text = (key: string, fallback: string): Text => ({ key, fallback });

interface StateInfo {
  order: number;
  // the state is never told by its colour alone
  symbol: string;
  className: string;
  label: Text;
  advice: Text;
}

const STATES: Record<ChannelState, StateInfo> = {
  RECONNECT: {
    order: 0,
    symbol: '!',
    className: 'bg-red-100 text-red-800',
    label: text('health_state_reconnect', 'Reconnect needed'),
    advice: text(
      'health_advice_reconnect',
      'Reconnect the channel, posts are not published until then.'
    ),
  },
  FAILING: {
    order: 1,
    symbol: '✕',
    className: 'bg-red-100 text-red-800',
    label: text('health_state_failing', 'Last post failed'),
    advice: text(
      'health_advice_failing',
      'Look at the reason in the recent failures below.'
    ),
  },
  EXPIRING: {
    order: 2,
    symbol: '⏳',
    className: 'bg-amber-100 text-amber-900',
    label: text('health_state_expiring', 'Access expires soon'),
    advice: text(
      'health_advice_expiring',
      'Reconnect the channel before the access ends.'
    ),
  },
  DISABLED: {
    order: 3,
    symbol: '–',
    className: 'bg-btnSimple text-btnText',
    label: text('health_state_disabled', 'Turned off'),
    advice: text(
      'health_advice_disabled',
      'Turn the channel on in the calendar to publish to it.'
    ),
  },
  OK: {
    order: 4,
    symbol: '✓',
    className: 'bg-green-100 text-green-800',
    label: text('health_state_ok', 'Working'),
    advice: text('health_advice_ok', 'Nothing to do.'),
  },
};

export const stateInfo = (state: ChannelState) => STATES[state] || STATES.OK;

export const sortChannels = (channels: Channel[]) =>
  [...channels].sort(
    (a, b) =>
      stateInfo(a.state).order - stateInfo(b.state).order ||
      a.name.localeCompare(b.name)
  );

export const channelHealthy = (channels: Channel[]) =>
  channels.every((channel) => channel.state === 'OK');

export const channelAction = (state: ChannelState) => {
  if (state === 'RECONNECT' || state === 'EXPIRING') {
    return 'reconnect';
  }
  if (state === 'DISABLED') {
    return 'calendar';
  }
  return state === 'FAILING' ? 'failures' : null;
};

// the same channels that useReconnect sends to the calendar, and those it
// cannot reconnect at all
export const reconnectsInCalendar = (channel?: {
  internalId?: string;
  isCustomFields?: boolean;
  isChromeExtension?: boolean;
}) =>
  !channel?.internalId ||
  !!channel.isCustomFields ||
  !!channel.isChromeExtension;

const REASONS: [string, string][] = [
  ['reconnect', 'The channel lost access. Reconnect it, then try again.'],
  ['disabled', 'The channel is turned off. Turn it on, then try again.'],
  [
    'rejected',
    'The platform rejected the post. Change the post and publish it again.',
  ],
  ['unconfirmed', 'The platform did not confirm the publication.'],
  ['comments_failed', 'A comment of the post was not published.'],
  ['unknown', 'Something went wrong while publishing.'],
];

export const reasonText = (reason: string): Text => {
  const [code, fallback] =
    REASONS.find(([item]) => item === reason) || REASONS[REASONS.length - 1];
  return text(`health_reason_${code}`, fallback);
};

export const outcomeNote = (outcome: FailureOutcome): Text | null => {
  if (outcome === 'UNKNOWN') {
    return text(
      'health_check_account',
      'The post may have been published. Check the account before publishing it again.'
    );
  }
  if (outcome === 'PARTIAL') {
    return text(
      'health_partial',
      'The main post is published. Do not publish it again, add the missing comment on the platform.'
    );
  }
  return null;
};

export const postPath = (postId: string) =>
  `/p/${encodeURIComponent(postId)}?share=true`;

export const actionFailed = text(
  'health_action_failed',
  'Something went wrong, try again'
);

export const retryProblem = (status: number, body: unknown) => {
  if (status === 409) {
    const message = (body as { message?: unknown } | null)?.message;
    return {
      text: text(
        'health_retry_refused',
        'This post cannot be retried any more.'
      ),
      detail: typeof message === 'string' ? message : null,
    };
  }
  if (status === 404) {
    return {
      text: text('health_retry_gone', 'This post is not available any more.'),
      detail: null,
    };
  }
  return { text: actionFailed, detail: null };
};

export const TELEGRAM_POLL_INTERVAL = 3_000;
export const TELEGRAM_POLL_TIMEOUT = 120_000;

export const telegramPollState = (
  startedAt: number,
  now: number,
  linked: boolean
) => {
  if (linked) {
    return 'linked';
  }
  return now - startedAt >= TELEGRAM_POLL_TIMEOUT ? 'timeout' : 'waiting';
};

export const isTelegramBotUrl = (url: unknown): url is string =>
  typeof url === 'string' && url.startsWith('https://t.me/');

export const linkLanguage = (language?: string) =>
  language?.startsWith('ru') ? 'ru' : 'en';
