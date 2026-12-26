export const PERIODS = [7, 30, 90] as const;
export const MAX_LOGO_BYTES = 2 * 1024 * 1024;
export const MAX_NAME_LENGTH = 80;
export const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_FILE_NAME = 120;

export type ReportLanguage = 'ru' | 'en';
export type ReportTarget = 'all' | 'client' | 'channel';

export interface ReportChannel {
  id: string;
  name: string;
  identifier: string;
  picture?: string;
}

export interface ReportOptions {
  available: boolean;
  clients: { id: string; name: string; channels: number }[];
  channels: ReportChannel[];
}

export interface ReportBrandingData {
  name: string | null;
  defaultName: string;
  logo: string | null;
  canEdit: boolean;
}

export interface ReportSelection {
  target: ReportTarget;
  clientId: string;
  channelId: string;
}

// a client without channels has nothing to report
export const clientsWithChannels = (options: ReportOptions) =>
  options.clients.filter((client) => client.channels > 0);

export const initialSelection = (
  options: ReportOptions,
  openChannel?: string
): ReportSelection => {
  const open = options.channels.find((channel) => channel.id === openChannel);
  return {
    target: open ? 'channel' : 'all',
    clientId: clientsWithChannels(options)[0]?.id || '',
    channelId: open?.id || options.channels[0]?.id || '',
  };
};

export const reportLanguage = (language?: string): ReportLanguage =>
  language?.startsWith('ru') ? 'ru' : 'en';

export const reportPeriod = (days: number): number =>
  (PERIODS as readonly number[]).includes(days) ? days : 30;

export const reportPath = (
  selection: ReportSelection,
  days: number,
  language: ReportLanguage
) => {
  const query = new URLSearchParams({ date: String(days), lang: language });
  if (selection.target === 'client') {
    query.set('customer', selection.clientId);
  }
  if (selection.target === 'channel') {
    query.set('integration', selection.channelId);
  }
  return `/reports/pdf?${query.toString()}`;
};

export const channelLabel = (
  channel: ReportChannel,
  channels: ReportChannel[]
) =>
  channels.filter((other) => other.name === channel.name).length > 1
    ? `${channel.name} (${channel.identifier})`
    : channel.name;

export const fallbackFileName = (date: Date) =>
  `social-report-${date.toISOString().slice(0, 10)}.pdf`;

const safeFileName = (name: string) => {
  const clean = name
    // control and text direction characters can disguise the extension
    .replace(
      /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,
      ''
    )
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/^[.\s]+/, '')
    .trim();
  const base = clean.replace(/\.pdf$/i, '').slice(0, MAX_FILE_NAME - 4);
  return base ? `${base}.pdf` : '';
};

const decode = (value: string) => {
  try {
    return decodeURIComponent(value);
  } catch {
    // a broken escape: the plain filename is used instead
    return '';
  }
};

export const filenameFromDisposition = (
  header: string | null,
  fallback: string
) => {
  const extended = header?.match(/filename\*\s*=\s*UTF-8''([^;]+)/i)?.[1];
  const plain = header?.match(/filename\s*=\s*(?:"([^"]*)"|([^;]+))/i);
  return (
    (extended && safeFileName(decode(extended.trim()))) ||
    safeFileName(plain?.[1] ?? plain?.[2] ?? '') ||
    fallback
  );
};

// the server decides by the content, this only saves an upload that would fail
export const logoProblem = (file: {
  type: string;
  size: number;
}): 'type' | 'size' | null => {
  if (!LOGO_TYPES.includes(file.type) || !file.size) {
    return 'type';
  }
  return file.size > MAX_LOGO_BYTES ? 'size' : null;
};

export const isLogoData = (logo: string | null | undefined): logo is string =>
  !!logo && logo.startsWith('data:image/png;base64,');

export const normalizeName = (name: string) =>
  name.replace(/[\u0000-\u001f\u007f-\u009f\s]+/g, ' ').trim() || null;

export type ErrorKind =
  | 'invalid'
  | 'plan'
  | 'forbidden'
  | 'not_found'
  | 'too_big'
  | 'busy'
  | 'timeout'
  | 'network'
  | 'other';

const KINDS: Record<number, ErrorKind> = {
  400: 'invalid',
  402: 'plan',
  403: 'forbidden',
  404: 'not_found',
  408: 'timeout',
  413: 'too_big',
  429: 'busy',
  504: 'timeout',
};

// no status: the request did not get an answer
export const errorKind = (status?: number): ErrorKind =>
  status === undefined ? 'network' : KINDS[status] || 'other';
