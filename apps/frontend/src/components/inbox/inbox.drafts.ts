import { makeId } from '@gitroom/nestjs-libraries/services/make.is';
import { ReplyChoice } from '@gitroom/frontend/components/inbox/inbox.utils';

export interface ReplyOption {
  text: string;
  // only to read: it never goes into the reply box
  translation?: string;
}

// What was written for a comment. The request id stays the same until the server
// answers, so a repeat is not sent twice
export interface Draft extends ReplyChoice {
  requestId: string;
  sending: boolean;
  options: ReplyOption[];
  // the running request for options
  drafting?: Promise<void>;
  // when it last changed
  savedAt?: number;
}

// the part that survives a reload of the page
export interface SavedDraft extends ReplyChoice {
  options: ReplyOption[];
  savedAt: number;
}

export const SAVED_DRAFTS_TTL = 7 * 24 * 3600_000;
export const SAVED_DRAFTS_MAX = 100;
const SAVE_DELAY = 300;
const PREFIX = 'inbox-drafts:';

type DraftStorage = Pick<
  Storage,
  'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'
>;
// a browser can refuse even the access to its storage
type GetStorage = () => DraftStorage | undefined;

const isText = (value: unknown): value is string => typeof value === 'string';

const isOption = (value: any): value is ReplyOption =>
  isText(value?.text) &&
  (value.translation === undefined || isText(value.translation));

const isWorthKeeping = ({ message, own, options }: SavedDraft) =>
  !!(message.trim() || own.length || options.length);

// only the known fields of an entry, null for anything unexpected
const readEntry = (value: any): SavedDraft | null => {
  const { message, picked, own, options, savedAt } = value || {};
  return isText(message) &&
    isText(picked) &&
    Array.isArray(own) &&
    own.every(isText) &&
    Array.isArray(options) &&
    options.every(isOption) &&
    Number.isFinite(savedAt)
    ? {
        message,
        picked,
        own,
        options: options.map(({ text, translation }) =>
          translation ? { text, translation } : { text }
        ),
        savedAt,
      }
    : null;
};

const prune = (entries: [string, SavedDraft | null][], now: number) =>
  new Map(
    entries
      .filter(
        (entry): entry is [string, SavedDraft] =>
          !!entry[1] &&
          isWorthKeeping(entry[1]) &&
          now - entry[1].savedAt <= SAVED_DRAFTS_TTL
      )
      .sort(([, a], [, b]) => b.savedAt - a.savedAt)
      .slice(0, SAVED_DRAFTS_MAX)
  );

export const parseDrafts = (raw: string | null, now: number) => {
  try {
    const stored = JSON.parse(raw || '{}');
    return prune(
      Object.entries(stored || {}).map(([id, value]) => [id, readEntry(value)]),
      now
    );
  } catch (err) {
    return new Map<string, SavedDraft>();
  }
};

// The stored value with the changes, null when nothing is left. Only the changed
// entries are written over, so another tab keeps its own
export const updateDrafts = (
  raw: string | null,
  changes: Map<string, Draft | SavedDraft | undefined>,
  now: number
) => {
  const next = new Map<string, SavedDraft | null>(parseDrafts(raw, now));
  changes.forEach((draft, id) =>
    next.set(id, readEntry(draft && { savedAt: now, ...draft }))
  );
  const kept = prune([...next], now);
  return kept.size ? JSON.stringify(Object.fromEntries(kept)) : null;
};

// users who logged out on this page: nothing of theirs is written any more
const loggedOut = new Set<string>();

// The drafts of one person in one organization, kept in the browser
export const openDrafts = (
  getStorage: GetStorage,
  userId?: string,
  orgId?: string
) => {
  const key = userId && orgId ? `${PREFIX}${userId}:${orgId}` : '';
  const read = () => {
    try {
      return (key && getStorage()?.getItem(key)) || null;
    } catch (err) {
      return null;
    }
  };
  const current = new Map<string, Draft>(
    [...parseDrafts(read(), Date.now())].map(([id, saved]) => [
      id,
      { ...saved, requestId: makeId(16), sending: false },
    ])
  );
  const changed = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const flush = () => {
    clearTimeout(timer);
    if (!key || !changed.size || loggedOut.has(userId!)) {
      return;
    }
    try {
      const next = updateDrafts(
        read(),
        new Map([...changed].map((id) => [id, current.get(id)])),
        Date.now()
      );
      if (next) {
        getStorage()?.setItem(key, next);
      } else {
        getStorage()?.removeItem(key);
      }
      changed.clear();
    } catch (err) {
      // no storage, or a full one: the drafts stay in memory
    }
  };

  // after a change of the comment's draft, or after it was removed
  const save = (id: string) => {
    const draft = current.get(id);
    if (draft) {
      draft.savedAt = Date.now();
    }
    changed.add(id);
    clearTimeout(timer);
    timer = setTimeout(flush, SAVE_DELAY);
  };

  return { current, save, flush };
};

export type Drafts = ReturnType<typeof openDrafts>;

export const clearDrafts = (getStorage: GetStorage, userId: string) => {
  loggedOut.add(userId);
  try {
    const storage = getStorage();
    Array.from({ length: storage?.length || 0 }, (_, i) => storage!.key(i))
      .filter((key) => key?.startsWith(`${PREFIX}${userId}:`))
      .forEach((key) => storage!.removeItem(key!));
  } catch (err) {
    // no storage, nothing to remove
  }
};

export const browserStorage = () =>
  typeof window === 'undefined' ? undefined : window.localStorage;

const opened = new Map<string, Drafts>();

// The same drafts for as long as the page lives: who leaves the inbox while
// options are being written finds them on the way back
export const browserDrafts = (userId?: string, orgId?: string) => {
  const id = `${userId}:${orgId}`;
  const drafts = opened.get(id) || openDrafts(browserStorage, userId, orgId);
  // never on the server, which renders for everyone
  if (typeof window !== 'undefined') {
    opened.set(id, drafts);
  }
  return drafts;
};
