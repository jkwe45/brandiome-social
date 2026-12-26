import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { cleanText, safeLink } from './report.clean';
import { buildReport, ReportInput } from './report.data';
import { renderReportPdf } from './report.pdf';
import { channel, failed, input, post } from './test.reports.data';
import { readPdf } from './test.reports.pdf';

const render = async (extra: Partial<ReportInput> = {}) =>
  readPdf(await renderReportPdf(buildReport(input(extra))));

const many = (count: number, make: (index: number) => any) =>
  Array.from({ length: count }, (_, index) => make(index));

describe('cleaning text', () => {
  const all = () => true;

  it('removes emoji, control and direction characters', () => {
    const latin = (code: number) => code < 0x500;
    expect(cleanText('Hi 👩‍👩‍👧 there\u202Eevil\u0000\u2066!', latin)).toBe(
      'Hi thereevil!'
    );
    expect(cleanText('a\n\tb   c', all)).toBe('a b c');
  });

  it('reads the styled letters of social posts', () => {
    expect(cleanText('𝗕𝗼𝗹𝗱 №1', all)).toBe('Bold №1');
  });

  it('cuts piles of accents', () => {
    expect(cleanText(`a${'\u0301'.repeat(40)}`, all).length).toBeLessThan(5);
  });

  it('links only to web addresses', () => {
    expect(safeLink('javascript:alert(1)')).toBeUndefined();
    expect(safeLink('file:///etc/passwd')).toBeUndefined();
    expect(safeLink('not a url')).toBeUndefined();
    expect(safeLink('https://example.test/a b')).toBe(
      'https://example.test/a%20b'
    );
  });
});

describe('the PDF', () => {
  it('says what the model says, in Russian', async () => {
    const pdf = await render({ lang: 'ru', subject: 'Клиника «Улыбка»' });
    expect(pdf.text).toContain('Отчёт по соцсетям');
    expect(pdf.text).toContain('Клиника «Улыбка»');
    expect(pdf.text).toContain('Просмотры выросли: 500 против 400');
    expect(pdf.text).toContain('О цифрах');
    expect(pdf.text).not.toContain('�');
    expect(pdf.pages.length).toBeGreaterThan(0);
    expect(pdf.pages[0]).toContain('Стр. 1 из ' + pdf.pages.length);
    expect(pdf.links).toEqual(['https://example.test/p/1']);
  });

  it('says "no data", never 0, when a channel failed', async () => {
    const pdf = await render({
      channels: [failed()],
      posts: [],
      totalPosts: 0,
    });
    expect(pdf.text).toContain('no data');
    expect(pdf.text).toContain('failed to load');
    expect(pdf.text).not.toContain('Views per day');
  });

  it('names no software of ours in the file or its properties', async () => {
    const pdf = await render();
    const everything = `${pdf.raw}\n${pdf.inside}\n${pdf.text}`;
    expect(everything).not.toMatch(/pdfkit|postiz|brandiome|gitroom/i);
    expect(pdf.inside).toContain('<pdf:Producer>North Studio</pdf:Producer>');
    expect(pdf.inside).toContain('<xmp:CreatorTool>North Studio<');
    expect(pdf.inside).toContain('(North Studio)');
    expect(pdf.raw).toContain('/Lang (en)');
  });

  it('survives long names, long words and hostile text', async () => {
    const long = 'ё'.repeat(3000);
    const nasty = `${long} 🎉 \u202Egnp.exe\u0007 ${'word '.repeat(500)}`;
    const pdf = await render({
      lang: 'ru',
      agency: long,
      subject: long,
      channels: [channel({ name: long, network: long })],
      posts: [
        post({ content: nasty, channel: long }),
        post({ content: '🎉🎉', url: 'javascript:x' }),
        post({ content: '漢字漢字' }),
        post({ content: '' }),
      ],
      totalPosts: 4,
    });
    expect(pdf.text).not.toMatch(/[\u202e\u0007🎉]/u);
    expect(pdf.text).toContain('…');
    expect(pdf.text).toContain('Текст нельзя показать');
    expect(pdf.text).toContain('Публикация без текста');
    expect(pdf.pages.length).toBeLessThan(6);
    // the post with a script address has none
    expect(pdf.links).toHaveLength(3);
  });

  it('keeps 40 channels on several pages with the column names', async () => {
    const pdf = await render({
      channels: many(40, (i) =>
        channel({
          id: `c${i}`,
          name: `Channel ${i}`,
          status: i % 3 ? 'ok' : 'reconnect',
        })
      ),
    });
    expect(pdf.pages.length).toBeGreaterThan(2);
    expect(pdf.text).toContain('By channel (continued)');
    for (let i = 0; i < 40; i++) {
      expect(pdf.text).toContain(`Channel ${i}`);
    }
    pdf.pages
      .filter((page) => page.includes('By channel'))
      .forEach((page) => expect(page).toContain('Reactions'));
    pdf.pages.forEach((page, index) =>
      expect(page).toContain(`Page ${index + 1} of ${pdf.pages.length}`)
    );
  });

  it('draws 90 days and an organization without channels', async () => {
    const days = many(90, (i) => [
      new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10),
      i,
    ]);
    const long = await render({
      days: 90,
      from: '2026-01-01',
      channels: [channel({ viewsByDay: Object.fromEntries(days) })],
    });
    expect(long.text).toContain('Views per day');

    const none = await render({ channels: [], posts: [], totalPosts: 0 });
    expect(none.pages).toHaveLength(1);
    expect(none.text).toContain('No channels are connected.');
  });

  it.each(['png', 'jpeg'] as const)('draws a %s logo', async (format) => {
    const logo = await sharp({
      create: {
        width: 400,
        height: 120,
        channels: format === 'png' ? 4 : 3,
        background: '#336699',
      },
    })
      [format]()
      .toBuffer();
    const pdf = await render({ logo });
    expect(pdf.raw).toContain('/Subtype /Image');
    // the name moves to the foot of the page
    expect(pdf.text).toContain('North Studio');
  });
});
