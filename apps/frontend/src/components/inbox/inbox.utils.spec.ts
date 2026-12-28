import { describe, expect, it } from 'vitest';
import {
  chooseReply,
  defaultTarget,
  keepOrder,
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
