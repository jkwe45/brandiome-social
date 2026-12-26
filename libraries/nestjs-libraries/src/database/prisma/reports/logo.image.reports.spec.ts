import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { deflateSync } from 'zlib';
import { normalizeLogo } from './logo.image';

const picture = (
  width: number,
  height: number,
  format: 'png' | 'jpeg' | 'webp' | 'gif'
) =>
  sharp({
    create: { width, height, channels: 3, background: '#336699' },
  })
    [format]()
    .toBuffer();

const refused = (code: string) =>
  expect.objectContaining({ response: expect.objectContaining({ code }) });

const crc = (data: Buffer) => {
  let c = ~0;
  for (const byte of data) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  const out = Buffer.alloc(4);
  out.writeUInt32BE(~c >>> 0);
  return out;
};
const chunk = (type: string, data: Buffer) => {
  const size = Buffer.alloc(4);
  size.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([size, body, crc(body)]);
};
// a few bytes that claim a picture of 900 million pixels
const bomb = () => {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(30000, 0);
  header.writeUInt32BE(30000, 4);
  header.set([8, 0, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.alloc(100))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
};

describe('a logo', () => {
  it.each(['png', 'jpeg', 'webp'] as const)(
    'takes a %s and stores a PNG that fits the box',
    async (format) => {
      const stored = await normalizeLogo(await picture(2000, 500, format));
      expect(await sharp(stored).metadata()).toMatchObject({
        format: 'png',
        width: 800,
        height: 200,
      });
    }
  );

  it('does not enlarge a small one and drops the metadata', async () => {
    const tagged = await sharp(await picture(40, 20, 'jpeg'))
      .withMetadata({ exif: { IFD0: { Copyright: 'someone' } } })
      .jpeg()
      .toBuffer();
    const stored = await normalizeLogo(tagged);
    const meta = await sharp(stored).metadata();
    expect(meta.width).toBe(40);
    expect(meta.exif).toBeUndefined();
  });

  it.each([
    ['an SVG', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')],
    ['a text file called logo.png', Buffer.from('just some words')],
    ['an empty file', Buffer.alloc(0)],
  ])('refuses %s', async (_, file) => {
    await expect(normalizeLogo(file)).rejects.toEqual(refused('logo_type'));
  });

  it('refuses a GIF, a broken PNG and a decompression bomb', async () => {
    await expect(normalizeLogo(await picture(4, 4, 'gif'))).rejects.toEqual(
      refused('logo_type')
    );
    const png = await picture(40, 40, 'png');
    await expect(normalizeLogo(png.subarray(0, 20))).rejects.toEqual(
      refused('logo_image')
    );
    await expect(normalizeLogo(bomb())).rejects.toEqual(refused('logo_image'));
  });

  it('keeps the first frame of an animated WebP', async () => {
    const frames = await sharp(
      Buffer.concat([Buffer.alloc(300, 0), Buffer.alloc(300, 255)]),
      { raw: { width: 10, height: 20, channels: 3, pageHeight: 10 } as any }
    )
      .webp({ loop: 0, delay: [100, 100] })
      .toBuffer();
    expect((await sharp(frames).metadata()).pages).toBe(2);
    const stored = await normalizeLogo(frames);
    expect(await sharp(stored).metadata()).toMatchObject({
      width: 10,
      height: 10,
    });
  });
});
