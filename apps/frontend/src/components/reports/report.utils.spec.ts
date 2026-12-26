import { describe, expect, it } from 'vitest';
import {
  MAX_LOGO_BYTES,
  channelLabel,
  errorKind,
  fallbackFileName,
  filenameFromDisposition,
  initialSelection,
  isLogoData,
  logoProblem,
  normalizeName,
  reportLanguage,
  reportPath,
  reportPeriod,
} from './report.utils';

const options = {
  available: true,
  clients: [
    { id: 'empty', name: 'Empty', channels: 0 },
    { id: 'c 1', name: 'Cafe', channels: 2 },
  ],
  channels: [{ id: 'ch1', name: 'Page', identifier: 'vk', picture: '' }],
};

describe('filenameFromDisposition', () => {
  it('prefers filename* and decodes it', () => {
    const header = `attachment; filename="report.pdf"; filename*=UTF-8''%D0%BE%D1%82%D1%87%D1%91%D1%82.pdf`;

    expect(filenameFromDisposition(header, 'x.pdf')).toBe('отчёт.pdf');
  });

  it('uses the plain filename when filename* is broken', () => {
    const header = `attachment; filename="report.pdf"; filename*=UTF-8''%E0%A4%A`;

    expect(filenameFromDisposition(header, 'x.pdf')).toBe('report.pdf');
  });

  it('reads an unquoted filename', () => {
    expect(filenameFromDisposition('attachment; filename=a.pdf', 'x')).toBe(
      'a.pdf'
    );
  });

  it.each([null, '', 'attachment', 'attachment; filename=""'])(
    'falls back for %j',
    (header) => {
      expect(filenameFromDisposition(header, 'x.pdf')).toBe('x.pdf');
    }
  );

  it('removes paths, control and direction characters', () => {
    const header = `attachment; filename*=UTF-8''..%2F..%2Fa%00%E2%80%AEb%5Cc`;

    expect(filenameFromDisposition(header, 'x.pdf')).toBe('_.._ab_c.pdf');
  });

  it('keeps a long name short and ending in .pdf', () => {
    const name = filenameFromDisposition(
      `attachment; filename="${'a'.repeat(400)}.pdf"`,
      'x.pdf'
    );

    expect(name).toHaveLength(120);
    expect(name.endsWith('.pdf')).toBe(true);
  });
});

describe('defaults', () => {
  it('names the fallback file by date', () => {
    expect(fallbackFileName(new Date('2026-03-05T23:00:00Z'))).toBe(
      'social-report-2026-03-05.pdf'
    );
  });

  it.each([
    ['ru', 'ru'],
    ['ru-RU', 'ru'],
    ['de', 'en'],
    [undefined, 'en'],
  ])('language %s gives %s', (input, expected) => {
    expect(reportLanguage(input)).toBe(expected);
  });

  it('keeps a supported period, else 30', () => {
    expect(reportPeriod(90)).toBe(90);
    expect(reportPeriod(14)).toBe(30);
  });

  it('preselects the open channel', () => {
    expect(initialSelection(options, 'ch1')).toEqual({
      target: 'channel',
      clientId: 'c 1',
      channelId: 'ch1',
    });
  });

  it('takes all channels when none or an unknown one is open', () => {
    expect(initialSelection(options).target).toBe('all');
    expect(initialSelection(options, 'gone').target).toBe('all');
  });
});

describe('reportPath', () => {
  const base = { clientId: 'c 1', channelId: 'ch1' };

  it('sends one of customer, integration or nothing', () => {
    expect(reportPath({ ...base, target: 'all' }, 7, 'en')).toBe(
      '/reports/pdf?date=7&lang=en'
    );
    expect(reportPath({ ...base, target: 'client' }, 30, 'ru')).toBe(
      '/reports/pdf?date=30&lang=ru&customer=c+1'
    );
    expect(reportPath({ ...base, target: 'channel' }, 90, 'ru')).toBe(
      '/reports/pdf?date=90&lang=ru&integration=ch1'
    );
  });
});

describe('branding input', () => {
  it('accepts PNG, JPEG and WebP up to 2 MB', () => {
    for (const type of ['image/png', 'image/jpeg', 'image/webp']) {
      expect(logoProblem({ type, size: MAX_LOGO_BYTES })).toBeNull();
    }
  });

  it('rejects other types, empty and large files', () => {
    expect(logoProblem({ type: 'image/svg+xml', size: 10 })).toBe('type');
    expect(logoProblem({ type: 'image/png', size: 0 })).toBe('type');
    expect(logoProblem({ type: 'image/png', size: MAX_LOGO_BYTES + 1 })).toBe(
      'size'
    );
  });

  it('shows only a PNG data address as the logo', () => {
    expect(isLogoData('data:image/png;base64,AAA')).toBe(true);
    expect(isLogoData('https://example.com/a.png')).toBe(false);
    expect(isLogoData(null)).toBe(false);
  });

  it('cleans the agency name', () => {
    expect(normalizeName('  My\tagency\n ')).toBe('My agency');
    expect(normalizeName('   ')).toBeNull();
  });
});

describe('errorKind', () => {
  it.each([
    [400, 'invalid'],
    [402, 'plan'],
    [403, 'forbidden'],
    [404, 'not_found'],
    [413, 'too_big'],
    [429, 'busy'],
    [504, 'timeout'],
    [500, 'other'],
    [undefined, 'network'],
  ])('status %s is %s', (status, kind) => {
    expect(errorKind(status)).toBe(kind);
  });
});

describe('channelLabel', () => {
  it('adds the network only to a repeated name', () => {
    const channels = [
      { id: '1', name: 'Shop', identifier: 'vk' },
      { id: '2', name: 'Shop', identifier: 'telegram' },
      { id: '3', name: 'Cafe', identifier: 'vk' },
    ];

    expect(channelLabel(channels[0], channels)).toBe('Shop (vk)');
    expect(channelLabel(channels[2], channels)).toBe('Cafe');
  });
});
