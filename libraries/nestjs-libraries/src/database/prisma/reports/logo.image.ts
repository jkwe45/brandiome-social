// An uploaded logo becomes a small PNG of our own making before it is stored:
// only raster pictures recognised by their first bytes, no metadata, one frame
import { BadRequestException } from '@nestjs/common';
import sharp from 'sharp';

export const MAX_LOGO_BYTES = 2 * 1024 * 1024;
// a small file can claim a huge picture, refused before it is decoded
export const MAX_LOGO_PIXELS = 25_000_000;
const BOX = { width: 800, height: 320 };

const refused = (code: 'logo_type' | 'logo_image') =>
  new BadRequestException({
    statusCode: 400,
    code,
    message:
      code === 'logo_type'
        ? 'The logo must be a PNG, JPEG or WebP picture'
        : 'The picture could not be read or is too large in pixels',
  });

const startsWith = (file: Buffer, bytes: number[], at = 0) =>
  bytes.every((byte, index) => file[at + index] === byte);

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG = [0xff, 0xd8, 0xff];
const RIFF = [0x52, 0x49, 0x46, 0x46];
const WEBP = [0x57, 0x45, 0x42, 0x50];

export const isRaster = (file: Buffer) =>
  startsWith(file, PNG) ||
  startsWith(file, JPEG) ||
  (startsWith(file, RIFF) && startsWith(file, WEBP, 8));

export const normalizeLogo = async (file: Buffer): Promise<Buffer> => {
  if (!isRaster(file)) {
    throw refused('logo_type');
  }
  try {
    // without `animated` only the first frame is read
    return await sharp(file, { limitInputPixels: MAX_LOGO_PIXELS })
      .rotate()
      .resize({ ...BOX, fit: 'inside', withoutEnlargement: true })
      .toColourspace('srgb')
      .png()
      .toBuffer();
  } catch {
    throw refused('logo_image');
  }
};
