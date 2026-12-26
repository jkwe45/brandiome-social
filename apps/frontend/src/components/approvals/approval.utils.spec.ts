import { describe, expect, it } from 'vitest';
import {
  MAX_LINK_POSTS,
  approvalIds,
  chunkIds,
  decisionProblem,
  formatVisitorDate,
  isUnpublished,
  readName,
  statusLabel,
  toggleSelected,
  validateDecision,
  writeName,
} from './approval.utils';

describe('statusLabel', () => {
  it.each([
    ['PENDING', 'approval_status_pending'],
    ['APPROVED', 'approval_status_approved'],
    ['CHANGES', 'approval_status_changes'],
    ['OUTDATED', 'approval_status_outdated'],
  ] as const)('has a text for %s', (status, key) => {
    expect(statusLabel(status)?.key).toBe(key);
  });

  it('shows nothing when no approval is required', () => {
    expect(statusLabel('NONE')).toBeNull();
    expect(statusLabel(undefined)).toBeNull();
  });
});

describe('approvalIds', () => {
  it('keeps unpublished posts once, in a stable order', () => {
    expect(
      approvalIds([
        { id: 'b', state: 'QUEUE' },
        { id: 'a', state: 'DRAFT' },
        { id: 'b', state: 'QUEUE' },
        { id: 'c', state: 'PUBLISHED' },
        { id: 'd', state: 'ERROR' },
      ])
    ).toEqual(['a', 'b']);
  });
});

describe('chunkIds', () => {
  it('splits into batches of the size', () => {
    expect(chunkIds(['a', 'b', 'c'], 2)).toEqual([['a', 'b'], ['c']]);
    expect(chunkIds([], 2)).toEqual([]);
  });
});

describe('toggleSelected', () => {
  it('adds and removes without changing the input', () => {
    const selected = ['a'];
    expect(toggleSelected(selected, 'b')).toEqual(['a', 'b']);
    expect(toggleSelected(selected, 'a')).toEqual([]);
    expect(selected).toEqual(['a']);
  });

  it('does not go over the limit of a link', () => {
    const full = Array.from({ length: MAX_LINK_POSTS }, (_, i) => `${i}`);
    expect(toggleSelected(full, 'x')).toEqual(full);
    expect(toggleSelected(full, '0')).toHaveLength(MAX_LINK_POSTS - 1);
  });
});

describe('isUnpublished', () => {
  it('is true for queued and draft posts only', () => {
    expect(isUnpublished('QUEUE')).toBe(true);
    expect(isUnpublished('DRAFT')).toBe(true);
    expect(isUnpublished('PUBLISHED')).toBe(false);
  });
});

describe('formatVisitorDate', () => {
  it('shows the date in the timezone of the visitor', () => {
    const moscow = formatVisitorDate(
      '2026-03-01T21:30:00.000Z',
      'en',
      'Europe/Moscow'
    );
    expect(moscow).toContain('March 2');
    expect(moscow).toContain('12:30');
  });

  it('reads a date without Z as UTC', () => {
    expect(formatVisitorDate('2026-03-01T21:30:00', 'en', 'UTC')).toContain(
      'March 1'
    );
  });

  it('is empty for a broken date', () => {
    expect(formatVisitorDate('nonsense', 'en')).toBe('');
  });
});

describe('decisionProblem', () => {
  it.each([
    [404, 'gone'],
    [409, 'changed'],
    [400, 'closed'],
    [429, 'busy'],
    [500, 'failed'],
  ] as const)('reads %i', (status, problem) => {
    expect(decisionProblem(status)).toBe(problem);
  });
});

describe('validateDecision', () => {
  it('needs a name', () => {
    expect(validateDecision('APPROVED', '  ', '')).toBe('name');
  });

  it('needs a comment to ask for changes', () => {
    expect(validateDecision('CHANGES', 'Ann', ' ')).toBe('comment');
    expect(validateDecision('CHANGES', 'Ann', 'Fix it')).toBeNull();
    expect(validateDecision('APPROVED', 'Ann', '')).toBeNull();
  });
});

describe('reviewer name storage', () => {
  it('keeps the name', () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => void values.set(key, value),
    };
    writeName(' Ann ', () => storage);
    expect(readName(() => storage)).toBe('Ann');
  });

  it('works when storage is not available', () => {
    const broken = () => {
      throw new Error('blocked');
    };
    expect(readName(broken)).toBe('');
    expect(() => writeName('Ann', broken)).not.toThrow();
  });
});
