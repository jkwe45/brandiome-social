// Reads back what a report says: the text of every page of a PDF made by
// pdfkit, through the character maps of its embedded fonts
import { inflateSync } from 'zlib';

interface PdfObject {
  body: string;
  stream?: Buffer;
}

const readObjects = (file: Buffer) => {
  const raw = file.toString('latin1');
  const objects = new Map<number, PdfObject>();
  const start = /(\d+) 0 obj\s/g;
  let match: RegExpExecArray | null;
  while ((match = start.exec(raw))) {
    const from = match.index + match[0].length;
    const end = raw.indexOf('endobj', from);
    const streamAt = raw.indexOf('stream\n', from);
    if (streamAt < 0 || streamAt > end) {
      objects.set(+match[1], { body: raw.slice(from, end) });
      continue;
    }
    const body = raw.slice(from, streamAt);
    const data = streamAt + 'stream\n'.length;
    const until = raw.indexOf('\nendstream', data);
    const bytes = file.subarray(data, until);
    objects.set(+match[1], {
      body,
      stream: body.includes('/FlateDecode') ? inflateSync(bytes) : bytes,
    });
    start.lastIndex = until;
  }
  return objects;
};

const ref = (body: string, key: string) =>
  +(body.match(new RegExp(`/${key} (\\d+) 0 R`))?.[1] ?? 0);

const utf16 = (hex: string) =>
  (hex.match(/.{4}/g) ?? [])
    .map((unit) => String.fromCharCode(parseInt(unit, 16)))
    .join('');

const characterMap = (cmap: string) => {
  const map = new Map<number, string>();
  for (const range of cmap.matchAll(
    /<([0-9a-f]+)>\s*<[0-9a-f]+>\s*\[([^\]]*)\]/gi
  )) {
    [...range[2].matchAll(/<([0-9a-f\s]*)>/gi)].forEach((one, index) =>
      map.set(parseInt(range[1], 16) + index, utf16(one[1].replace(/\s/g, '')))
    );
  }
  return map;
};

export const readPdf = (file: Buffer) => {
  const objects = readObjects(file);
  const pages = [...objects.values()].filter((o) =>
    /\/Type \/Page\b(?!s)/.test(o.body)
  );
  const texts = pages.map((page) => {
    const resources = objects.get(ref(page.body, 'Resources'))!.body;
    const fonts = new Map(
      [...resources.matchAll(/\/(F\d+) (\d+) 0 R/g)].map((font) => [
        font[1],
        characterMap(
          objects
            .get(ref(objects.get(+font[2])!.body, 'ToUnicode'))!
            .stream!.toString('latin1')
        ),
      ])
    );
    const content = objects
      .get(ref(page.body, 'Contents'))!
      .stream!.toString('latin1');
    let font = '';
    const lines: string[] = [];
    for (const token of content.matchAll(/\/(F\d+) [\d.]+ Tf|\[(.*?)\] TJ/g)) {
      if (token[1]) {
        font = token[1];
        continue;
      }
      lines.push(
        [...token[2].matchAll(/<([0-9a-f]+)>/gi)]
          .flatMap((hex) => hex[1].match(/.{4}/g)!)
          .map((glyph) => fonts.get(font)!.get(parseInt(glyph, 16)) ?? '�')
          .join('')
      );
    }
    return lines.join('\n').replace(/\u00a0/g, ' ');
  });
  const links = [...objects.values()].flatMap(
    (o) => o.body.match(/\/URI \(([^)]*)\)/)?.[1] ?? []
  );
  // everything that is not compressed or can be decompressed
  const inside = [...objects.values()]
    .map((o) => o.body + (o.stream?.toString('latin1') ?? ''))
    .join('\n');
  return {
    pages: texts,
    text: texts.join('\n'),
    links,
    inside,
    raw: file.toString('latin1'),
  };
};
