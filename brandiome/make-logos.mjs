// Writes the logo components and public image files from one drawing of the
// Brandiome mark and wordmark (copied from brandiome.com).
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const root = new URL('..', import.meta.url);
const sharp = createRequire(root)('sharp');
const publicDir = new URL('apps/frontend/public/', root);

const ACCENT = '#3a36f0';
const NIGHT = '#0c1018';

const tile = (fill) => `<rect width="96" height="96" rx="24" fill="${fill}"/>
<g fill="none" stroke="#fff" stroke-width="11" stroke-linecap="round"><path d="M30 22V56"/><circle cx="48" cy="56" r="18"/></g>
<circle cx="70" cy="26" r="7.5" fill="#fff"/>`;

const word = (stroke) => `<g transform="translate(124 -3)"><g fill="none" stroke="${stroke}" stroke-width="11">
<path d="M5.5 12V90"/><circle cx="25" cy="65" r="19.5"/>
<path d="M67.5 40V90M67.5 65a19.5 19.5 0 0 1 19.5-19.5"/>
<circle cx="118" cy="65" r="19.5"/><path d="M137.5 40V90"/>
<path d="M160.5 40V90M160.5 65a19.5 19.5 0 0 1 39 0V90"/>
<circle cx="242" cy="65" r="19.5"/><path d="M261.5 12V90"/>
<path d="M284.5 40V90"/><circle cx="327" cy="65" r="19.5"/>
<path d="M369.5 40V90M369.5 60.5a15 15 0 0 1 30 0V90M399.5 60.5a15 15 0 0 1 30 0V90"/>
<path d="M452.5 65H491.5A19.5 19.5 0 1 0 486.94 77.53"/></g>
<circle cx="284.5" cy="22" r="7" fill="${ACCENT}"/></g>`;

const svg = (viewBox, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${body}</svg>\n`;

const mark = svg('0 0 96 96', tile(ACCENT));
const wordmark = svg('0 0 622 96', tile(ACCENT) + word(NIGHT));

for (const name of ['logo.svg', 'postiz.svg']) {
  writeFileSync(new URL(name, publicDir), mark);
}
for (const name of ['logo-text.svg', 'postiz-text.svg']) {
  writeFileSync(new URL(name, publicDir), wordmark);
}

const png = (size) =>
  sharp(Buffer.from(mark), { density: 300 }).resize(size, size).png().toBuffer();

for (const name of ['favicon.png', 'postiz-fav.png']) {
  writeFileSync(new URL(name, publicDir), await png(48));
}

// An ICO file is a directory of images, PNG entries are allowed
const sizes = [16, 32, 48];
const images = await Promise.all(sizes.map(png));
const header = Buffer.alloc(6 + 16 * sizes.length);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);
let offset = header.length;
sizes.forEach((size, i) => {
  const at = 6 + 16 * i;
  header.writeUInt8(size, at);
  header.writeUInt8(size, at + 1);
  header.writeUInt16LE(1, at + 4);
  header.writeUInt16LE(32, at + 6);
  header.writeUInt32LE(images[i].length, at + 8);
  header.writeUInt32LE(offset, at + 12);
  offset += images[i].length;
});
writeFileSync(
  new URL('favicon.ico', publicDir),
  Buffer.concat([header, ...images])
);
