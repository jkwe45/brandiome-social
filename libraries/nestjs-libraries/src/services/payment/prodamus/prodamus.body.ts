// The notification body, urlencoded or multipart, as the nested arrays PHP
// would build from it. Maps only, so a field name can never reach a prototype,
// and a huge index is just a key: nothing is allocated for it
export type FormTree = Map<string, string | FormTree>;

export const MAX_BODY_BYTES = 100 * 1024;
const MAX_FIELDS = 500;
const MAX_DEPTH = 5;
const MAX_NAME_LENGTH = 200;
const MAX_INDEX = 1000;
const FORBIDDEN = ['__proto__', 'prototype', 'constructor'];

const NAME = /^([^[\]]+)((?:\[[^[\]]*\])*)$/;

const pathOf = (name: string) => {
  const match = name.length <= MAX_NAME_LENGTH && NAME.exec(name);
  if (!match) {
    return null;
  }
  const path = [
    match[1],
    ...[...match[2].matchAll(/\[([^\]]*)\]/g)].map((part) => part[1]),
  ];
  const safe =
    path.length <= MAX_DEPTH &&
    path.every(
      (key) =>
        !FORBIDDEN.includes(key) &&
        !(/^\d+$/.test(key) && Number(key) > MAX_INDEX)
    );
  return safe ? path : null;
};

// name[] takes the next free number
const keyIn = (node: FormTree, key: string) =>
  key !== ''
    ? key
    : String(
        [...node.keys()]
          .filter((existing) => /^\d+$/.test(existing))
          .reduce((next, existing) => Math.max(next, Number(existing) + 1), 0)
      );

// builds up a tree of its own that nothing else holds yet
const place = (tree: FormTree, path: string[], value: string) => {
  let node = tree;
  for (const segment of path.slice(0, -1)) {
    const key = keyIn(node, segment);
    const existing = node.get(key);
    const child: FormTree = existing instanceof Map ? existing : new Map();
    node.set(key, child);
    node = child;
  }
  node.set(keyIn(node, path[path.length - 1]), value);
};

const fields = async (
  body: Buffer,
  contentType: string
): Promise<[string, unknown][] | null> => {
  const type = contentType.split(';')[0].trim().toLowerCase();
  if (type === 'application/x-www-form-urlencoded') {
    return [...new URLSearchParams(body.toString('utf8'))];
  }
  if (type !== 'multipart/form-data') {
    return null;
  }
  try {
    const form = await new Response(new Uint8Array(body), {
      headers: { 'content-type': contentType },
    }).formData();
    return [...(form as unknown as Iterable<[string, unknown]>)];
  } catch {
    return null;
  }
};

// null when a name or a value is not one a form of ours would have
export const toTree = (list: [string, unknown][]): FormTree | null => {
  const tree: FormTree = new Map();
  for (const [name, value] of list) {
    const path = pathOf(name);
    if (!path || typeof value !== 'string') {
      return null;
    }
    place(tree, path, value);
  }
  return tree;
};

// null for anything that is not a plain form of a sensible size
export const parseFormBody = async (
  body: Buffer | undefined,
  contentType: string
): Promise<FormTree | null> => {
  if (!body?.length || body.length > MAX_BODY_BYTES) {
    return null;
  }
  const list = await fields(body, contentType);
  return list && list.length <= MAX_FIELDS ? toTree(list) : null;
};
