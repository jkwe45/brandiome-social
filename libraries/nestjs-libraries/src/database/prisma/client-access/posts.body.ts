import { sanitizePostContent } from '@gitroom/helpers/utils/sanitize.post.content';
import {
  isRecord,
  MediaRef,
  mediaRef,
  nestedMediaRefs,
  notFound,
  optionalString,
  requiredString,
} from '@gitroom/nestjs-libraries/database/prisma/client-access/media.refs';

const list = (value: unknown): Record<string, unknown>[] => {
  if (!Array.isArray(value) || !value.every(isRecord)) {
    throw notFound();
  }
  return value;
};

const optionalList = (value: unknown) =>
  value === undefined || value === null ? [] : list(value);

// the channels a repost plug of the settings acts with, read as the publisher
// reads them
const plugChannels = (settings: Record<string, unknown>) =>
  Object.entries(settings)
    .filter(
      ([key]) => key.includes('plug-') && key.split('--')[2] === 'integrations'
    )
    .flatMap(([, value]) =>
      optionalList(value).map((channel) => requiredString(channel.id))
    );

// (post:id) is replaced with that post's address at publishing time
const taggedPosts = (texts: string[]) =>
  texts.flatMap((text) =>
    (text.match(/\(post:[a-zA-Z0-9-_]+\)/g) || []).map((tag) =>
      tag.slice('(post:'.length, -1)
    )
  );

// Every id and file a body of POST /posts and /posts/valid points at. Anything
// that has not the expected shape is refused
export const readPostsBody = (body: unknown) => {
  if (!isRecord(body) || optionalString(body.order)) {
    throw notFound();
  }

  const posts = list(body.posts).map((post) => {
    if (!isRecord(post.integration)) {
      throw notFound();
    }
    const values = optionalList(post.value);
    const settings = post.settings ?? {};
    if (!isRecord(settings)) {
      throw notFound();
    }
    return {
      channel: requiredString(post.integration.id),
      group: optionalString(post.group),
      automation: optionalString(post.automationId),
      values,
      settings,
    };
  });

  const values = posts.flatMap((post) => post.values);
  const contents = values
    .map((value) => value.content)
    .filter((content): content is string => typeof content === 'string');

  return {
    channels: posts.flatMap((post) => [
      post.channel,
      ...plugChannels(post.settings),
    ]),
    postIds: values
      .map((value) => optionalString(value.id))
      .filter((id): id is string => !!id),
    groups: posts.map((post) => post.group).filter((g): g is string => !!g),
    automations: posts
      .map((post) => post.automation)
      .filter((a): a is string => !!a),
    taggedPostIds: taggedPosts([
      JSON.stringify(posts.map((post) => post.values)),
      JSON.stringify(posts.map((post) => post.settings)),
      ...contents.map((content) => sanitizePostContent(content)),
    ]),
    media: posts.flatMap((post): MediaRef[] => [
      ...post.values.flatMap((value) =>
        optionalList(value.image).map(mediaRef)
      ),
      ...nestedMediaRefs(post.settings),
    ]),
  };
};
