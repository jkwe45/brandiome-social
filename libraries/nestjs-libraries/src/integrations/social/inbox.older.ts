// The inbox reads the newest posts on every sync. Comments and own answers also
// arrive under older ones, so a few of those are read too: first the ones with
// comments waiting for an answer, then the others in turn

// how far back a post is still read
export const INBOX_OLDER_AGE = 30 * 24 * 3600_000;
// pages of the post list, of 100 posts each
export const INBOX_LIST_PAGES = 4;
export const INBOX_LIST_SIZE = 100;
// the calls one sync may spend on older posts
export const INBOX_OLDER_CALLS = 10;
// of which the waiting posts may take this many
const WAITING_SHARE = 7;
// the syncs are this far apart, so each one takes the next turn
const TURN = 15 * 60_000;

export const inboxTurn = (now = Date.now()) => Math.floor(now / TURN);

export const isWithinInboxAge = (timestamp?: string) =>
  !!timestamp && Date.now() - new Date(timestamp).getTime() < INBOX_OLDER_AGE;

// `take` items from where this turn starts, going round
const takeTurn = <T>(items: T[], take: number, turn: number): T[] => {
  const count = Math.min(take, items.length);
  const start = items.length ? (turn * count) % items.length : 0;
  return [...items.slice(start), ...items.slice(0, start)].slice(0, count);
};

export const pickOlderPosts = <T extends { id: string }>(
  posts: T[],
  waiting: string[],
  turn: number,
  total = INBOX_OLDER_CALLS,
  waitingShare = WAITING_SHARE
): T[] => {
  const waits = new Set(waiting);
  const first = takeTurn(
    posts.filter((p) => waits.has(p.id)),
    waitingShare,
    turn
  );
  return [
    ...first,
    ...takeTurn(
      posts.filter((p) => !waits.has(p.id)),
      total - first.length,
      turn
    ),
  ];
};
