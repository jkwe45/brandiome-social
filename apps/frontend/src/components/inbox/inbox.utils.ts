export interface PostKey {
  integrationId: string;
  postId: string;
}

export interface Target {
  threadId: string;
  commentId: string;
}

interface Thread {
  threadId: string;
  comments: { id: string; waiting: boolean; publishedAt: string }[];
}

export const postKey = ({ integrationId, postId }: PostKey) =>
  `${integrationId}:${postId}`;

export const splitPostKey = (key: string | null): PostKey | null => {
  const at = key?.indexOf(':') ?? -1;
  return at > 0
    ? { integrationId: key!.slice(0, at), postId: key!.slice(at + 1) }
    : null;
};

// the newest comment of the thread that waits, without the one just handled
export const defaultTarget = (
  thread: Thread,
  handled?: string
): Target | null => {
  const [newest] = thread.comments
    .filter((c) => c.waiting && c.id !== handled)
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  return newest ? { threadId: thread.threadId, commentId: newest.id } : null;
};

// what to highlight after `handled`: the same thread, then the ones below it,
// then from the top
export const nextWaiting = (
  threads: Thread[],
  threadId: string,
  handled?: string
): Target | null => {
  const at = Math.max(
    0,
    threads.findIndex((t) => t.threadId === threadId)
  );
  for (const thread of [...threads.slice(at), ...threads.slice(0, at)]) {
    const target = defaultTarget(thread, handled);
    if (target) {
      return target;
    }
  }
  return null;
};

// the threads stay where the reader saw them, new ones come on top
export const keepOrder = (seen: string[], current: string[]) => [
  ...current.filter((id) => !seen.includes(id)),
  ...seen.filter((id) => current.includes(id)),
];

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 365 * 86400],
  ['month', 30 * 86400],
  ['day', 86400],
  ['hour', 3600],
  ['minute', 60],
];

export const relativeTime = (date: Date, now: number, language: string) => {
  const seconds = (now - date.getTime()) / 1000;
  const [unit, size] = UNITS.find(([, length]) => seconds >= length) || [
    'second' as const,
    Infinity,
  ];
  return new Intl.RelativeTimeFormat(language, {
    numeric: 'auto',
    style:
      unit === 'day' || unit === 'month' || unit === 'year' ? 'long' : 'short',
  }).format(-Math.floor(seconds / size) || 0, unit);
};

export interface ReplyChoice {
  message: string;
  // the suggestion last put into the box
  picked: string;
  // what the user wrote or edited and a suggestion replaced
  own: string[];
}

export const chooseReply = (
  { message, picked, own }: ReplyChoice,
  next: string
): ReplyChoice => ({
  message: next,
  picked: next,
  own:
    !message.trim() || message === picked || own.includes(message)
      ? own
      : [...own, message],
});

// how many comments wait for an answer in all channels
export const waitingTotal = (channels?: { waiting: number }[]) =>
  channels?.reduce((all, c) => all + c.waiting, 0) || 0;

// what the menu shows for that number
export const menuBadge = (count: number) =>
  count > 99 ? '99+' : count ? String(count) : '';

export interface Translations {
  // by comment id, empty: the comment needs none
  items: Record<string, string>;
  post?: string;
  // some are left for the next request
  more: boolean;
  failed?: boolean;
}

const TRANSLATION_ROUNDS = 5;

// Changes only when there is something new to translate: the order of the
// comments and the rest of their state do not matter
export const translationSignature = (post: {
  postTitle?: string;
  threads: { comments: { id: string; text: string }[] }[];
}) =>
  JSON.stringify([
    post.postTitle || '',
    post.threads
      .flatMap((thread) => thread.comments)
      .map((comment) => [comment.id, comment.text])
      .sort(([a], [b]) => a.localeCompare(b)),
  ]);

// One request takes a part of a long post: asks on while each answer has more
export const loadTranslations = async (
  request: () => Promise<Translations>
): Promise<Translations> => {
  const size = (x: Translations) =>
    Object.keys(x.items).length + (x.post ? 1 : 0);
  let result = await request();
  let before = 0;
  for (
    let round = 1;
    round < TRANSLATION_ROUNDS && result.more && size(result) > before;
    round++
  ) {
    before = size(result);
    try {
      result = await request();
    } catch (err) {
      return { ...result, failed: true };
    }
  }
  return result;
};
