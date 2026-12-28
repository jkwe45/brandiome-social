import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearDrafts,
  openDrafts,
  parseDrafts,
  SAVED_DRAFTS_MAX,
  SAVED_DRAFTS_TTL,
  updateDrafts,
} from './inbox.drafts';

const NOW = Date.UTC(2026, 11, 28);
const entry = {
  message: 'Hi',
  picked: 'Hi',
  own: ['mine'],
  options: [{ text: 'Hi', translation: 'Привет' }, { text: 'Yo' }],
  savedAt: NOW,
};
const empty = { message: ' ', picked: 'Hi', own: [], options: [] };

const memory = () => {
  const items = new Map<string, string>();
  return {
    items,
    get length() {
      return items.size;
    },
    key: (index: number) => [...items.keys()][index] ?? null,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  };
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

describe('saved reply drafts', () => {
  const parse = (value: unknown) => [
    ...parseDrafts(JSON.stringify(value), NOW),
  ];

  it('reads back what was saved, and only those fields', () => {
    expect(parse({ c1: { ...entry, requestId: 'r', sending: true } })).toEqual([
      ['c1', entry],
    ]);
  });

  it.each([null, '', 'not json', 'null', '[]', '"text"', '5'])(
    'ignores the stored value %j',
    (raw) => {
      expect(parseDrafts(raw, NOW).size).toBe(0);
    }
  );

  it.each([
    null,
    'text',
    { ...entry, message: 5 },
    { ...entry, picked: undefined },
    { ...entry, own: [1] },
    { ...entry, own: 'mine' },
    { ...entry, options: ['old format'] },
    { ...entry, options: [null] },
    { ...entry, options: [{ text: 'a', translation: {} }] },
    { ...entry, savedAt: 'today' },
    { ...entry, ...empty },
  ])('ignores the entry %j', (broken) => {
    expect(parse({ broken, good: entry })).toEqual([['good', entry]]);
  });

  it('forgets old entries and keeps the newest ones', () => {
    expect(
      parse({ old: { ...entry, savedAt: NOW - SAVED_DRAFTS_TTL - 1 } })
    ).toEqual([]);

    const many = Object.fromEntries(
      Array.from({ length: SAVED_DRAFTS_MAX + 2 }, (_, i) => [
        `c${i}`,
        { ...entry, savedAt: NOW - i },
      ])
    );
    const kept = parseDrafts(JSON.stringify(many), NOW);
    expect(kept.size).toBe(SAVED_DRAFTS_MAX);
    expect(kept.has('c0')).toBe(true);
    expect(kept.has(`c${SAVED_DRAFTS_MAX}`)).toBe(false);
  });

  it('writes the changed entries over what is stored', () => {
    const raw = JSON.stringify({ a: entry, b: entry, c: entry });
    const next = updateDrafts(
      raw,
      new Map([
        ['a', undefined],
        ['b', { ...entry, ...empty }],
        ['d', entry],
      ]),
      NOW
    );

    expect([...parseDrafts(next, NOW).keys()].sort()).toEqual(['c', 'd']);
    expect(updateDrafts(raw, new Map(), NOW)).not.toBeNull();
    expect(updateDrafts(null, new Map([['a', undefined]]), NOW)).toBeNull();
  });
});

describe('the drafts of the open inbox', () => {
  const type = (
    store: ReturnType<typeof openDrafts>,
    id: string,
    message: string
  ) => {
    store.current.set(id, {
      message,
      picked: '',
      own: [],
      options: [],
      requestId: 'request-1',
      sending: true,
      drafting: Promise.resolve(),
    });
    store.save(id);
  };

  it('come back after a reload, without what belongs to the request', () => {
    const storage = memory();
    const store = openDrafts(() => storage, 'u1', 'o1');
    type(store, 'c1', 'He');
    type(store, 'c1', 'Hello');
    expect(storage.items.size).toBe(0);

    vi.advanceTimersByTime(1000);

    expect([...storage.items.values()][0]).not.toMatch(/request|sending|draft/);
    const next = openDrafts(() => storage, 'u1', 'o1').current.get('c1')!;
    expect(next).toMatchObject({ message: 'Hello', sending: false });
    expect(next.requestId).toHaveLength(16);
    expect(next.drafting).toBeUndefined();
  });

  it('are written at once when the page goes away', () => {
    const storage = memory();
    const store = openDrafts(() => storage, 'u1', 'o1');
    type(store, 'c1', 'Hello');

    store.flush();

    expect(openDrafts(() => storage, 'u1', 'o1').current.size).toBe(1);
  });

  it('drop an answered comment, and keep what another tab wrote', () => {
    const storage = memory();
    const first = openDrafts(() => storage, 'u1', 'o1');
    const second = openDrafts(() => storage, 'u1', 'o1');
    type(first, 'c1', 'one');
    first.flush();
    type(second, 'c2', 'two');
    second.flush();

    first.current.delete('c1');
    first.save('c1');
    first.flush();

    expect([...openDrafts(() => storage, 'u1', 'o1').current.keys()]).toEqual([
      'c2',
    ]);
  });

  it('are not shown to another user or organization', () => {
    const storage = memory();
    const store = openDrafts(() => storage, 'u1', 'o1');
    type(store, 'c1', 'Hello');
    store.flush();

    expect(openDrafts(() => storage, 'u2', 'o1').current.size).toBe(0);
    expect(openDrafts(() => storage, 'u1', 'o2').current.size).toBe(0);
  });

  it('are removed on logout, and not written back', () => {
    const storage = memory();
    for (const [user, org] of [
      ['u9', 'o1'],
      ['u9', 'o2'],
      ['u10', 'o1'],
    ]) {
      const store = openDrafts(() => storage, user, org);
      type(store, 'c1', 'Hello');
      store.flush();
    }
    const open = openDrafts(() => storage, 'u9', 'o1');
    type(open, 'c2', 'late');

    clearDrafts(() => storage, 'u9');
    vi.advanceTimersByTime(1000);

    expect(storage.items.size).toBe(1);
    expect(openDrafts(() => storage, 'u10', 'o1').current.size).toBe(1);
  });

  it('work in memory when the storage is missing, closed or full', () => {
    const full = {
      ...memory(),
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    const closed = () => {
      throw new Error('SecurityError');
    };

    for (const storage of [() => full, () => undefined, closed]) {
      const store = openDrafts(storage, 'u3', 'o1');
      type(store, 'c1', 'Hello');
      expect(() => store.flush()).not.toThrow();
      expect(store.current.get('c1')?.message).toBe('Hello');
      expect(() => clearDrafts(storage, 'u4')).not.toThrow();
    }
  });

  it('are not stored without a user', () => {
    const storage = memory();
    const store = openDrafts(() => storage, undefined, undefined);
    type(store, 'c1', 'Hello');
    store.flush();

    expect(storage.items.size).toBe(0);
  });
});
