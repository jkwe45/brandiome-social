import { describe, expect, it } from 'vitest';
import { INBOX_OLDER_CALLS, pickOlderPosts } from './inbox.older';

const ids = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `p${i}` }));
const picked = (n: number, waiting: string[], turn: number) =>
  pickOlderPosts(ids(n), waiting, turn).map((p) => p.id);

describe('older posts of the inbox', () => {
  it('takes the waiting ones first, then others, within the budget', () => {
    const read = picked(50, ['p40', 'p41'], 0);
    expect(read).toHaveLength(INBOX_OLDER_CALLS);
    expect(read.slice(0, 2)).toEqual(['p40', 'p41']);
  });

  it('keeps room for the rotation when very many posts wait', () => {
    const waiting = ids(30).map((p) => p.id);
    const read = picked(50, waiting, 0);
    expect(read.filter((id) => !waiting.includes(id))).toHaveLength(3);
  });

  it('reaches every post turn after turn', () => {
    const waiting = ids(20).map((p) => p.id);
    const seen = new Set(
      Array.from({ length: 20 }, (_, turn) => picked(75, waiting, turn)).flat()
    );
    expect(seen.size).toBe(75);
  });

  it('reads each post once when there are few', () => {
    expect(picked(3, ['p2'], 5).sort()).toEqual(['p0', 'p1', 'p2']);
    expect(picked(0, [], 5)).toEqual([]);
  });
});
