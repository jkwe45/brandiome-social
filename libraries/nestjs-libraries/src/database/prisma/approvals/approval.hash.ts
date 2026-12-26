import { createHash } from 'crypto';

export type ApprovalDecision = 'PENDING' | 'APPROVED' | 'CHANGES';
export type EffectiveStatus = ApprovalDecision | 'NONE' | 'OUTDATED';

// what of a post is compared, in the order of its thread
export interface HashablePost {
  integrationId: string;
  content: string;
  delay?: number | null;
  settings?: string | null;
  image?: string | null;
  intervalInDays?: number | null;
}

// converted or normalized file -> the file a person chose
export type MediaAliases = Map<string, string>;

const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('hex');

const canonical = (value: unknown): string => {
  if (Array.isArray(value)) {
    return `[${value.map(canonical).join(',')}]`;
  }
  if (value && typeof value === 'object') {
    return `{${Object.entries(value)
      .filter(([, entry]) => entry !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([key, entry]) => `${JSON.stringify(key)}:${canonical(entry)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value ?? null);
};

const parseJson = <T>(value: string | null | undefined, fallback: T) => {
  try {
    return value ? (JSON.parse(value) as T) : fallback;
  } catch (err) {
    return value as unknown as T;
  }
};

export const parseMedia = (image?: string | null): any[] => {
  const list = parseJson<unknown>(image, []);
  return Array.isArray(list) ? list : [];
};

// the publishing writes a stored relative path back with the upload directory in
// front of it, see PostsService.updateMedia
export const fileKey = (path: unknown): string => {
  const uploads = process.env.UPLOAD_DIRECTORY;
  let key = typeof path === 'string' ? path : '';
  while (uploads && key.startsWith(`${uploads}/`)) {
    key = key.slice(uploads.length);
  }
  return key;
};

const withoutExtension = (path: string) =>
  fileKey(path).replace(/\.[^./?]+(?=$|\?)/, '');

// the media normalizer keeps the name and changes the extension
export const sameFile = (a: string, b: string) =>
  withoutExtension(a) === withoutExtension(b);

// only what a person chooses: the publishing adds url, type and name itself
const mediaOf = (image: string | null | undefined, aliases: MediaAliases) =>
  parseMedia(image).map((item) => {
    const key = fileKey(item?.path);
    return {
      file: aliases.get(key) ?? (key || `id:${item?.id}`),
      alt: item?.alt || undefined,
      thumbnail: item?.thumbnail || undefined,
      thumbnailTimestamp: item?.thumbnailTimestamp ?? undefined,
    };
  });

export const contentHash = (
  thread: HashablePost[],
  aliases: MediaAliases = new Map()
) =>
  sha256(
    canonical({
      integrationId: thread[0]?.integrationId,
      settings: parseJson(thread[0]?.settings, {}),
      intervalInDays: thread[0]?.intervalInDays || undefined,
      posts: thread.map((post) => ({
        content: post.content,
        delay: post.delay || 0,
        image: mediaOf(post.image, aliases),
      })),
    })
  );

// what the client saw: the content and the time
export const versionOf = (hash: string, publishDate: Date) =>
  sha256(`${hash}\n${publishDate.toISOString()}`);

export const effectiveStatus = (
  record: {
    status: ApprovalDecision;
    contentHash?: string | null;
    approvedPublishDate?: Date | null;
  } | null,
  current: { contentHash: string; publishDate: Date }
): EffectiveStatus => {
  if (!record) {
    return 'NONE';
  }
  if (record.status === 'PENDING') {
    return 'PENDING';
  }
  const moved =
    !!record.approvedPublishDate &&
    record.approvedPublishDate.getTime() !== current.publishDate.getTime();

  return record.contentHash !== current.contentHash || moved
    ? 'OUTDATED'
    : record.status;
};
