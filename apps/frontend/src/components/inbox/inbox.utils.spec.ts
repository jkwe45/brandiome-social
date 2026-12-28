import { describe, expect, it } from 'vitest';
import {
  chooseReply,
  defaultTarget,
  keepOrder,
  loadTranslations,
  menuBadge,
  translationSignature,
  waitingTotal,
  nextWaiting,
  postKey,
  relativeTime,
  splitPostKey,
} from './inbox.utils';

const comment = (id: string, waiting: boolean, at: number) => ({
  id,
  waiting,
  publishedAt: new Date(Date.UTC(2026, 0, at)).toISOString(),
});
const threads = [
  { threadId: 'a', comments: [comment('a1', true, 1), comment('a2', true, 2)] },
  { threadId: 'b', comments: [comment('b1', false, 1)] },
  { threadId: 'c', comments: [comment('c1', true, 1)] },
];

describe('inbox view rules', () => {
  it('replies to the newest waiting comment of a thread', () => {
    expect(defaultTarget(threads[0])).toEqual({
      threadId: 'a',
      commentId: 'a2',
    });
    expect(defaultTarget(threads[1])).toBeNull();
  });

  it('stays in the thread while it still waits, then goes down', () => {
    expect(nextWaiting(threads, 'a', 'a2')).toEqual({
      threadId: 'a',
      commentId: 'a1',
    });
    expect(
      nextWaiting([{ threadId: 'a', comments: [] }, ...threads.slice(1)], 'a')
    ).toEqual({ threadId: 'c', commentId: 'c1' });
  });

  it('wraps to the top and stops when nothing waits', () => {
    expect(nextWaiting(threads, 'c', 'c1')).toEqual({
      threadId: 'a',
      commentId: 'a2',
    });
    expect(nextWaiting([threads[1]], 'b')).toBeNull();
  });

  it('keeps the threads where they are and puts new ones on top', () => {
    expect(keepOrder(['b', 'a'], ['a', 'new', 'b'])).toEqual(['new', 'b', 'a']);
    expect(keepOrder(['gone', 'a'], ['a'])).toEqual(['a']);
  });

  it('reads a post key back, whatever the id of the post holds', () => {
    expect(
      splitPostKey(postKey({ integrationId: 'c', postId: 'a:b' }))
    ).toEqual({ integrationId: 'c', postId: 'a:b' });
    expect(splitPostKey('broken')).toBeNull();
    expect(splitPostKey(null)).toBeNull();
  });

  it('says how long ago in the language of the page', () => {
    const now = Date.UTC(2026, 0, 10, 12);
    const ago = (seconds: number, language: string) =>
      relativeTime(new Date(now - seconds * 1000), now, language);

    expect(ago(30, 'en')).toBe('now');
    expect(ago(5 * 60, 'en')).toBe('5 min. ago');
    expect(ago(3 * 3600, 'ru')).toBe('3 ч назад');
    expect(ago(2 * 86400, 'en')).toBe('2 days ago');
  });
});

describe('choosing a suggested reply', () => {
  const empty = { message: '', picked: '', own: [] };

  it('puts the choice into an empty box, with nothing to keep', () => {
    expect(chooseReply(empty, 'Thanks!')).toEqual({
      message: 'Thanks!',
      picked: 'Thanks!',
      own: [],
    });
  });

  it('keeps what the user typed or edited', () => {
    const first = chooseReply({ ...empty, message: 'hello' }, 'A');
    expect(first.own).toEqual(['hello']);
    expect(chooseReply({ ...first, message: 'A!' }, 'B').own).toEqual([
      'hello',
      'A!',
    ]);
  });

  it('does not keep an untouched suggestion or the same text twice', () => {
    const first = chooseReply({ ...empty, message: 'hello' }, 'A');
    const back = chooseReply(chooseReply(first, 'B'), 'hello');
    expect(back).toEqual({ message: 'hello', picked: 'hello', own: ['hello'] });
    expect(chooseReply(back, 'A').own).toEqual(['hello']);
  });
});

describe('the counter of the menu', () => {
  it('sums what waits in every channel', () => {
    expect(waitingTotal(undefined)).toBe(0);
    expect(waitingTotal([{ waiting: 2 }, { waiting: 0 }, { waiting: 3 }])).toBe(
      5
    );
  });

  it.each([
    [0, ''],
    [1, '1'],
    [99, '99'],
    [100, '99+'],
  ])('shows %i as %j', (count, shown) => {
    expect(menuBadge(count)).toBe(shown);
  });
});

describe('translations', () => {
  const one = (id: string, text: string) => ({ id, text });

  it('changes its signature with the texts, not with their order', () => {
    const post = (...comments: { id: string; text: string }[]) => ({
      postTitle: 'Post',
      threads: [{ comments }],
    });
    const before = translationSignature(post(one('a', 'x'), one('b', 'y')));

    expect(translationSignature(post(one('b', 'y'), one('a', 'x')))).toBe(
      before
    );
    for (const other of [
      post(one('a', 'x')),
      post(one('a', 'x'), one('b', 'edited')),
      { ...post(one('a', 'x'), one('b', 'y')), postTitle: 'New' },
    ]) {
      expect(translationSignature(other)).not.toBe(before);
    }
  });

  const answers = (...list: object[]) => {
    let call = 0;
    const request = async () => {
      const next = list[Math.min(call, list.length - 1)];
      call++;
      if (next instanceof Error) {
        throw next;
      }
      return next as any;
    };
    return { request, calls: () => call };
  };
  const items = (count: number) =>
    Object.fromEntries(Array.from({ length: count }, (_, i) => [`k${i}`, '']));

  it('asks once when nothing remains', async () => {
    const t = answers({ items: items(1), more: false });
    expect(await loadTranslations(t.request)).toMatchObject({ more: false });
    expect(t.calls()).toBe(1);
  });

  it('asks again while more arrives', async () => {
    const t = answers(
      { items: items(1), more: true },
      { items: items(2), post: 'p', more: true },
      { items: items(3), post: 'p', more: false }
    );
    expect(await loadTranslations(t.request)).toMatchObject({
      items: items(3),
    });
    expect(t.calls()).toBe(3);
  });

  it('stops when nothing new arrives', async () => {
    const t = answers({ items: items(2), more: true });
    await loadTranslations(t.request);
    expect(t.calls()).toBe(2);
  });

  it('stops after five rounds', async () => {
    let calls = 0;
    await loadTranslations(async () => ({ items: items(++calls), more: true }));
    expect(calls).toBe(5);
  });

  it('keeps what arrived when a later round fails', async () => {
    const t = answers({ items: items(1), more: true }, new Error('429'));
    expect(await loadTranslations(t.request)).toEqual({
      items: items(1),
      more: true,
      failed: true,
    });
  });

  it('fails when the first round does', async () => {
    await expect(
      loadTranslations(answers(new Error('500')).request)
    ).rejects.toThrow('500');
  });
});
