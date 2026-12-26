import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  contentHash,
  effectiveStatus,
  fileKey,
  HashablePost,
  sameFile,
  versionOf,
} from './approval.hash';

const post = (extra: Partial<HashablePost> = {}): HashablePost => ({
  integrationId: 'channel',
  content: '<p>text</p>',
  delay: 0,
  settings: JSON.stringify({ __type: 'x', who: 'everyone', tags: [1, 2] }),
  image: JSON.stringify([
    { id: 'm1', path: 'https://cdn.test/a.png', alt: 'a' },
  ]),
  intervalInDays: null,
  ...extra,
});
const reply = post({ content: 'reply', delay: 5, image: '[]' });

describe('content hash', () => {
  const uploads = process.env.UPLOAD_DIRECTORY;

  beforeEach(() => {
    process.env.UPLOAD_DIRECTORY = '/uploads';
  });

  afterEach(() => {
    process.env.UPLOAD_DIRECTORY = uploads;
  });

  const base = contentHash([post(), reply]);

  it.each<[string, HashablePost[]]>([
    ['text', [post({ content: '<p>other</p>' }), reply]],
    ['media', [post({ image: '[]' }), reply]],
    [
      'alt text',
      [
        post({
          image: JSON.stringify([
            { id: 'm1', path: 'https://cdn.test/a.png', alt: 'b' },
          ]),
        }),
        reply,
      ],
    ],
    [
      'file under the same media id',
      [
        post({
          image: JSON.stringify([
            { id: 'm1', path: 'https://cdn.test/b.png', alt: 'a' },
          ]),
        }),
        reply,
      ],
    ],
    ['channel', [post({ integrationId: 'other' }), reply]],
    ['settings', [post({ settings: '{"__type":"x"}' }), reply]],
    ['repeat interval', [post({ intervalInDays: 7 }), reply]],
    ['comment text', [post(), { ...reply, content: 'changed' }]],
    ['comment delay', [post(), { ...reply, delay: 6 }]],
    ['removed comment', [post()]],
    ['order', [reply, post()]],
  ])('changes with the %s', (_name, thread) => {
    expect(contentHash(thread)).not.toBe(base);
  });

  it('ignores the order of keys and what only the system adds', () => {
    const rewritten = post({
      settings: JSON.stringify({ tags: [1, 2], who: 'everyone', __type: 'x' }),
      image: JSON.stringify([
        {
          alt: 'a',
          path: 'https://cdn.test/a.png',
          id: 'm1',
          type: 'image',
          url: 'https://cdn.test/a.png',
          name: 'a.png',
          thumbnail: null,
        },
      ]),
    });
    expect(contentHash([rewritten, reply])).toBe(base);
  });

  it('reads a path with the upload directory in front as the stored one', () => {
    expect(fileKey('/uploads/2026/a.png')).toBe('/2026/a.png');
    expect(fileKey('/uploads/uploads/2026/a.png')).toBe('/2026/a.png');
  });

  it('reads a converted file as its source', () => {
    const converted = post({
      image: JSON.stringify([
        { id: 'm1', path: 'https://cdn.test/new.jpg', alt: 'a' },
      ]),
    });
    expect(
      contentHash(
        [converted, reply],
        new Map([['https://cdn.test/new.jpg', 'https://cdn.test/a.png']])
      )
    ).toBe(base);
  });

  it('knows the same file under another extension only', () => {
    expect(sameFile('https://c.test/d/a.mov', 'https://c.test/d/a.mp4')).toBe(
      true
    );
    expect(sameFile('https://c.test/d/a.mov', 'https://c.test/d/b.mp4')).toBe(
      false
    );
  });
});

describe('effective status', () => {
  const date = new Date('2026-05-01T10:00:00Z');
  const current = { contentHash: 'h', publishDate: date };
  const record = {
    status: 'APPROVED' as const,
    contentHash: 'h',
    approvedPublishDate: date as Date | null,
  };

  it('is none without a record and pending before a decision', () => {
    expect(effectiveStatus(null, current)).toBe('NONE');
    expect(effectiveStatus({ ...record, status: 'PENDING' }, current)).toBe(
      'PENDING'
    );
  });

  it('keeps a decision while content and date are the same', () => {
    expect(effectiveStatus(record, current)).toBe('APPROVED');
    expect(effectiveStatus({ ...record, status: 'CHANGES' }, current)).toBe(
      'CHANGES'
    );
  });

  it('is outdated after a change of content or date', () => {
    expect(effectiveStatus(record, { ...current, contentHash: 'x' })).toBe(
      'OUTDATED'
    );
    expect(
      effectiveStatus(record, {
        ...current,
        publishDate: new Date(date.getTime() + 1000),
      })
    ).toBe('OUTDATED');
  });

  it('holds for any date when approved after the time', () => {
    expect(
      effectiveStatus(
        { ...record, approvedPublishDate: null },
        { ...current, publishDate: new Date() }
      )
    ).toBe('APPROVED');
  });

  it('versions the content together with the date', () => {
    expect(versionOf('h', date)).not.toBe(versionOf('h', new Date()));
    expect(versionOf('h', date)).not.toBe(versionOf('x', date));
  });
});
