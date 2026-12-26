import { NotFoundException } from '@nestjs/common';

// A file a request points at, by library id and/or by address
export interface MediaRef {
  id?: string;
  paths: string[];
}

type Json = Record<string, unknown>;

// the same answer for a file of somebody else and one that does not exist
export const notFound = () => new NotFoundException('Not found');

export const isRecord = (value: unknown): value is Json =>
  !!value && typeof value === 'object' && !Array.isArray(value);

// absent is fine, anything but a string is not
export const optionalString = (value: unknown): string | undefined => {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  if (typeof value !== 'string') {
    throw notFound();
  }
  return value;
};

export const requiredString = (value: unknown): string => {
  const found = optionalString(value);
  if (!found) {
    throw notFound();
  }
  return found;
};

export const mediaRef = (value: unknown): MediaRef => {
  if (!isRecord(value)) {
    throw notFound();
  }
  return {
    id: optionalString(value.id),
    paths: [value.path, value.thumbnail]
      .map(optionalString)
      .filter((path): path is string => !!path),
  };
};

// every object with a file address, wherever a provider's settings keep it
export const nestedMediaRefs = (value: unknown): MediaRef[] => {
  if (Array.isArray(value)) {
    return value.flatMap(nestedMediaRefs);
  }
  if (!isRecord(value)) {
    return [];
  }
  const own = 'path' in value ? [mediaRef(value)] : [];
  return [...own, ...Object.values(value).flatMap(nestedMediaRefs)];
};

const parse = (value: string | null | undefined): unknown => {
  try {
    return JSON.parse(value || 'null');
  } catch {
    return null;
  }
};

// what a saved post already holds
export const savedMediaRefs = (post: {
  image: string | null;
  settings: string | null;
}): MediaRef[] => {
  const images = parse(post.image);
  return [
    ...(Array.isArray(images) ? images.filter(isRecord).map(mediaRef) : []),
    ...nestedMediaRefs(parse(post.settings)),
  ];
};
